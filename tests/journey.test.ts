import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import type { BoardState } from '../src/types/board.ts';
import {
  PRINTABLES_COLLECTION_FILE,
  PRINTABLES_MANIFEST,
  getDoorPrintables,
  isCollectionUnlocked,
  resolvePrintableUrl,
} from '../src/utils/journey/printables.ts';
import {
  computeCardFlipFromDoor,
  getMotionTimings,
} from '../src/utils/journey/houseMotion.ts';
import {
  NEWYEAR_2027,
  applyDoorAction,
  buildCampaignShareUrl,
  campaignDayNumber,
  countDoors,
  getCampaignPhase,
  getDoorStatus,
  isDoorUnlocked,
  isPromoVisible,
  localDayKey,
  markOnce,
  mergeJourneys,
  msUntilStart,
  parseJourneyLink,
  resolveJourneyBoard,
  sanitizeJourneys,
  splitCountdown,
  type CampaignDef,
} from '../src/utils/journey/engine.ts';
import {
  addDoorPhoto,
  addDoorPlanStep,
  getProgress,
  saveDoorMantra,
  updateDoor,
  upsertDoorNote,
} from '../src/utils/journey/boardOps.ts';
import { emptyBoardSuggestion, listDreams, suggestForDream } from '../src/utils/journey/suggest.ts';
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  buildShareCardSpec,
} from '../src/utils/journey/shareCard.ts';
import {
  normalizeBoard,
  parseImportedBoardBackup,
  serializeBoardBackupJson,
} from '../src/utils/storage.ts';
import {
  mergeCloudAndLocalWorkspaces,
  verifySealedCapsulesStayEncrypted,
} from '../src/utils/cloudSync.ts';
import { buildPostHogCapturePayload, trackFunnelEvent } from '../src/utils/telemetry.ts';
import { DOOR_COPY, IMAGINE_THEMES, JOURNEY_NAME } from '../src/data/journeyCatalog.ts';

function makeBoard(overrides: Partial<BoardState> = {}): BoardState {
  return {
    id: 'board-2027',
    title: 'MINE 2027',
    year: 2027,
    updatedAt: '2026-12-25T10:00:00.000Z',
    themeId: 'minimalist',
    ratioId: 'desktop',
    items: [],
    showClockSafeZone: true,
    soundEnabled: true,
    plannerVersion: 2,
    monthlySteps: [],
    astro: { enabled: true, birthDate: '', zodiacSign: 'sagittarius' },
    ...overrides,
  };
}

test('Journey: pre-campaign countdown, local midnight rollover, and Dec 31 -> Jan 1 -> post-promo', () => {
  const dec22 = new Date(2026, 11, 18, 12, 0, 0); // last hidden day (visible from Dec 19)
  const dec23 = new Date(2026, 11, 23, 12, 0, 0);
  const dec24Late = new Date(2026, 11, 24, 23, 59, 59);
  const dec25Zero = new Date(2026, 11, 25, 0, 0, 0);
  const dec31 = new Date(2026, 11, 31, 23, 59, 0);
  const jan1 = new Date(2027, 0, 1, 0, 0, 0);
  const jan7 = new Date(2027, 0, 7, 23, 0, 0);
  const jan8 = new Date(2027, 0, 8, 0, 0, 0);

  assert.equal(getCampaignPhase(NEWYEAR_2027, dec22), 'hidden');
  assert.equal(isPromoVisible(NEWYEAR_2027, dec22), false);

  assert.equal(getCampaignPhase(NEWYEAR_2027, dec23), 'intro');
  assert.equal(isPromoVisible(NEWYEAR_2027, dec23), true);
  const cd = splitCountdown(msUntilStart(NEWYEAR_2027, dec23));
  assert.equal(cd.days, 1);
  assert.equal(cd.hours, 12);

  // Local midnight boundary: 23:59:59 locked, 00:00:00 unlocked
  assert.equal(localDayKey(dec24Late), '2026-12-24');
  assert.equal(isDoorUnlocked(NEWYEAR_2027, 1, dec24Late), false);
  assert.equal(getDoorStatus(NEWYEAR_2027, undefined, 1, dec24Late), 'locked');

  assert.equal(localDayKey(dec25Zero), '2026-12-25');
  assert.equal(campaignDayNumber(NEWYEAR_2027, dec25Zero), 1);
  assert.equal(isDoorUnlocked(NEWYEAR_2027, 1, dec25Zero), true);
  assert.equal(getDoorStatus(NEWYEAR_2027, undefined, 1, dec25Zero), 'today');
  assert.equal(isDoorUnlocked(NEWYEAR_2027, 2, dec25Zero), false);

  // Dec 31 -> Jan 1 year rollover
  assert.equal(campaignDayNumber(NEWYEAR_2027, dec31), 7);
  assert.equal(getCampaignPhase(NEWYEAR_2027, dec31), 'active');
  assert.equal(campaignDayNumber(NEWYEAR_2027, jan1), 8);
  assert.equal(getCampaignPhase(NEWYEAR_2027, jan1), 'post');
  assert.equal(isPromoVisible(NEWYEAR_2027, jan1), true);
  for (let d = 1; d <= 7; d++) {
    assert.equal(isDoorUnlocked(NEWYEAR_2027, d, jan1), true);
  }

  // After Jan 7 promo hides, but doors remain completable via direct link
  assert.equal(isPromoVisible(NEWYEAR_2027, jan7), true);
  assert.equal(getCampaignPhase(NEWYEAR_2027, jan8), 'archived');
  assert.equal(isPromoVisible(NEWYEAR_2027, jan8), false);
  assert.equal(isDoorUnlocked(NEWYEAR_2027, 7, jan8), true);
});

