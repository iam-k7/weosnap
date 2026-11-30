# WeoSnap Database

The database is Supabase Postgres. Schema changes live only in `database/migrations/`, written as versioned SQL files. Never change the schema by hand in the dashboard.

## Principles
- Every user-owned table has `user_id` and row-level security enabled.
- Composite foreign keys tie child rows to the owner, so a row cannot link to another user's data.
- Soft delete for chats and projects (`deleted_at`). Hard delete removes all of a user's data when they delete their account.
- Money and token counts are stored for auditing.
- Timestamps are `timestamptz`, stored in UTC.

## Entity overview

```
auth.users ─┬─< profiles (1:1)
            ├─< chats ─< messages
            ├─< projects ─< image_versions (parent_id self-reference)
            │     (projects also belong to a chat: chats ─< projects)
            ├─< jobs
            └─< usage_events
```

## Tables

### profiles
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | references auth.users(id) on delete cascade |
| display_name | text | |
| created_at | timestamptz | default now() |
| updated_at | timestamptz | trigger |

### chats
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | default gen_random_uuid() |
| user_id | uuid not null | references auth.users(id) on delete cascade |
| title | text | |
| deleted_at | timestamptz | soft delete |
| created_at, updated_at | timestamptz | |

Unique (id, user_id) so child tables can reference both.

### messages
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| chat_id | uuid not null | composite FK (chat_id, user_id) to chats |
| user_id | uuid not null | owner, copied from chat |
| role | text | check in ('user', 'assistant', 'system') |
| raw_transcript | text | exactly what STT returned |
| normalized_transcript | text | used for intent parsing |
| intent | jsonb | validated LLM output |
| status | text | check in ('pending', 'done', 'rejected', 'failed') |
| created_at | timestamptz | |

### projects
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid not null | |
| chat_id | uuid not null | composite FK (chat_id, user_id) to chats; the chat that lists this image (decided 2026-11-30) |
| name | text | |
| current_version_id | uuid | nullable, composite FK to image_versions |
| deleted_at | timestamptz | soft delete |
| created_at, updated_at | timestamptz | |

### image_versions
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| project_id | uuid not null | composite FK (project_id, user_id) to projects |
| user_id | uuid not null | |
| parent_id | uuid | self-reference, null for the original upload |
| operation | text | for example 'upload', 'remove_background', 'filter', 'extend' |
| params | jsonb | operation parameters (validated) |
| storage_path | text not null | path in the Storage bucket; a check requires `users/{user_id}/projects/{project_id}/versions/{id}.<ext>` |
| mime | text not null | 'image/webp', 'image/png' or 'image/jpeg' |
| width, height | int not null | |
| bytes | int not null | stored file size |
| created_at | timestamptz | rows are never updated after insert (there is no update policy) |

### jobs
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid not null | |
| project_id | uuid | nullable (for example, character design without a project) |
| type | text | check in ('image_generation', 'image_to_3d', 'remove_background', 'extend') |
| status | text | check in ('queued', 'running', 'succeeded', 'failed', 'canceled') |
| progress | int | check between 0 and 100 |
| input | jsonb | validated request |
| output_version_id | uuid | set on success |
| provider | text | for example 'fal', 'gemini', 'rembg' |
| provider_job_id | text | |
| error_code | text | machine-readable, no secrets |
| cost_estimate_usd | numeric(10,4) | |
| started_at, finished_at | timestamptz | |
| created_at, updated_at | timestamptz | |

### usage_events
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid not null | |
| kind | text | 'stt', 'llm', 'tts', 'image', '3d' |
| provider | text | |
| model | text | |
| tokens_in, tokens_out | int | nullable |
| cost_usd | numeric(10,4) | |
| created_at | timestamptz | |

Written only by the server with the service role. Users can read their own rows.

## Indexes

- `chats (user_id, updated_at desc) where deleted_at is null`
- `messages (chat_id, created_at)`, `messages (chat_id, user_id)`
- `projects (user_id, updated_at desc) where deleted_at is null`, `projects (chat_id, user_id)`, `projects (user_id)`,
  `projects (current_version_id, user_id)`
- `image_versions (project_id, user_id)`, `image_versions (user_id)`, `image_versions (parent_id)`
- `jobs (user_id, status)`, `jobs (project_id, user_id)`
- `jobs (created_at) where status = 'queued'` for the worker
- `usage_events (user_id, created_at)`

Every foreign key has a covering index, so cascading deletes don't scan whole tables.

## Migrations

The SQL lives in `database/migrations/`, applied in filename order. Never edit an applied file; add a new one.

| File | What it does |
|---|---|
| `20261129120000_phase1_core.sql` | profiles (auto-created on sign-up), chats, projects, image_versions, RLS, first storage bucket |
| `20261129121000_fk_indexes.sql` | covering indexes for every foreign key |
| `20261130090000_align_with_database_md.sql` | aligns with this document: soft delete, `projects.name`, `profiles.id`, `set_updated_at`, messages, jobs, usage_events, `project-images` bucket and policies |
| `20261130091000_drop_old_images_bucket.sql` | removes the old bucket's policies (the empty `images` bucket itself must be deleted in the dashboard) |

Policy rules used everywhere:
- Policies apply `to authenticated` and use `(select auth.uid())`, so the check runs once per query.
- profiles, chats, messages, projects: the owner can read and write their own rows.
- image_versions: the owner can select, insert and delete. There is no update policy, so versions are immutable.
- jobs, usage_events: the owner can only read. Writes come from the server with the service role.
- Storage `project-images` (private, 10 MB, PNG/JPEG/WebP/GLB): the owner can read, insert and delete under `users/{their id}/`.

## Row ownership rules

| Table | Who reads | Who writes |
|---|---|---|
| profiles, chats, messages, projects, image_versions | owner | owner (through the app) |
| jobs | owner | server only (service role) |
| usage_events | owner | server only (service role) |
| Storage project-images | owner | owner, through the server: `/api/upload` re-encodes the image, then stores it as the signed-in user |

## Retention and deletion

- Soft-deleted chats and projects are purged after 30 days by a scheduled job. Document the period in SECURITY.md.
- Deleting an account cascades through every table, then the Storage prefix is removed.
- Raw audio is never stored. Transcripts are stored only while the chat exists.
- `usage_events` is kept for 13 months for cost review, then aggregated.

## Testing the policies

`database/tests/rls_isolation.sql` covers the list below and rolls itself back. Run it in the SQL editor and expect `RLS OK`.
Add tests in `database/tests/` that run as two different users and confirm:
- user A cannot select, update, or delete user B's chats, messages, projects, or image versions
- user A cannot insert a message into user B's chat
- user A cannot read another user's Storage objects
- user A cannot insert `jobs` or `usage_events` rows directly
- a version cannot point to a project owned by someone else

Before release, run the Supabase security and performance advisors and resolve every warning about missing RLS or missing indexes.