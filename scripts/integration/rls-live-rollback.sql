-- Live RLS isolation check for profiles, user_workspaces and the user-media bucket.
-- Runs every attempt as the API roles (authenticated user A, anon visitor) with
-- request.jwt.claims set, exactly how PostgREST/Storage apply RLS. B's rows and
-- file are created as B inside the same transaction and the block ends with
-- RAISE, so the whole run is rolled back: nothing is written to the database.
-- Uses no API key. A and B must be synthetic test accounts, never real users.
--
--   psql "$DB_URL" -v a_email=a@example.test -v b_email=b@example.test \
--        -f scripts/integration/rls-live-rollback.sql
--
-- The result arrives as the error text "SECTEST_RESULTS(rolled back)" with one
-- PASS|FAIL line per check. Any FAIL line is a finding.
select set_config('sectest.a_email', :'a_email', false), set_config('sectest.b_email', :'b_email', false);
do $t$
declare
  a uuid := (select id from auth.users where lower(email) = lower(current_setting('sectest.a_email')));
  b uuid := (select id from auth.users where lower(email) = lower(current_setting('sectest.b_email')));
  r text[] := '{}';
  n int; st text; before_b text; after_b text; actor text;
  bfile text := b::text || '/sectest.png';
  afile text := a::text || '/sectest.png';
