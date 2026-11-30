# WeoSnap

Edit and create photos with your voice. Live: https://weosnap.vercel.app (API: https://weosnap-backend.vercel.app/health)

Product spec: [PROMPT.md](PROMPT.md). Design docs: [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [SECURITY.md](SECURITY.md).

## Layout

```
frontend/                   Next.js 16 app (TypeScript, App Router, Tailwind v4, Cache Components)
  src/app/login/            sign-in / create-account page + auth server actions (Google, GitHub, email)
  src/app/auth/callback/    OAuth and email-confirmation code exchange
  src/app/(app)/            signed-in area: layout with history sidebar, new photo, /c/[chatId]
  src/app/api/upload/       image upload: magic-byte check, re-encode to WebP, strip metadata
  src/proxy.ts              refreshes the session, redirects signed-out visitors to /login
  src/components/app/       Sidebar, UploadDropzone, ThemeToggle
  src/components/brand/     WeoMark (animated logo), Wordmark, wave geometry + tests
  src/lib/                  Supabase server client, helpers + tests
backend/                    Python 3.12 FastAPI: voice pipeline (/v1/command), Deepgram token + TTS, Supabase token check, tests
database/
  migrations/               schema, row-level security, storage bucket + policies (applied in order)
  tests/rls_isolation.sql   two-user data isolation test (rolls itself back)
package.json                root npm workspace scripts
```

## Setup

1. Create a Supabase project and apply `database/migrations/*.sql` in filename order (SQL editor, or the Supabase CLI).
2. Copy `frontend/.env.example` to `frontend/.env.local` and fill in the project URL and publishable key.
3. Supabase dashboard → Auth → URL Configuration: set the Site URL and add `http://localhost:3000/auth/callback`
   (plus your deployed URL) to Redirect URLs.
4. Auth → Providers: Email is on by default. Enable Google and GitHub with their OAuth client IDs.

## Run

From the repo root:

```
npm ci
npm run dev         # http://localhost:3000
npm run typecheck
npm run lint
npm test            # node:test unit tests
```

Database security test: run `database/tests/rls_isolation.sql` in the SQL editor and expect `RLS OK`.

Backend: `cd backend`, copy `.env.example` to `.env`, then `uv sync` and `uv run uvicorn app.main:app --reload --port 8000`.
Backend tests: `npm run test:backend` (or `uv run pytest` in `backend/`).

Deployment: see [DEPLOYMENT.md](DEPLOYMENT.md).

## Environment variables

| Variable | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | frontend | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | frontend | Publishable key; safe in the browser, RLS protects data |
| `AGENT_API_URL` | frontend (server-only) | Backend base URL, phase 2+ |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | backend | Verify the caller's access token |
| `SUPABASE_SECRET_KEY`, `WISPR_API_KEY`, `DEEPGRAM_*`, `GEMINI_API_KEY`, `*_MODEL`, `REMBG_URL`, `FAL_KEY`, `MONTHLY_COST_CAP_USD` | backend | Later phases; see `backend/.env.example` |

Names only live in `frontend/.env.example` and `backend/.env.example`. Real values go in `frontend/.env.local`,
`backend/.env` (both git-ignored) and the hosting provider's settings. No paid API key is used yet.

## Real APIs vs mocks

- Real: Supabase Auth, Postgres, Storage; Deepgram Nova-3 (live STT) and Aura-2 (TTS); Gemini (intent parsing).
- Not built yet (no mocks either): wake word, image editing, filters, pose coach, 3D. Edit commands are understood
  and answered "coming soon".

## Brand

- Mark: one continuous rounded line, traced into `frontend/src/components/brand/weo-wave.ts`.
- Font: Plus Jakarta Sans (self-hosted by `next/font`).
- Motion (`<WeoMark state=… level=…/>`):
  - `idle`: stays still.
  - `listening`: holds still, the loops breathe, and a soft halo pulses.
  - `thinking`: a pulse travels through the loops.
  - `speaking`: the loops move with the voice. Pass `level` (0..1) from the TTS audio.
  - With reduced motion turned on, the mark stays static.

## Status

- Phase 0 (done): scaffold, brand, animated mark.
- Phase 1 (done, tested against the live Supabase project): email sign-up and sign-in, history sidebar
  (search, grouped by day, rename, delete with image cleanup), image upload with metadata stripped,
  light/dark toggle, mobile drawer. Google and GitHub sign-in need provider setup in Supabase.
- Schema aligned with DATABASE.md (2026-11-30): soft delete, messages, jobs, usage_events, `project-images` bucket.
- Open: the 30-day purge job for soft-deleted rows and files, and the `test:db`, `test:e2e` and `secrets:scan` scripts.
- Phase 2 (first slice, done): push-to-talk mic with live transcript, typed fallback, the 8-stage pipeline
  (rules first, Gemini only when needed, strict validation, confirmation for destructive or unsure commands),
  spoken replies with barge-in, transcripts saved per chat, and a Debug view with each stage's timing.
  Voice can run: new photo, dark/light mode, rename chat, delete chat (asks first), help, yes/no.
- Open in phase 2: "Hey Weo" wake word (library choice and license), LangGraph, rate limits, transcript editing.

### Try voice locally

1. `backend/.env` needs `DEEPGRAM_API_KEY` (a key with the **Member** role, so it can mint browser tokens),
   `GEMINI_API_KEY`, `INTENT_MODEL` and `INTENT_FALLBACK_MODEL`.
2. `frontend/.env.local` needs `AGENT_API_URL=http://localhost:8000`.
3. Start both: `npm run dev` and `uv run --directory backend uvicorn app.main:app --port 8000`.
4. Open http://localhost:3000, tap the mic, and say "dark mode", "naya photo", or "is chat ka naam Goa trip kar do".
   The keyboard button switches to typing.