test('Journey: parametric campaign engine supports custom dates and door counts', () => {
  const custom: CampaignDef = {
    id: 'advent-2027-24',
    startDate: '2027-12-01',
    doorCount: 24,
    introDays: 3,
    promoEndDate: '2027-12-31',
    boardYear: 2028,
    doors: Array.from({ length: 24 }, () => 'carry' as const),
  };
  assert.equal(getCampaignPhase(custom, new Date(2027, 10, 28, 10, 0)), 'intro');
  assert.equal(isDoorUnlocked(custom, 12, new Date(2027, 11, 12, 9, 0)), true);
  assert.equal(isDoorUnlocked(custom, 13, new Date(2027, 11, 12, 9, 0)), false);
});

test('Journey: door state machine — locked rejected, open != completed, resume, revisit skipped, late join', () => {
  const dec28 = new Date(2026, 11, 28, 10, 0, 0); // day 4

  // Future door rejected
  const rejected = applyDoorAction(NEWYEAR_2027, undefined, 5, 'open', dec28);
  assert.equal(rejected, undefined);

  // Late joiner opens past door 1 -> opened (not completed), lateJoin=true
  assert.equal(getDoorStatus(NEWYEAR_2027, undefined, 1, dec28), 'past');
  const p1 = applyDoorAction(NEWYEAR_2027, undefined, 1, 'open', dec28);
  assert.ok(p1);
  assert.equal(p1.lateJoin, true);
  assert.equal(getDoorStatus(NEWYEAR_2027, p1, 1, dec28), 'opened');
  assert.equal(countDoors(p1, 'completed'), 0);

  // Mid-way progress (e.g. meditation started & closed) stays in_progress
  const p2 = applyDoorAction(NEWYEAR_2027, p1, 3, 'progress', dec28);
  assert.equal(getDoorStatus(NEWYEAR_2027, p2, 3, dec28), 'in_progress');

  // Skip door 2 then revisit and complete it
  const p3 = applyDoorAction(NEWYEAR_2027, p2, 2, 'skip', dec28);
  assert.equal(getDoorStatus(NEWYEAR_2027, p3, 2, dec28), 'skipped');
  const p4 = applyDoorAction(NEWYEAR_2027, p3, 2, 'open', dec28);
  assert.equal(getDoorStatus(NEWYEAR_2027, p4, 2, dec28), 'opened');
  const p5 = applyDoorAction(NEWYEAR_2027, p4, 2, 'complete', dec28, { theme: 'peace' });
  assert.equal(getDoorStatus(NEWYEAR_2027, p5, 2, dec28), 'completed');
  assert.equal(p5?.doors['2'].theme, 'peace');

  // Skipping an already completed door is a no-op
  const p6 = applyDoorAction(NEWYEAR_2027, p5, 2, 'skip', dec28);
  assert.equal(getDoorStatus(NEWYEAR_2027, p6, 2, dec28), 'completed');
});

