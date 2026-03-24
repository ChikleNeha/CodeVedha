import os
import base64
from fastapi import APIRouter, File, UploadFile, HTTPException

router = APIRouter()


@router.post("/stt")
async def speech_to_text(audio: UploadFile = File(...)):
    try:
        audio_bytes = await audio.read()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty audio file")

        audio_b64 = base64.b64encode(audio_bytes).decode("utf-8")

        content_type = audio.content_type or "audio/webm"
        data_uri = f"data:{content_type};base64,{audio_b64}"

        from bytez import Bytez
        from dotenv import load_dotenv
        load_dotenv()

        sdk = Bytez(os.getenv("BYTEZ_API_KEY"))
        model = sdk.model("mistral/voxtral-small-latest")

        messages = [
            {
                "role": "user",
                "content": [
                    {
                        "type": "input_audio",
                        "input_audio": {
                            "data": data_uri,
                            "format": "webm"
                        }
                    },
                    {
                        "type": "text",
                        "text": "Transcribe exactly what is said. Return only the transcription, no other text."
                    }
                ]
            }
        ]

        result = model.run(messages)

        transcript = ""
        if isinstance(result, dict):
            content = result.get("output", result.get("content", ""))
            if isinstance(content, list):
                transcript = "".join(c.get("text", "") for c in content if isinstance(c, dict))
            else:
                transcript = str(content)
        else:
            transcript = str(result)

        return {"transcript": transcript.strip()}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"STT failed: {str(e)}")
