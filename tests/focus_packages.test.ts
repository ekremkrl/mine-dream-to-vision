import test from 'node:test';
import assert from 'node:assert/strict';
import type { BoardItem, MonthlyActionStep } from '../src/types/board.ts';
import {
  canExtend,
  createOpenClock,
  createTimedClock,
  elapsedTime,
  extendClock,
  focusTimeLabel,
  formatFocusStartLabel,
  parseMinutesInput,
  progressFraction,
  remainingTime,
  toggleFocus,
} from '../src/utils/focusClock.ts';
import {
  clearFocusPrefs,
  loadFocusPref,
  loadTimedFocusPref,
  saveFocusPref,
} from '../src/utils/focusPrefs.ts';
import { clearAudioBufferCacheForTests, createMixer } from '../src/utils/focusAudio.ts';
import { catalog } from '../src/utils/dailyActions/catalog.ts';
import { ACTION_META } from '../src/utils/dailyActions/actionMeta.ts';
import { FOCUS_THEMES } from '../src/utils/dailyActions/themesData.ts';
import {
  extractExplicitDurationMinutes,
  isPartialForStepTitle,
  resolveActionText,
  resolveEmptyBoardText,
} from '../src/utils/dailyActions/copy.ts';
import {
  buildSkyContext,
  computeMoonAspect,
  computeOuterPlanets,
  getMoonPhaseKey,
  getWholeSignMoonHouse,
  HOUSE_CATEGORIES,
  isSunSignCuspUncertain,
  shortestArcDeg,
  type SkyContext,
} from '../src/utils/dailyActions/skyTheme.ts';
import { formatReasonText, rankDailyDecision } from '../src/utils/dailyActions/rank.ts';
import {
  clearDaily,
  findCompletedEntryForDay,
  historyFor,
  save,
} from '../src/utils/dailyActions/history.ts';

function makePhoto(goalTitle: string, id = 'item-1', extra: Partial<BoardItem> = {}): BoardItem {
  return {
    id,
    type: 'image',
    goalTitle,
    goalState: 'active',
    goalCategory: 'growth',
    src: 'data:image/png;base64,iVBORw0KGgo=',
    ...extra,
  } as BoardItem;
}