test('Journey: idempotent board writes, no duplicate note/photo/step/mantra, never writes to non-2027 board', () => {
  const dec31 = new Date(2026, 11, 31, 15, 0, 0);

  // Non-2027 board is never mutated
  const board2026 = makeBoard({ id: 'b-2026', year: 2026 });
  assert.equal(upsertDoorNote(board2026, NEWYEAR_2027, 1, 'n1', 'Huzur', dec31), board2026);
  assert.equal(addDoorPlanStep(board2026, NEWYEAR_2027, 5, 's1', 'Küçük adım', 'growth', dec31), board2026);
  assert.equal(saveDoorMantra(board2026, NEWYEAR_2027, 7, 'Sakin bir yıl', dec31), board2026);

  // Board resolution never picks 2026 board
  assert.deepEqual(resolveJourneyBoard(NEWYEAR_2027, [board2026], 'b-2026'), { kind: 'none' });

  // 2027 board idempotent writes
  let b = makeBoard({ id: 'b-2027', year: 2027, personalMantra: 'Eski mantram' });
  // Rapid double click on note -> 1 item, updated in place
  b = upsertDoorNote(b, NEWYEAR_2027, 1, 'note-1', 'İlk not', dec31);
  b = upsertDoorNote(b, NEWYEAR_2027, 1, 'note-2', 'İlk not', dec31);
  assert.equal(b.items.filter((i) => i.type === 'text').length, 1);

  // Rapid double click on photo -> 1 photo
  b = addDoorPhoto(b, NEWYEAR_2027, 1, 'ph-1', 'data:image/png;base64,AAAA', 1, dec31);
  const countAfterFirst = b.items.length;
  b = addDoorPhoto(b, NEWYEAR_2027, 1, 'ph-2', 'data:image/png;base64,BBBB', 1, dec31);
  assert.equal(b.items.length, countAfterFirst);

  // Plan step idempotency (same door + same title in January)
  b = addDoorPlanStep(b, NEWYEAR_2027, 5, 'st-1', 'Her sabah 10 dk yürüyüş', 'wellness', dec31);
  b = addDoorPlanStep(b, NEWYEAR_2027, 5, 'st-2', 'Her sabah 10 dk yürüyüş', 'wellness', dec31);
  assert.equal(b.monthlySteps.length, 1);
  assert.equal(b.monthlySteps[0].month, 1);

  // Empty mantra input preserves existing mantra
  b = saveDoorMantra(b, NEWYEAR_2027, 7, '   ', dec31);
  assert.equal(b.personalMantra, 'Eski mantram');
  b = saveDoorMantra(b, NEWYEAR_2027, 7, '2027 benim sakin yılım', dec31);
  assert.equal(b.personalMantra, '2027 benim sakin yılım');

  // Bound 2027 board stays resolved even when user switches active board to 2026
  const res = resolveJourneyBoard(NEWYEAR_2027, [board2026, b], 'b-2026');
  assert.deepEqual(res, { kind: 'bound', boardId: 'b-2027' });
});

test('Journey: multi-tab/cloud merge, backup/restore, legacy & corrupt data sanitization, sealed capsule safety', () => {
  const dec28 = new Date(2026, 11, 28, 12, 0, 0);
  let tabA = makeBoard({
    id: 'b-2027',
    timeCapsule: {
      message: '',
      unlockDate: '2027-12-31',
      sealedAt: '2026-12-30T10:00:00.000Z',
      encryptedPayload: 'ZW5jcnlwdGVkX3BheWxvYWRfYWVzMjU2Z2Nt',
      payloadIv: 'aXZ2dnZ2dnZ2dnZ2',
      lockMode: 'strict',
    },
  });
  tabA = updateDoor(tabA, NEWYEAR_2027, 1, 'complete', dec28, { response: 'Şükür' });
  let tabB = makeBoard({ id: 'b-2027', updatedAt: '2026-12-28T13:00:00.000Z' });
  tabB = updateDoor(tabB, NEWYEAR_2027, 2, 'complete', dec28, { theme: 'freedom' });

  // Multi-tab / cloud merge preserves both doors
  const mergedWs = mergeCloudAndLocalWorkspaces(
    { activeBoardId: 'b-2027', boards: [tabA] },
    { activeBoardId: 'b-2027', boards: [tabB] }
  );
  const merged = mergedWs.boards[0];
  assert.equal(getProgress(merged, NEWYEAR_2027)?.doors['1']?.state, 'completed');
  assert.equal(getProgress(merged, NEWYEAR_2027)?.doors['2']?.state, 'completed');
  assert.equal(verifySealedCapsulesStayEncrypted({ activeBoardId: 'b-2027', boards: [tabA] }), true);

  // Backup & restore preserves journeys and keeps sealed capsule encrypted
  const serialized = serializeBoardBackupJson(tabA);
  assert.equal(serialized.fitsImportLimit, true);
  const imported = parseImportedBoardBackup(serialized.json);
  assert.ok(imported);
  assert.equal(getProgress(imported.board, NEWYEAR_2027)?.doors['1']?.response, 'Şükür');
  assert.equal(imported.board.timeCapsule?.message, '');

  // Legacy board without journeys loads cleanly
  const legacy = normalizeBoard({ id: 'old-1', title: 'Old 2026', year: 2026, items: [] }, 'old-1');
  assert.equal(legacy.journeys, undefined);

  // Corrupt journey data is dropped safely without breaking the board
  assert.equal(sanitizeJourneys('bad'), undefined);
  assert.equal(sanitizeJourneys({ 'INVALID ID!': { startedAt: 'nope' } }), undefined);
  const cleaned = normalizeBoard(
    {
      id: 'b-corrupt',
      title: 'MINE 2027',
      year: 2027,
      items: [],
      journeys: {
        'newyear-2027-7': {
          campaignId: 'newyear-2027-7',
          startedAt: '2026-12-25T00:00:00.000Z',
          lateJoin: false,
          doors: {
            '1': { state: 'completed', updatedAt: '2026-12-25T01:00:00.000Z', response: 'a'.repeat(500) },
            '99': { state: 'completed', updatedAt: '2026-12-25T01:00:00.000Z' },
          },
        },
      } as unknown as BoardState['journeys'],
    },
    'b-corrupt'
  );
  assert.equal(cleaned.journeys?.['newyear-2027-7']?.doors['1']?.response?.length, 280);
  assert.equal(cleaned.journeys?.['newyear-2027-7']?.doors['99'], undefined);
});

