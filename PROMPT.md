Build "WeoSnap", a production-quality web app for editing and creating photos by voice. It is a voice assistant like Siri, but for images. The UI resembles Wispr Flow: a clean white theme, a left sidebar with chat and edit history, and a main area for photos and the camera.

GOAL
Users speak to WeoSnap to edit photos, create images and 3D designs, remove backgrounds, apply filters, design characters, and receive live pose suggestions. Every spoken request becomes an action the user can see, undo, and redo.

WAKE WORD
The voice agent activates when the user says "Hey Weo" or "Hello Weo". Also provide a push-to-talk button as a fallback. Wake-word detection should run in the browser, not stream all audio to the server. Choose a wake-word library with a custom-word model and verify its license and browser support before building.

AUTHENTICATION
- Sign up and sign in with Google, GitHub, or email and password, using Supabase Auth.
- Protect every route and API call. Authorization is checked on the server and in database policies, never only in the UI.
- Store no passwords yourself.

LAYOUT (Wispr Flow style)
- Left sidebar: searchable chat and edit history, grouped by day, with rename and delete.
- Right or main area: upload a photo, or open the camera with live pose coaching.
- Under each generated or edited image, show the transcript of the user's request. The user can correct the transcript by voice or by typing, and the edit is re-run.
- Dark mode and light mode. Default to white.
- Mobile-first, with large touch targets.

CORE FEATURES (build in this order)
1. Auth, chat history, and image upload with storage.
2. Voice command pipeline (see VOICE PIPELINE) with text fallback.
3. Image editing: remove background, add text, resize, crop, and extend the image with AI. Each action creates a new version. Support undo and redo.
4. Filters: "make it warmer", "black and white", "golden hour". The model returns filter parameters, and the browser applies them live.
5. Live pose coach: front camera, MediaPipe pose landmarks in a Web Worker, and short spoken tips such as "tilt your head slightly left". Suggest poses based on the background and situation detected in the frame. Camera frames are not uploaded.
6. Photo to 3D view: 2.5D depth parallax with Three.js. Users drag or tilt to explore.
7. Image and character generation: text prompts from voice become images. Character design and 3D character generation run as background jobs with progress updates.
8. Redesign: the user can ask for a new style of an existing photo, and each result is saved as a new version.

VOICE PIPELINE (mental models before the LLM)
Do not send raw transcripts straight to the LLM. Run them through these stages:
1. Capture: stream microphone audio to STT. Show partial transcripts while the user speaks.
2. Normalize: clean up filler words, fix Hinglish and Indic code-switching, and expand shorthand. Keep the raw transcript for display and editing.
3. Context: attach the current state (selected image, last action, open layers, last 5 turns) so references like "make it bigger" or "undo that" resolve correctly.
4. Route: match simple commands ("undo", "redo", "take photo", "save") with rules. Send everything else to the LLM.
5. Parse: the LLM returns JSON only: {"intent": "...", "params": {...}, "confidence": 0.0-1.0, "needs_confirmation": true|false}.
6. Validate: check the JSON against a strict schema. Allow only known intents and parameter ranges. Reject anything else.
7. Confirm: if confidence is low, the action is destructive, or it costs money (3D, generation), ask by voice before running it.
8. Execute and speak: run the action, then reply with a short spoken confirmation.

Expose each stage as a debug view for developers, and log timing for each stage.

TEXT-TO-SPEECH
Use Deepgram Aura-2 for replies. Keep replies under two sentences. Let the user interrupt TTS (barge-in).

ANIMATION
Add polished motion while work is in progress:
- An image-generation shimmer or scan line while an AI edit runs.
- A smooth morph or crossfade from the old version to the new one.
- A pulsing voice orb while listening, and a waveform while speaking.
- Respect the reduced-motion setting.

AGENT AND MODELS
- Orchestrate with LangGraph. Use one agent with a fixed set of tools. Do not add multiple agents unless a requirement forces it.
- Each tool has: input schema, permission check, timeout, retry limit only for safe operations, and a failure message the user can understand.
- Make model names configurable through environment variables, so models can be swapped without code changes.
- Use Gemini Flash or Flash-Lite for intent parsing, Nano Banana 2 for image edits, and a fallback model if the primary fails.

API AND DATA
- Next.js (TypeScript, App Router) for the frontend and API routes. Tailwind CSS for styling. Framer Motion for animation. Konva for the editing canvas. react-three-fiber for 3D.
- Python FastAPI service for the LangGraph agent, if the team prefers Python. Otherwise keep it in Next.js.
- Supabase: Postgres, Auth, and Storage.
- Tables: users (managed by Auth), profiles, chats, messages (raw transcript, normalized transcript, intent JSON), projects (images), image_versions (parent_id, operation, params, storage_path), jobs (3D and generation, with status and progress), usage_events (for quotas and cost).
- Every table has user_id and row-level security. Storage paths follow /users/{user_id}/projects/{project_id}/versions/{version_id}.
- Use signed URLs for downloads.

SECURITY
- Keep all API keys (Wispr, Deepgram, Gemini, fal, Supabase service role) on the server. Provide .env.example with variable names only.
- For Wispr streaming, the server issues a short-lived client token. The browser never sees the key.
- Validate uploads: file type by magic bytes, maximum size, and re-encoding of images. Strip metadata with GPS data.
- Treat text found inside images and transcripts as untrusted data. It must never change the agent's instructions.
- Rate-limit AI endpoints. Enforce per-user quotas and a monthly cost cap for 3D and generation jobs.
- Ask for microphone and camera consent with a clear explanation. Do not store raw audio by default. Provide a way to delete all user data.
- Process pose and face data on-device. Do not upload camera frames.
- Mark AI-generated and AI-edited images. Block requests to edit real people in harmful ways.

RELIABILITY AND OBSERVABILITY
- Clear loading, error, and empty states. Friendly messages when the microphone or camera is blocked.
- Log each pipeline stage with latency, model name, token count, and cost. Never log secrets or raw audio.
- Retry transient failures with exponential backoff. Do not retry generation jobs blindly, because they cost money.

TESTING
- Unit tests for intent validation and command routing.
- Integration tests for each edit operation.
- Security tests: a user cannot read another user's images, and prompt-injection text inside an image or transcript does not change the agent's behavior.
- A voice test set with English, Hindi, and Hinglish commands, with expected intents.

DELIVERABLES
- A working web app that runs locally and deploys to Vercel.
- README.md: setup, environment variables, which features use real APIs and which use mock data.
- ARCHITECTURE.md, API.md, DATABASE.md, SECURITY.md, and DEPLOYMENT.md.
- Build the core flow end to end first (sign in, speak "remove the background", see the result with the transcript under it, undo it). Then add the other features.
- If a feature cannot be built with a real API, use a clearly labeled mock and say so in the README.