test('Focus Paket A: Clock validation (T04-T11), open-ended elapsed, extensions & prefs', () => {
  // T04: Valid inputs & HH:MM:SS formatting at >= 60 min
  for (const m of [1, 2, 4, 5, 6, 9, 10, 11, 14, 15, 16, 37, 60, 120, 179, 180]) {
    assert.equal(parseMinutesInput(String(m)), m);
  }
  assert.equal(focusTimeLabel(60 * 60000, 'timed'), '01:00:00');
  assert.equal(focusTimeLabel(120 * 60000, 'timed'), '02:00:00');
  assert.equal(focusTimeLabel(59 * 60000 + 59000, 'timed'), '59:59');
  assert.equal(formatFocusStartLabel(1, 'en'), 'Focus for 1 minute');
  assert.equal(formatFocusStartLabel(37, 'en'), 'Focus for 37 minutes');
  assert.equal(formatFocusStartLabel(37, 'tr'), '37 dakika odaklan');

  // T05: Reject invalid inputs
  for (const bad of ['', ' ', '0', '-1', '1.5', '1e2', 'NaN', '181', 'Infinity', '5dk', '10.0']) {
    assert.equal(parseMinutesInput(bad), null, `Should reject "${bad}"`);
  }

  // T06: Per-entry preference isolation & defaults (astro=10, plan=15, free=10)
  clearFocusPrefs();
  assert.equal(loadTimedFocusPref('astro'), 10);
  assert.equal(loadTimedFocusPref('plan'), 15);
  assert.deepEqual(loadFocusPref('free'), { mode: 'timed', minutes: 10 });
  saveFocusPref('astro', { mode: 'timed', minutes: 37 });
  assert.equal(loadTimedFocusPref('astro'), 37);
  assert.equal(loadTimedFocusPref('plan'), 15); // Other entry untouched
  saveFocusPref('free', { mode: 'open' });
  assert.deepEqual(loadFocusPref('free'), { mode: 'open' });
  // Open mode rejected for astro/plan
  assert.equal(saveFocusPref('astro', { mode: 'open' }), false);
  clearFocusPrefs();

  // T07: 15 min started, 4 min elapsed, +5 and +10 => remaining 26 min, total 30 min, progress 4/30
  const t0 = 1_700_000_000_000;
  let c = createTimedClock(15, t0);
  const t4 = t0 + 4 * 60000;
  c = extendClock(c, 5, t4)!;
  c = extendClock(c, 10, t4)!;
  assert.equal(c.totalMs, 30 * 60000);
  assert.equal(remainingTime(c, t4), 26 * 60000);
  assert.ok(Math.abs(progressFraction(c, t4) - 4 / 30) < 1e-9);

  // T08: 15 min started, 4 min paused, +5 added, wait 8 min while paused => remaining 16 min
  let c2 = createTimedClock(15, t0);
  c2 = toggleFocus(c2, t0 + 4 * 60000); // paused at 11 min remaining
  assert.equal(c2.until, null);
  c2 = extendClock(c2, 5, t0 + 4 * 60000)!;
  assert.equal(c2.until, null); // stays paused!
  const tAfterPause = t0 + 12 * 60000;
  assert.equal(remainingTime(c2, tAfterPause), 16 * 60000);
  c2 = toggleFocus(c2, tAfterPause); // resume
  assert.equal(remainingTime(c2, tAfterPause + 60000), 15 * 60000);

  // T09: 178 min & 180 min => +5 and +10 disabled, no silent clamping
  const c178 = createTimedClock(178, t0);
  assert.equal(canExtend(c178, 5), false);
  assert.equal(canExtend(c178, 10), false);
  assert.equal(extendClock(c178, 5, t0), null);
  const c180 = createTimedClock(180, t0);
  assert.equal(canExtend(c180, 5), false);

  // T10: Finished clock -> 5 more minutes restarts cleanly
  const cFin = createTimedClock(5, t0);
  const tEnd = t0 + 5 * 60000;
  assert.equal(remainingTime(cFin, tEnd), 0);
  const cRestart = extendClock(cFin, 5, tEnd, true)!;
  assert.equal(cRestart.totalMs, 10 * 60000);
  assert.equal(remainingTime(cRestart, tEnd), 5 * 60000);
  assert.notEqual(cRestart.until, null);

  // T11: Open-ended mode 2h 7m running, 7m paused, 3m resumed => 02:10:00
  let oc = createOpenClock(t0);
  const tPause = t0 + (2 * 60 + 7) * 60000;
  oc = toggleFocus(oc, tPause);
  assert.equal(oc.startedAt, null);
  const tResume = tPause + 7 * 60000;
  assert.equal(elapsedTime(oc, tResume), (2 * 60 + 7) * 60000);
  oc = toggleFocus(oc, tResume);
  const tDone = tResume + 3 * 60000;
  assert.equal(elapsedTime(oc, tDone), (2 * 60 + 10) * 60000);
  assert.equal(focusTimeLabel(elapsedTime(oc, tDone), 'open'), '02:10:00');
});

