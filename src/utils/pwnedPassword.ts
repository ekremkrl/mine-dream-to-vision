/**
 * Leaked-password check (HaveIBeenPwned "Pwned Passwords" range API, k-anonymity).
 *
 * Supabase's built-in leaked-password protection needs the Pro plan, so sign-up
 * runs the same check in the browser. Only the first 5 hex characters of the
 * password's SHA-1 hash leave the device; the password and the full hash never do.
 * The response is padded (Add-Padding) so its size does not hint at the prefix.
 *
 * Fails open: if the service cannot be reached in time the result is 'unknown'
 * and sign-up continues, so an outage never locks people out.
 */

export const PWNED_RANGE_URL = 'https://api.pwnedpasswords.com/range/';

export type PwnedResult = { status: 'pwned'; count: number } | { status: 'clean' } | { status: 'unknown' };

export async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Count of the hash suffix in a range response; padding rows carry a count of 0. */
export function countInRange(body: string, suffix: string): number {
  const want = suffix.toUpperCase();
  for (const line of body.split('\n')) {
    const [s, c] = line.trim().split(':');
    if (s && s.toUpperCase() === want) return Number.parseInt(c, 10) || 0;
  }
  return 0;
}

export async function checkPwnedPassword(
  password: string,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<PwnedResult> {
  if (!password || typeof crypto === 'undefined' || !crypto.subtle) return { status: 'unknown' };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), opts.timeoutMs ?? 4000) : null;
  try {
    const hash = await sha1Hex(password);
    const prefix = hash.slice(0, 5);
    const res = await fetchImpl(PWNED_RANGE_URL + prefix, {
      headers: { 'Add-Padding': 'true' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!res.ok) return { status: 'unknown' };
    const count = countInRange(await res.text(), hash.slice(5));
    return count > 0 ? { status: 'pwned', count } : { status: 'clean' };
  } catch {
    return { status: 'unknown' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
