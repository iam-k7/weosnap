-- Security test: user B can't read, change, or link to user A's data or images (DATABASE.md "Testing the policies").
-- Runs in one DO block that always ends by raising its report, so every change rolls back.
-- Run in the SQL editor (or via the Supabase MCP); expect "RLS OK" and no "FAIL" lines.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  chat_a uuid; proj_a uuid; ver_a uuid := gen_random_uuid();
  report text := '';
  n int;
begin
  insert into auth.users (id, email, aud, role) values
    (a, 'rls-a@test.invalid', 'authenticated', 'authenticated'),
    (b, 'rls-b@test.invalid', 'authenticated', 'authenticated');

  select count(*) into n from public.profiles where id in (a, b);
  report := report || format(E'%s profiles auto-created (%s)\n', case when n = 2 then 'ok  ' else 'FAIL' end, n);

  -- ---- act as A ----
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.chats (title) values ('A chat') returning id into chat_a;
  insert into public.messages (chat_id, role, raw_transcript) values (chat_a, 'user', 'remove the background');
  insert into public.projects (chat_id, name) values (chat_a, 'A photo') returning id into proj_a;
  insert into public.image_versions (id, project_id, operation, storage_path, mime, width, height, bytes)
    values (ver_a, proj_a, 'upload', format('users/%s/projects/%s/versions/%s.webp', a, proj_a, ver_a), 'image/webp', 10, 10, 100);
  update public.projects set current_version_id = ver_a where id = proj_a;
  insert into storage.objects (bucket_id, name, owner_id)
    values ('project-images', format('users/%s/projects/%s/versions/%s.webp', a, proj_a, ver_a), a::text);
  report := report || E'ok   A created chat, message, project, version, object\n';

  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('project-images', format('users/%s/x.webp', b), a::text);
    report := report || E'FAIL A wrote into B''s storage folder\n';
  exception when insufficient_privilege or check_violation then
    report := report || E'ok   A blocked from B''s storage folder\n';
  end;

  begin
    insert into public.image_versions (project_id, operation, storage_path, mime, width, height, bytes)
      values (proj_a, 'upload', format('users/%s/elsewhere.webp', b), 'image/webp', 1, 1, 1);
    report := report || E'FAIL version with foreign storage path accepted\n';
  exception when check_violation then
    report := report || E'ok   version path must match its owner and project\n';
  end;

  begin
    update public.image_versions set width = 999 where id = ver_a;
    get diagnostics n = row_count;
    report := report || format(E'%s versions are immutable (%s updated)\n', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  end;

  begin
    insert into public.jobs (user_id, type) values (a, 'extend');
    report := report || E'FAIL user inserted a job directly\n';
  exception when insufficient_privilege then
    report := report || E'ok   users can''t insert jobs (server only)\n';
  end;

  begin
    insert into public.usage_events (user_id, kind, provider, model) values (a, 'llm', 'x', 'y');
    report := report || E'FAIL user inserted a usage event directly\n';
  exception when insufficient_privilege then
    report := report || E'ok   users can''t insert usage_events (server only)\n';
  end;

  -- ---- act as B ----
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select (select count(*) from public.chats) + (select count(*) from public.messages)
       + (select count(*) from public.projects) + (select count(*) from public.image_versions)
       + (select count(*) from public.profiles where id = a)
       + (select count(*) from storage.objects where bucket_id = 'project-images')
    into n;
  report := report || format(E'%s B sees none of A''s rows or objects (%s visible)\n', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  update public.chats set title = 'hacked' where id = chat_a;
  get diagnostics n = row_count;
  report := report || format(E'%s B can''t rename A''s chat\n', case when n = 0 then 'ok  ' else 'FAIL' end);

  update public.chats set deleted_at = now() where id = chat_a;
  get diagnostics n = row_count;
  report := report || format(E'%s B can''t soft-delete A''s chat\n', case when n = 0 then 'ok  ' else 'FAIL' end);

  delete from public.projects where id = proj_a;
  get diagnostics n = row_count;
  report := report || format(E'%s B can''t delete A''s project\n', case when n = 0 then 'ok  ' else 'FAIL' end);

  begin
    insert into public.chats (user_id, title) values (a, 'forged');
    report := report || E'FAIL B created a chat owned by A\n';
  exception when insufficient_privilege then
    report := report || E'ok   B can''t create rows owned by A\n';
  end;

  begin
    insert into public.messages (chat_id, role, raw_transcript) values (chat_a, 'user', 'injected');
    report := report || E'FAIL B inserted a message into A''s chat\n';
  exception when foreign_key_violation then
    report := report || E'ok   B can''t insert a message into A''s chat\n';
  end;

  begin
    insert into public.projects (chat_id, name) values (chat_a, 'sneaky');
    report := report || E'FAIL B attached a project to A''s chat\n';
  exception when foreign_key_violation then
    report := report || E'ok   B can''t attach a project to A''s chat\n';
  end;

  begin
    insert into public.image_versions (project_id, operation, storage_path, mime, width, height, bytes)
      values (proj_a, 'upload', format('users/%s/projects/%s/versions/%s.webp', b, proj_a, gen_random_uuid()), 'image/webp', 1, 1, 1);
    report := report || E'FAIL B added a version to A''s project\n';
  exception when foreign_key_violation or check_violation then
    report := report || E'ok   a version can''t point to someone else''s project\n';
  end;

  -- ---- anonymous visitors see nothing ----
  execute 'reset role';
  execute 'set local role anon';
  select (select count(*) from public.chats) + (select count(*) from public.messages)
       + (select count(*) from public.projects) + (select count(*) from public.image_versions)
       + (select count(*) from public.profiles) + (select count(*) from public.jobs)
       + (select count(*) from public.usage_events)
       + (select count(*) from storage.objects where bucket_id = 'project-images')
    into n;
  report := report || format(E'%s anon sees nothing (%s visible)\n', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  execute 'reset role';
  raise exception '%', E'\n' || report || case when report like '%FAIL%' then 'RLS FAILED' else 'RLS OK' end
    using errcode = 'P0001';
end $$;