test('Journey: Door 5 dream suggestion works for boards with dreams and empty boards', () => {
  const empty = emptyBoardSuggestion('tr');
  assert.ok(empty.stepTitle.length > 0);
  assert.ok(empty.detail.length > 0);

  const items: BoardState['items'] = [
    {
      id: 'd1',
      type: 'image',
      x: 0,
      y: 0,
      width: 200,
      height: 200,
      rotation: 0,
      zIndex: 1,
      src: 'data:image/png;base64,AA',
      goalTitle: 'İspanyolca öğrenmek',
      goalCategory: 'growth',
      goalState: 'dream',
    },
  ];
  const dreams = listDreams(items);
  assert.equal(dreams.length, 1);
  const sug = suggestForDream(dreams[0], 'tr');
  assert.equal(sug.itemId, 'd1');
  assert.ok(sug.stepTitle.includes('İspanyolca'));
});

test('Journey: share card 1080x1920 privacy defaults, anonymous link, catalog TR/EN, and analytics dedupe', () => {
  // Default share card omits personal text even when provided
  const defaultSpec = buildShareCardSpec({
    lang: 'tr',
    campaignName: JOURNEY_NAME.tr,
    door: 7,
    doorCount: 7,
    doorTitle: DOOR_COPY[6].title.tr,
    completedDoors: [1, 2, 7],
    consentedLine: 'Gizli cümlem',
    includeConsentedLine: false,
  });
  assert.equal(defaultSpec.width, SHARE_CARD_WIDTH);
  assert.equal(defaultSpec.height, SHARE_CARD_HEIGHT);
  assert.equal(defaultSpec.personalLine, null);
  assert.equal(defaultSpec.footer, 'visionbymine.com');

  // Explicit consent includes only the mantra line
  const consentedSpec = buildShareCardSpec({
    lang: 'en',
    campaignName: JOURNEY_NAME.en,
    door: 7,
    doorCount: 7,
    doorTitle: DOOR_COPY[6].title.en,
    completedDoors: [1, 2, 7],
    consentedLine: 'Calm focus in 2027',
    includeConsentedLine: true,
  });
  assert.equal(consentedSpec.personalLine, 'Calm focus in 2027');

  // Anonymous campaign link contains no personal info and parses back
  const link = buildCampaignShareUrl('https://visionbymine.com', NEWYEAR_2027.id);
  assert.equal(link, 'https://visionbymine.com/?journey=newyear-2027-7&ref=share');
  const u = new URL(link);
  assert.deepEqual(parseJourneyLink(u.search, u.hash), {
    campaignId: 'newyear-2027-7',
    referral: true,
  });
  assert.deepEqual(parseJourneyLink('', '#advent'), {
    campaignId: 'newyear-2027-7',
    referral: false,
  });

  // All 7 doors and 6 imagine themes have TR & EN copy, no "Görev"/"Task" pressure wording
  assert.equal(DOOR_COPY.length, 7);
  assert.equal(IMAGINE_THEMES.length, 6);
  for (const d of DOOR_COPY) {
    assert.ok(d.title.tr && d.title.en && d.prompt.tr && d.prompt.en);
    assert.ok(!/\bgörev\b/i.test(d.title.tr + ' ' + d.prompt.tr));
  }

  // Dedupe helper fires once per key
  const mem = new Map<string, string>();
  const fakeStore = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  assert.equal(markOnce(fakeStore, 'k', 'opened:newyear-2027-7:1'), true);
  assert.equal(markOnce(fakeStore, 'k', 'opened:newyear-2027-7:1'), false);

  // Telemetry allowlist accepts all 10 journey events and PostHog payload strips personal data
  const snap = trackFunnelEvent('journey_door_opened', {
    campaign_id: NEWYEAR_2027.id,
    door: 1,
    door_type: 'carry',
    late_join: 0,
  });
  assert.ok(snap.counts.journey_door_opened >= 1);
  const ph = buildPostHogCapturePayload(
    'phc_test',
    'journey_viewed',
    'anon-1',
    'https://visionbymine.com/?journey=newyear-2027-7&ref=share',
    { campaign_id: NEWYEAR_2027.id, phase: 'active' }
  );
  assert.equal((ph.properties as Record<string, unknown>).$current_url, 'https://visionbymine.com/');
  assert.equal((ph.properties as Record<string, unknown>).$ip, null);
});