test('Focus Paket A: Audio deadline decoupling (T13-T17) & open-ended playback', async () => {
  clearAudioBufferCacheForTests();
  let fetchCount = 0;
  let decodeCount = 0;
  let stopCalls = 0;
  let cancelCalls = 0;
  let linearRamps: Array<{ v: number; t: number }> = [];
  let startedNodes = 0;
  let pendingFetchResolve: ((bytes: ArrayBuffer) => void) | null = null;

  class MockGainParam {
    value = 1;
    setValueAtTime(v: number) {
      this.value = v;
    }
    linearRampToValueAtTime(v: number, t: number) {
      linearRamps.push({ v, t });
    }
    exponentialRampToValueAtTime() {}
    setTargetAtTime(v: number) {
      this.value = v;
    }
    cancelScheduledValues() {
      cancelCalls++;
    }
  }

  class MockAudioContext {
    currentTime = 10;
    state: AudioContextState = 'running';
    destination = {};
    createGain() {
      return { gain: new MockGainParam(), connect: (n: unknown) => n, disconnect: () => {} };
    }
    createDynamicsCompressor() {
      return {
        threshold: { value: 0 },
        ratio: { value: 0 },
        knee: { value: 0 },
        attack: { value: 0 },
        connect: (n: unknown) => n,
      };
    }
    createBuffer(_ch: number, len: number, rate: number) {
      const data = new Float32Array(len);
      return {
        duration: len / rate,
        numberOfChannels: 1,
        sampleRate: rate,
        getChannelData: () => data,
      };
    }
    createBufferSource() {
      return {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        onended: null,
        connect: (n: unknown) => n,
        disconnect: () => {},
        start: () => {
          startedNodes++;
        },
        stop: () => {
          stopCalls++;
        },
      };
    }
    createOscillator() {
      return {
        frequency: { value: 0 },
        connect: (n: unknown) => n,
        start: () => {},
        stop: () => {},
      };
    }
    async decodeAudioData() {
      decodeCount++;
      return this.createBuffer(1, 32000 * 5, 32000);
    }
    async resume() {
      this.state = 'running';
    }
    async close() {
      this.state = 'closed';
    }
  }

  const fastFetch = (async () => {
    fetchCount++;
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(64) } as unknown as Response;
  }) as typeof fetch;

  // T13: 4 layers active, extend +10m before old deadline -> zero node.stop, zero new fetch/decode, deadline moved
  const mixer = createMixer({
    fetchFn: fastFetch,
    AudioContextCtor: MockAudioContext as unknown as typeof AudioContext,
  });
  const mix4 = {
    volume: 75,
    muted: false,
    layers: { rain: 60, sea: 50, piano: 40, fire: 45 },
  };
  mixer.update(mix4, 60000); // 1 min
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(startedNodes, 4);
  assert.equal(stopCalls, 0);
  const fetchesBeforeExtend = fetchCount;
  const decodesBeforeExtend = decodeCount;

  linearRamps = [];
  mixer.setDuration(11 * 60000); // extend +10m
  assert.ok(cancelCalls > 0);
  assert.equal(stopCalls, 0);
  assert.equal(fetchCount, fetchesBeforeExtend);
  assert.equal(decodeCount, decodesBeforeExtend);
  assert.ok(linearRamps.some((r) => r.v === 0 && r.t > 600));
  mixer.close(false);

  // T14: Delayed fetch -> extend -> close before fetch resolves -> late layer NEVER starts
  clearAudioBufferCacheForTests();
  startedNodes = 0;
  const slowFetch = (async () => {
    const bytes = await new Promise<ArrayBuffer>((res) => {
      pendingFetchResolve = res;
    });
    return { ok: true, arrayBuffer: async () => bytes } as unknown as Response;
  }) as typeof fetch;

  const mixer2 = createMixer({
    fetchFn: slowFetch,
    AudioContextCtor: MockAudioContext as unknown as typeof AudioContext,
  });
  mixer2.update({ volume: 70, muted: false, layers: { birds: 60 } }, 60000);
  mixer2.setDuration(660000);
  mixer2.close(false);
  pendingFetchResolve?.(new ArrayBuffer(64));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(startedNodes, 0);
  assert.equal(mixer2.isClosed(), true);

  // Open-ended mode (ms = null): no finite ramp-to-0 scheduled
  linearRamps = [];
  const mixerOpen = createMixer({
    fetchFn: fastFetch,
    AudioContextCtor: MockAudioContext as unknown as typeof AudioContext,
  });
  mixerOpen.update({ volume: 70, muted: false, layers: { rain: 60 } }, null);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(linearRamps.some((r) => r.v === 0), false);
  assert.equal(await mixerOpen.resume(null), true);
  assert.equal(await mixerOpen.resume(0), false);
  mixerOpen.close(false);
});

