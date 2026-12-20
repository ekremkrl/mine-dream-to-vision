-- MINE — 003: block storage writes from deleted or deleting accounts.
--
-- Why: a Supabase JWT stays valid until it expires, even after the auth user is deleted. Without this,
-- another tab or device holding an old token could still upload into user-media/{uid}/ after account
-- deletion and leave orphan files. The delete-account Edge Function also marks the account with
-- app_metadata.deletion_pending = true before it starts removing data, so writes are refused during
-- the deletion window too (including after a profile row is re-created from another session).
--
-- Scope: INSERT and UPDATE (upsert uses both). SELECT and DELETE are unchanged so a user can always
-- read and remove their own files. Normal users (existing auth row, no pending deletion) are unaffected.
-- Rollback: re-run the two policies from 001_v4_cloud_accounts.sql and drop the function.

create or replace function public.mine_storage_write_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and u.deleted_at is null
      and coalesce(u.raw_app_meta_data ->> 'deletion_pending', 'false') <> 'true'
  );
$$;

revoke all on function public.mine_storage_write_allowed() from public;
grant execute on function public.mine_storage_write_allowed() to authenticated;

drop policy if exists "user_media_insert_own" on storage.objects;
create policy "user_media_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'user-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.mine_storage_write_allowed()
  );

drop policy if exists "user_media_update_own" on storage.objects;
create policy "user_media_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'user-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.mine_storage_write_allowed()
  )
  with check (
    bucket_id = 'user-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.mine_storage_write_allowed()
  );
