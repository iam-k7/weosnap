# WeoSnap Architecture

WeoSnap is a voice-controlled photo editor and design assistant. Users speak to edit, generate, and design images. Every action is visible, reversible, and saved as a new image version.

Stack and constraints are defined in PROMPT.md. This document describes how the parts fit together.

## 1. System overview

```
┌──────────────────────── Browser (Next.js client) ────────────────────────┐
│  Wake word ─┐                                                             │
│  Mic ───────┴─► Audio stream ──► STT (Wispr / Deepgram) ◄── token ◄──┐     │
│                                                                     │     │
│  Canvas editor (Konva) ◄── version state ◄── Command result          │     │
│  Pose coach (MediaPipe, Web Worker, camera stays local)              │     │
│  3D viewer (react-three-fiber)                                       │     │
│  Chat / history sidebar                                              │     │
└──────────────┬───────────────────────────────────────────────────────┼─────┘
               │ HTTPS (session cookie)                                 │
┌──────────────▼──────────────── Next.js server (route handlers) ──────┼─────┐
│  /api/auth/*        session handling (Supabase Auth)                 │     │
│  /api/voice/token ──► short-lived STT token (keys stay server-side) ─┘     │
│  /api/voice/command ─► Voice pipeline (LangGraph agent)                    │
│  /api/images/*      upload, versions, signed download URLs                │
│  /api/jobs/*        create and poll background jobs                       │
│  Rate limiter, quota check, usage logging                                 │
└──────┬─────────────────────┬──────────────────────────┬──────────────────┘
       │                     │                          │
┌──────▼──────┐     ┌────────▼────────┐     ┌──────────▼──────────────────┐
│  Supabase   │     │ Gemini (LLM and │     │ External generators         │
│  Auth, Postgres, │ image edits)   │     │ fal.ai (Meshy / Hi3D 3D)    │
│  Storage    │     │ Deepgram TTS    │     │ rembg worker (self-hosted)  │
└─────────────┘     └─────────────────┘     └─────────────────────────────┘
```

## 2. Components and responsibilities

| Component | Location | Responsibility |
|---|---|---|
| Auth | `app/(auth)`, `lib/supabase/*` | Sign-in with Google, GitHub, and email. Session cookies. Route protection in middleware, plus server checks. |
| Chat and history | `app/(app)/chat`, `components/sidebar` | List, rename, soft-delete chats. Show transcripts under each image. |
| Voice input | `lib/voice/wake-word.ts`, `lib/voice/stt-client.ts` | Wake word detection in the browser. Stream audio to STT with a short-lived token. |
| Voice pipeline | `server/agent/*` | Normalize, route, parse, validate, confirm, execute, respond (see section 3). |
| Tools | `server/agent/tools/*` | One module per action. Each has an input schema, permission check, timeout, and user-safe error. |
| Canvas editor | `components/editor/*`, `lib/editor/*` | Live preview, layers, filters, text, crop, resize. Client-side operations need no server call. |
| Filters | `lib/filters/*` | WebGL shaders applied from parameters returned by the agent. |
| Pose coach | `lib/pose/*`, `workers/pose.worker.ts` | MediaPipe landmarks in a Web Worker. Produces tips locally. Frames never leave the device. |
| 3D | `components/viewer3d/*` | Depth parallax (2.5D) and GLB viewer. |
| Jobs | `server/jobs/*` | Create background jobs for AI generation and 3D. Track status and progress. |
| Storage | `server/storage/*` | Validate uploads, re-encode images, write version files, issue signed URLs. |
| Usage and quotas | `server/usage/*` | Record model calls and cost. Enforce per-user limits. |

## 3. Voice pipeline

Every spoken request passes through these stages. Each stage is logged with latency and model name. Raw audio is never logged.

```
audio ─► 1. STT ─► 2. Normalize ─► 3. Context ─► 4. Route ─► 5. Parse ─► 6. Validate ─► 7. Confirm ─► 8. Execute ─► 9. Speak
```

1. **STT**: stream to Wispr Flow (preferred) or Deepgram Nova-3. Partial transcripts show while speaking.
2. **Normalize**: remove filler words, fix Hinglish and Indic code-switching, expand shorthand. Store the raw and normalized text.
3. **Context**: attach the selected project, current version, last action, and last five turns. This resolves "make it bigger" or "undo that".
4. **Route**: rules handle fixed commands such as undo, redo, capture, and save. Anything else goes to the LLM.
5. **Parse**: Gemini Flash returns JSON only: `{ intent, params, confidence, needs_confirmation }`.
6. **Validate**: a strict schema accepts only known intents and in-range parameters. Anything else is rejected.
7. **Confirm**: low confidence, destructive actions, and paid actions ask for a spoken yes or no first.
8. **Execute**: run the tool. Client-side tools run in the browser. Server tools create a job.
9. **Speak**: Deepgram Aura-2 gives a reply of one or two sentences. The user can interrupt.