test('Focus Paket B: Copy matrix across 90 families x 180 minutes x 2 languages (D01-D06)', () => {
  assert.equal(Object.keys(ACTION_META).length, 90);
  const byId = new Map(catalog.map((a) => [a.action_id, a]));

  // D01: focus.B for 2, 5, 10, 15, 37 min
  const focusB = byId.get('focus.B')!;
  assert.equal(resolveActionText(focusB, 2, 'tr'), ACTION_META['focus.B'].micro_tr);
  assert.equal(resolveActionText(focusB, 5, 'tr'), focusB.tr_5);
  assert.equal(resolveActionText(focusB, 10, 'tr'), focusB.tr_10);
  assert.equal(resolveActionText(focusB, 15, 'tr'), focusB.tr_15);
  assert.equal(resolveActionText(focusB, 37, 'tr'), ACTION_META['focus.B'].custom_tr);

  // D02: reading.B -> 12+3 only at 15 min; 13 & 45 use custom copy without conflicting durations
  const readingB = byId.get('reading.B')!;
  assert.ok(resolveActionText(readingB, 15, 'tr').includes('12'));
  assert.equal(resolveActionText(readingB, 13, 'tr').includes('12'), false);
  assert.equal(resolveActionText(readingB, 45, 'tr').includes('12'), false);
  assert.equal(resolveActionText(readingB, 45, 'en'), ACTION_META['reading.B'].custom_en);

  // D03: language.C at 30 min preserves core 1-minute recording verbatim
  const langC = byId.get('language.C')!;
  assert.equal(resolveActionText(langC, 30, 'tr'), langC.tr_15);
  assert.ok(resolveActionText(langC, 30, 'tr').includes('Bir dakikalık'));
  assert.ok(resolveActionText(langC, 30, 'en').includes('for a minute'));

  // D04: All 90 x 180 x 2 = 32,400 combinations defined and clean
  let checked = 0;
  for (const act of catalog) {
    for (const lang of ['tr', 'en'] as const) {
      for (let m = 1; m <= 180; m++) {
        const text = resolveActionText(act, m, lang);
        assert.ok(text && text.trim().length > 5 && text !== '-', `${act.action_id} ${lang} ${m}`);
        checked++;
      }
    }
  }
  assert.equal(checked, 32400);

  // D05: Manual step with explicit duration
  assert.equal(extractExplicitDurationMinutes('60 dk derin çalışma'), 60);
  assert.equal(extractExplicitDurationMinutes('2 saat koşu'), 120);
  assert.equal(isPartialForStepTitle('60 dk derin çalışma', 5), true);
  assert.equal(isPartialForStepTitle('60 dk derin çalışma', 60), false);

  // D06: Empty board copy
  assert.equal(
    resolveEmptyBoardText(3, 'tr'),
    'Bu yıl daha çok yaşamak istediğin bir duyguyu seç.',
  );
  assert.equal(
    resolveEmptyBoardText(3, 'en'),
    'Pick one feeling you’d like more of this year.',
  );
  assert.ok(resolveEmptyBoardText(25, 'tr').length > 10);
});