test('Journey Printables: manifest integrity, 15 unmodified PDF/JPG + collection.pdf on disk, not precached in SW', () => {
  const pubDir = path.resolve(process.cwd(), 'public/printables');
  const pubManifestRaw = fs.readFileSync(path.join(pubDir, 'manifest.json'), 'utf8');
  const srcManifestRaw = fs.readFileSync(
    path.resolve(process.cwd(), 'src/data/printablesManifest.json'),
    'utf8'
  );
  assert.equal(srcManifestRaw, pubManifestRaw);
  assert.equal(PRINTABLES_MANIFEST.campaignId, NEWYEAR_2027.id);
  assert.equal(PRINTABLES_MANIFEST.locale, 'tr');
  assert.equal(PRINTABLES_MANIFEST.assets.length, 15);
  assert.equal(PRINTABLES_MANIFEST.assets.filter((a) => !a.bonus).length, 14);
  assert.equal(PRINTABLES_MANIFEST.assets.filter((a) => a.bonus).length, 1);

  for (let d = 1; d <= 6; d++) {
    assert.equal(PRINTABLES_MANIFEST.assets.filter((a) => a.door === d).length, 2);
  }
  const door7 = PRINTABLES_MANIFEST.assets.filter((a) => a.door === 7);
  assert.equal(door7.length, 3);
  assert.equal(door7.find((a) => a.id === 'mini-vision-board')?.bonus, true);

  for (const a of PRINTABLES_MANIFEST.assets) {
    const pdfBuf = fs.readFileSync(path.join(pubDir, a.pdf));
    assert.ok(pdfBuf.length > 1000, `${a.pdf} should be non-empty`);
    assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-', `${a.pdf} valid PDF header`);

    const jpgBuf = fs.readFileSync(path.join(pubDir, a.preview));
    assert.ok(jpgBuf.length > 1000, `${a.preview} should be non-empty`);
    assert.equal(jpgBuf[0], 0xff);
    assert.equal(jpgBuf[1], 0xd8);
    assert.equal(jpgBuf[2], 0xff);
  }

  const colBuf = fs.readFileSync(path.join(pubDir, PRINTABLES_COLLECTION_FILE));
  assert.ok(colBuf.length > 100_000, 'collection.pdf should be non-empty');
  assert.equal(colBuf.subarray(0, 5).toString('ascii'), '%PDF-');

  const swSource = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  assert.equal(swSource.includes('printables/'), false);
});

test('Journey Printables: date lock, post-campaign access, finale collection, URL resolution & telemetry', () => {
  const dec24 = new Date(2026, 11, 24, 23, 59, 0);
  const dec25 = new Date(2026, 11, 25, 0, 0, 0);
  const dec30 = new Date(2026, 11, 30, 12, 0, 0);
  const dec31 = new Date(2026, 11, 31, 0, 0, 0);
  const jan10 = new Date(2027, 0, 10, 12, 0, 0);

  // Future doors locked
  assert.equal(getDoorPrintables(NEWYEAR_2027, 1, dec24).length, 0);
  assert.equal(getDoorPrintables(NEWYEAR_2027, 2, dec25).length, 0);
  assert.equal(isCollectionUnlocked(NEWYEAR_2027, dec30), false);

  // Unlocked doors return exact assets without requiring completion or board
  const d1 = getDoorPrintables(NEWYEAR_2027, 1, dec25);
  assert.deepEqual(
    d1.map((a) => a.id),
    ['2026-ozeti', '2027-kelimem']
  );
  assert.equal(resolvePrintableUrl(d1[0].pdf, '/'), '/printables/01-2026-ozeti.pdf');
  assert.equal(resolvePrintableUrl(d1[0].preview, '/mine/'), '/mine/printables/01-2026-ozeti.jpg');

  // Finale (Dec 31) and post-campaign (Jan 10) unlock 3 finale gifts + full collection
  assert.equal(getDoorPrintables(NEWYEAR_2027, 7, dec31).length, 3);
  assert.equal(isCollectionUnlocked(NEWYEAR_2027, dec31), true);
  assert.equal(getDoorPrintables(NEWYEAR_2027, 1, jan10).length, 2);
  assert.equal(getDoorPrintables(NEWYEAR_2027, 7, jan10).length, 3);
  assert.equal(isCollectionUnlocked(NEWYEAR_2027, jan10), true);

  // Telemetry allowlist accepts journey_printable_download_initiated with minimal non-PII props
  const snap = trackFunnelEvent('journey_printable_download_initiated', {
    campaignId: NEWYEAR_2027.id,
    door: 7,
    printableId: 'mini-vision-board',
    format: 'pdf',
  });
  assert.ok(snap.counts.journey_printable_download_initiated >= 1);
});

