import os
import json
import asyncio
from datetime import datetime, timedelta
from fastapi import APIRouter, BackgroundTasks
from fastapi.responses import StreamingResponse
from database.db import get_db
from models.schemas import LessonRequest, LessonResponse
from services.curriculum import get_module
from services.prompts import LESSON_SYSTEM

router = APIRouter()

_lesson_cache = {}
CACHE_TTL_HOURS = 24


def _cache_key(module_id: int, difficulty: str) -> str:
    return f"{module_id}:{difficulty}"


def _is_cache_valid(entry: dict) -> bool:
    if not entry:
        return False
    generated_at = entry.get("generated_at")
    if not generated_at:
        return False
    return datetime.utcnow() - generated_at < timedelta(hours=CACHE_TTL_HOURS)


async def _generate_lesson_content(module_id: int, difficulty: str) -> str:
    mod = get_module(module_id)
    if not mod:
        return "Module nahi mila."

    import os
    from bytez import Bytez
    from dotenv import load_dotenv
    load_dotenv()

    sdk = Bytez(os.getenv("BYTEZ_API_KEY"))
    model = sdk.model("openai/gpt-4o-mini")

    system = f"""{LESSON_SYSTEM}

Module: {mod['title']}
Topics to cover: {', '.join(mod['topics'])}
Difficulty: {difficulty}"""

    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": f"Generate a {difficulty} level lesson for {mod['title']}"}
    ]

    result = model.run(messages)

    if isinstance(result, dict):
        content = result.get("output", result.get("content", ""))
        if isinstance(content, list):
            return "".join(c.get("text", "") for c in content if isinstance(c, dict))
        return str(content)
    return str(result)


@router.post("/lesson/stream")
async def stream_lesson(req: LessonRequest):
    mod = get_module(req.module_id)
    if not mod:
        async def error_gen():
            yield f"data: {json.dumps({'type': 'error', 'content': 'Module not found'})}\n\n"
        return StreamingResponse(error_gen(), media_type="text/event-stream")

    cache_key = _cache_key(req.module_id, req.difficulty)
    cached = _lesson_cache.get(cache_key)

    async def event_generator():
        yield f"data: {json.dumps({'type': 'status', 'content': 'Lesson taiyar ho rahi hai...'})}\n\n"
        await asyncio.sleep(0.05)

        if cached and _is_cache_valid(cached):
            content = cached["content"]
        else:
            yield f"data: {json.dumps({'type': 'status', 'content': 'AI se lesson generate ho raha hai...'})}\n\n"
            content = await _generate_lesson_content(req.module_id, req.difficulty)
            _lesson_cache[cache_key] = {"content": content, "generated_at": datetime.utcnow()}

            async with get_db() as db:
                await db.execute(
                    "INSERT INTO lessons (session_id, module_id, difficulty, content) VALUES (?, ?, ?, ?)",
                    (req.session_id, req.module_id, req.difficulty, content)
                )
                await db.commit()

        chunk_size = 120
        words = content.split(" ")
        chunk = ""
        for word in words:
            chunk += word + " "
            if len(chunk) >= chunk_size:
                yield f"data: {json.dumps({'type': 'chunk', 'content': chunk.strip()})}\n\n"
                await asyncio.sleep(0.03)
                chunk = ""
        if chunk.strip():
            yield f"data: {json.dumps({'type': 'chunk', 'content': chunk.strip()})}\n\n"

        yield f"data: {json.dumps({'type': 'done', 'module_id': req.module_id, 'difficulty': req.difficulty})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Access-Control-Allow-Origin": "*"
        }
    )


@router.post("/lesson", response_model=LessonResponse)
async def get_lesson(req: LessonRequest):
    cache_key = _cache_key(req.module_id, req.difficulty)
    cached = _lesson_cache.get(cache_key)

    if cached and _is_cache_valid(cached):
        content = cached["content"]
    else:
        content = await _generate_lesson_content(req.module_id, req.difficulty)
        _lesson_cache[cache_key] = {"content": content, "generated_at": datetime.utcnow()}

    return LessonResponse(
        content=content,
        module_id=req.module_id,
        difficulty=req.difficulty
    )


async def _prewarm_module(module_id: int, difficulty: str):
    cache_key = _cache_key(module_id, difficulty)
    if cache_key not in _lesson_cache or not _is_cache_valid(_lesson_cache.get(cache_key, {})):
        content = await _generate_lesson_content(module_id, difficulty)
        _lesson_cache[cache_key] = {"content": content, "generated_at": datetime.utcnow()}


@router.post("/lesson/prewarm")
async def prewarm_lessons(background_tasks: BackgroundTasks):
    for module_id in range(2, 6):
        background_tasks.add_task(_prewarm_module, module_id, "beginner")
    return {"status": "prewarming started"}
