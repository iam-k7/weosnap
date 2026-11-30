-- Align the live schema with DATABASE.md (decided 2026-11-30).
-- Kept on purpose beyond the doc: projects.chat_id (a chat lists its images), immutable image_versions
-- (no update policy), image_versions mime/bytes/path checks, and (select auth.uid()) in policies.

-- ---------- shared updated_at trigger (doc name) ----------
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger chats_touch on public.chats;
drop function public.touch_updated_at();
create trigger chats_updated before update on public.chats
  for each row execute function public.set_updated_at();

-- ---------- profiles: id PK, updated_at, no avatar_url ----------
alter table public.profiles rename column user_id to id;
alter table public.profiles drop column avatar_url;
alter table public.profiles add column updated_at timestamptz not null default now();
create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 80)
  );
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop policy "own profile read" on public.profiles;
drop policy "own profile update" on public.profiles;
create policy profiles_own on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------- chats: soft delete ----------
alter table public.chats add column deleted_at timestamptz;
drop index public.chats_user_updated;
create index chats_user_recent on public.chats (user_id, updated_at desc) where deleted_at is null;

-- ---------- projects: name, soft delete, updated_at ----------
alter table public.projects rename column title to name;
alter table public.projects add column deleted_at timestamptz;
alter table public.projects add column updated_at timestamptz not null default now();
create trigger projects_updated before update on public.projects
  for each row execute function public.set_updated_at();
create index projects_user_recent on public.projects (user_id, updated_at desc) where deleted_at is null;

-- The current version must belong to the same user.
alter table public.image_versions add constraint image_versions_id_user_key unique (id, user_id);
alter table public.projects drop constraint projects_current_version_fk;
drop index public.projects_current_version;
alter table public.projects add constraint projects_current_version_fk
  foreign key (current_version_id, user_id) references public.image_versions (id, user_id);
create index projects_current_version on public.projects (current_version_id, user_id);

-- ---------- messages ----------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null,
  user_id uuid not null default auth.uid(),
  role text not null check (role in ('user', 'assistant', 'system')),
  raw_transcript text,
  normalized_transcript text,
  intent jsonb,
  status text not null default 'pending' check (status in ('pending', 'done', 'rejected', 'failed')),
  created_at timestamptz not null default now(),
  foreign key (chat_id, user_id) references public.chats (id, user_id) on delete cascade
);
create index messages_chat_order on public.messages (chat_id, created_at);
create index messages_chat_user on public.messages (chat_id, user_id);
alter table public.messages enable row level security;
create policy messages_own on public.messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------- jobs (written only by the server with the service role) ----------
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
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
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete set null (project_id)
);
create index jobs_user_status on public.jobs (user_id, status);
create index jobs_queue on public.jobs (created_at) where status = 'queued';
create index jobs_project_user on public.jobs (project_id, user_id);
create trigger jobs_updated before update on public.jobs
  for each row execute function public.set_updated_at();
alter table public.jobs enable row level security;
create policy jobs_read_own on public.jobs for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------- usage_events (written only by the server with the service role) ----------
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('stt', 'llm', 'tts', 'image', '3d')),
  provider text not null,
  model text not null,
  tokens_in int,
  tokens_out int,
  cost_usd numeric(10,4) not null default 0,
  created_at timestamptz not null default now()
);
create index usage_user_time on public.usage_events (user_id, created_at);
alter table public.usage_events enable row level security;
create policy usage_read_own on public.usage_events for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------- storage: project-images bucket (doc name) ----------
-- Files are copied from the old 'images' bucket through the Storage API; the old bucket is removed afterwards.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-images', 'project-images', false, 10485760,
        array['image/png', 'image/jpeg', 'image/webp', 'model/gltf-binary'])
on conflict (id) do nothing;

create policy storage_read_own on storage.objects for select to authenticated
  using (bucket_id = 'project-images' and (storage.foldername(name))[1] = 'users'
         and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy storage_write_own on storage.objects for insert to authenticated
  with check (bucket_id = 'project-images' and (storage.foldername(name))[1] = 'users'
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy storage_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'project-images' and (storage.foldername(name))[1] = 'users'
         and (storage.foldername(name))[2] = (select auth.uid())::text);
