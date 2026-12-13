import type { Language } from '../types/board';
import { LAUNCH_CONFIG } from '../config/launch.ts';

export type ProWaitlistTier = 'founder-lifetime' | 'annual' | 'notify-only';
export const PRO_WAITLIST_STORAGE_KEY = 'mine_pro_waitlist_v1';

const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidWaitlistEmail(raw: string): boolean {
  const clean = raw.trim();
  return clean.length >= 5 && clean.length <= 160 && BASIC_EMAIL_RE.test(clean);
}

export async function submitProWaitlistRequest(params: {
  email: string;
  tier: ProWaitlistTier;
  lang: Language;
  source?: string;
  botcheck?: string;
  formKey?: string;
}): Promise<{ ok: boolean; delivery: 'sent' | 'local'; error?: 'INVALID_EMAIL' }> {
  if (params.botcheck && params.botcheck.trim().length > 0) {
    return { ok: true, delivery: 'local' };
  }
  const cleanEmail = params.email.trim().toLowerCase();
  if (!isValidWaitlistEmail(cleanEmail)) {
    return { ok: false, delivery: 'local', error: 'INVALID_EMAIL' };
  }

  const key = (params.formKey ?? LAUNCH_CONFIG.feedbackFormKey).trim();
  let delivery: 'sent' | 'local' = 'local';

  if (key.length >= 16 && typeof fetch === 'function') {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          access_key: key,
          subject: `[MINE Pro Waitlist · ${params.tier}] visionbymine.com`,
          from_name: 'MINE Pro Early Access',
          email: cleanEmail,
          message: `Tier preference: ${params.tier}\nSource: ${params.source || 'studio'}\nLang: ${params.lang.toUpperCase()}`,
          botcheck: '',
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
        if (data?.success) delivery = 'sent';
      }
    } catch {
      // Fallback gracefully without blocking UX
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        PRO_WAITLIST_STORAGE_KEY,
        JSON.stringify({ tier: params.tier, savedAt: new Date().toISOString() })
      );
    }
  } catch {
    // Ignore storage restrictions
  }

  return { ok: true, delivery };
}