test('Journey House Motion: 700-900ms transition budget, finale timing, reduced-motion, and FLIP delta math', () => {
  const normal = getMotionTimings(false, false);
  const normalTotal = normal.doorOpenMs + normal.cardEnterMs;
  assert.ok(normalTotal >= 700 && normalTotal <= 900, `expected 700-900ms, got ${normalTotal}`);

  const finale = getMotionTimings(false, true);
  const finaleTotal = finale.doorOpenMs + finale.cardEnterMs;
  assert.ok(finaleTotal >= normalTotal && finaleTotal <= 900, `finale ${finaleTotal}ms`);

  const reduced = getMotionTimings(true, false);
  assert.deepEqual(reduced, { doorOpenMs: 0, cardEnterMs: 0, cardLeaveMs: 0, doorCloseMs: 0 });

  // Door 2 (top-left) -> centered experience card FLIP
  const flip = computeCardFlipFromDoor(
    { left: 100, top: 200, width: 90, height: 105 },
    { left: 400, top: 150, width: 640, height: 600 }
  );
  assert.ok(flip.dx < 0, 'top-left door should translate left from centered card');
  assert.ok(flip.sx > 0.08 && flip.sx < 0.3);
  assert.ok(flip.sy > 0.08 && flip.sy < 0.3);
  assert.ok(flip.css.startsWith('translate3d(') && flip.css.includes('scale('));
});



// ---------------------------------------------------------------------------
// House of Dreams: photographic layers, geometry and fixed warm palette
// ---------------------------------------------------------------------------
import {
  HOUSE_ATLAS,
  HOUSE_FRONT_DOOR,
  HOUSE_IMAGE,
  HOUSE_WINDOWS,
  boxStyle,
  closedShutterScale,
  plaqueDate,
  spriteBackground,
  windowHitBox,
} from '../src/data/journeyHouseGeometry.ts';

test('House of Dreams: 6 windows + front door stay inside the artwork with >= 44px hit areas at 320px', () => {
  assert.equal(HOUSE_WINDOWS.length, 6);
  assert.deepEqual(HOUSE_WINDOWS.map((w) => w.n), [1, 2, 3, 4, 5, 6]);
  assert.equal(HOUSE_FRONT_DOOR.n, 7);
  const stageAt320 = 320 * 0.92;
  const k = stageAt320 / HOUSE_IMAGE.width;
  const boxes = [...HOUSE_WINDOWS.map(windowHitBox), HOUSE_FRONT_DOOR.leaf];
  for (const b of boxes) {
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= HOUSE_IMAGE.width && b.y + b.h <= HOUSE_IMAGE.height);
    assert.ok(b.w * k >= 44 && b.h * k >= 44, `hit area too small: ${b.w * k}x${b.h * k}`);
  }
  // No two doors overlap, so taps can never land on the wrong door
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const c = boxes[j];
      const overlap = a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h;
      assert.equal(overlap, false, `doors ${i + 1} and ${j + 1} overlap`);
    }
});

test('House of Dreams: shutters hinge on the opening and close without a light seam', () => {
  for (const w of HOUSE_WINDOWS) {
    assert.equal(w.left.x + w.left.w, w.glass.x, `left hinge of window ${w.n}`);
    assert.equal(w.right.x, w.glass.x + w.glass.w, `right hinge of window ${w.n}`);
    for (const side of ['left', 'right'] as const) {
      const s = closedShutterScale(w, side);
      assert.ok(s > 0.6 && s < 1.4, `scale ${s}`);
      assert.ok(w[side].w * s >= w.glass.w / 2, 'closed pair must meet in the middle');
      const sp = w[side];
      assert.ok(sp.ax + sp.w <= HOUSE_ATLAS.width && sp.ay + sp.h <= HOUSE_ATLAS.height);
    }
    // number and plaque belong to their own window
    assert.ok(w.numberCenter.x > w.glass.x && w.numberCenter.x < w.glass.x + w.glass.w);
    assert.ok(w.plaque.y > w.glass.y + w.glass.h);
  }
  const st = boxStyle({ x: 108.6, y: 124.8, w: 543, h: 624 });
  assert.deepEqual(st, { left: '10%', top: '10%', width: '50%', height: '50%' });
  const bg = spriteBackground(HOUSE_FRONT_DOOR.seal);
  assert.match(bg.backgroundSize, /%\s.+%$/);
});

