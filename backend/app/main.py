import logging
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, HTTPException, Response, status
from pydantic import BaseModel, Field

from . import pipeline
from .auth import User, current_user, http_client
from .config import Settings, get_settings

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("weosnap")

app = FastAPI(title="WeoSnap agent", version="0.2.0")

UserDep = Annotated[User, Depends(current_user)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
ClientDep = Annotated[httpx.AsyncClient, Depends(http_client)]
# shortcut: no rate limit or quota on the AI routes yet; add a per-user limit before real users (PROMPT.md SECURITY).


def require(value: str | None, what: str) -> str:
    if not value:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f"{what} isn't set up on the server yet.")
    return value


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/v1/me")
def me(user: UserDep) -> User:
    """Smoke test for auth: every agent route depends on current_user the same way."""
    return user


@app.post("/v1/voice/token")
async def voice_token(user: UserDep, settings: SettingsDep, client: ClientDep) -> dict:
    """Short-lived Deepgram token for the browser's live transcription. The API key never leaves the server."""
    key = require(settings.deepgram_api_key, "Speech-to-text")
    res = await client.post(
        "https://api.deepgram.com/v1/auth/grant",
        headers={"Authorization": f"Token {key}"},
        json={"ttl_seconds": 30},
    )
    if res.status_code != 200:
        log.warning("deepgram grant failed status=%s", res.status_code)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "The speech service is unavailable. Try again, or type it.")
    data = res.json()
    return {"access_token": data["access_token"], "expires_in": data.get("expires_in", 30), "model": settings.deepgram_stt_model}


class CommandIn(BaseModel):
    transcript: str = Field(min_length=1, max_length=500)
    context: pipeline.Context = Field(default_factory=pipeline.Context)


@app.post("/v1/command")
async def command(body: CommandIn, user: UserDep, settings: SettingsDep, client: ClientDep) -> dict:
    require(settings.gemini_api_key, "Voice commands")
    return await pipeline.run(body.transcript, body.context, settings, client)


class SpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=300)


@app.post("/v1/tts")
async def tts(body: SpeakIn, user: UserDep, settings: SettingsDep, client: ClientDep) -> Response:
    key = require(settings.deepgram_api_key, "Text-to-speech")
    res = await client.post(
        "https://api.deepgram.com/v1/speak",
        params={"model": settings.deepgram_tts_model, "encoding": "mp3"},
        headers={"Authorization": f"Token {key}"},
        json={"text": body.text},
        timeout=15.0,
    )
    if res.status_code != 200:
        log.warning("deepgram speak failed status=%s", res.status_code)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "The voice reply is unavailable.")
    return Response(res.content, media_type="audio/mpeg")
