# WeoSnap backend

Python service for the voice agent (FastAPI, LangGraph from phase 2). Today it has:

- `GET /health`
- `POST /v1/command`: the voice pipeline (`app/pipeline.py`, intents in `app/intents.py`).
- `POST /v1/voice/token`: 30-second Deepgram token for the browser's live transcription.
- `POST /v1/tts`: spoken reply as MP3 (Deepgram Aura-2).
- `GET /v1/me`: verifies the caller's Supabase access token with Supabase Auth (`app/auth.py`); every agent route
  will depend on `current_user` the same way.
- Settings from the environment (`app/config.py`, names in `.env.example`).
- Tests with Supabase Auth mocked (`tests/`).

The Next.js API routes (auth callback, upload) live in `frontend/src/app/api` and `frontend/src/app/auth`,
because Next.js requires route handlers inside the app.

```
cd backend
cp .env.example .env     # then fill in values
uv sync                  # create .venv and install dependencies
uv run uvicorn app.main:app --reload --port 8000
uv run pytest
```
