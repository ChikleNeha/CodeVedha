import os
import json
import re
from dotenv import load_dotenv
from bytez import Bytez
from langchain_core.messages import HumanMessage, AIMessage
from .state import TutorState
from services.prompts import TUTOR_SYSTEM, LESSON_SYSTEM, QUIZ_SYSTEM, ROUTER_SYSTEM

load_dotenv()

_sdk = None


def get_sdk():
    global _sdk
    if _sdk is None:
        api_key = os.getenv("BYTEZ_API_KEY")
        _sdk = Bytez(api_key)
    return _sdk


def _run(model_name: str, system: str, messages: list) -> str:
    sdk = get_sdk()
    model = sdk.model(model_name)

    formatted = [{"role": "system", "content": system}]
    for msg in messages:
        if hasattr(msg, "type"):
            role = "user" if msg.type == "human" else "assistant"
            formatted.append({"role": role, "content": msg.content})
        else:
            formatted.append(msg)

    result = model.run(formatted)

    if isinstance(result, dict):
        content = result.get("output", result.get("content", ""))
        if isinstance(content, list):
            text_parts = [c.get("text", "") for c in content if isinstance(c, dict)]
            return "".join(text_parts)
        return str(content)
    return str(result)


def router_node(state: TutorState) -> dict:
    messages = state.get("messages", [])
    if not messages:
        return {"intent": "tutor"}

    last_msg = messages[-1]
    content = last_msg.content if hasattr(last_msg, "content") else str(last_msg)

    result = _run("openai/gpt-4o-mini", ROUTER_SYSTEM, [{"role": "user", "content": content}])
    intent = result.strip().lower()

    if intent not in ["tutor", "quiz", "lesson"]:
        intent = "tutor"

    return {"intent": intent}


def tutor_node(state: TutorState) -> dict:
    messages = state.get("messages", [])
    difficulty = state.get("difficulty", "beginner")
    module_title = state.get("module_title", "")
    module_topics = state.get("module_topics", [])
    lesson_context = state.get("lesson_context", "")

    system = f"""{TUTOR_SYSTEM}

Current Module: {module_title}
Topics: {', '.join(module_topics)}
Difficulty: {difficulty}
Lesson Context: {lesson_context[:500] if lesson_context else 'Not started yet'}"""

    response = _run("openai/gpt-4o", system, messages)

    updated_difficulty = None
    lesson_adjustment = False

    diff_match = re.search(r'DIFFICULTY_CHANGE:\s*(beginner|intermediate|advanced)', response)
    if diff_match:
        updated_difficulty = diff_match.group(1)
        response = re.sub(r'DIFFICULTY_CHANGE:\s*(beginner|intermediate|advanced)', '', response).strip()

    if 'LESSON_ADJUST: true' in response:
        lesson_adjustment = True
        response = response.replace('LESSON_ADJUST: true', '').strip()

    return {
        "response": response,
        "updated_difficulty": updated_difficulty,
        "lesson_adjustment": lesson_adjustment
    }


def lesson_node(state: TutorState) -> dict:
    module_title = state.get("module_title", "")
    module_topics = state.get("module_topics", [])
    difficulty = state.get("difficulty", "beginner")

    system = f"""{LESSON_SYSTEM}

Module: {module_title}
Topics to cover: {', '.join(module_topics)}
Difficulty: {difficulty}"""

    messages = [{"role": "user", "content": f"Generate a {difficulty} level lesson for {module_title}"}]
    response = _run("openai/gpt-4o-mini", system, messages)

    return {"response": response, "lesson_adjustment": False}


def quiz_node(state: TutorState) -> dict:
    module_title = state.get("module_title", "")
    module_topics = state.get("module_topics", [])
    difficulty = state.get("difficulty", "beginner")

    system = f"""{QUIZ_SYSTEM}

Module: {module_title}
Topics: {', '.join(module_topics)}
Difficulty: {difficulty}"""

    messages = [{"role": "user", "content": f"Generate quiz for {module_title} at {difficulty} level"}]
    response = _run("openai/gpt-4o-mini", system, messages)

    questions = []
    try:
        json_match = re.search(r'\[.*\]', response, re.DOTALL)
        if json_match:
            questions = json.loads(json_match.group())
    except Exception:
        pass

    return {"response": response, "quiz_questions": questions}
