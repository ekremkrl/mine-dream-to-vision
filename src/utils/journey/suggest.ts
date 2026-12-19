/** Door 5 helper: one small, natural January step per dream using the existing daily-action catalog. */
import type { BoardItem, GoalCategory, Language } from '../../types/board.ts';
import { catalog } from '../dailyActions/catalog.ts';
import { resolve } from '../dailyActions/resolve.ts';
import { resolveActionText, resolveEmptyBoardText } from '../dailyActions/copy.ts';

export interface DreamSuggestion {
  itemId?: string;
  dreamTitle: string;
  category: GoalCategory;
  /** Short plan step title (never the full reflective copy) */
  stepTitle: string;
  /** Longer 10-minute guidance shown only in the door */
  detail: string;
}

export function listDreams(items: readonly BoardItem[]): BoardItem[] {
  return items
    .filter(
      (i) =>
        Boolean(i.goalTitle?.trim()) &&
        !i.isSticker &&
        !i.isSelfPortrait &&
        !i.achieved &&
        i.goalState !== 'inspiration'
    )
    .slice(0, 12);
}

export function suggestForDream(item: BoardItem, lang: Language): DreamSuggestion {
  const title = (item.goalTitle || '').trim();
  const r = resolve(title, item.kindSource === 'manual' ? item.planKind : undefined, undefined, item.goalWhy);
  const topic = r.topics[0];
  let pool = catalog.filter(
    (a) =>
      r.route === 'match' &&
      a.topic === topic &&
      a.plan_kinds.split(',').includes(r.kind) &&
      a.stage_codes.split(',').includes('easy_start')
  );
  if (!pool.length) pool = catalog.filter((a) => a.topic === 'explore' && (a.guard !== 'image' || item.src));
  const action = pool[0];
  const short = action ? (lang === 'tr' ? action.title_tr : action.title_en) : lang === 'tr' ? 'İlk küçük adım' : 'First small step';
  return {
    itemId: item.id,
    dreamTitle: title,
    category: item.goalCategory || 'growth',
    stepTitle: `${short} · ${title}`.slice(0, 140),
    detail: action ? resolveActionText(action, 10, lang) : resolveEmptyBoardText(10, lang),
  };
}

export function emptyBoardSuggestion(lang: Language): DreamSuggestion {
  return {
    dreamTitle: '',
    category: 'growth',
    stepTitle: lang === 'tr' ? '2027 için bir hayalimi panoma ekle' : 'Add one 2027 dream to my board',
    detail: resolveEmptyBoardText(10, lang),
  };
}
