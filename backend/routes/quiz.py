import json
import re
from fastapi import APIRouter, HTTPException
from database.db import get_db
from models.schemas import QuizRequest, QuizResponse, QuizQuestion, QuizResultRequest, QuizResultResponse
from services.curriculum import get_module
from services.difficulty import adapt_difficulty, get_difficulty_message
from services.prompts import QUIZ_SYSTEM

router = APIRouter()


async def _generate_quiz(module_id: int, difficulty: str) -> list:
    import os
    from bytez import Bytez
    from dotenv import load_dotenv
    load_dotenv()

    mod = get_module(module_id)
    if not mod:
        return []

    sdk = Bytez(os.getenv("BYTEZ_API_KEY"))
    model = sdk.model("openai/gpt-4o-mini")

    system = f"""{QUIZ_SYSTEM}

Module: {mod['title']}
Topics: {', '.join(mod['topics'])}
Difficulty: {difficulty}"""

    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": f"Generate quiz for {mod['title']} at {difficulty} level"}
    ]

    result = model.run(messages)

    if isinstance(result, dict):
        content = result.get("output", result.get("content", ""))
        if isinstance(content, list):
            content = "".join(c.get("text", "") for c in content if isinstance(c, dict))
        content = str(content)
    else:
        content = str(result)

    try:
        json_match = re.search(r'\[.*\]', content, re.DOTALL)
        if json_match:
            return json.loads(json_match.group())
    except Exception:
        pass

    return []


@router.post("/quiz", response_model=QuizResponse)
async def get_quiz(req: QuizRequest):
    mod = get_module(req.module_id)
    if not mod:
        raise HTTPException(status_code=404, detail="Module not found")

    raw_questions = await _generate_quiz(req.module_id, req.difficulty or "beginner")

    questions = []
    for q in raw_questions:
        try:
            questions.append(QuizQuestion(
                question=q.get("question", ""),
                options=q.get("options", []),
                correct=int(q.get("correct", 0)),
                topic=q.get("topic", ""),
                explanation=q.get("explanation", "")
            ))
        except Exception:
            continue

    if not questions:
        questions = [
            QuizQuestion(
                question=f"{mod['title']} ke baare mein kya sahi hai?",
                options=["Option A", "Option B", "Option C", "Option D"],
                correct=0,
                topic=mod['topics'][0] if mod['topics'] else "general",
                explanation="Yeh sahi jawab hai."
            )
        ]

    return QuizResponse(
        questions=questions,
        module_id=req.module_id,
        difficulty=req.difficulty or "beginner"
    )


@router.post("/quiz/result", response_model=QuizResultResponse)
async def submit_quiz_result(req: QuizResultRequest):
    new_difficulty = adapt_difficulty(
        req.current_difficulty or "beginner",
        req.score,
        req.total,
        req.wrong_topics or []
    )

    async with get_db() as db:
        wrong_topics_str = json.dumps(req.wrong_topics or [])
        await db.execute(
            "INSERT INTO quiz_attempts (session_id, module_id, score, total, wrong_topics) VALUES (?, ?, ?, ?, ?)",
            (req.session_id, req.module_id, req.score, req.total, wrong_topics_str)
        )

        status = "completed" if req.score >= (req.total * 0.6) else "in_progress"
        await db.execute(
            """INSERT INTO progress (session_id, module_id, status, quiz_score)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(session_id, module_id) DO UPDATE SET
               status = excluded.status, quiz_score = excluded.quiz_score,
               updated_at = CURRENT_TIMESTAMP""",
            (req.session_id, req.module_id, status, req.score)
        )

        if new_difficulty and new_difficulty != req.current_difficulty:
            await db.execute(
                "INSERT INTO difficulty_log (session_id, module_id, old_difficulty, new_difficulty, reason) VALUES (?, ?, ?, ?, ?)",
                (req.session_id, req.module_id, req.current_difficulty, new_difficulty, "quiz_result")
            )

        await db.commit()

    message = ""
    if new_difficulty and new_difficulty != req.current_difficulty:
        message = get_difficulty_message(req.current_difficulty or "beginner", new_difficulty)
    else:
        pct = int((req.score / req.total) * 100) if req.total > 0 else 0
        if pct >= 80:
            message = f"Zabardast! Tumne {pct} percent score kiya!"
        elif pct >= 60:
            message = f"Accha kiya! {pct} percent. Thodi aur practice karo."
        else:
            message = f"{pct} percent. Koi baat nahi, dobara practice karo!"

    return QuizResultResponse(
        new_difficulty=new_difficulty,
        changed=bool(new_difficulty and new_difficulty != req.current_difficulty),
        message=message
    )