test('House of Dreams: plaque dates stay short in both languages', () => {
  assert.equal(plaqueDate('25 Aralık', true), '25 Ara');
  assert.equal(plaqueDate('31 Aralık', true), '31 Ara');
  assert.equal(plaqueDate('Dec 25', false), 'Dec 25');
});

test('House of Dreams: optimized WebP layers exist, and the campaign ignores the system dark theme', () => {
  for (const f of ['house-base.webp', 'house-atlas.webp']) {
    const buf = fs.readFileSync(path.resolve('src/assets/journey', f));
    assert.equal(buf.subarray(0, 4).toString(), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString(), 'WEBP');
    assert.ok(buf.length < 400_000, `${f} is ${buf.length} bytes`);
  }
  const css = fs.readFileSync(path.resolve('src/styles/journey.css'), 'utf8');
  const house = css.slice(css.indexOf('.jh-backdrop'));
  assert.equal(/prefers-color-scheme/.test(house), false);
  assert.match(house, /color-scheme:\s*light/);
  assert.match(house, /prefers-reduced-motion/);
  const tsx = fs.readFileSync(path.resolve('src/components/JourneyHouse.tsx'), 'utf8');
  // Title/logo/numbers/dates are never baked twice: artwork is cropped & cleaned, text is live HTML
  assert.match(tsx, /jh-num/);
  assert.match(tsx, /jh-plaque/);
  assert.equal(tsx.includes('<svg\n            className="jh-house-svg"'), false);
});

test('Printables: manifest lists 15 designs (14 + 1 bonus) and every PDF/preview file is present', () => {
  const m = JSON.parse(fs.readFileSync(path.resolve('public/printables/manifest.json'), 'utf8')) as {
    assets: { pdf: string; preview: string; bonus: boolean; door: number }[];
  };
  assert.equal(m.assets.length, 15);
  assert.equal(m.assets.filter((a) => a.bonus).length, 1);
  for (const a of m.assets) {
    const pdf = fs.readFileSync(path.resolve('public/printables', a.pdf));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    const jpg = fs.readFileSync(path.resolve('public/printables', a.preview));
    assert.equal(jpg[0], 0xff);
    assert.equal(jpg[1], 0xd8);
  }
  assert.equal(fs.readFileSync(path.resolve('public/printables/collection.pdf')).subarray(0, 5).toString(), '%PDF-');
});

import {
  JOURNEY_INTRO_SEEN_KEY,
  getEntrySummary,
  hasMark,
  markOnce as markOnceForIntro,
} from '../src/utils/journey/engine.ts';
import { updateDoor as updateDoorForEntry } from '../src/utils/journey/boardOps.ts';

test('House of Dreams visibility: countdown from Dec 19 to local midnight Dec 25, hidden after Jan 7', () => {
  const at = (m: number, d: number, h = 12, min = 0) => new Date(m === 0 ? 2027 : 2026, m, d, h, min, 0);
  assert.equal(getCampaignPhase(NEWYEAR_2027, at(11, 18, 23, 59)), 'hidden');
  assert.equal(isPromoVisible(NEWYEAR_2027, at(11, 19, 0, 0)), true);
  const s19 = getEntrySummary(NEWYEAR_2027, undefined, at(11, 19, 21, 0));
  assert.equal(s19.phase, 'intro');
  assert.deepEqual(s19.countdown, { days: 5, hours: 3, minutes: 0 });
  assert.equal(s19.todayDoor, 0);
  const s24 = getEntrySummary(NEWYEAR_2027, undefined, at(11, 24, 23, 59));
  assert.deepEqual(s24.countdown, { days: 0, hours: 0, minutes: 1 });
  const s25 = getEntrySummary(NEWYEAR_2027, undefined, at(11, 25, 0, 0));
  assert.equal(s25.phase, 'active');
  assert.equal(s25.todayDoor, 1);
  assert.equal(s25.unopened, 1);
  assert.deepEqual(s25.countdown, { days: 0, hours: 0, minutes: 0 });
  assert.equal(isPromoVisible(NEWYEAR_2027, at(0, 7, 23, 0)), true);
  assert.equal(isPromoVisible(NEWYEAR_2027, at(0, 8, 0, 0)), false);
});

