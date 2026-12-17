// Wall-clock deadlines avoid accumulating timer drift in inactive browser tabs.
import type { Language } from '../types/board.ts';

export const MIN_FOCUS_MINUTES = 1;
export const MAX_FOCUS_MINUTES = 180;

export type LegacyFocusClock = { until: number | null; remaining: number };

export type TimedClock = {
  mode: 'timed';
  initialMs: number;
  totalMs: number;
  remaining: number;
  until: number | null;
};

export type OpenClock = {
  mode: 'open';
  elapsedMs: number;
  startedAt: number | null;
};

export type FocusClock = TimedClock | OpenClock;

export type AnyFocusClock = FocusClock | LegacyFocusClock;

export function isValidMinutes(n: unknown): n is number {
  return (
    typeof n === 'number' &&
    Number.isInteger(n) &&
    Number.isFinite(n) &&
    n >= MIN_FOCUS_MINUTES &&
    n <= MAX_FOCUS_MINUTES
  );
}

/**
 * Strict decimal whole-number parser (1..180).
 * Rejects empty, 0, negative, decimals, scientific notation (1e2), NaN, Infinity, suffixes (5dk), >180.
 */
export function parseMinutesInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return isValidMinutes(n) ? n : null;
}

export function createTimedClock(minutes: number, now: number): TimedClock {
  const safeMin = isValidMinutes(minutes) ? minutes : 10;
  const ms = safeMin * 60000;
  return {
    mode: 'timed',
    initialMs: ms,
    totalMs: ms,
    remaining: ms,
    until: now + ms,
  };
}

export function createOpenClock(now: number): OpenClock {
  return {
    mode: 'open',
    elapsedMs: 0,
    startedAt: now,
  };
}

export function remainingTime(clock: TimedClock | LegacyFocusClock, now: number): number {
  return clock.until == null
    ? clock.remaining
    : Math.max(0, Math.min(clock.remaining, clock.until - now));
}

export function elapsedTime(clock: OpenClock, now: number): number {
  if (clock.startedAt == null) return clock.elapsedMs;
  return clock.elapsedMs + Math.max(0, now - clock.startedAt);
}

export function isClockPaused(clock: FocusClock): boolean {
  return clock.mode === 'open' ? clock.startedAt == null : clock.until == null;
}

export function toggleFocus(clock: TimedClock, now: number): TimedClock;
export function toggleFocus(clock: OpenClock, now: number): OpenClock;
export function toggleFocus(clock: FocusClock, now: number): FocusClock;
export function toggleFocus(clock: LegacyFocusClock, now: number): LegacyFocusClock;
export function toggleFocus(clock: AnyFocusClock, now: number): AnyFocusClock {
  if ('mode' in clock && clock.mode === 'open') {
    if (clock.startedAt == null) {
      return { ...clock, startedAt: now };
    }
    return {
      mode: 'open',
      elapsedMs: elapsedTime(clock, now),
      startedAt: null,
    };
  }
  const rem = remainingTime(clock, now);
  const nextUntil = rem > 0 && clock.until == null ? now + rem : null;
  if ('mode' in clock) {
    return { ...clock, remaining: rem, until: nextUntil };
  }
  return { remaining: rem, until: nextUntil };
}

export function canExtend(clock: TimedClock, extraMinutes: number): boolean {
  if (!Number.isInteger(extraMinutes) || extraMinutes <= 0) return false;
  return clock.totalMs + extraMinutes * 60000 <= MAX_FOCUS_MINUTES * 60000;
}

/**
 * Adds extraMinutes to both totalMs and remaining (and active deadline if running).
 * Returns null if totalMs would exceed 180 minutes (no silent clamping).
 * Works whether running, paused, or finished (at 0 -> restarts with extraMinutes when restartWhenZero=true).
 */
export function extendClock(
  clock: TimedClock,
  extraMinutes: number,
  now: number,
  restartWhenZero = false,
): TimedClock | null {
  if (!canExtend(clock, extraMinutes)) return null;
  const deltaMs = extraMinutes * 60000;
  const currentRem = remainingTime(clock, now);
  const nextTotal = clock.totalMs + deltaMs;
  const nextRem = currentRem + deltaMs;
  const wasRunning = clock.until != null && currentRem > 0;
  const shouldRun = wasRunning || (restartWhenZero && currentRem === 0);
  return {
    mode: 'timed',
    initialMs: clock.initialMs,
    totalMs: nextTotal,
    remaining: nextRem,
    until: shouldRun ? now + nextRem : null,
  };
}

export function progressFraction(clock: TimedClock, now: number): number {
  if (clock.totalMs <= 0) return 1;
  const rem = remainingTime(clock, now);
  return Math.max(0, Math.min(1, (clock.totalMs - rem) / clock.totalMs));
}

export function focusTimeLabel(ms: number, mode: 'timed' | 'open' = 'timed'): string {
  const safeMs = Math.max(0, ms);
  const secs = mode === 'open' ? Math.floor(safeMs / 1000) : Math.ceil(safeMs / 1000);
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = secs % 60;
  if (hours > 0) {
    return [hours, mins, remSecs].map((n) => String(n).padStart(2, '0')).join(':');
  }
  return [mins, remSecs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatShortMinutes(minutes: number, lang: Language): string {
  return lang === 'tr' ? `${minutes} dk` : `${minutes} min`;
}

export function formatFocusStartLabel(minutes: number, lang: Language): string {
  if (lang === 'tr') return `${minutes} dakika odaklan`;
  return minutes === 1 ? 'Focus for 1 minute' : `Focus for ${minutes} minutes`;
}
