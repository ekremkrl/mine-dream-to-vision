/**
 * Device-local drafts for door notes. A note typed into a door card is kept here until the
 * door is completed, so closing the card or the house never loses it. Never synced.
 */
const KEY = 'mine_journey_drafts_v1';
type DraftMap = Record<string, Record<string, string>>;

function readAll(): DraftMap {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as DraftMap) : {};
  } catch {
    return {};
  }
}

function writeAll(all: DraftMap): void {
  try {
    if (Object.keys(all).length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: drafts are best-effort
  }
}

export function loadDoorDraft(campaignId: string, door: number): string {
  const v = readAll()[campaignId]?.[String(door)];
  return typeof v === 'string' ? v.slice(0, 280) : '';
}

export function saveDoorDraft(campaignId: string, door: number, text: string): void {
  const all = readAll();
  const byCampaign = { ...(all[campaignId] ?? {}) };
  if (text.trim()) byCampaign[String(door)] = text.slice(0, 280);
  else delete byCampaign[String(door)];
  if (Object.keys(byCampaign).length) all[campaignId] = byCampaign;
  else delete all[campaignId];
  writeAll(all);
}

export function clearDoorDraft(campaignId: string, door: number): void {
  saveDoorDraft(campaignId, door, '');
}
