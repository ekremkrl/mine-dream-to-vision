-- ============================================================================
-- MINE — Dream to Vision · Migration 002: Atomic Cloud Workspace CAS & V2 Schema Guard
-- Target: Supabase Postgres (DO NOT APPLY AUTOMATICALLY — requires explicit founder approval)
-- ============================================================================
-- Prevents:
--   1. Silent last-write-wins overwrites when two devices push against the same revision
--   2. Older clients (schema_version < current) stripping Monthly Plan V2 fields
-- ============================================================================

-- 1. Track highest workspace schema version persisted for each user
alter table public.user_workspaces
  add column if not exists schema_version integer not null default 1;

-- 2. Trigger guard blocking direct legacy upserts from downgrading schema_version
--    or bypassing atomic revision advancement once a user has upgraded to schema_version >= 2.
create or replace function public.guard_user_workspace_schema_and_revision()
returns trigger
language plpgsql
as $$
begin
  if TG_OP = 'UPDATE' then
    -- Block older clients from downgrading schema_version (e.g. V1 client overwriting V2 data)
    if coalesce(NEW.schema_version, 1) < coalesce(OLD.schema_version, 1) then
      raise exception 'CLIENT_SCHEMA_OUTDATED: cannot downgrade workspace schema_version from % to %',
        OLD.schema_version, NEW.schema_version
        using errcode = 'P0001';
    end if;

    -- Require strictly monotonic revision increments on updates
    if NEW.revision <= OLD.revision then
      raise exception 'REVISION_CONFLICT: incoming revision % must exceed stored revision %',
        NEW.revision, OLD.revision
        using errcode = 'P0002';
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_guard_user_workspace_schema_and_revision on public.user_workspaces;
create trigger trg_guard_user_workspace_schema_and_revision
  before update on public.user_workspaces
  for each row
  execute function public.guard_user_workspace_schema_and_revision();

-- 3. Atomic Compare-And-Swap RPC for conflict-safe workspace sync
create or replace function public.upsert_user_workspace_cas(
  p_workspace_json jsonb,
  p_expected_revision integer,
  p_client_schema_version integer default 2
)
returns table (
  status text,
  revision integer,
  schema_version integer,
  updated_at timestamptz,
  workspace_json jsonb
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.user_workspaces%rowtype;
  v_now timestamptz := now();
  v_safe_schema integer := greatest(1, coalesce(p_client_schema_version, 1));
begin
  if v_uid is null then
    return query select 'UNAUTHENTICATED'::text, 0, 1, v_now, null::jsonb;
    return;
  end if;

  -- Lock existing row for this user atomically
  select *
    into v_existing
    from public.user_workspaces uw
   where uw.user_id = v_uid
   for update;

  if not found then
    -- First-ever cloud write for this user (must expect revision 0)
    if coalesce(p_expected_revision, 0) > 0 then
      return query select 'REVISION_CONFLICT'::text, 0, 1, v_now, null::jsonb;
      return;
    end if;

    insert into public.user_workspaces (user_id, workspace_json, revision, schema_version, updated_at)
    values (v_uid, p_workspace_json, 1, v_safe_schema, v_now);

    return query select 'OK'::text, 1, v_safe_schema, v_now, null::jsonb;
    return;
  end if;

  -- Reject stale older clients so they can never strip newer V2 fields
  if v_existing.schema_version > v_safe_schema then
    return query
      select 'SCHEMA_TOO_OLD'::text,
             v_existing.revision,
             v_existing.schema_version,
             v_existing.updated_at,
             v_existing.workspace_json;
    return;
  end if;

  -- Atomic CAS check: reject if another device already advanced the revision
  if v_existing.revision <> coalesce(p_expected_revision, -1) then
    return query
      select 'REVISION_CONFLICT'::text,
             v_existing.revision,
             v_existing.schema_version,
             v_existing.updated_at,
             v_existing.workspace_json;
    return;
  end if;

  update public.user_workspaces uw
     set workspace_json = p_workspace_json,
         revision = v_existing.revision + 1,
         schema_version = greatest(v_existing.schema_version, v_safe_schema),
         updated_at = v_now
   where uw.user_id = v_uid;

  return query
    select 'OK'::text,
           v_existing.revision + 1,
           greatest(v_existing.schema_version, v_safe_schema),
           v_now,
           null::jsonb;
end;
$$;

grant execute on function public.upsert_user_workspace_cas(jsonb, integer, integer) to authenticated;
