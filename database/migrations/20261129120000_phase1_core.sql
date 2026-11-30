-- Phase 1: profiles, chats, projects (images), image_versions + private storage.
-- Every table has user_id and RLS. Child rows reference (id, user_id) of their parent,
-- so a row can never point at another user's chat or project.

-- ---------- profiles ----------
create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  avatar_url text,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 80),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- chats ----------
create table public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null default 'New chat' check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index chats_user_updated on public.chats (user_id, updated_at desc);

-- ---------- projects (one image and its version history) ----------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  chat_id uuid not null,
  title text not null default 'Untitled' check (char_length(title) between 1 and 120),
  current_version_id uuid,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (chat_id, user_id) references public.chats (id, user_id) on delete cascade
);
create index projects_chat on public.projects (chat_id, created_at);

-- ---------- image_versions (immutable; each edit adds a row) ----------
create table public.image_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid not null,
  parent_id uuid references public.image_versions on delete set null,
  operation text not null check (operation in ('upload')),
  params jsonb not null default '{}',
  storage_path text not null unique,
  mime text not null check (mime in ('image/webp', 'image/png', 'image/jpeg')),
  width int not null check (width > 0),
  height int not null check (height > 0),
  bytes int not null check (bytes > 0),
  created_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  -- Storage layout: users/{user_id}/projects/{project_id}/versions/{version_id}.<ext>
  check (storage_path like 'users/' || user_id || '/projects/' || project_id || '/versions/' || id || '.%')
);
create index image_versions_project on public.image_versions (project_id, created_at);

alter table public.projects
  add constraint projects_current_version_fk
  foreign key (current_version_id) references public.image_versions on delete set null;

-- ---------- updated_at ----------
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create trigger chats_touch before update on public.chats
  for each row execute function public.touch_updated_at();

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.projects enable row level security;
alter table public.image_versions enable row level security;

create policy "own profile read" on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own chats" on public.chats for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own projects" on public.projects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Versions are immutable: no update policy.
create policy "own versions read" on public.image_versions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own versions insert" on public.image_versions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own versions delete" on public.image_versions for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------- storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', false, 5242880, array['image/webp', 'image/png', 'image/jpeg']);

-- Users may only touch objects under users/{their id}/...
create policy "own images read" on storage.objects for select to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = 'users'
         and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "own images insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = 'users'
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "own images delete" on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = 'users'
         and (storage.foldername(name))[2] = (select auth.uid())::text);
