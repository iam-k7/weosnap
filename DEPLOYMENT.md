# WeoSnap Deployment

## What runs where

| Part | Host | Status |
|---|---|---|
| Frontend (`frontend/`, Next.js) | Vercel project `weosnap`, Root Directory `frontend` | Live: https://weosnap.vercel.app |
| Backend (`backend/`, FastAPI) | Not deployed yet (skeleton only) | Runs locally |
| Database, Auth, Storage | Supabase project `weosnap` (ap-south-1) | Live |

## Frontend on Vercel

The repo folder is linked to the Vercel project (`.vercel/`, git-ignored). `.vercelignore` keeps env files,
`backend/`, `database/` and `.claude/` out of every upload. Vercel installs from the root lockfile (npm workspaces)
and builds `frontend/`.

Deploy from the repo root:

```
vercel deploy            # preview
vercel deploy --prod     # production (weosnap.vercel.app)
```

The first deployment of a project without a Git connection became production automatically.
To deploy on every push instead, run `vercel git connect` (GitHub repo `iam-k7/weosnap`).

### Environment variables (Vercel → Project → Settings → Environment Variables)

| Variable | Environments | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Preview, Production | public |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Preview, Production | public; RLS protects data |
| `AGENT_API_URL` | Preview, Production | add once the backend is deployed |

Provider keys (Gemini, Deepgram, Wispr, fal, service role) never go on the frontend project. They belong to the backend.

### Supabase settings for the deployed URL (dashboard, manual)

1. Auth → URL Configuration → Site URL: `https://weosnap.vercel.app`.
2. Redirect URLs: add `https://weosnap.vercel.app/auth/callback` (keep `http://localhost:3000/auth/callback` for development).
3. Auth → Providers: enable Google and GitHub; their OAuth apps must list
   `https://jdekstnrqsdhfsacvdtm.supabase.co/auth/v1/callback` as the callback URL.

Without step 1-2, confirmation emails and OAuth sign-ins return to localhost instead of the live site.
Email + password sign-in works without them.

## Backend (local for now)

```
cd backend
cp .env.example .env     # fill in SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY at least
uv sync
uv run uvicorn app.main:app --reload --port 8000
uv run pytest
```

When it has real endpoints (phase 2), deploy it as its own service (a second Vercel project with Root Directory
`backend`, or a container host), set its env vars there, and point the frontend's `AGENT_API_URL` at it.

## Database

Migrations in `database/migrations/` are applied in filename order (SQL editor, Supabase CLI, or the Supabase MCP).
After a schema change run the security and performance advisors and `database/tests/rls_isolation.sql`.

## Pre-release checks

- `npm run typecheck && npm run lint && npm test && npm run build` pass from the root.
- `npm run test:backend` passes.
- RLS test reports `RLS OK`.
- Supabase advisors: no security warnings. Open: leaked-password protection is off (Auth settings).
