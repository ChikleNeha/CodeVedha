import os
import base64
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from models.schemas import TTSRequest

router = APIRouter()

MAX_CHARS = 800


def _to_audio_bytes(result) -> bytes:
    """Handle all possible Bytez output formats and return raw audio bytes."""
    if isinstance(result, bytes):
        return result

    if isinstance(result, dict):
        # Try common output fields
        for field in ["output", "audio", "content", "data"]:
            val = result.get(field)
            if val is None:
                continue
            if isinstance(val, bytes):
                return val
            if isinstance(val, str):
                # Strip data URI prefix if present
                if "base64," in val:
                    val = val.split("base64,", 1)[1]
                try:
                    return base64.b64decode(val)
                except Exception:
                    pass
            if isinstance(val, list) and val:
                first = val[0]
                if isinstance(first, dict):
                    for k in ["data", "bytes", "audio"]:
                        inner = first.get(k)
                        if inner:
                            if isinstance(inner, bytes):
                                return inner
                            try:
                                if "base64," in str(inner):
                                    inner = str(inner).split("base64,", 1)[1]
                                return base64.b64decode(inner)
                            except Exception:
                                pass

    if isinstance(result, str):
        if "base64," in result:
            result = result.split("base64,", 1)[1]
        try:
            return base64.b64decode(result)
        except Exception:
            pass

    raise ValueError(f"Cannot extract audio bytes from result: {type(result)}")


@router.post("/tts")
async def text_to_speech(req: TTSRequest):
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is empty")

    if len(text) > MAX_CHARS:
        text = text[:MAX_CHARS]

    from bytez import Bytez
    from dotenv import load_dotenv
    load_dotenv()

    try:
        sdk = Bytez(os.getenv("BYTEZ_API_KEY"))
        model = sdk.model("openai/tts-1-hd")

        result = model.run({
            "input": text,
            "voice": req.voice or "nova",
            "response_format": "mp3"
        })

        audio_bytes = _to_audio_bytes(result)

        return Response(
            content=audio_bytes,
            media_type="audio/mpeg",
            headers={
                "Cache-Control": "no-cache",
                "Access-Control-Allow-Origin": "*"
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"TTS failed: {str(e)}")
