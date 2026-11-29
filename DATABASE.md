# WeoSnap Database

The database is Supabase Postgres. Schema changes live only in `supabase/migrations/`, written as versioned SQL files. Never change the schema by hand in the dashboard.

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
| storage_path | text not null | path in the Storage bucket |
| width, height | int | |
| created_at | timestamptz | rows are never updated after insert |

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
- `messages (chat_id, created_at)`
- `projects (user_id, updated_at desc) where deleted_at is null`
- `image_versions (project_id, created_at)`
- `image_versions (parent_id)`
- `jobs (user_id, status)`
- `jobs (status, created_at) where status = 'queued'` for the worker
- `usage_events (user_id, created_at)`

## Migration 001: core schema and RLS

```sql
-- Shared trigger for updated_at
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- chats
create table public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index chats_user_recent on public.chats (user_id, updated_at desc) where deleted_at is null;
create trigger chats_updated before update on public.chats
  for each row execute function public.set_updated_at();

-- messages
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('user', 'assistant', 'system')),
  raw_transcript text,
  normalized_transcript text,
  intent jsonb,
  status text not null default 'pending' check (status in ('pending', 'done', 'rejected', 'failed')),
  created_at timestamptz not null default now(),
  foreign key (chat_id, user_id) references public.chats(id, user_id) on delete cascade
);
create index messages_chat_order on public.messages (chat_id, created_at);

-- projects
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Untitled',
  current_version_id uuid,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index projects_user_recent on public.projects (user_id, updated_at desc) where deleted_at is null;
create trigger projects_updated before update on public.projects
  for each row execute function public.set_updated_at();

-- image_versions
create table public.image_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  parent_id uuid references public.image_versions(id) on delete set null,
  operation text not null,
  params jsonb not null default '{}'::jsonb,
  storage_path text not null,
  width int,
  height int,
  created_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade,
  unique (id, user_id)
);
create index image_versions_project on public.image_versions (project_id, created_at);
create index image_versions_parent on public.image_versions (parent_id);

-- Now that image_versions exists, link the project's current version
alter table public.projects
  add constraint projects_current_version_fk
  foreign key (current_version_id, user_id)
  references public.image_versions(id, user_id);

-- jobs
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid,
  type text not null check (type in ('image_generation', 'image_to_3d', 'remove_background', 'extend')),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'canceled')),
  progress int not null default 0 check (progress between 0 and 100),
  input jsonb not null default '{}'::jsonb,
  output_version_id uuid,
  provider text,
  provider_job_id text,
  error_code text,
  cost_estimate_usd numeric(10,4),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete set null (project_id)
);
create index jobs_user_status on public.jobs (user_id, status);
create index jobs_queue on public.jobs (created_at) where status = 'queued';
create trigger jobs_updated before update on public.jobs
  for each row execute function public.set_updated_at();

-- usage_events
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('stt', 'llm', 'tts', 'image', '3d')),
  provider text not null,
  model text not null,
  tokens_in int,
  tokens_out int,
  cost_usd numeric(10,4) not null default 0,
  created_at timestamptz not null default now()
);
create index usage_user_time on public.usage_events (user_id, created_at);

-- Row-level security
alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.messages enable row level security;
alter table public.projects enable row level security;
alter table public.image_versions enable row level security;
alter table public.jobs enable row level security;
alter table public.usage_events enable row level security;

create policy profiles_own on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

create policy chats_own on public.chats
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy messages_own on public.messages
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy projects_own on public.projects
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy image_versions_own on public.image_versions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Jobs and usage are written only by the server (service role bypasses RLS).
create policy jobs_read_own on public.jobs
  for select using (user_id = auth.uid());

create policy usage_read_own on public.usage_events
  for select using (user_id = auth.uid());
```

Note: the `jobs` foreign key above uses `on delete set null (project_id)`, which needs Postgres 15 or later. Supabase runs a recent version, but confirm it against your project.

## Migration 002: storage bucket and policies

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-images',
  'project-images',
  false,
  10485760,  -- 10 MB
  array['image/png', 'image/jpeg', 'image/webp', 'model/gltf-binary']
)
on conflict (id) do nothing;

-- Path: users/{user_id}/projects/{project_id}/versions/{version_id}.{ext}
create policy storage_read_own on storage.objects
  for select using (
    bucket_id = 'project-images'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy storage_write_own on storage.objects
  for insert with check (
    bucket_id = 'project-images'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy storage_delete_own on storage.objects
  for delete using (
    bucket_id = 'project-images'
    and (storage.foldername(name))[1] = 'users'
    and (storage.foldername(name))[2] = auth.uid()::text
  );
```

Server-side uploads still re-encode images and strip metadata before writing. The bucket limit and MIME list are a second line of defense, not the only one.

Deleting database rows does not delete Storage files. The `delete-user-data` job must remove the user's objects under `users/{user_id}/`.

## Row ownership rules

| Table | Who reads | Who writes |
|---|---|---|
| profiles, chats, messages, projects, image_versions | owner | owner (through the app) |
| jobs | owner | server only (service role) |
| usage_events | owner | server only (service role) |
| Storage project-images | owner | owner, through signed upload URLs issued by the server |

## Retention and deletion

- Soft-deleted chats and projects are purged after 30 days by a scheduled job. Document the period in SECURITY.md.
- Deleting an account cascades through every table, then the Storage prefix is removed.
- Raw audio is never stored. Transcripts are stored only while the chat exists.
- `usage_events` is kept for 13 months for cost review, then aggregated.

## Testing the policies

Add tests in `supabase/tests/` that run as two different users and confirm:
- user A cannot select, update, or delete user B's chats, messages, projects, or image versions
- user A cannot insert a message into user B's chat
- user A cannot read another user's Storage objects
- user A cannot insert `jobs` or `usage_events` rows directly
- a version cannot point to a project owned by someone else

Before release, run the Supabase security and performance advisors and resolve every warning about missing RLS or missing indexes.