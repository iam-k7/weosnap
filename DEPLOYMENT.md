# WeoSnap Deployment

## What runs where

| Part | Vercel project | Linked from | Live URL |
|---|---|---|---|
| Frontend (`frontend/`, Next.js) | `weosnap` (Root Directory `frontend`) | repo root (`.vercel/`) | https://weosnap.vercel.app |
| Backend (`backend/`, FastAPI, Python 3.12) | `weosnap-backend` | `backend/` (`backend/.vercel/`) | https://weosnap-backend.vercel.app |
| Database, Auth, Storage | Supabase project `weosnap` (ap-south-1) | | |

`.vercel/` folders are git-ignored. `.vercelignore` (root and `backend/`) keeps `.env*`, `.venv`, `node_modules`
and other local files out of every upload.

## Deploy from the command line

One-time: install and sign in to the Vercel CLI.

```
npm i -g vercel
vercel login
```

### Frontend

```
cd D:\weosnap
vercel deploy            # preview (protected by Vercel login)
vercel deploy --prod     # production -> weosnap.vercel.app
```

### Backend

```
cd D:\weosnapackend
vercel deploy            # preview
vercel deploy --prod     # production -> weosnap-backend.vercel.app
```

Check it: `https://weosnap-backend.vercel.app/health` returns `{"status":"ok"}`; `/v1/me` without a token returns 401.
Preview URLs need `vercel curl /health --deployment <preview-url>` because of deployment protection.

### First-time setup (already done for these projects)

```
# frontend: project with Root Directory "frontend", linked at the repo root
vercel link --yes --project weosnap
# backend: separate project, linked inside backend/
cd backend
vercel link --yes --project weosnap-backend
```

The backend runs on Python 3.12 (`backend/.python-version`); Vercel has no 3.10 runtime.
Vercel finds `app` in `backend/app/main.py` and installs from `pyproject.toml` / `uv.lock`.

### Environment variables

Add with `vercel env add NAME production` (run in the folder linked to that project; the value is read from the prompt
or stdin). List with `vercel env ls`. A change takes effect on the next deploy.

| Project | Variable | Set |
|---|---|---|
| weosnap | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes (Preview, Production) |
| weosnap | `AGENT_API_URL` = `https://weosnap-backend.vercel.app` | yes (Preview, Production) |
| weosnap-backend | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | yes (Preview, Production) |
| weosnap-backend | `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `DEEPGRAM_*`, model names, `REMBG_URL`, `MONTHLY_COST_CAP_USD` | not yet: add each when the feature that uses it ships |

Provider keys never go on the frontend project.

### Auto-deploy on push (optional)

The code is on GitHub (`iam-k7/weosnap`). To deploy on every push instead of from the CLI, connect each project in
Vercel → Project → Settings → Git. For `weosnap-backend`, also set Root Directory to `backend` there.

### Supabase settings for the deployed URL (dashboard, manual)

1. Auth → URL Configuration → Site URL: `https://weosnap.vercel.app`.
2. Redirect URLs: add `https://weosnap.vercel.app/auth/callback` (keep `http://localhost:3000/auth/callback` for development).
3. Auth → Providers: enable Google and GitHub; their OAuth apps must list
   `https://jdekstnrqsdhfsacvdtm.supabase.co/auth/v1/callback` as the callback URL.

## Backend locally

```
cd backend
cp .env.example .env     # fill in values
uv sync
uv run uvicorn app.main:app --reload --port 8000
uv run pytest
```

## Database

Migrations in `database/migrations/` are applied in filename order (SQL editor, Supabase CLI, or the Supabase MCP).
After a schema change run the security and performance advisors and `database/tests/rls_isolation.sql`.

## Pre-release checks

- `npm run typecheck && npm run lint && npm test && npm run build` pass from the root.
- `npm run test:backend` passes.
- RLS test reports `RLS OK`.
- Supabase advisors: no security warnings. Open: leaked-password protection is off (Auth settings).