test('Focus Paket C: Sky engine (A01-A06) & unified causal ranking (S01-S07)', () => {
  // A01: Whole-sign house anchors (rising, reliable sun, uncertain cusp sun)
  const withRising = getWholeSignMoonHouse('taurus', {
    hasBirthTime: true,
    ascendant: { sign: 'aries' },
    sun: { sign: 'leo' },
  });
  assert.equal(withRising.anchor, 'rising');
  assert.equal(withRising.house, 2);
  assert.equal(withRising.category, 'finance');

  const withSunOnly = getWholeSignMoonHouse('taurus', {
    hasBirthTime: false,
    ascendant: null,
    sun: { sign: 'aries' },
  });
  assert.equal(withSunOnly.anchor, 'sun');
  assert.equal(withSunOnly.house, 2);

  const cuspUncertain = getWholeSignMoonHouse(
    'taurus',
    { hasBirthTime: false, ascendant: null, sun: { sign: 'aries' } },
    true,
  );
  assert.equal(cuspUncertain.anchor, 'none');
  assert.equal(cuspUncertain.house, null);
  assert.equal(cuspUncertain.category, null);
  // Real cusp date check (March 20 equinox)
  assert.equal(isSunSignCuspUncertain('1995-03-21', false), true);
  assert.equal(isSunSignCuspUncertain('1995-03-21', true), false);

  // A02: Shortest arc & 3 deg orb threshold (inclusive <= 3, exclusive > 3)
  assert.equal(shortestArcDeg(359, 1), 2);
  const hit3 = computeMoonAspect(10, { sun: 13 });
  assert.equal(hit3?.body, 'sun');
  assert.equal(hit3?.angle, 0);
  const miss301 = computeMoonAspect(10, { sun: 13.01 });
  assert.equal(miss301, null);
  const hit120 = computeMoonAspect(0, { jupiter: 122.5 });
  assert.equal(hit120?.angle, 120);
  // Fixed tie-break order: sun beats mercury at equal orb
  const tie = computeMoonAspect(100, { mercury: 102, sun: 102 });
  assert.equal(tie?.body, 'sun');

  // A03: All 8 moon phase boundaries (0, 360, two sides of each 22.5 + 45k)
  assert.equal(getMoonPhaseKey(0), 'new_moon');
  assert.equal(getMoonPhaseKey(360), 'new_moon');
  assert.equal(getMoonPhaseKey(22.49), 'new_moon');
  assert.equal(getMoonPhaseKey(22.5), 'waxing_crescent');
  assert.equal(getMoonPhaseKey(67.49), 'waxing_crescent');
  assert.equal(getMoonPhaseKey(67.5), 'first_quarter');
  assert.equal(getMoonPhaseKey(112.5), 'waxing_gibbous');
  assert.equal(getMoonPhaseKey(157.5), 'full_moon');
  assert.equal(getMoonPhaseKey(202.5), 'waning_gibbous');
  assert.equal(getMoonPhaseKey(247.5), 'last_quarter');
  assert.equal(getMoonPhaseKey(292.5), 'balsamic');
  assert.equal(getMoonPhaseKey(337.5), 'new_moon');

  // A06: 10 bodies, 4 retros, 8 phases, 12 houses complete & free of %/certainty claims
  assert.equal(FOCUS_THEMES.filter((t) => t.group === 'body').length, 10);
  assert.equal(FOCUS_THEMES.filter((t) => t.group === 'retro').length, 4);
  assert.equal(FOCUS_THEMES.filter((t) => t.group === 'phase').length, 8);
  assert.equal(Object.keys(HOUSE_CATEGORIES).length, 12);
  for (const th of FOCUS_THEMES) {
    assert.equal(th.text_tr.includes('%'), false);
    assert.equal(th.text_en.includes('%'), false);
  }
  const outer = computeOuterPlanets(new Date('2026-12-17T12:00:00Z'));
  assert.equal(typeof outer.saturn, 'number');

  // S02: Mercury retro selects review over practice when other scores are equal, and causal reason explains it
  const skyMercuryRetro: SkyContext = {
    phaseKey: 'new_moon', // tags: plan, imagine (neither review nor practice)
    aspect: null,
    activeBodyKey: 'moon', // tags: rest, imagine
    activeRetro: 'mercury', // tags: review, write
    moonHouse: null,
    moonHouseCategory: null,
    houseAnchor: 'none',
    outerLongitudes: {},
  };
  // Use a dream with both review and practice actions in the same stage: music.B (practice,create) vs music.C (review,research)
  const musicDream = makePhoto('Kendi şarkımı üretmek', 'd-music', { goalCategory: 'growth' });
  const stageStep: MonthlyActionStep = {
    id: 'st-music',
    title: 'İlk taslak',
    linkedItemId: 'd-music',
    category: 'growth',
    month: 6,
    source: 'board-stage',
    templateKey: 'project.refine',
    completed: false,
  };
  const decRetro = rankDailyDecision({
    items: [musicDream],
    steps: [stageStep],
    boardId: 'b1',
    day: '2027-06-10',
    year: 2027,
    v2: true,
    sky: skyMercuryRetro,
    history: [],
  });
  assert.equal(decRetro.actionId, 'music.C'); // review tag matched Mercury retro (+7)
  assert.equal(decRetro.reasonKey, 'sky:retro:mercury');
  assert.ok(decRetro.winner.skyScore <= 20);
  assert.ok(formatReasonText(decRetro.reasonKey, 'tr', decRetro.actionId, decRetro.themeKey).includes('gözden geçirme'));

  const decNoSky = rankDailyDecision({
    items: [musicDream],
    steps: [stageStep],
    boardId: 'b1',
    day: '2027-06-10',
    year: 2027,
    v2: true,
    sky: null,
    history: [],
  });
  assert.equal(decNoSky.actionId, 'music.B'); // legacy default without Mercury retro

  // S03: User-edited open step today beats higher-sky system alternative
  const otherDream = makePhoto('İtalya seyahati', 'd-travel', { goalCategory: 'travel' });
  const customStep: MonthlyActionStep = {
    id: 'st-custom',
    title: 'Stüdyo saatini netleştir',
    linkedItemId: 'd-music',
    category: 'growth',
    month: 6,
    source: 'custom',
    completed: false,
  };
  const travelSysStep: MonthlyActionStep = {
    id: 'st-travel',
    title: 'Rota bak',
    linkedItemId: 'd-travel',
    category: 'travel',
    month: 6,
    source: 'board-stage',
    templateKey: 'trip.route',
    completed: false,
  };
  const skyForTravel: SkyContext = {
    phaseKey: 'waxing_crescent',
    aspect: { body: 'jupiter', angle: 120, orb: 1.0 },
    activeBodyKey: 'jupiter',
    activeRetro: null,
    moonHouse: 9,
    moonHouseCategory: 'travel',
    houseAnchor: 'rising',
    outerLongitudes: {},
  };
  const decPersonal = rankDailyDecision({
    items: [otherDream, musicDream],
    steps: [travelSysStep, customStep],
    boardId: 'b1',
    day: '2027-06-10',
    year: 2027,
    v2: true,
    sky: skyForTravel,
    history: [],
  });
  assert.equal(decPersonal.itemId, 'd-music');
  assert.equal(decPersonal.mode, 'exact');
  assert.equal(decPersonal.reasonKey, 'personal');

  // S07: Deleted/achieved item is NOT kept even if saved in current
  const achievedMusic = makePhoto('Kendi şarkımı üretmek', 'd-music', { achieved: true });
  const decAfterAchieved = rankDailyDecision({
    items: [achievedMusic, otherDream],
    steps: [travelSysStep],
    boardId: 'b1',
    day: '2027-06-10',
    year: 2027,
    v2: true,
    sky: skyForTravel,
    history: [],
    current: { day: '2027-06-10', item: 'd-music', action: 'music.B', minutes: 10 },
  });
  assert.equal(decAfterAchieved.itemId, 'd-travel');

  // A04: buildSkyContext without outer planets still works
  const partialSky = buildSkyContext(null, null);
  assert.equal(partialSky, null);
});

