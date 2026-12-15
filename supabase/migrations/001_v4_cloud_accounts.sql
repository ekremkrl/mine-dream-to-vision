-- ============================================================================
-- MINE — Dream to Vision · v4.0 Optional Cloud Accounts & Cross-Device Sync
-- Target Region: Supabase EU Central (Frankfurt) — GDPR & KVKK Compliant
-- ============================================================================
-- Run this script ONCE in Supabase Dashboard -> SQL Editor -> New Query.
-- All tables and the private storage bucket enforce strict Row Level Security
-- so each authenticated user can ONLY read/write their own rows and files.
-- ============================================================================

-- 1. User Profiles (unique @username + display name, linked 1:1 to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,24}$'),
  constraint profiles_display_name_len check (display_name is null or char_length(display_name) <= 48)
);

create index if not exists idx_profiles_username_lower on public.profiles (lower(username));

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles
  for delete
  using (auth.uid() = id);

-- Safe username availability check (returns boolean ONLY — never leaks emails or user IDs)
create or replace function public.is_username_available(candidate text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select
    candidate is not null
    and lower(trim(candidate)) ~ '^[a-z0-9_]{3,24}$'
    and lower(trim(candidate)) not in (
      'admin', 'administrator', 'mine', 'vision', 'visionbymine', 'support',
      'help', 'root', 'system', 'official', 'staff', 'moderator', 'security',
      'privacy', 'terms', 'api', 'auth', 'login', 'signup', 'account'
    )
    and not exists (
      select 1 from public.profiles where lower(username) = lower(trim(candidate))
    );
$$;

grant execute on function public.is_username_available(text) to anon, authenticated;

-- 2. User Workspaces (local-first boards, goals, plans, astrology, E2EE sealed capsules)
create table if not exists public.user_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace_json jsonb not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  constraint user_workspaces_size_guard check (pg_column_size(workspace_json) <= 2097152)
);

alter table public.user_workspaces enable row level security;

drop policy if exists "workspaces_select_own" on public.user_workspaces;
create policy "workspaces_select_own"
  on public.user_workspaces
  for select
  using (auth.uid() = user_id);

drop policy if exists "workspaces_insert_own" on public.user_workspaces;
create policy "workspaces_insert_own"
  on public.user_workspaces
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "workspaces_update_own" on public.user_workspaces;
create policy "workspaces_update_own"
  on public.user_workspaces
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "workspaces_delete_own" on public.user_workspaces;
create policy "workspaces_delete_own"
  on public.user_workspaces
  for delete
  using (auth.uid() = user_id);

-- Auto-touch updated_at timestamp on writes
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_user_workspaces_updated_at on public.user_workspaces;
create trigger trg_user_workspaces_updated_at
  before update on public.user_workspaces
  for each row execute function public.touch_updated_at();

-- 3. Private Storage Bucket for User-Uploaded Photos & Voice Recordings (deduped by SHA-256)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'user-media',
  'user-media',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/ogg']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "user_media_select_own" on storage.objects;
create policy "user_media_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'user-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user_media_insert_own" on storage.objects;
create policy "user_media_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'user-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user_media_update_own" on storage.objects;
create policy "user_media_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'user-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'user-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user_media_delete_own" on storage.objects;
create policy "user_media_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'user-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