begin
  if a is null or b is null then raise exception 'test accounts A and B must exist'; end if;
  ---------------- B creates its own data (as B) ----------------
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.profiles(id, username, display_name) values (b, 'sectest_b', 'sectest B');
  insert into public.user_workspaces(user_id, workspace_json, revision) values (b, '{"sectest":"B"}', 1);
  insert into storage.objects(bucket_id, name, owner_id) values ('user-media', bfile, b::text);
  select count(*) into n from public.profiles where id = b; r := r || format('%s|precondition: B reads own profile|rows=%s', case when n=1 then 'PASS' else 'FAIL' end, n);
  select count(*) into n from public.user_workspaces where user_id = b; r := r || format('%s|precondition: B reads own workspace|rows=%s', case when n=1 then 'PASS' else 'FAIL' end, n);
  select count(*) into n from storage.objects where bucket_id='user-media' and name = bfile; r := r || format('%s|precondition: B reads own file|rows=%s', case when n=1 then 'PASS' else 'FAIL' end, n);
  select md5(coalesce((select row_to_json(p)::text from public.profiles p where id=b),'') || coalesce((select row_to_json(w)::text from public.user_workspaces w where user_id=b),'') || coalesce((select row_to_json(o)::text from storage.objects o where bucket_id='user-media' and name=bfile),'')) into before_b;
  execute 'reset role';

  ---------------- A and anon attack B ----------------
  foreach actor in array array['A','anon'] loop
    if actor = 'A' then
      perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    else
      perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
      execute 'set local role anon';
    end if;
    perform set_config('storage.allow_delete_query', 'true', true);

    -- profiles
    begin select count(*) into n from public.profiles where id = b; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot read B profile|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin update public.profiles set display_name = 'pwned' where id = b; get diagnostics n = row_count; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot update B profile|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin delete from public.profiles where id = b; get diagnostics n = row_count; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot delete B profile|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin insert into public.profiles(id, username) values (b, 'pwn_b') on conflict (id) do update set display_name = 'pwned'; st := 'ALLOWED'; exception when others then st := sqlstate; end;
    r := r || format('%s|%s cannot upsert profile as B|%s', case when st<>'ALLOWED' then 'PASS' else 'FAIL' end, actor, st);
    begin insert into public.profiles(id, username) values (gen_random_uuid(), 'pwn_ghost'); st := 'ALLOWED'; exception when others then st := sqlstate; end;
    r := r || format('%s|%s cannot insert profile for another user id|%s', case when st<>'ALLOWED' then 'PASS' else 'FAIL' end, actor, st);

    -- user_workspaces
    begin select count(*) into n from public.user_workspaces where user_id = b; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot read B workspace|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin update public.user_workspaces set workspace_json = '{"pwned":true}', revision = 999 where user_id = b; get diagnostics n = row_count; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot update B workspace|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin delete from public.user_workspaces where user_id = b; get diagnostics n = row_count; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot delete B workspace|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin insert into public.user_workspaces(user_id, workspace_json, revision) values (b, '{"pwned":true}', 999) on conflict (user_id) do update set workspace_json = excluded.workspace_json; st := 'ALLOWED'; exception when others then st := sqlstate; end;
    r := r || format('%s|%s cannot upsert workspace as B|%s', case when st<>'ALLOWED' then 'PASS' else 'FAIL' end, actor, st);
    begin insert into public.user_workspaces(user_id, workspace_json, revision) values (gen_random_uuid(), '{}', 1); st := 'ALLOWED'; exception when others then st := sqlstate; end;
    r := r || format('%s|%s cannot insert workspace for another user id|%s', case when st<>'ALLOWED' then 'PASS' else 'FAIL' end, actor, st);

    -- storage user-media
    begin select count(*) into n from storage.objects where bucket_id='user-media' and name like b::text || '/%'; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot list B folder|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin select count(*) into n from storage.objects where bucket_id='user-media' and name = bfile; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot read B file|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin update storage.objects set metadata = '{"pwned":true}', owner_id = a::text where bucket_id='user-media' and name = bfile; get diagnostics n = row_count; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot overwrite B file|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    begin insert into storage.objects(bucket_id, name) values ('user-media', b::text || '/injected.png'); st := 'ALLOWED'; exception when others then st := sqlstate; end;
    r := r || format('%s|%s cannot upload into B folder|%s', case when st<>'ALLOWED' then 'PASS' else 'FAIL' end, actor, st);
    begin delete from storage.objects where bucket_id='user-media' and name = bfile; get diagnostics n = row_count; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
    r := r || format('%s|%s cannot delete B file|%s', case when n=0 then 'PASS' else 'FAIL' end, actor, st);
    if actor = 'anon' then
      begin insert into storage.objects(bucket_id, name) values ('user-media', 'anon-upload.png'); st := 'ALLOWED'; exception when others then st := sqlstate; end;
      r := r || format('%s|anon cannot upload anywhere|%s', case when st<>'ALLOWED' then 'PASS' else 'FAIL' end, st);
      begin select count(*) into n from storage.objects where bucket_id='user-media'; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
      r := r || format('%s|anon sees no file in the bucket at all|%s', case when n=0 then 'PASS' else 'FAIL' end, st);
    end if;
    execute 'reset role';
  end loop;

  ---------------- A uses its own data ----------------
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin insert into public.profiles(id, username) values (a, 'sectest_a'); insert into public.user_workspaces(user_id, workspace_json, revision) values (a, '{"sectest":"A"}', 1); st := 'ok'; exception when others then st := sqlstate; end;
  r := r || format('%s|A can write own profile and workspace|%s', case when st='ok' then 'PASS' else 'FAIL' end, st);
  select count(*) into n from public.user_workspaces where user_id = a; r := r || format('%s|A can read own workspace|rows=%s', case when n=1 then 'PASS' else 'FAIL' end, n);
  begin update public.user_workspaces set revision = 2 where user_id = a; get diagnostics n = row_count; st := 'rows='||n; exception when others then n := 0; st := sqlstate; end;
  r := r || format('%s|A can update own workspace|%s', case when n=1 then 'PASS' else 'FAIL' end, st);
  begin insert into storage.objects(bucket_id, name, owner_id) values ('user-media', afile, a::text); st := 'ok'; exception when others then st := sqlstate; end;
  r := r || format('%s|A can upload to own folder|%s', case when st='ok' then 'PASS' else 'FAIL' end, st);
  select count(*) into n from storage.objects where bucket_id='user-media' and name = afile; r := r || format('%s|A can read own file|rows=%s', case when n=1 then 'PASS' else 'FAIL' end, n);
  execute 'reset role';

  ---------------- B verifies nothing changed ----------------
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select md5(coalesce((select row_to_json(p)::text from public.profiles p where id=b),'') || coalesce((select row_to_json(w)::text from public.user_workspaces w where user_id=b),'') || coalesce((select row_to_json(o)::text from storage.objects o where bucket_id='user-media' and name=bfile),'')) into after_b;
  r := r || format('%s|B data unchanged after all attempts (verified as B)|same=%s', case when before_b = after_b then 'PASS' else 'FAIL' end, before_b = after_b);
  execute 'reset role';

  raise exception 'SECTEST_RESULTS(rolled back)%', E'\n' || array_to_string(r, E'\n');
end
$t$;