test('Focus Paket C: History 1..180 persistence, completion proof preservation & privacy wipe (P06-P07)', () => {
  clearDaily();
  save('board-a', {
    day: '2027-06-10',
    item: 'i1',
    action: 'focus.B',
    minutes: 37,
    done: 'astro-daily-2027-06-10',
    proof: 'abc123',
    created: true,
  });
  // Invalid minute rejected (not stored even in memory)
  assert.equal(
    save('board-a', { day: '2027-06-10', item: 'i1', action: 'focus.C', minutes: 181 }),
    false,
  );
  const rows = historyFor('board-a', '2027-06-10');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].minutes, 37);
  assert.equal(findCompletedEntryForDay('board-a', '2027-06-10')?.proof, 'abc123');

  // Board-specific clear preserves other boards
  save('board-b', { day: '2027-06-10', item: 'i2', action: 'reading.B', minutes: 15 });
  clearDaily('board-a');
  assert.equal(historyFor('board-a', '2027-06-10').length, 0);
  assert.equal(historyFor('board-b', '2027-06-10').length, 1);
  clearDaily();
  assert.equal(historyFor('board-b', '2027-06-10').length, 0);
});

import {
  computeInspectorDesktopPos,
  computeInspectorPopoverPos,
  computeTourCardPos,
  rectOverlapArea,
  resolveTourTargetPhotoId,
} from '../src/utils/studioOverlayPosition.ts';

