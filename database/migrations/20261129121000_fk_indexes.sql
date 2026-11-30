-- Cover every foreign key so cascading deletes (chat, project, account) don't scan whole tables.
drop index public.projects_chat;
drop index public.image_versions_project;
create index projects_chat_user on public.projects (chat_id, user_id);
create index projects_user on public.projects (user_id);
create index projects_current_version on public.projects (current_version_id);
create index image_versions_project_user on public.image_versions (project_id, user_id);
create index image_versions_user on public.image_versions (user_id);
create index image_versions_parent on public.image_versions (parent_id);
