import { isValidMinutes } from '../focusClock.ts';

export type DailyStepMode = 'exact' | 'practice' | 'reflect' | 'free';

export type Entry = {
  day: string;
  item: string;
  action: string;
  minutes: number;
  choice?: string;
  done?: string;
  proof?: string;
  created?: boolean;
  stepId?: string;
  mode?: DailyStepMode;
  themeKey?: string;
  reasonKey?: string;
  snapshotAt?: string;
  alternative?: boolean;
  contentStamp?: string;
};

const prefix = 'mine_daily_v1:';
const memory = new Map<string, Entry[]>();

export function historyFor(board: string, day: string): Entry[] {
  let rows = memory.get(board);
  if (!rows) {
    try {
      const parsed = JSON.parse(localStorage.getItem(prefix + board) || '[]');
      if (Array.isArray(parsed)) {
        rows = parsed.filter(
          (x): x is Entry =>
            Boolean(x) &&
            typeof x === 'object' &&
            typeof x.day === 'string' &&
            typeof x.action === 'string' &&
            isValidMinutes(x.minutes),
        );
      }
    } catch {
      /* private mode / corrupt JSON */
    }
  }
  const dayMs = Date.parse(day);
  return (rows ?? []).filter(
    (x) => x.day <= day && (!Number.isFinite(dayMs) || dayMs - Date.parse(x.day) <= 7 * 86400000),
  );
}

export function save(board: string, row: Entry): boolean {
  if (!isValidMinutes(row.minutes)) return false;
  const rows = historyFor(board, row.day).filter(
    (x) => x.day !== row.day || x.item !== row.item || x.action !== row.action,
  );
  rows.push(row);
  memory.set(board, rows);
  try {
    localStorage.setItem(prefix + board, JSON.stringify(rows));
    return true;
  } catch {
    /* memory only */
    return false;
  }
}

/**
 * Finds the most recent entry for a specific day that has completion proof (or reflect completion),
 * so preference updates never lose completion proof.
 */
export function findCompletedEntryForDay(board: string, day: string): Entry | undefined {
  const rows = historyFor(board, day).filter((x) => x.day === day && x.done);
  return rows.at(-1);
}

export function clearDaily(board?: string) {
  if (board) memory.delete(board);
  else memory.clear();
  try {
    for (const k of Object.keys(localStorage)) {
      if (board ? k === prefix + board : k.startsWith(prefix)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    /* unavailable */
  }
}

export function stamp(value: unknown): string {
  let n = 2166136261;
  for (const c of JSON.stringify(value)) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return (n >>> 0).toString(36);
}
