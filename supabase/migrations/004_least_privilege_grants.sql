-- ============================================================================
-- MINE — Dream to Vision · Migration 004: least-privilege grants (defence in depth)
-- RLS already limits every row to its owner; this removes grants that no client path uses.
-- Target: Supabase Postgres. Applied to prod 2026-12-25 (founder approved); rollback in the security backup file.
-- ============================================================================

-- 1. Signed-out visitors (anon) never read or write these tables directly.
--    Username availability is checked through the SECURITY DEFINER RPC below.
revoke all on table public.profiles from anon;
revoke all on table public.user_workspaces from anon;

-- 2. Signed-in users keep only the four row operations RLS already governs.
revoke truncate, references, trigger on table public.profiles from authenticated;
revoke truncate, references, trigger on table public.user_workspaces from authenticated;
grant select, insert, update, delete on table public.profiles to authenticated;
grant select, insert, update, delete on table public.user_workspaces to authenticated;

-- 3. Storage write guard (migration 003) is only evaluated for signed-in uploads.
revoke execute on function public.mine_storage_write_allowed() from anon;
revoke execute on function public.mine_storage_write_allowed() from public;
grant execute on function public.mine_storage_write_allowed() to authenticated;

-- 4. Keep the pre-sign-up username check available to anon (intentional).
grant execute on function public.is_username_available(text) to anon, authenticated;

-- 5. Pin the trigger helper's search_path (advisor: function_search_path_mutable).
alter function public.touch_updated_at() set search_path = '';
