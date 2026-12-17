import type { BoardItem, Language, MonthlyActionStep as Step } from '../../types/board.ts';
import { catalog } from './catalog.ts';
import { ACTION_META, type FocusTag } from './actionMeta.ts';
import { extractExplicitDurationMinutes, type CatalogAction } from './copy.ts';
import { stamp, type DailyStepMode, type Entry } from './history.ts';
import { resolve } from './resolve.ts';
import { lookupThemeByKey, type SkyContext } from './skyTheme.ts';
import { getTheme, type FocusTheme } from './themesData.ts';

export type RankedCandidate = {
  key: string;
  poolTier: 0 | 1 | 2 | 3;
  subTier: 0 | 1;
  item?: BoardItem;
  step?: Step;
  action?: CatalogAction;
  mode: DailyStepMode;
  partial: boolean;
  isUserStep: boolean;
  ask: string[];
  choice?: string;
  stageScore: number;
  timingScore: number;
  houseScore: number;
  phaseScore: number;
  retroScore: number;
  bodyScore: number;
  skyScore: number;
  noveltyScore: number;
  durationScore: number;
  totalScore: number;
  matchedRetro: boolean;
  matchedBody: boolean;
  matchedPhase: boolean;
};

export type DailyDecision = {
  boardId: string;
  day: string;
  itemId: string;
  stepId: string;
  mode: DailyStepMode;
  actionId: string;
  choice?: string;
  minutes: number;
  themeKey?: string;
  themeMatched: boolean;
  reasonKey: string;
  snapshotAt: string;
  item?: BoardItem;
  step?: Step;
  exact?: Step;
  action?: CatalogAction;
  reflect: boolean;
  partial: boolean;
  ask: string[];
  alternatives: RankedCandidate[];
  winner: RankedCandidate;
};

const LEGACY_PRIORITY = new Set(['focus.B', 'music.B', 'travel.A']);

const TAG_LABEL: Record<FocusTag, [string, string]> = {
  plan: ['planlama', 'planning'],
  simplify: ['sadeleştirme', 'simplifying'],
  practice: ['deneme', 'practice'],
  explore: ['keşif', 'exploration'],
  rest: ['dinlenme', 'rest'],
  review: ['gözden geçirme', 'review'],
  write: ['yazma', 'writing'],
  research: ['araştırma', 'research'],
  communicate: ['iletişim', 'communication'],
  create: ['üretme', 'creating'],
  imagine: ['hayal kurma', 'imagination'],
  connect: ['bağ kurma', 'connection'],
};

function shareTag(a: readonly FocusTag[], b: readonly FocusTag[]): FocusTag | undefined {
  for (const tag of a) {
    if (b.includes(tag)) return tag;
  }
  return undefined;
}

function localDayDiff(dayA: string, dayB: string): number {
  const [y1, m1, d1] = dayA.split('-').map(Number);
  const [y2, m2, d2] = dayB.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 7;
  const utcA = Date.UTC(y1, m1 - 1, d1);
  const utcB = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((utcA - utcB) / 86400000));
}

function isUserStep(s: Step): boolean {
  return s.source === 'custom' || Boolean(s.editedFields?.includes('title'));
}

