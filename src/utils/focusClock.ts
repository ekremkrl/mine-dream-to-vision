// Wall-clock deadlines avoid accumulating timer drift in inactive browser tabs.
export type FocusClock = { until: number | null; remaining: number };

export function remainingTime(clock: FocusClock, now: number): number {
  return clock.until == null ? clock.remaining :
    Math.max(0, Math.min(clock.remaining, clock.until - now));
}

export function toggleFocus(clock: FocusClock, now: number): FocusClock {
  const remaining = remainingTime(clock, now);
  return { remaining, until: remaining && clock.until == null ? now + remaining : null };
}

export function focusTimeLabel(ms: number) {
  const secs = Math.ceil(Math.max(0, ms) / 1000);
  return [Math.floor(secs / 60), secs % 60].map(n => String(n).padStart(2, '0')).join(':');
}
