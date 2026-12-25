/**
 * The year new boards and plans belong to. From 1 November the app plans for the next year
 * (e.g. Nov 2027 → 2028); before that, the current calendar year. Never earlier than 2027.
 */
export const PLANNING_ROLLOVER_MONTH = 10; // 0-based: November

export function planningYear(now: Date = new Date()): number {
  const y = now.getFullYear();
  const target = now.getMonth() >= PLANNING_ROLLOVER_MONTH ? y + 1 : y;
  return Math.max(2027, target);
}