test('Onboarding & Inspector Regression (BUG-01, BUG-02, BUG-03): safe positioning, ID targeting & zero overlap', () => {
  // BUG-01: Photo near top chrome (TopBar + preview banner -> safeTop = 112) must NEVER clip behind top chrome
  const nearTop = computeInspectorDesktopPos({
    viewport: { width: 1366, height: 768 },
    bar: { width: 420, height: 46 },
    itemRect: { left: 200, top: 120, right: 460, bottom: 320 },
    safeTop: 112,
    safeBottom: 688,
  });
  assert.ok(nearTop.top >= 112, `Expected top >= 112, got ${nearTop.top}`);
  assert.equal(nearTop.placement, 'below');
  assert.equal(nearTop.top, 332);

  // BUG-01: Photo in middle of canvas -> places above photo cleanly above safeTop
  const midCanvas = computeInspectorDesktopPos({
    viewport: { width: 1366, height: 768 },
    bar: { width: 420, height: 46 },
    itemRect: { left: 500, top: 300, right: 760, bottom: 520 },
    safeTop: 112,
    safeBottom: 688,
  });
  assert.equal(midCanvas.placement, 'above');
  assert.equal(midCanvas.top, 300 - 12 - 46);
  assert.ok(midCanvas.left >= 12 && midCanvas.left + 420 <= 1366 - 12);

  // BUG-01: Tall photo spanning entire vertical viewport -> falls back to safe top band (still >= safeTop)
  const tallPhoto = computeInspectorDesktopPos({
    viewport: { width: 1366, height: 768 },
    bar: { width: 420, height: 46 },
    itemRect: { left: 400, top: 90, right: 900, bottom: 710 },
    safeTop: 112,
    safeBottom: 688,
  });
  assert.equal(tallPhoto.placement, 'top-safe');
  assert.equal(tallPhoto.top, 112);

  // Top-right photo: inspector must never cover the floating #canvas-studio-controls pill
  // (live QA measured bar 721..1344 x 158..204 vs controls 1017..1404 x 135..175 at 1440x900)
  const controls = { left: 1017, top: 135, right: 1404, bottom: 175 };
  const topRight = computeInspectorDesktopPos({
    viewport: { width: 1440, height: 900 },
    bar: { width: 623, height: 46 },
    itemRect: { left: 960, top: 216, right: 1105, bottom: 400 },
    safeTop: 71,
    safeBottom: 760,
    avoidRects: [controls],
  });
  assert.equal(
    rectOverlapArea(
      { left: topRight.left, top: topRight.top, right: topRight.left + 623, bottom: topRight.top + 46 },
      controls
    ),
    0
  );
  assert.ok(topRight.left >= 12 && topRight.left + 623 <= 1440 - 12);

  // Without blockers the original anchoring is unchanged
  const noBlock = computeInspectorDesktopPos({
    viewport: { width: 1366, height: 768 },
    bar: { width: 420, height: 46 },
    itemRect: { left: 500, top: 300, right: 760, bottom: 520 },
    safeTop: 112,
    safeBottom: 688,
    avoidRects: [controls],
  });
  assert.deepEqual(noBlock, midCanvas);

  // Popover stays inside [safeTop, safeBottom]
  const popTop = computeInspectorPopoverPos({
    barRect: { left: 400, top: 630, right: 820, bottom: 676 },
    popoverHeight: 220,
    safeTop: 112,
    safeBottom: 688,
  });
  assert.ok(popTop >= 112 && popTop + 220 <= 688);

  // BUG-02: Single-source photo ID survives Shuffle/Arrange reordering and handles lock/delete fallback
  const photos = [
    { id: 'photo-balcony', type: 'image' as const, locked: false },
    { id: 'photo-bridge', type: 'image' as const, locked: false },
    { id: 'note-1', type: 'text' as const, locked: false },
  ];
  const initialTarget = resolveTourTargetPhotoId(photos, null, null, null);
  assert.equal(initialTarget, 'photo-balcony');
  // Reorder array (simulating Shuffle/Arrange zIndex reorder) -> keeps exact same pinned target ID!
  const reordered = [photos[1], photos[2], photos[0]];
  assert.equal(resolveTourTargetPhotoId(reordered, initialTarget, null, null), 'photo-balcony');
  // If user flips a different photo, flippedItemId takes precedence so card anchors to flipped photo
  assert.equal(resolveTourTargetPhotoId(reordered, initialTarget, 'photo-bridge', 'photo-bridge'), 'photo-bridge');
  // If pinned target is deleted or locked -> falls back to next valid unlocked photo
  const afterDelete = [photos[1], photos[2]];
  assert.equal(resolveTourTargetPhotoId(afterDelete, 'photo-balcony', null, null), 'photo-bridge');
  const afterLock = [{ ...photos[0], locked: true }, photos[1]];
  assert.equal(resolveTourTargetPhotoId(afterLock, 'photo-balcony', null, null), 'photo-bridge');

  // BUG-03: Flipped photo back face -> onboarding card anchors beside it with 0 overlap on back face and inspector
  const flippedRect = { left: 160, top: 150, right: 420, bottom: 470 };
  const inspectorRect = { left: 480, top: 112, right: 900, bottom: 158 };
  const cardPos = computeTourCardPos({
    viewport: { width: 1366, height: 768 },
    card: { width: 376, height: 170 },
    targetRect: flippedRect,
    safeTop: 112,
    avoidRects: [inspectorRect],
    preferSide: true,
  });
  const cardBox = {
    left: cardPos.left,
    top: cardPos.top,
    right: cardPos.left + cardPos.width,
    bottom: cardPos.top + 170,
  };
  assert.equal(rectOverlapArea(cardBox, flippedRect), 0, 'Tour card must not overlap flipped photo back');
  assert.equal(rectOverlapArea(cardBox, inspectorRect), 0, 'Tour card must not overlap inspector bar');
  assert.ok(cardPos.top >= 112, 'Tour card must stay below top chrome');
});