function computeSkyScores(
  item: BoardItem | undefined,
  action: CatalogAction | undefined,
  sky: SkyContext | null,
  disable: { all?: boolean; house?: boolean; phase?: boolean; retro?: boolean; body?: boolean } = {},
) {
  if (!sky || disable.all) {
    return {
      houseScore: 0,
      phaseScore: 0,
      retroScore: 0,
      bodyScore: 0,
      skyScore: 0,
      matchedRetro: false,
      matchedBody: false,
      matchedPhase: false,
    };
  }

  const tags: readonly FocusTag[] = action ? (ACTION_META[action.action_id]?.tags ?? []) : [];
  const houseScore =
    !disable.house && sky.moonHouseCategory && item?.goalCategory === sky.moonHouseCategory ? 8 : 0;

  const phaseTheme = getTheme('phase', sky.phaseKey);
  const matchedPhase = Boolean(!disable.phase && phaseTheme && shareTag(tags, phaseTheme.tags));
  const phaseScore = matchedPhase ? 5 : 0;

  const retroTheme = sky.activeRetro ? getTheme('retro', sky.activeRetro) : undefined;
  const matchedRetro = Boolean(!disable.retro && retroTheme && shareTag(tags, retroTheme.tags));
  const retroScore = matchedRetro ? 7 : 0;

  // Avoid conflicting direct + retro theme for the same planet when that planet is retrograde
  const bodySuppressedByRetro = sky.activeRetro !== null && sky.activeBodyKey === sky.activeRetro;
  const bodyTheme = !bodySuppressedByRetro ? getTheme('body', sky.activeBodyKey) : undefined;
  const matchedBody = Boolean(!disable.body && bodyTheme && shareTag(tags, bodyTheme.tags));
  const bodyScore = matchedBody ? 5 : 0;

  const activeThemeScore = Math.max(retroScore, bodyScore);
  const skyScore = Math.min(20, houseScore + phaseScore + activeThemeScore);

  return {
    houseScore,
    phaseScore,
    retroScore,
    bodyScore,
    skyScore,
    matchedRetro,
    matchedBody,
    matchedPhase,
  };
}

function scoreCandidate(
  base: Omit<
    RankedCandidate,
    'houseScore' | 'phaseScore' | 'retroScore' | 'bodyScore' | 'skyScore' | 'totalScore' | 'matchedRetro' | 'matchedBody' | 'matchedPhase'
  >,
  sky: SkyContext | null,
  disableSky?: { all?: boolean; house?: boolean; phase?: boolean; retro?: boolean; body?: boolean },
): RankedCandidate {
  const s = computeSkyScores(base.item, base.action, sky, disableSky);
  const totalScore = base.stageScore + base.timingScore + s.skyScore + base.noveltyScore + base.durationScore;
  return { ...base, ...s, totalScore };
}

function compareCandidates(a: RankedCandidate, b: RankedCandidate, boardId: string, day: string): number {
  if (a.poolTier !== b.poolTier) return a.poolTier - b.poolTier;
  if (a.subTier !== b.subTier) return a.subTier - b.subTier;
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
  const aLegacy = a.action && LEGACY_PRIORITY.has(a.action.action_id) ? 0 : 1;
  const bLegacy = b.action && LEGACY_PRIORITY.has(b.action.action_id) ? 0 : 1;
  if (aLegacy !== bLegacy) return aLegacy - bLegacy;
  const hashA = stamp([day, boardId, a.item?.id ?? '', a.step?.id ?? '', a.action?.action_id ?? '']);
  const hashB = stamp([day, boardId, b.item?.id ?? '', b.step?.id ?? '', b.action?.action_id ?? '']);
  return hashA.localeCompare(hashB);
}

function noveltyFor(history: readonly Entry[], itemId: string, actionId: string, day: string): number {
  const prev = history.filter((h) => h.item === itemId && h.action === actionId && h.day <= day).at(-1);
  if (!prev) return 10;
  const diff = localDayDiff(day, prev.day);
  if (diff >= 7) return 10;
  return diff; // 0 if same day, 1..6 for 1..6 days ago
}

function pickDisplayedTheme(
  winner: RankedCandidate,
  sky: SkyContext | null,
): { themeKey?: string; themeMatched: boolean } {
  if (!sky) return { themeKey: undefined, themeMatched: false };
  if (winner.matchedRetro && sky.activeRetro) {
    return { themeKey: `retro:${sky.activeRetro}`, themeMatched: true };
  }
  if (winner.matchedBody && sky.aspect) {
    return { themeKey: `body:${sky.aspect.body}`, themeMatched: true };
  }
  if (winner.matchedPhase) {
    return { themeKey: `phase:${sky.phaseKey}`, themeMatched: true };
  }
  if (winner.matchedBody && !sky.aspect) {
    return { themeKey: `body:moon`, themeMatched: true };
  }
  return { themeKey: `phase:${sky.phaseKey}`, themeMatched: false };
}

