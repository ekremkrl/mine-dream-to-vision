import type { SupabaseClient } from '@supabase/supabase-js';
import { LAUNCH_CONFIG, isCloudAuthConfigured } from '../config/launch.ts';

export interface CloudUserProfile {
  id: string;
  email: string;
  username: string;
  displayName?: string;
}

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'mine',
  'vision',
  'visionbymine',
  'support',
  'help',
  'root',
  'system',
  'official',
  'staff',
  'moderator',
  'security',
  'privacy',
  'terms',
  'api',
  'auth',
  'login',
  'signup',
  'account',
]);

let cachedClient: SupabaseClient | null = null;
let clientPromise: Promise<SupabaseClient | null> | null = null;

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '');
}

export function validateUsername(raw: string): { ok: true; username: string } | { ok: false; reason: 'too_short' | 'too_long' | 'invalid_chars' | 'reserved' } {
  const cleaned = raw.trim().toLowerCase().replace(/^@+/, '');
  if (cleaned.length < 3) return { ok: false, reason: 'too_short' };
  if (cleaned.length > 24) return { ok: false, reason: 'too_long' };
  if (!USERNAME_RE.test(cleaned)) return { ok: false, reason: 'invalid_chars' };
  if (RESERVED_USERNAMES.has(cleaned)) return { ok: false, reason: 'reserved' };
  return { ok: true, username: cleaned };
}

export function deriveFallbackUsername(email: string, userId: string): string {
  const localPart = (email.split('@')[0] || 'mine').toLowerCase().replace(/[^a-z0-9_]/g, '');
  const suffix = userId.replace(/[^a-z0-9]/gi, '').slice(0, 4).toLowerCase() || '2027';
  const base = localPart.length >= 3 ? localPart.slice(0, 18) : `user_${localPart}`;
  const candidate = `${base}_${suffix}`.slice(0, 24);
  return USERNAME_RE.test(candidate) && !RESERVED_USERNAMES.has(candidate)
    ? candidate
    : `mine_${suffix}`;
}

/**
 * Lazily imports `@supabase/supabase-js` ONLY when VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY
 * are configured. Keeps guest/local-first bundle & runtime overhead at 0 bytes when disabled.
 */
export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isCloudAuthConfigured()) return null;
  if (cachedClient) return cachedClient;
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => {
        cachedClient = createClient(LAUNCH_CONFIG.supabaseUrl, LAUNCH_CONFIG.supabaseAnonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        return cachedClient;
      })
      .catch(() => {
        clientPromise = null;
        return null;
      });
  }
  return clientPromise;
}

export async function checkUsernameAvailable(rawUsername: string): Promise<boolean> {
  const check = validateUsername(rawUsername);
  if (!check.ok) return false;
  const sb = await getSupabaseClient();
  if (!sb) return false;
  const { data, error } = await sb.rpc('is_username_available', {
    candidate: check.username,
  });
  if (error) return false;
  return data === true;
}

async function ensureUserProfile(
  sb: SupabaseClient,
  userId: string,
  email: string,
  preferredUsername?: string
): Promise<CloudUserProfile> {
  const { data: existing } = await sb
    .from('profiles')
    .select('id, username, display_name')
    .eq('id', userId)
    .maybeSingle();

  if (existing && typeof existing.username === 'string') {
    return {
      id: userId,
      email,
      username: existing.username,
      displayName: existing.display_name || undefined,
    };
  }

  const parsedPreferred = preferredUsername ? validateUsername(preferredUsername) : null;
  const targetUsername =
    parsedPreferred && parsedPreferred.ok
      ? parsedPreferred.username
      : deriveFallbackUsername(email, userId);

  const { data: inserted, error: insertErr } = await sb
    .from('profiles')
    .upsert(
      {
        id: userId,
        username: targetUsername,
        display_name: targetUsername,
      },
      { onConflict: 'id' }
    )
    .select('id, username, display_name')
    .maybeSingle();

  if (!insertErr && inserted?.username) {
    return {
      id: userId,
      email,
      username: inserted.username,
      displayName: inserted.display_name || undefined,
    };
  }

  // Fallback with unique suffix if preferred username collided concurrently
  const fallback = deriveFallbackUsername(email, userId);
  await sb.from('profiles').upsert(
    {
      id: userId,
      username: fallback,
      display_name: fallback,
    },
    { onConflict: 'id' }
  );

  return {
    id: userId,
    email,
    username: fallback,
    displayName: fallback,
  };
}

