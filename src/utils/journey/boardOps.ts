/**
 * Pure board mutations for the Journey campaign. Every write updates the board content AND the
 * campaign progress in ONE board update so they persist together (single IndexedDB write).
 * Re-running any operation never duplicates photos, notes, mantras or plan steps.
 */
import type { BoardItem, BoardState, GoalCategory, MonthlyActionStep } from '../../types/board.ts';
import { BOARD_RATIOS, DEFAULT_CORNERS } from '../../types/board.ts';
import {
  applyDoorAction,
  startProgress,
  type CampaignDef,
  type DoorAction,
  type DoorPatch,
  type JourneyProgress,
} from './engine.ts';

export function getProgress(board: Pick<BoardState, 'journeys'>, def: CampaignDef): JourneyProgress | undefined {
  return board.journeys?.[def.id];
}

/** Writes are allowed only into a board of the campaign year. */
export function canWrite(board: Pick<BoardState, 'year'>, def: CampaignDef): boolean {
  return board.year === def.boardYear;
}

export function updateDoor(
  board: BoardState,
  def: CampaignDef,
  door: number,
  action: DoorAction,
  now: Date,
  patch?: DoorPatch
): BoardState {
  if (!canWrite(board, def)) return board;
  const prev = getProgress(board, def);
  const next = applyDoorAction(def, prev, door, action, now, patch);
  if (!next || next === prev) return board;
  return { ...board, journeys: { ...(board.journeys || {}), [def.id]: next } };
}

export function startJourney(board: BoardState, def: CampaignDef, now: Date): BoardState {
  if (!canWrite(board, def) || getProgress(board, def)) return board;
  return {
    ...board,
    journeys: { ...(board.journeys || {}), [def.id]: startProgress(def, now) },
  };
}

function existingRef(board: BoardState, def: CampaignDef, door: number) {
  const rec = getProgress(board, def)?.doors[String(door)];
  const item = rec?.createdItemId ? board.items.find((i) => i.id === rec.createdItemId) : undefined;
  const step = rec?.createdStepId ? board.monthlySteps.find((s) => s.id === rec.createdStepId) : undefined;
  return { rec, item, step };
}

function placement(board: BoardState, w: number, h: number, slot: number) {
  const dims = BOARD_RATIOS[board.ratioId] || BOARD_RATIOS.desktop;
  const topSafe = board.ratioId === 'phone' ? 228 : 60;
  const cols = [0.18, 0.5, 0.82];
  const cx = dims.width * cols[slot % 3];
  const x = Math.round(Math.max(16, Math.min(dims.width - w - 16, cx - w / 2)));
  const y = Math.round(Math.max(topSafe, Math.min(dims.height - h - 48, dims.height * 0.62 - h / 2)));
  return { x, y };
}

function maxZ(board: BoardState) {
  return board.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
}

/** Adds (or updates in place) a short handwritten note for a door. */
export function upsertDoorNote(
  board: BoardState,
  def: CampaignDef,
  door: number,
  itemId: string,
  text: string,
  now: Date
): BoardState {
  if (!canWrite(board, def)) return board;
  const clean = text.trim().slice(0, 280);
  if (!clean) return board;
  const { item } = existingRef(board, def, door);
  if (item && item.type === 'text') {
    if (item.text === clean) return updateDoor(board, def, door, 'complete', now, { response: clean });
    const updated = { ...board, items: board.items.map((i) => (i.id === item.id ? { ...i, text: clean } : i)) };
    return updateDoor(updated, def, door, 'complete', now, { response: clean });
  }
  if (board.items.some((i) => i.id === itemId)) return board;
  const w = 260;
  const h = 130;
  const { x, y } = placement(board, w, h, door);
  const note: BoardItem = {
    id: itemId,
    type: 'text',
    x,
    y,
    width: w,
    height: h,
    rotation: door % 2 ? -2 : 2,
    zIndex: maxZ(board) + 1,
    corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
    decoration: 'none',
    borderStyle: 'none',
    shadow: false,
    text: clean,
    fontFamily: 'handwriting',
    textBg: 'paper',
    fontSize: 26,
    ...(board.plannerVersion === 2 ? { goalState: 'inspiration' as const } : {}),
  };
  const next = { ...board, items: [...board.items, note] };
  return updateDoor(next, def, door, 'complete', now, { response: clean, createdItemId: itemId });
}

/** Adds a photo for a door once; a second call keeps the first photo (no duplicates). */
export function addDoorPhoto(
  board: BoardState,
  def: CampaignDef,
  door: number,
  itemId: string,
  src: string,
  aspect: number,
  now: Date
): BoardState {
  if (!canWrite(board, def) || !src) return board;
  const { item } = existingRef(board, def, door);
  if (item) return updateDoor(board, def, door, 'complete', now);
  if (board.items.some((i) => i.id === itemId)) return board;
  const safeAspect = aspect > 0.25 && aspect < 4 ? aspect : 0.8;
  const w = 220;
  const h = Math.max(100, Math.min(320, Math.round(w / safeAspect)));
  const { x, y } = placement(board, w, h, door + 1);
  const photo: BoardItem = {
    id: itemId,
    type: 'image',
    x,
    y,
    width: w,
    height: h,
    rotation: door % 2 ? -3 : 3,
    zIndex: maxZ(board) + 1,
    src,
    originalSrc: src,
    corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
    decoration: 'tape-top',
    tapeColor: 'cream',
    borderStyle: 'minimal',
    shadow: true,
    ...(board.plannerVersion === 2 ? { goalState: 'inspiration' as const } : {}),
  };
  const next = { ...board, items: [...board.items, photo] };
  return updateDoor(next, def, door, 'complete', now, { createdItemId: itemId });
}

const normTitle = (s: string) => s.trim().toLocaleLowerCase('tr').replace(/\s+/g, ' ');

/**
 * Adds one small step to January of the campaign year (explicit consent only — caller is a button).
 * Idempotent through the stored step ref AND a same-title check in January.
 */
export function addDoorPlanStep(
  board: BoardState,
  def: CampaignDef,
  door: number,
  stepId: string,
  title: string,
  category: GoalCategory,
  now: Date,
  linkedItemId?: string
): BoardState {
  if (!canWrite(board, def)) return board;
  const clean = title.trim().slice(0, 140);
  if (!clean) return board;
  const { step } = existingRef(board, def, door);
  if (step) return updateDoor(board, def, door, 'complete', now);
  const same = board.monthlySteps.find((s) => s.month === 1 && normTitle(s.title) === normTitle(clean));
  if (same) return updateDoor(board, def, door, 'complete', now, { createdStepId: same.id });
  if (board.monthlySteps.some((s) => s.id === stepId)) return board;
  const order = board.monthlySteps.filter((s) => s.month === 1).length;
  const newStep: MonthlyActionStep = {
    id: stepId,
    month: 1,
    category,
    title: clean,
    completed: false,
    source: 'custom',
    order,
    ...(linkedItemId && board.items.some((i) => i.id === linkedItemId) ? { linkedItemId } : {}),
  };
  const next = { ...board, monthlySteps: [...board.monthlySteps, newStep] };
  return updateDoor(next, def, door, 'complete', now, { createdStepId: stepId });
}

/** Explicitly saves the year mantra (one sentence). Empty input never erases an existing mantra. */
export function saveDoorMantra(
  board: BoardState,
  def: CampaignDef,
  door: number,
  text: string,
  now: Date
): BoardState {
  if (!canWrite(board, def)) return board;
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!clean) return board;
  const next = clean === board.personalMantra ? board : { ...board, personalMantra: clean };
  return updateDoor(next, def, door, 'complete', now);
}