The LangGraph graph has one agent node and a fixed set of tool nodes. There are no autonomous loops. Each tool call has a timeout and a retry limit, and only idempotent operations are retried.

## 4. Edit and version model

- Every change creates an `image_versions` row that points to its parent. Undo moves the project's pointer to the parent. Redo moves it to a child.
- Fast operations (crop, resize, text, filters) run on the client and save a new version only when the user accepts the edit.
- Heavy operations (background removal, extend, generation, 3D) run as jobs. The result becomes a new version when the job succeeds.
- Image files are never overwritten. A version is immutable once written.

## 5. Background jobs

```
client ─► POST /api/jobs (validated, quota checked) ─► jobs row (queued)
worker ─► claims job ─► calls provider (fal.ai, Gemini, rembg) ─► writes output to Storage
       ─► updates jobs row (progress, status) ─► client polls GET /api/jobs/:id
```

- MVP: a Postgres table is the queue, and the client polls every two seconds. Use Supabase Realtime for progress if polling becomes costly.
- Production: move to a durable queue (for example Inngest, Trigger.dev, or BullMQ with Redis) once volume grows. Keep the same `jobs` table as the source of truth.
- Jobs have a maximum run time. Stale jobs are marked failed by a sweeper.
- A user cannot start a new 3D job while another is running, unless their quota allows it.

## 6. Security boundaries

- The browser holds only public keys and short-lived tokens.
- Route handlers verify the Supabase session before any work.
- The database enforces row-level security. A bug in the app cannot expose another user's data.
- The LLM never touches the database or storage directly. It returns data that the server validates before any tool runs.
- Full details are in SECURITY.md.

## 7. Failure modes

| Failure | Behavior |
|---|---|
| STT unavailable | Fall back to Deepgram. If both fail, show text input. |
| LLM unavailable or low confidence | Ask the user to repeat or type the command. |
| Image model error | Keep the current version. Show a plain-language message and offer retry. |
| 3D or generation provider timeout | Mark job failed. Do not auto-retry paid calls. Refund quota. |
| Quota exceeded | Stop before calling the provider. Explain the limit and when it resets. |
| Camera or mic blocked | Show a friendly message with steps to allow access. Keep the app usable with text. |
| Network loss mid-edit | Keep the unsaved version in local state. Save when the connection returns. |

## 8. Folder structure

```
app/                  Next.js routes (auth, app, api)
components/           UI components (editor, sidebar, viewer3d, voice)
lib/                  Shared client code (supabase, voice, filters, pose)
workers/              Web Workers (pose)
server/
  agent/              LangGraph graph, tools, schemas
  jobs/               Job creation, worker, sweeper
  storage/            Upload validation, version files, signed URLs
  usage/              Quotas and cost logging
supabase/
  migrations/         Versioned SQL migrations (only source of schema changes)
  tests/              RLS and policy tests
tests/                Unit, integration, e2e
docs/ or root         ARCHITECTURE.md, DATABASE.md, SECURITY.md, API.md, DEPLOYMENT.md
```

## 9. MVP shortcuts and what changes for production

| MVP shortcut | Production change |
|---|---|
| Postgres table as job queue with polling | Durable queue with retries and dead-letter handling |
| Single Supabase project for all environments | Separate staging and production projects |
| Keyword-based routing plus one LLM call | Evaluation set with accuracy targets per language |
| Local rembg in a single worker | Autoscaled worker pool, or a hosted API with cost caps |
| Manual monitoring | Tracing (for example OpenTelemetry), error tracking, cost alerts |
| Free-tier Gemini for development | Paid tier for real users, since the free tier uses data for training |

## 10. Decisions

- **LangGraph over CrewAI**: the flow is fixed and needs explicit state and checkpoints. Multi-agent is not needed yet.
- **Client-side edits where possible**: faster response and less server cost.
- **Versioned, immutable images**: makes undo, redo, and audit simple.
- **Server-side keys and tokens**: the browser never sees a provider key.
- **MediaPipe in the browser**: privacy and cost. Camera frames stay on the device.