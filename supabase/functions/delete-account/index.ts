/**
 * MINE — Dream to Vision · Cloud Account & cloud data deletion Edge Function
 *
 * Deploy via Supabase CLI:
 *   supabase functions deploy delete-account
 *
 * Verifies the caller's Supabase JWT, deletes all private files under `user-media/{uid}/*`,
 * deletes `user_workspaces` and `profiles`, and removes the user from `auth.users`.
 * Returns `{ ok: true, deleted: true }` only after the auth user is gone; any earlier failure returns
 * 409 PARTIAL_DELETE (auth user kept so the same session can retry). `storageResidual: true` means the
 * post-deletion sweep could not confirm an empty folder. Local device data is never touched.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://visionbymine.com',
  'https://www.visionbymine.com',
  'http://localhost:5173',
  'http://localhost:4173',
]);

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://visionbymine.com';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ ok: false, error: 'METHOD_NOT_ALLOWED' }), {
      status: 405,
      headers: corsHeaders(origin),
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const authHeader = req.headers.get('Authorization') || '';
  if (!supabaseUrl || !serviceRoleKey || !authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ ok: false, error: 'UNAUTHORIZED' }), {
      status: 401,
      headers: corsHeaders(origin),
    });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const jwt = authHeader.slice(7).trim();
  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData?.user?.id) {
    return new Response(JSON.stringify({ ok: false, error: 'INVALID_SESSION' }), {
      status: 401,
      headers: corsHeaders(origin),
    });
  }

  const uid = userData.user.id;

  // Marks the account as "deletion pending": migration 003 then refuses storage writes from every
  // session (also a profile re-created from another tab). Cleared again if deletion stops part-way.
  const setDeletionPending = async (pending: boolean) => {
    const meta = { ...(userData.user.app_metadata || {}), deletion_pending: pending };
    const { error } = await admin.auth.admin.updateUserById(uid, { app_metadata: meta });
    return !error;
  };

  const partial = async (step: string) => {
    await setDeletionPending(false).catch(() => false);
    return new Response(JSON.stringify({ ok: false, deleted: false, error: 'PARTIAL_DELETE', step }), {
      status: 409,
      headers: corsHeaders(origin),
    });
  };

  // Removes every object under user-media/{uid}/ (paths are flat: {uid}/{sha256}.{ext}).
  // Returns 'empty' only after a fresh listing confirms nothing is left; hitting the iteration
  // limit is never treated as success.
  const sweepStorage = async (): Promise<'empty' | 'list_error' | 'remove_error' | 'incomplete'> => {
    for (let guard = 0; guard < 200; guard++) {
      const { data: files, error: listErr } = await admin.storage
        .from('user-media')
        .list(uid, { limit: 1000, offset: 0 });
      if (listErr) return 'list_error';
      if (!files || files.length === 0) return 'empty';
      const { error: rmErr } = await admin.storage.from('user-media').remove(files.map((f) => `${uid}/${f.name}`));
      if (rmErr) return 'remove_error';
    }
    return 'incomplete';
  };

  // 0. Stop new storage writes from all sessions before anything is removed.
  if (!(await setDeletionPending(true).catch(() => false))) return partial('mark_pending');

  // 1. Storage first. The auth user is removed only after this is confirmed empty, so a failed run
  //    can be retried with the same session.
  try {
    const sweep = await sweepStorage();
    if (sweep !== 'empty') return partial(`storage_${sweep}`);
  } catch {
    return partial('storage');
  }

  // 2. Delete workspace & profile rows (ON DELETE CASCADE also covers them; errors are not ignored)
  const { error: wsErr } = await admin.from('user_workspaces').delete().eq('user_id', uid);
  if (wsErr) return partial('workspaces');
  const { error: profErr } = await admin.from('profiles').delete().eq('id', uid);
  if (profErr) return partial('profiles');

  // 3. Permanently delete the auth user (only now is the deletion complete)
  const { error: deleteErr } = await admin.auth.admin.deleteUser(uid);
  if (deleteErr) {
    await setDeletionPending(false).catch(() => false);
    return new Response(JSON.stringify({ ok: false, deleted: false, error: 'DELETE_FAILED' }), {
      status: 500,
      headers: corsHeaders(origin),
    });
  }

  // 4. Final sweep: another tab/device holding a still-valid JWT may have uploaded a file between
  //    step 1 and step 3. The account is already gone, so report any leftover honestly.
  let storageResidual = false;
  try {
    storageResidual = (await sweepStorage()) !== 'empty';
  } catch {
    storageResidual = true;
  }

  return new Response(JSON.stringify({ ok: true, deleted: true, storageResidual }), {
    status: 200,
    headers: corsHeaders(origin),
  });
});