export function formatReasonText(
  reasonKey: string,
  lang: Language,
  actionId?: string,
  themeKey?: string,
): string {
  const tr = lang === 'tr';
  if (reasonKey === 'alternative') {
    return tr ? 'Bu hayalin için başka bir öneri istedin.' : 'You asked for another idea for this dream.';
  }
  if (reasonKey === 'different_year') {
    return tr
      ? 'Bu çalışma sadece bugün için. Başka bir yılın planına eklenmeyecek.'
      : 'This session is for today only. It won’t change another year’s plan.';
  }
  if (reasonKey === 'personal') {
    return tr ? 'Bu adımı bu ay için sen yazdın.' : 'You wrote this step for this month.';
  }
  if (reasonKey === 'practice') {
    return tr ? 'Bu çalışma, planındaki adımın küçük bir parçası.' : 'This session covers one part of a larger step.';
  }
  if (reasonKey === 'stage') {
    return tr ? 'Bu ayki planında sırada bu adım var.' : 'This is the next step in your plan this month.';
  }
  if (reasonKey === 'novelty') {
    return tr ? 'Bu hayaline bir süredir dönmedin.' : 'You haven’t visited this dream in a while.';
  }
  if (reasonKey.startsWith('sky:')) {
    const theme = lookupThemeByKey(themeKey ?? reasonKey.slice(4));
    const actionTags = actionId ? (ACTION_META[actionId]?.tags ?? []) : [];
    const commonTag = theme ? shareTag(actionTags, theme.tags) : undefined;
    if (commonTag) {
      const [labelTr, labelEn] = TAG_LABEL[commonTag];
      return tr
        ? `Planına uyan seçenekler arasında bugün ${labelTr} temasını seçtik.`
        : `Of the options that fit your plan, today’s pick focuses on ${labelEn}.`;
    }
    if (theme) {
      return tr
        ? `Planına uyan seçenekler arasında bugün “${theme.title_tr.toLowerCase()}” teması öne çıktı.`
        : `Of the options that fit your plan, today’s pick highlights ${theme.title_en.toLowerCase()}.`;
    }
  }
  return tr ? 'Bu öneri seçtiğin hayale uygun.' : 'This idea fits the dream you chose.';
}