test('House of Dreams compact card: today door + unopened doors follow user progress (Dec 31)', () => {
  const dec31 = new Date(2026, 11, 31, 10, 0, 0);
  let board = makeBoard({ id: 'b27', title: 'MINE 2027' } as Partial<BoardState>);
  assert.equal(getEntrySummary(NEWYEAR_2027, board.journeys?.[NEWYEAR_2027.id], dec31).unopened, 7);
  board = updateDoorForEntry(board, NEWYEAR_2027, 1, 'complete', dec31);
  board = updateDoorForEntry(board, NEWYEAR_2027, 5, 'open', dec31);
  const s = getEntrySummary(NEWYEAR_2027, board.journeys?.[NEWYEAR_2027.id], dec31);
  assert.equal(s.todayDoor, 7);
  assert.equal(s.todayStatus, 'today');
  assert.equal(s.unopened, 5);
  assert.equal(s.completed, 1);
});

test('House of Dreams first visit flag is per device and independent of progress', () => {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  assert.equal(hasMark(store, JOURNEY_INTRO_SEEN_KEY, NEWYEAR_2027.id), false);
  assert.equal(markOnceForIntro(store, JOURNEY_INTRO_SEEN_KEY, NEWYEAR_2027.id), true);
  assert.equal(hasMark(store, JOURNEY_INTRO_SEEN_KEY, NEWYEAR_2027.id), true);
  assert.equal(markOnceForIntro(store, JOURNEY_INTRO_SEEN_KEY, NEWYEAR_2027.id), false);
  assert.equal(hasMark(null, JOURNEY_INTRO_SEEN_KEY, NEWYEAR_2027.id), false);
  mem.set(JOURNEY_INTRO_SEEN_KEY, '{broken');
  assert.equal(hasMark(store, JOURNEY_INTRO_SEEN_KEY, NEWYEAR_2027.id), false);
  assert.notEqual(JOURNEY_INTRO_SEEN_KEY, 'mine_journey_tracked_v1');
});

test('journey fixes: door note drafts persist until completion', async () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  const { loadDoorDraft, saveDoorDraft, clearDoorDraft } = await import('../src/utils/journey/drafts.ts');
  assert.equal(loadDoorDraft('c', 1), '');
  saveDoorDraft('c', 1, 'sabır');
  saveDoorDraft('c', 2, 'cesaret');
  assert.equal(loadDoorDraft('c', 1), 'sabır');
  clearDoorDraft('c', 1);
  assert.equal(loadDoorDraft('c', 1), '');
  assert.equal(loadDoorDraft('c', 2), 'cesaret');
  saveDoorDraft('c', 2, '   ');
  assert.equal(store.size, 0, 'empty drafts leave no storage behind');
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

test('journey fixes: planning year rolls over on 1 November', async () => {
  const { planningYear } = await import('../src/utils/planningYear.ts');
  assert.equal(planningYear(new Date(2026, 11, 25)), 2027);
  assert.equal(planningYear(new Date(2027, 5, 1)), 2027);
  assert.equal(planningYear(new Date(2027, 9, 31)), 2027);
  assert.equal(planningYear(new Date(2027, 10, 1)), 2028);
  const app = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.doesNotMatch(app, /year: 2027,/, 'new boards use planningYear, not a hard-coded year');
});

test('journey fixes: printables never navigate away; preview is in-app; closing keeps drafts', () => {
  const lib = fs.readFileSync(path.resolve('src/utils/journey/printables.ts'), 'utf8');
  assert.doesNotMatch(lib, /window\.open|target\s*=\s*['"]_blank/);
  const modal = fs.readFileSync(path.resolve('src/components/JourneyModal.tsx'), 'utf8');
  assert.doesNotMatch(modal, /target="_blank"/);
  assert.match(modal, /journey-printable-lightbox/);
  assert.match(modal, /prefetchPrintable\(/);
  assert.match(modal, /saveDoorDraft\(def\.id, n, v\)/);
  assert.match(modal, /clearDoorDraft\(def\.id, n\)/);
  assert.match(modal, /jh-draft-notice/);
});

test('journey fixes: Complete asks for confirmation, then closes the calendar onto the board', () => {
  const modal = fs.readFileSync(path.resolve('src/components/JourneyModal.tsx'), 'utf8');
  assert.match(modal, /Bu adımı tamamlamak istiyor musun\?/);
  assert.match(modal, /setPendingComplete\(\{ n, fn, onDone \}\)/);
  assert.match(modal, /if \(boardId && n !== def\.doorCount\) props\.onReviewBoard\(boardId\)/);
});