export async function getCurrentCloudUser(): Promise<CloudUserProfile | null> {
  const sb = await getSupabaseClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const metaUsername =
    typeof user.user_metadata?.username === 'string' ? user.user_metadata.username : undefined;
  return ensureUserProfile(sb, user.id, user.email || '', metaUsername);
}

export async function signUpWithUsername(params: {
  username: string;
  email: string;
  password: string;
}): Promise<{ ok: true; user: CloudUserProfile | null; needsEmailConfirm: boolean } | { ok: false; error: string }> {
  const uCheck = validateUsername(params.username);
  if (!uCheck.ok) {
    return { ok: false, error: `USERNAME_${uCheck.reason.toUpperCase()}` };
  }
  const sb = await getSupabaseClient();
  if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED' };

  const available = await checkUsernameAvailable(uCheck.username);
  if (!available) {
    return { ok: false, error: 'USERNAME_TAKEN' };
  }

  const email = params.email.trim().toLowerCase();
  const { data, error } = await sb.auth.signUp({
    email,
    password: params.password,
    options: {
      data: { username: uCheck.username },
      emailRedirectTo:
        typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined,
    },
  });

  if (error) {
    return { ok: false, error: error.message || 'SIGNUP_FAILED' };
  }

  if (data.session?.user) {
    const profile = await ensureUserProfile(sb, data.session.user.id, email, uCheck.username);
    return { ok: true, user: profile, needsEmailConfirm: false };
  }

  return { ok: true, user: null, needsEmailConfirm: true };
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
}): Promise<{ ok: true; user: CloudUserProfile } | { ok: false; error: string }> {
  const sb = await getSupabaseClient();
  if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED' };

  const email = params.email.trim().toLowerCase();
  const { data, error } = await sb.auth.signInWithPassword({
    email,
    password: params.password,
  });

  if (error || !data.user) {
    return { ok: false, error: error?.message || 'INVALID_CREDENTIALS' };
  }

  const metaUsername =
    typeof data.user.user_metadata?.username === 'string' ? data.user.user_metadata.username : undefined;
  const profile = await ensureUserProfile(sb, data.user.id, data.user.email || email, metaUsername);
  return { ok: true, user: profile };
}

export async function signInWithGoogle(): Promise<{ ok: true } | { ok: false; error: string }> {
  const sb = await getSupabaseClient();
  if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED' };
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  if (error) return { ok: false, error: error.message || 'OAUTH_FAILED' };
  return { ok: true };
}

export async function updateCloudUsername(
  userId: string,
  rawUsername: string
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  const check = validateUsername(rawUsername);
  if (!check.ok) return { ok: false, error: `USERNAME_${check.reason.toUpperCase()}` };
  const sb = await getSupabaseClient();
  if (!sb) return { ok: false, error: 'CLOUD_NOT_CONFIGURED' };

  const { error } = await sb
    .from('profiles')
    .update({ username: check.username, display_name: check.username })
    .eq('id', userId);
  if (error) {
    return { ok: false, error: error.code === '23505' ? 'USERNAME_TAKEN' : error.message };
  }
  return { ok: true, username: check.username };
}

export async function signOutCloud(): Promise<void> {
  const sb = await getSupabaseClient();
  if (!sb) return;
  await sb.auth.signOut();
}

export async function subscribeCloudAuth(
  onChange: (user: CloudUserProfile | null) => void
): Promise<() => void> {
  const sb = await getSupabaseClient();
  if (!sb) return () => {};

  const { data } = sb.auth.onAuthStateChange((_event, session) => {
    if (!session?.user) {
      onChange(null);
      return;
    }
    const metaUsername =
      typeof session.user.user_metadata?.username === 'string'
        ? session.user.user_metadata.username
        : undefined;
    void ensureUserProfile(sb, session.user.id, session.user.email || '', metaUsername)
      .then((profile) => onChange(profile))
      .catch(() => onChange(null));
  });

  return () => {
    data.subscription.unsubscribe();
  };
}
