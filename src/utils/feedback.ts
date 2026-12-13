import type { Language } from '../types/board';

export type FeedbackCategory = 'feature' | 'improvement' | 'bug' | 'love';

export interface FeedbackEntry {
  id: string;
  category: FeedbackCategory;
  message: string;
  contact?: string;
  createdAt: string;
  delivery: 'sent' | 'local';
}

export interface FeedbackSubmitResult {
  ok: boolean;
  delivery: 'sent' | 'local';
  entry?: FeedbackEntry;
  error?: 'TOO_SHORT' | 'RATE_LIMITED' | 'NETWORK_FALLBACK';
}

const HISTORY_KEY = 'mine_feedback_history_v1';
const LAST_SENT_KEY = 'mine_feedback_last_sent_v1';
const COOLDOWN_MS = 30_000;
const MAX_HISTORY = 12;
export const MAX_FEEDBACK_CHARS = 1200;
export const MIN_FEEDBACK_CHARS = 6;

function resolveDefaultFormKey(): string {
  const env =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : {};
  return (env.VITE_WEB3FORMS_KEY || '').trim();
}

export function isRemoteFeedbackConfigured(formKey = resolveDefaultFormKey()): boolean {
  return formKey.trim().length >= 16;
}

export function loadFeedbackHistory(): FeedbackEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FeedbackEntry =>
          Boolean(
            item &&
              typeof item.id === 'string' &&
              typeof item.message === 'string' &&
              typeof item.category === 'string' &&
              typeof item.createdAt === 'string'
          )
      )
      .slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

function saveFeedbackEntry(entry: FeedbackEntry): FeedbackEntry[] {
  const prev = loadFeedbackHistory();
  const next = [entry, ...prev].slice(0, MAX_HISTORY);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      localStorage.setItem(LAST_SENT_KEY, String(Date.now()));
    }
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function getFeedbackCooldownRemainingSec(nowMs = Date.now()): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(LAST_SENT_KEY);
    if (!raw) return 0;
    const last = Number(raw);
    if (!Number.isFinite(last) || last <= 0) return 0;
    const diff = COOLDOWN_MS - (nowMs - last);
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  } catch {
    return 0;
  }
}

export function sanitizeFeedbackInput(raw: string, maxLen: number): string {
  return raw.replace(/\r\n?/g, '\n').trim().slice(0, maxLen);
}

export function formatFeedbackClipboardText(
  category: FeedbackCategory,
  message: string,
  contact: string | undefined,
  lang: Language
): string {
  const catLabels: Record<FeedbackCategory, string> = {
    feature: lang === 'tr' ? 'Yeni Özellik Önerisi' : 'Feature Idea',
    improvement: lang === 'tr' ? 'Tasarım & Deneyim' : 'UX & Design',
    bug: lang === 'tr' ? 'Hata Bildirimi' : 'Bug Report',
    love: lang === 'tr' ? 'Yorum / Teşekkür' : 'Love Note',
  };
  const lines = [
    `MINE — visionbymine.com (${catLabels[category]})`,
    '',
    message,
  ];
  if (contact) {
    lines.push('', `${lang === 'tr' ? 'İletişim' : 'Contact'}: ${contact}`);
  }
  return lines.join('\n');
}

export async function submitUserFeedback(params: {
  category: FeedbackCategory;
  message: string;
  contact?: string;
  lang: Language;
  botcheck?: string;
  formKey?: string;
}): Promise<FeedbackSubmitResult> {
  // Silent honeypot drop for spam bots
  if (params.botcheck && params.botcheck.trim().length > 0) {
    return { ok: true, delivery: 'local' };
  }

  const cleanMessage = sanitizeFeedbackInput(params.message, MAX_FEEDBACK_CHARS);
  if (cleanMessage.length < MIN_FEEDBACK_CHARS) {
    return { ok: false, delivery: 'local', error: 'TOO_SHORT' };
  }

  if (getFeedbackCooldownRemainingSec() > 0) {
    return { ok: false, delivery: 'local', error: 'RATE_LIMITED' };
  }

  const cleanContact = params.contact ? sanitizeFeedbackInput(params.contact, 120) : undefined;
  const baseEntry: FeedbackEntry = {
    id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category: params.category,
    message: cleanMessage,
    ...(cleanContact ? { contact: cleanContact } : {}),
    createdAt: new Date().toISOString(),
    delivery: 'local',
  };

  const activeFormKey = (params.formKey ?? resolveDefaultFormKey()).trim();
  if (!isRemoteFeedbackConfigured(activeFormKey)) {
    saveFeedbackEntry(baseEntry);
    return { ok: true, delivery: 'local', entry: baseEntry };
  }

  const viewportStr =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';

  const subjectPreview = cleanMessage.replace(/\s+/g, ' ').slice(0, 56);
  const bodyLines = [
    `Category: ${params.category.toUpperCase()}`,
    `Language: ${params.lang.toUpperCase()}`,
    `Viewport: ${viewportStr}`,
    `Contact: ${cleanContact || '(anonymous)'}`,
    '',
    'Message:',
    cleanMessage,
  ];

  try {
    const controller = new AbortController();
    const timeoutId =
      typeof setTimeout !== 'undefined' ? setTimeout(() => controller.abort(), 9000) : null;
    try {
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          access_key: activeFormKey,
          subject: `[MINE · ${params.category}] ${subjectPreview}`,
          from_name: 'MINE — visionbymine.com',
          message: bodyLines.join('\n'),
          botcheck: '',
        }),
        signal: controller.signal,
      });

      const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
      if (res.ok && data?.success) {
        const sentEntry: FeedbackEntry = { ...baseEntry, delivery: 'sent' };
        saveFeedbackEntry(sentEntry);
        return { ok: true, delivery: 'sent', entry: sentEntry };
      }
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
  } catch {
    // Graceful offline / network fallback below
  }

  saveFeedbackEntry(baseEntry);
  return { ok: true, delivery: 'local', entry: baseEntry, error: 'NETWORK_FALLBACK' };
}