export function rankDailyDecision(params: {
  items: BoardItem[];
  steps: Step[];
  boardId: string;
  day: string;
  year: number;
  v2: boolean;
  sky: SkyContext | null;
  history: Entry[];
  current?: Entry;
  minutes?: number;
  snapshotAt?: string;
}): DailyDecision {
  const { items, steps, boardId, day, year, v2, sky, history, current } = params;
  const minutes = params.minutes ?? current?.minutes ?? 10;
  const month = Number(day.slice(5, 7));
  const sameYear = year === Number(day.slice(0, 4));
  const planned = steps.filter((s) => sameYear && !s.id.startsWith('astro-daily-'));
  const openThisMonth = planned.filter((s) => s.month === month && !s.completed && !s.detachedGoalTitle);

  const eligibleItems = items.filter(
    (i) =>
      i.goalTitle?.trim() &&
      resolve(i.goalTitle).route !== 'skip' &&
      !i.isSelfPortrait &&
      !i.isSticker &&
      !i.achieved &&
      i.goalState !== 'inspiration',
  );
  const isActive = (i: BoardItem) => (v2 ? i.goalState === 'active' : i.goalState !== 'dream');
  const activeOrDreamItems = eligibleItems.filter(
    (i) =>
      !planned.some((s) => s.linkedItemId === i.id) ||
      planned.some((s) => s.linkedItemId === i.id && !s.completed),
  );

  const rawCandidates: Array<
    Omit<
      RankedCandidate,
      'houseScore' | 'phaseScore' | 'retroScore' | 'bodyScore' | 'skyScore' | 'totalScore' | 'matchedRetro' | 'matchedBody' | 'matchedPhase'
    >
  > = [];

  // Helper to build eligible catalog actions for a dream + optional stage
  function eligibleActionsFor(item: BoardItem, stage: string | undefined, choiceOverride?: string) {
    const r = resolve(
      item.goalTitle ?? '',
      item.kindSource === 'manual' ? item.planKind : undefined,
      choiceOverride,
      item.goalWhy,
    );
    const topic = r.topics[0];
    const finishedStages = planned
      .filter((s) => s.completed && s.linkedItemId === item.id)
      .map((s) => s.templateKey?.split('.').at(-1));

    let pool = catalog.filter(
      (a) =>
        a.topic === topic &&
        r.route === 'match' &&
        a.plan_kinds.split(',').includes(r.kind) &&
        (!stage || a.stage_codes.split(',').includes(stage)) &&
        (a.repeatable === '1' || !a.stage_codes.split(',').some((st) => finishedStages.includes(st))) &&
        (a.guard !== 'fiction' || /roman|novel|kurgu|fiction/i.test(item.goalTitle ?? '')) &&
        (a.guard !== 'shared_project' || !/kutla|celebrat/i.test(item.goalTitle ?? '')) &&
        (a.repeatable === '1' || !history.some((h) => h.item === item.id && h.done && h.action === a.action_id)),
    );
    if (!pool.length && stage === 'feedback' && r.kind === 'project') {
      pool = catalog.filter((a) => a.action_id === 'project.C');
    }
    return { r, pool };
  }

  // Build candidates from all eligible items & their open steps
  for (const item of activeOrDreamItems) {
    const active = isActive(item);
    const choice = current?.item === item.id ? current.choice : undefined;
    const itemOpenSteps = active ? openThisMonth.filter((s) => s.linkedItemId === item.id) : [];

    if (itemOpenSteps.length > 0 && sameYear) {
      for (const step of itemOpenSteps) {
        const userOwned = isUserStep(step);
        const explicitMins = extractExplicitDurationMinutes(step.title);
        const isTimedManual = userOwned && explicitMins !== null;

        if (userOwned) {
          const mode: DailyStepMode = isTimedManual ? 'practice' : 'exact';
          const actionKey = `exact.${step.id}`;
          rawCandidates.push({
            key: `step:${item.id}:${step.id}:${actionKey}`,
            poolTier: 0,
            subTier: 0,
            item,
            step,
            action: undefined,
            mode,
            partial: isTimedManual,
            isUserStep: true,
            ask: [],
            choice,
            stageScore: 35,
            timingScore: 25,
            noveltyScore: noveltyFor(history, item.id, actionKey, day),
            durationScore: isTimedManual ? 5 : 10,
          });
        } else {
          const stage = step.templateKey?.split('.').at(-1);
          const { r, pool } = eligibleActionsFor(item, stage, choice);
          if (pool.length > 0) {
            for (const act of pool) {
              rawCandidates.push({
                key: `step:${item.id}:${step.id}:${act.action_id}`,
                poolTier: 0,
                subTier: 1,
                item,
                step,
                action: act,
                mode: 'practice',
                partial: false,
                isUserStep: false,
                ask: [],
                choice,
                stageScore: stage ? 35 : 25,
                timingScore: 25,
                noveltyScore: noveltyFor(history, item.id, act.action_id, day),
                durationScore: 10,
              });
            }
          } else {
            const explorePool = catalog.filter((a) => a.topic === 'explore' && (a.guard !== 'image' || item.src));
            for (const act of explorePool) {
              rawCandidates.push({
                key: `reflect:${item.id}:${step.id}:${act.action_id}`,
                poolTier: 2,
                subTier: 1,
                item,
                step,
                action: act,
                mode: 'reflect',
                partial: false,
                isUserStep: false,
                ask: r.route === 'ask' ? r.topics : [],
                choice,
                stageScore: 15,
                timingScore: 0,
                noveltyScore: noveltyFor(history, item.id, act.action_id, day),
                durationScore: 10,
              });
            }
          }
        }
      }
    } else {
      const { r, pool } = eligibleActionsFor(item, undefined, choice);
      if (active && sameYear && pool.length > 0) {
        for (const act of pool) {
          rawCandidates.push({
            key: `prep:${item.id}::${act.action_id}`,
            poolTier: 1,
            subTier: 0,
            item,
            step: undefined,
            action: act,
            mode: 'practice',
            partial: false,
            isUserStep: false,
            ask: [],
            choice,
            stageScore: 25,
            timingScore: 15,
            noveltyScore: noveltyFor(history, item.id, act.action_id, day),
            durationScore: 10,
          });
        }
      } else {
        const explorePool =
          pool.length > 0
            ? pool
            : catalog.filter((a) => a.topic === 'explore' && (a.guard !== 'image' || item.src));
        for (const act of explorePool) {
          rawCandidates.push({
            key: `reflect:${item.id}::${act.action_id}`,
            poolTier: 2,
            subTier: 0,
            item,
            step: undefined,
            action: act,
            mode: 'reflect',
            partial: false,
            isUserStep: false,
            ask: r.route === 'ask' ? r.topics : [],
            choice,
            stageScore: pool.length > 0 ? 25 : 15,
            timingScore: 0,
            noveltyScore: noveltyFor(history, item.id, act.action_id, day),
            durationScore: 10,
          });
        }
      }
    }
  }

  // Unlinked manual steps in current month (Pool 0, subTier 0 — title shown under "Aylık Planından")
  if (sameYear) {
    const unlinkedManualSteps = openThisMonth.filter((s) => !s.linkedItemId && isUserStep(s));
    for (const step of unlinkedManualSteps) {
      const explicitMins = extractExplicitDurationMinutes(step.title);
      const isTimedManual = explicitMins !== null;
      const actionKey = `exact.${step.id}`;
      rawCandidates.push({
        key: `manual::${step.id}:${actionKey}`,
        poolTier: 0,
        subTier: 0,
        item: undefined,
        step,
        action: undefined,
        mode: isTimedManual ? 'practice' : 'exact',
        partial: isTimedManual,
        isUserStep: true,
        ask: [],
        choice: undefined,
        stageScore: 35,
        timingScore: 25,
        noveltyScore: noveltyFor(history, '', actionKey, day),
        durationScore: isTimedManual ? 5 : 10,
      });
    }
  }

  // Empty board fallback (Pool 3)
  if (rawCandidates.length === 0) {
    const fallbackAction = catalog.find((a) => a.action_id === 'explore.B') ?? catalog[0];
    rawCandidates.push({
      key: `empty:::${fallbackAction.action_id}`,
      poolTier: 3,
      subTier: 0,
      item: undefined,
      step: undefined,
      action: fallbackAction,
      mode: 'reflect',
      partial: false,
      isUserStep: false,
      ask: [],
      choice: undefined,
      stageScore: 15,
      timingScore: 0,
      noveltyScore: 10,
      durationScore: 10,
    });
  }

  // Score all candidates with sky context
  const scored = rawCandidates.map((c) => scoreCandidate(c, sky));
  scored.sort((a, b) => compareCandidates(a, b, boardId, day));

  // Respect valid saved daily selection if item/step/action is still eligible
  const savedMatch = current
    ? scored.find((c) => {
        const cItemId = c.item?.id ?? '';
        const cActionId = c.isUserStep && c.step ? `exact.${c.step.id}` : (c.action?.action_id ?? '');
        return cItemId === current.item && cActionId === current.action;
      })
    : undefined;

  const winner = savedMatch ?? scored[0];
  const winnerItemId = winner.item?.id ?? '';
  const winnerActionId = winner.isUserStep && winner.step ? `exact.${winner.step.id}` : (winner.action?.action_id ?? '');

  // Alternatives: only within same dream & eligible stage, excluding current action, never for exact user steps
  const alternatives =
    winner.mode === 'exact' || !winner.item
      ? []
      : scored.filter(
          (c) =>
            c.item?.id === winner.item?.id &&
            c.step?.id === winner.step?.id &&
            c.action &&
            c.action.action_id !== winnerActionId,
        );

  const { themeKey, themeMatched } = pickDisplayedTheme(winner, sky);

  // Causal "Why this step?" explanation
  let reasonKey = 'fit';
  if (current?.alternative && savedMatch) {
    reasonKey = 'alternative';
  } else if (!sameYear) {
    reasonKey = 'different_year';
  } else {
    // Re-rank the same pool with sky scores zeroed
    const samePoolRaw = rawCandidates.filter(
      (c) => c.poolTier === winner.poolTier && c.subTier === winner.subTier,
    );
    const noSkyRanked = samePoolRaw.map((c) => scoreCandidate(c, sky, { all: true }));
    noSkyRanked.sort((a, b) => compareCandidates(a, b, boardId, day));
    const skyChangedWinner = noSkyRanked[0]?.key !== winner.key && !savedMatch;

    if (skyChangedWinner && sky) {
      // Identify single causal sky factor by leave-one-out
      const checkCausal = (flag: 'retro' | 'body' | 'phase' | 'house') => {
        const test = samePoolRaw.map((c) => scoreCandidate(c, sky, { [flag]: true }));
        test.sort((a, b) => compareCandidates(a, b, boardId, day));
        return test[0]?.key !== winner.key;
      };
      if (winner.matchedRetro && sky.activeRetro && checkCausal('retro')) {
        reasonKey = `sky:retro:${sky.activeRetro}`;
      } else if (winner.matchedBody && checkCausal('body')) {
        reasonKey = `sky:body:${sky.activeBodyKey}`;
      } else if (winner.matchedPhase && checkCausal('phase')) {
        reasonKey = `sky:phase:${sky.phaseKey}`;
      } else if (winner.houseScore > 0 && checkCausal('house')) {
        reasonKey = themeKey ? `sky:${themeKey}` : 'sky:house';
      } else if (themeKey && themeMatched) {
        reasonKey = `sky:${themeKey}`;
      }
    }

    if (reasonKey === 'fit') {
      if (winner.isUserStep && winner.mode === 'exact') {
        reasonKey = 'personal';
      } else if (winner.partial) {
        reasonKey = 'practice';
      } else if (winner.step) {
        reasonKey = 'stage';
      } else {
        const hasRealPriorHistory = history.some((h) => h.day < day);
        const otherRecentlySeen =
          hasRealPriorHistory &&
          samePoolRaw.some((c) => c.item?.id !== winnerItemId && c.noveltyScore < winner.noveltyScore);
        reasonKey = otherRecentlySeen ? 'novelty' : 'fit';
      }
    }
  }

  return {
    boardId,
    day,
    itemId: winnerItemId,
    stepId: winner.step?.id ?? '',
    mode: winner.mode,
    actionId: winnerActionId,
    choice: winner.choice,
    minutes,
    themeKey,
    themeMatched,
    reasonKey,
    snapshotAt: params.snapshotAt ?? current?.snapshotAt ?? new Date().toISOString(),
    item: winner.item,
    step: winner.step,
    exact: winner.mode === 'exact' ? winner.step : undefined,
    action: winner.action,
    reflect: winner.mode === 'reflect',
    partial: winner.partial,
    ask: winner.ask,
    alternatives,
    winner,
  };
}

export function getThemeDisplay(themeKey: string | undefined): FocusTheme | undefined {
  return lookupThemeByKey(themeKey);
}