import { readFileSync } from 'node:fs';

test('iOS Audio Hotfix & In-App Sound Credits: audioSession playback/restore, interrupted statechange, gesture prime & zero external credits.txt trap', async () => {
  clearAudioBufferCacheForTests();
  const mockAudioSession = { type: 'auto' };
  let primedSamples = 0;
  let resumeCalls = 0;
  const blockedEvents: boolean[] = [];
  let triggerInterrupted: (() => void) | null = null;

  class MockIOSAudioContext {
    currentTime = 1;
    state: string = 'suspended';
    destination = {};
    onstatechange: (() => void) | null = null;
    constructor() {
      triggerInterrupted = () => {
        this.state = 'interrupted';
        this.onstatechange?.();
      };
    }
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
          setTargetAtTime() {},
          cancelScheduledValues() {},
        },
        connect: (n: unknown) => n,
        disconnect: () => {},
      };
    }
    createDynamicsCompressor() {
      return {
        threshold: { value: 0 },
        ratio: { value: 0 },
        knee: { value: 0 },
        attack: { value: 0 },
        connect: (n: unknown) => n,
      };
    }
    createBuffer(_ch: number, len: number, rate: number) {
      if (len === 1) primedSamples++;
      const data = new Float32Array(len);
      return {
        duration: len / rate,
        numberOfChannels: 1,
        sampleRate: rate,
        getChannelData: () => data,
      };
    }
    createBufferSource() {
      return {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        onended: null,
        connect: (n: unknown) => n,
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      };
    }
    async decodeAudioData() {
      return this.createBuffer(1, 32000 * 5, 32000);
    }
    async resume() {
      resumeCalls++;
      this.state = 'running';
      this.onstatechange?.();
    }
    async close() {
      this.state = 'closed';
    }
  }

  const mixer = createMixer({
    AudioContextCtor: MockIOSAudioContext as unknown as typeof AudioContext,
    audioSession: mockAudioSession,
    enableLegacyWebKitUnlock: false,
  });
  mixer.onBlocked((b) => blockedEvents.push(b));

  // Starting audible layer sets audioSession to 'playback', primes 1-sample Web Audio gesture, and resumes
  mixer.update({ volume: 70, muted: false, layers: { rain: 60 } }, 60000);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(mockAudioSession.type, 'playback');
  assert.ok(primedSamples >= 1, 'Expected synchronous 1-sample Web Audio gesture prime');
  assert.ok(resumeCalls >= 1);
  assert.equal(blockedEvents.at(-1), false);

  // Simulate iOS screen-lock / call interruption -> state becomes 'interrupted' -> surfaces Resume audio
  triggerInterrupted?.();
  assert.equal(blockedEvents.at(-1), true);

  // Explicit user tap on "Sesi sürdür" calls resume() -> recovers cleanly
  const ok = await mixer.resume(50000);
  assert.equal(ok, true);
  assert.equal(blockedEvents.at(-1), false);

  // Closing mixer restores audioSession back to previous 'auto'
  mixer.close(false);
  await new Promise((r) => setTimeout(r, 340));
  assert.equal(mockAudioSession.type, 'auto');

  // Verify AtmosphereMixer no longer navigates to credits.txt and preserves all required attributions
  const mixerSrc = readFileSync(new URL('../src/components/AtmosphereMixer.tsx', import.meta.url), 'utf8');
  assert.equal(mixerSrc.includes('credits.txt'), false, 'Must not navigate to external credits.txt in PWA');
  for (const credit of ['Blanket', 'kvgarlic', 'felix.blume', 'gluckose', 'stephan', 'ezwa', 'Lisa Redfern', 'Salamander Grand Piano V3']) {
    assert.ok(mixerSrc.includes(credit), `Missing sound credit attribution: ${credit}`);
  }
});
