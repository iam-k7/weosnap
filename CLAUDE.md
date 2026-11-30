# WeoSnap: instructions for Claude Code

## Source of truth
- The product spec is in @PROMPT.md. Read it fully before writing code.
- Architecture: @ARCHITECTURE.md
- Database schema and RLS: @DATABASE.md
- Security rules: @SECURITY.md
- If any of these files conflict, stop and ask me which one is right. Do not guess.
- If the spec conflicts with good engineering practice, stop, explain the trade-off, and propose a fix. Do not silently change requirements.
- If the spec is ambiguous, list the ambiguities and ask before building the affected part.

## Working approach
1. Before significant work, write a short plan: components touched, data flow, API routes, database changes, security impact, and the files you will change.
2. Build in the priority order from PROMPT.md. Finish and verify each feature before starting the next.
3. Make the smallest change that works. Do not rewrite working code without a reason.
4. Before deleting or replacing code, check why it exists.
5. When something fails: reproduce it, find the root cause, fix that, and add a test. Do not apply random fixes.
6. Build the core flow end to end first: sign in, speak "remove the background", see the result with its transcript, undo it.
7. Ask before adding any dependency that is not listed in ARCHITECTURE.md. Say what it does and why it is needed.

## Stack (do not change without asking)
- Frontend: Next.js (App Router, TypeScript), Tailwind CSS, Framer Motion, Konva, react-three-fiber.
- Backend: Next.js route handlers (in `frontend/`) for auth, upload and the API the browser calls. The LangGraph agent runs as a Python FastAPI service in `backend/` (decided 2026-11-30).
- Agent: LangGraph, one agent with a fixed set of tools. Do not add CrewAI or multiple agents.
- Data and auth: Supabase (Postgres, Auth, Storage) with row-level security on every table.
- Speech: Wispr Flow streaming for STT when a key is set, Deepgram Nova-3 as fallback, Deepgram Aura-2 for TTS.
- LLM: Gemini Flash / Flash-Lite for intent parsing, with a configurable fallback model.
- Images: Gemini Nano Banana 2 for edits. rembg for self-hosted background removal.
- Pose: MediaPipe Pose Landmarker in a Web Worker. Camera frames never leave the browser.
- 3D: Meshy or Hi3D through fal.ai, run as background jobs.

## Layout
- `frontend/`: Next.js app (npm workspace). Routes in `src/app`, UI in `src/components`, shared code in `src/lib`, auth gate in `src/proxy.ts`.
- `backend/`: Python FastAPI + LangGraph agent service (uv, `pyproject.toml`).
- `database/`: `migrations/` (applied in filename order) and `tests/` (RLS tests that roll themselves back).
- Root `package.json` runs the frontend scripts, so the commands below work from the repo root.
- Next.js 16: read `frontend/AGENTS.md` and the docs in `node_modules/next/dist/docs/` before using Next APIs. Cache Components is on, so anything that reads cookies, params or searchParams must sit inside `<Suspense>`, and `export const runtime` is not allowed. `middleware` is now `proxy.ts`.

## Commands
- Install: `npm ci`
- Dev server: `npm run dev`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Unit and integration tests: `npm test` (frontend), `npm run test:backend` (backend, via uv)
- Database and RLS tests: `npm run test:db`
- End-to-end tests: `npm run test:e2e`
- Secret scan: `npm run secrets:scan`
- Before saying a task is done: `npm run typecheck && npm run lint && npm test`. Run `npm run test:db` for any change to the schema or policies.

If a command in this file does not exist in package.json, create the script and tell me.

## Database rules
- Schema changes go only in `database/migrations/` as new numbered SQL files. Never edit an applied migration. Add a new one.
- Every new user-owned table needs `user_id`, RLS enabled, policies for owner-only access, and an RLS test in `database/tests/`.
- Use composite foreign keys (for example `(project_id, user_id)`) so rows cannot link to another user's data.
- Jobs and usage_events are written only by the server with the service role.
- Use soft delete (`deleted_at`) for chats and projects. Do not hard-delete user content outside the account-deletion job.
- After any schema change, run the Supabase security and performance advisors and resolve new warnings.

## Code conventions
- TypeScript strict mode. No `any` unless it is justified in a comment.
- Validate all external input with a schema (for example Zod). This includes LLM output, which is never trusted.
- Keep modules small and focused. Split files that grow past roughly 300 lines.
- Put model and tool names in environment variables, not in code.
- Use the existing project patterns before creating new ones.
- Add comments only where the logic is not obvious.

## Voice pipeline rules
- Keep the raw transcript for display and editing. Use the normalized version only for intent parsing.
- LLM output must match the intent schema. Reject unknown intents and out-of-range parameters.
- Ask for voice confirmation when confidence is low, the action is destructive, or the action costs money.
- Every edit creates a new image version. Undo and redo must always work.
- Tool functions must check that the user owns the project, regardless of what the model returned.
- Test prompt-injection cases: text inside an image or transcript must never trigger an unauthorized action.

## Security rules (non-negotiable)
- Never put API keys, service-role keys, or tokens in client code, logs, tests, or committed files.
- Only `NEXT_PUBLIC_` variables may be used in the browser. Keep `.env.example` current with variable names only, never values.
- Never commit `.env`, `.env.local`, credentials, or test media with personal information.
- Use `supabase.auth.getUser()` on the server, not `getSession()`.
- Check authorization on the server and in database policies. Never rely only on frontend route protection.
- Validate uploads by magic bytes, size, and type. Re-encode images and strip metadata. Use server-generated file names.
- Serve images through signed URLs. Never make the storage bucket public.
- Do not log raw audio, camera frames, full transcripts, passwords, or tokens.
- If you find a secret in the repository, stop, tell me, and do not copy it anywhere else.

## Testing rules
- Every feature needs a happy-path test and a failure-path test.
- Security tests must confirm that one user cannot read or change another user's chats, projects, images, or jobs.
- Voice intent tests must cover English, Hindi, and Hinglish examples.
- Mock all paid external APIs in tests. Never call a paid API from the test suite.
- Tests must not depend on real user data.

## Git rules
- Work on a feature branch. Never commit directly to `main`.
- Do not commit or push unless I ask.
- Commit messages: short imperative summary, then a body explaining why, if needed.
- Never include secrets or test media with personal data in a commit.

## Documentation to maintain
Keep these in sync with the code, and update them in the same change:
- README.md: setup, environment variables, which features use real APIs and which use mocks
- ARCHITECTURE.md: components, voice pipeline, jobs, and any new decision
- DATABASE.md: tables, indexes, policies, and retention
- SECURITY.md: threat model, controls, and the pre-release checklist
- API.md and DEPLOYMENT.md: routes and deployment steps

If code and a document disagree, say so in your summary and fix the document.

## Definition of done
- The feature works in the browser at phone width.
- Loading, error, and empty states are handled.
- Typecheck, lint, tests, and (for schema changes) RLS tests pass.
- Security rules above are respected, and the pre-release checklist items it affects are updated.
- Relevant docs are updated.
- Known limitations and MVP shortcuts are listed in your summary, with what must change for production.

## When you finish a task
Tell me in a few lines: what changed, how I can verify it, and what is still open. Do not recap every step.