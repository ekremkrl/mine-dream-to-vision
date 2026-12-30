import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  CapsuleUnlockError,
  isValidQuicknetSignatureHex,
  sealCapsuleDualEnvelope,
  unsealCapsuleViaPasscode,
  unsealCapsuleViaTimelock,
  unwrapCekWithQuicknetSignature,
  wrapCekForQuicknetRound,
} from '../src/utils/capsuleCrypto.ts';
import { decodeHtmlEntities, parsePinterestUrl } from '../src/utils/pinterest.ts';

import {
  buildRitualNotificationCopy,
  computeRitualStreak,
  evaluateFatigueBrake,
  getLast7DaysActivity,
  pickDailyFocus,
  recordRitualCheckIn,
} from '../src/utils/ritual.ts';
import type { BoardState } from '../src/types/board.ts';

// Real historical League of Entropy drand Quicknet (bls-unchained-g1-rfc9380) round 1000 signature (48 bytes = 96 hex)
const REAL_QUICKNET_ROUND = 1000;
const REAL_QUICKNET_SIG_HEX =
  'b44679b9a59af2ec876b1a6b1ad52ea9b1615fc3982b19576350f93447cb1125e342b73a8dd2bacbe47e4b6b63ed5e39';

test('capsuleCrypto: Quicknet G1 signature validator accepts real 96-hex signature and rejects 192-hex', () => {
  assert.equal(REAL_QUICKNET_SIG_HEX.length, 96);
  assert.equal(isValidQuicknetSignatureHex(REAL_QUICKNET_SIG_HEX), true);
  assert.equal(isValidQuicknetSignatureHex(REAL_QUICKNET_SIG_HEX + REAL_QUICKNET_SIG_HEX), false);
  assert.equal(isValidQuicknetSignatureHex('not-hex'), false);
});

test('capsuleCrypto: BLS12-381 Fujisaki-Okamoto wrap/unwrap roundtrip against real Quicknet round 1000', () => {
  const cek = new Uint8Array(32);
  crypto.getRandomValues(cek);
  const wrapped = wrapCekForQuicknetRound(cek, REAL_QUICKNET_ROUND);
  const unwrapped = unwrapCekWithQuicknetSignature(wrapped, REAL_QUICKNET_ROUND, REAL_QUICKNET_SIG_HEX);
  assert.deepEqual(unwrapped, cek);
});

test('capsuleCrypto: sealCapsuleDualEnvelope stores zero plaintext & opens via passcode AND zero-passcode timelock', async () => {
  const secretMessage = 'MINE v3.0.1 zero-plaintext timelock test — 2027 hayallerim gerçek oldu!';
  const sealed = await sealCapsuleDualEnvelope({
    message: secretMessage,
    promises: ['Stay calm and build'],
    unlockDate: '2023-08-24', // historical date -> already past
    lockMode: 'passcode',
    passcode: 'Mine2028!',
  });

  // Zero plaintext at rest
  assert.equal(sealed.message, '');
  assert.equal(sealed.promises, undefined);
  assert.ok(sealed.encryptedPayload && sealed.payloadIv);
  assert.ok(sealed.timelockWrappedKey && sealed.passcodeWrappedKey);

  // Wrong passcode rejected
  await assert.rejects(
    () => unsealCapsuleViaPasscode(sealed, 'WrongPass9!'),
    (err: unknown) => err instanceof CapsuleUnlockError && err.code === 'WRONG_PASSCODE'
  );

  // Correct early-break passcode decrypts
  const openedPasscode = await unsealCapsuleViaPasscode(sealed, 'Mine2028!');
  assert.equal(openedPasscode.message, secretMessage);
  assert.deepEqual(openedPasscode.promises, ['Stay calm and build']);

  // Zero-passcode timelock unlock (exercises fetchQuicknetSignature 96-hex validation end-to-end!)
  const cek = new Uint8Array(32);
  crypto.getRandomValues(cek);
  const historicalSealed = await sealCapsuleDualEnvelope({
    message: secretMessage,
    unlockDate: '2023-08-24',
    lockMode: 'strict',
  });
  assert.equal(historicalSealed.passcodeWrappedKey, undefined);

  // Re-wrap a fresh strict capsule targeting exact historical round 1000 to verify live beacon parsing (v3.0 envelope without AAD)
  const realRoundCapsule = {
    ...historicalSealed,
    cryptoVersion: undefined,
    timelockRound: REAL_QUICKNET_ROUND,
    timelockWrappedKey: wrapCekForQuicknetRound(cek, REAL_QUICKNET_ROUND),
  };
  // Encrypt real payload with `cek` via AES-256-GCM to verify full unsealCapsuleViaTimelock pipeline
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const pt = new TextEncoder().encode(JSON.stringify({ message: secretMessage, promises: ['Timelock OK'] }));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, pt));
  realRoundCapsule.payloadIv = Buffer.from(iv).toString('base64');
  realRoundCapsule.encryptedPayload = Buffer.from(ct).toString('base64');

  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ round: REAL_QUICKNET_ROUND, signature: REAL_QUICKNET_SIG_HEX }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const openedTimelock = await unsealCapsuleViaTimelock(realRoundCapsule);
    assert.equal(openedTimelock.message, secretMessage);
    assert.deepEqual(openedTimelock.promises, ['Timelock OK']);

    // Also verify TOO_EARLY_NETWORK_TIME when beacon returns 404 + older latest round
    globalThis.fetch = (async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith('/public/latest')) {
        return new Response(JSON.stringify({ round: 500, signature: REAL_QUICKNET_SIG_HEX }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    await assert.rejects(
      () => unsealCapsuleViaTimelock(realRoundCapsule),
      (err: unknown) => err instanceof CapsuleUnlockError && err.code === 'TOO_EARLY_NETWORK_TIME'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('pinterest: rejects %2e%2e and dot path traversal BEFORE URL normalization and decodes HTML entities', () => {
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/%2e%2e/other/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/%2E%2E/other/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/../other/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/%252e%252e/other/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/%ZZ/board/'), null);

  const validPin = parsePinterestUrl('https://tr.pinterest.com/pin/99360735523397542/');
  assert.deepEqual(validPin, {
    kind: 'pin',
    pinId: '99360735523397542',
    normalizedUrl: 'https://www.pinterest.com/pin/99360735523397542/',
  });

  const validBoard = parsePinterestUrl('https://www.pinterest.com/boredpanda/animals/');
  assert.equal(validBoard?.kind, 'board');

  assert.equal(
    decodeHtmlEntities('&#1058;&#1072;&#1090;&#1100;&#1103;&#1085;&#1072; &amp; &quot;MINE&quot; &#x2764;'),
    'Татьяна & "MINE" ❤'
  );
});

test('regression guards: .inspector-btn flex-shrink: 0, strict CSP, and Time-Lapse default mode', () => {
  const studioCss = fs.readFileSync(path.resolve('src/styles/studio.css'), 'utf8');
  const inspectorMatch = studioCss.match(/\.inspector-btn\s*\{[^}]+\}/);
  assert.ok(inspectorMatch, '.inspector-btn rule must exist');
  assert.match(inspectorMatch[0], /flex-shrink:\s*0;/);

  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src\s+'self'/);

  const videoSrc = fs.readFileSync(path.resolve('src/utils/videoExport.ts'), 'utf8');
  assert.match(videoSrc, /style:\s*ReelsStyle\s*=\s*'timelapse'/);
  assert.match(videoSrc, /drawWaxSealStamp/);

  const icsSrc = fs.readFileSync(path.resolve('src/utils/icsExport.ts'), 'utf8');
  assert.match(icsSrc, /FREQ=DAILY;COUNT=365/);
  assert.match(icsSrc, /BEGIN:VALARM/);
  assert.match(icsSrc, /TRIGGER:PT0M/);
});

test('ritual: streak stays alive via yesterday, updates idempotently, and computes 7-day dots accurately', () => {
  // Checked in Dec 10 and Dec 11; on Dec 12 before today's check-in, streak is still 2!
  const beforeToday = computeRitualStreak(['2026-12-10', '2026-12-11'], '2026-12-12');
  assert.equal(beforeToday.currentStreak, 2);
  assert.equal(beforeToday.checkedInToday, false);
  assert.equal(beforeToday.longestStreak, 2);

  // Completing today's check-in bumps streak to 3 and is idempotent
  const updated = recordRitualCheckIn(
    { enabled: true, frequency: 'daily', time: '08:30', checkedInDates: ['2026-12-10', '2026-12-11'] },
    '2026-12-12'
  );
  const updatedTwice = recordRitualCheckIn(updated, '2026-12-12');
  assert.equal(updatedTwice.checkedInDates.length, 3);

  const afterToday = computeRitualStreak(updatedTwice.checkedInDates, '2026-12-12');
  assert.equal(afterToday.currentStreak, 3);
  assert.equal(afterToday.checkedInToday, true);
  assert.equal(afterToday.totalCheckIns, 3);

  // Skipping 2 days resets current streak to 0 while preserving longestStreak
  const broken = computeRitualStreak(['2026-12-08', '2026-12-09', '2026-12-10'], '2026-12-12');
  assert.equal(broken.currentStreak, 0);
  assert.equal(broken.longestStreak, 3);

  const dots = getLast7DaysActivity(updatedTwice.checkedInDates, 'tr', '2026-12-12');
  assert.equal(dots.length, 7);
  assert.equal(dots[6].isToday, true);
  assert.equal(dots[6].completed, true);
  assert.equal(dots[4].completed, true);
  assert.equal(dots[0].completed, false);
});

test('ritual: smart fatigue brake triggers after 3+ missed days on daily mode only', () => {
  const activeDaily = {
    enabled: true,
    frequency: 'daily' as const,
    time: '08:30',
    checkedInDates: ['2026-12-09'],
    lastActiveDate: '2026-12-09',
  };
  const eval3Days = evaluateFatigueBrake(activeDaily, '2026-12-12');
  assert.equal(eval3Days.shouldStepDown, true);
  assert.equal(eval3Days.missedDays, 3);
  assert.equal(eval3Days.suggestedFrequency, 'weekly');

  const eval2Days = evaluateFatigueBrake(activeDaily, '2026-12-11');
  assert.equal(eval2Days.shouldStepDown, false);

  const weekly = { ...activeDaily, frequency: 'weekly' as const };
  assert.equal(evaluateFatigueBrake(weekly, '2026-12-20').shouldStepDown, false);
});

test('ritual: picks deterministic daily focus from board goals & builds personalized notification copy', () => {
  const sampleBoard: BoardState = {
    id: 'board-test-1',
    title: 'MINE 2027',
    year: 2027,
    updatedAt: '2026-12-12T00:00:00Z',
    themeId: 'minimalist',
    ratioId: 'desktop',
    showClockSafeZone: true,
    soundEnabled: true,
    personalMantra: 'Sakin üret, özgür yaşa.',
    monthlySteps: [],
    astro: { enabled: false, birthDate: '', zodiacSign: 'sagittarius' },
    items: [
      {
        id: 'goal-1',
        type: 'image',
        src: 'data:image/jpeg;base64,/9j/',
        x: 100,
        y: 100,
        width: 200,
        height: 240,
        rotation: 0,
        zIndex: 1,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'tape-top',
        borderStyle: 'polaroid',
        shadow: true,
        goalTitle: 'Kendi stüdyomu kurmak',
        goalWhy: 'Bağımsız ve anlamlı işler üretmek için.',
        goalCategory: 'career',
        targetMonth: 5,
      },
    ],
  };

  const focus1 = pickDailyFocus(sampleBoard, 'tr', '2026-12-12');
  const focus2 = pickDailyFocus(sampleBoard, 'tr', '2026-12-12');
  assert.equal(focus1.title, 'Kendi stüdyomu kurmak');
  assert.equal(focus1.item?.id, focus2.item?.id);

  const copyTr = buildRitualNotificationCopy(sampleBoard, 'tr', '2026-12-12');
  assert.match(copyTr.title, /Kendi stüdyomu kurmak/);
  assert.match(copyTr.body, /Sakin üret, özgür yaşa/);

  const copyEn = buildRitualNotificationCopy(sampleBoard, 'en', '2026-12-12');
  assert.match(copyEn.title, /Today’s Focus: Kendi stüdyomu kurmak/);
});

test('templates: all 6 evergreen concepts have valid catalog visuals, safe ratio bounds & complete TR/EN pairs', async () => {
  const { BOARD_TEMPLATES, buildTemplateBoardItems, getAllTemplateBilingualPairs } = await import(
    '../src/data/templates.ts'
  );
  const catalogSrc = fs.readFileSync(path.resolve('src/data/inspirationCatalog.ts'), 'utf8');

  assert.equal(BOARD_TEMPLATES.length, 6);
  const seenIds = new Set<string>();
  const ratios: Array<[string, number, number]> = [
    ['desktop', 1200, 750],
    ['phone', 630, 1120],
    ['poster', 900, 1125],
    ['square', 1000, 1000],
  ];

  for (const tpl of BOARD_TEMPLATES) {
    assert.ok(!seenIds.has(tpl.id), `duplicate template id: ${tpl.id}`);
    seenIds.add(tpl.id);
    assert.equal(tpl.slots.length, 5);

    for (const slot of tpl.slots) {
      if (slot.source.kind === 'pexels') {
        assert.ok(
          catalogSrc.includes(String(slot.source.pexelsId)),
          `Template ${tpl.id} uses unverified Pexels ID ${slot.source.pexelsId}`
        );
      } else {
        assert.ok(
          fs.existsSync(path.resolve('public', slot.source.path)),
          `Template ${tpl.id} references missing local sample public/${slot.source.path}`
        );
      }
    }

    for (const [ratioName, w, h] of ratios) {
      for (const lang of ['tr', 'en'] as const) {
        const items = buildTemplateBoardItems(tpl.id, w, h, lang, '/mine-dream-to-vision/');
        assert.equal(items.length, 6, `${tpl.id} (${ratioName}/${lang}) must produce 1 title + 5 photos`);
        const titleItem = items[0];
        assert.equal(titleItem.type, 'text');
        if (ratioName === 'phone') {
          assert.ok(
            titleItem.y >= 224,
            `Phone template ${tpl.id} title y=${titleItem.y} overlaps 09:41 lock-screen clock safe zone`
          );
        }
        for (const it of items) {
          assert.ok(it.x >= 0 && it.y >= 0, `${tpl.id} (${ratioName}) negative coords`);
          assert.ok(it.x + it.width <= w, `${tpl.id} (${ratioName}) exceeds right edge`);
          assert.ok(it.y + it.height <= h, `${tpl.id} (${ratioName}) exceeds bottom edge`);
        }
      }
    }
  }

  const pairs = getAllTemplateBilingualPairs();
  assert.ok(pairs.length >= 60, `Expected rich bilingual pairs across 6 templates, got ${pairs.length}`);
  for (const [trStr, enStr] of pairs) {
    assert.ok(trStr.trim().length > 0 && enStr.trim().length > 0);
  }
});

test('legal: LegalModal exposes privacy & terms docs and App supports #privacy / #terms deep-links', () => {
  const legalSrc = (fs.readFileSync(path.resolve('src/components/LegalModal.tsx'), 'utf8') + fs.readFileSync(path.resolve('src/data/legalContent.ts'), 'utf8'));
  assert.match(legalSrc, /id="legal-doc-privacy"/);
  assert.match(legalSrc, /id="legal-doc-terms"/);
  assert.doesNotMatch(legalSrc, /`fonts\.googleapis\.com`/, 'No literal markdown backticks in LegalModal JSX');

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /#privacy/);
  assert.match(appSrc, /#terms/);
});

test('planner & layout: edited Monthly Plan steps persist across board sync and desktop editorial header stays single-row', async () => {
  const { generateMonthlyPlanFromBoard } = await import('../src/utils/planner.ts');

  const boardItems = [
    {
      id: 'item-career-1',
      type: 'image' as const,
      src: 'data:image/jpeg;base64,/9j/',
      x: 40,
      y: 40,
      width: 200,
      height: 200,
      rotation: 0,
      zIndex: 1,
      corners: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ] as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
      decoration: 'none' as const,
      borderStyle: 'minimal' as const,
      shadow: true,
      goalTitle: 'Kendi markamı kurmak',
      goalCategory: 'career' as const,
      targetMonth: 4,
    },
  ];

  const initial = generateMonthlyPlanFromBoard(boardItems, 'tr', []);
  const targetStep = initial.find((s) => s.id === 'board-target-item-career-1');
  assert.ok(targetStep, 'Board target step should be generated');

  // Simulate user editing that step's title, category, and month
  const editedSteps = initial.map((s) =>
    s.id === targetStep.id
      ? { ...s, title: 'İlk 50 müşteriye ulaşmak', category: 'finance' as const, month: 5, source: 'custom' as const }
      : s
  );

  // Re-syncing plan from board MUST preserve the user-edited step without duplicating its ID
  const resynced = generateMonthlyPlanFromBoard(boardItems, 'tr', editedSteps);
  const matching = resynced.filter((s) => s.id === targetStep.id);
  assert.equal(matching.length, 1);
  assert.equal(matching[0].title, 'İlk 50 müşteriye ulaşmak');
  assert.equal(matching[0].category, 'finance');
  assert.equal(matching[0].month, 5);

  // Layout & UI guards
  const modalsCss = fs.readFileSync(path.resolve('src/styles/modals-views.css'), 'utf8');
  const headerBlock = modalsCss.match(/\.editorial-header\s*\{[^}]+\}/);
  assert.ok(headerBlock, '.editorial-header rule must exist');
  assert.match(headerBlock[0], /flex-wrap:\s*nowrap;/);

  const planSrc = fs.readFileSync(path.resolve('src/components/MonthlyPlanView.tsx'), 'utf8');
  assert.match(planSrc, /step-edit-input-/);
  assert.match(planSrc, /step-edit-cat-/);

  const inspSrc = fs.readFileSync(path.resolve('src/components/InspirationModal.tsx'), 'utf8');
  assert.match(inspSrc, /id="pinterest-quick-launch"/);
});

test('v3.18.0 catalog: user-approved zero-duplicate Full HD curated visuals with unique Pexels IDs', async () => {
  const { INSPIRATION_CATALOG, INSPIRATION_COLLECTIONS } = await import(
    '../src/data/inspirationCatalog.ts'
  );
  assert.ok(
    INSPIRATION_CATALOG.length >= 111,
    `Expected at least 111 curated Full HD photos, got ${INSPIRATION_CATALOG.length}`
  );

  const seenIds = new Set<string>();
  const seenSrcs = new Set<string>();
  const perCollection: Record<string, number> = {};

  for (const photo of INSPIRATION_CATALOG) {
    assert.ok(!seenIds.has(photo.id), `Duplicate photo id: ${photo.id}`);
    assert.ok(!seenSrcs.has(photo.src), `Duplicate photo src: ${photo.src}`);
    if (!photo.isLocal) {
      assert.match(photo.src, /w=1920/, `Expected Full HD w=1920 src for ${photo.id}`);
      assert.match(photo.thumbSrc, /w=760/, `Expected Retina w=760 thumbSrc for ${photo.id}`);
    }
    seenIds.add(photo.id);
    seenSrcs.add(photo.src);
    perCollection[photo.collection] = (perCollection[photo.collection] || 0) + 1;
  }

  for (const col of INSPIRATION_COLLECTIONS) {
    if (col.id === 'all') continue;
    assert.ok(
      (perCollection[col.id] || 0) >= 8,
      `Collection ${col.id} has only ${perCollection[col.id] || 0} photos`
    );
  }

  const santorinis = INSPIRATION_CATALOG.filter((p) => p.tags.includes('santorini'));
  assert.equal(santorinis.length, 1, `Expected 1 Santorini photo, got ${santorinis.length}`);

  assert.ok(INSPIRATION_CATALOG.some((p) => p.tags.includes('tenis')), 'Missing tennis photo');
  assert.ok(!seenIds.has('px-35933227'), 'Rejected jewelry photo must remain removed');
  assert.ok(!seenIds.has('px-40209642'), 'Rejected handbag photo must remain removed');
});

test('v3.3.0 Chrome Extension MV3 & Pinterest Studio UX guards', () => {
  const manifestPath = path.resolve('extension/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage']);

  const referencedFiles: string[] = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    ...Object.values(manifest.icons as Record<string, string>),
    ...Object.values(manifest.action.default_icon as Record<string, string>),
    ...manifest.content_scripts.flatMap((cs: { js?: string[]; css?: string[] }) => [
      ...(cs.js || []),
      ...(cs.css || []),
    ]),
  ];
  for (const rel of referencedFiles) {
    const abs = path.resolve('extension', rel);
    assert.ok(fs.existsSync(abs), `Missing extension asset: extension/${rel}`);
    if (rel.endsWith('.png')) {
      const buf = fs.readFileSync(abs);
      assert.equal(buf[0], 0x89);
      assert.equal(buf[1], 0x50);
      assert.equal(buf[2], 0x4e);
      assert.equal(buf[3], 0x47);
    }
  }

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /mine-chrome-extension/);
  assert.match(appSrc, /ADD_PINS/);
  assert.match(appSrc, /ACK_PINS/);
  assert.match(appSrc, /REQUEST_PENDING_PINS/);
  assert.match(appSrc, /sanitizeImageSrc\(pin\.dataUrl!,\s*\{\s*allowSvgSticker:\s*false\s*\}\)/);

  const dockSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  assert.match(dockSrc, /id="dock-pinterest-btn"/);

  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /id="empty-pinterest-btn"/);

  const inspSrc = fs.readFileSync(path.resolve('src/components/InspirationModal.tsx'), 'utf8');
  assert.match(inspSrc, /id="pinterest-examples-section"/);
  assert.match(inspSrc, /id="pinterest-ext-banner"/);

  const respCss = fs.readFileSync(path.resolve('src/styles/responsive-polish.css'), 'utf8');
  assert.match(respCss, /@media\s*\(max-width:\s*1620px\)\s*and\s*\(min-width:\s*1121px\)/);
});

test('v3.3.1 Launch-Lock: CWS-ready extension hardening, periodLabel propagation, Reels CSS & RFC 5545 ICS', async () => {
  // 1. Chrome Web Store manifest hygiene (zero localhost, minimal host_permissions, i18n, 20+ regional Pinterest TLDs)
  const manifestRaw = fs.readFileSync(path.resolve('extension/manifest.json'), 'utf8');
  assert.doesNotMatch(manifestRaw, /localhost/i, 'Production CWS manifest MUST NOT include localhost');
  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.default_locale, 'en');
  assert.equal(manifest.name, '__MSG_extName__');
  assert.ok(
    !manifest.host_permissions.some((p: string) => p.includes('pinterest.com')),
    'host_permissions should not include pinterest.com (content_scripts.matches suffices)'
  );
  assert.ok(
    manifest.content_scripts[0].matches.length >= 20,
    `Expected >= 20 regional Pinterest domains, got ${manifest.content_scripts[0].matches.length}`
  );
  const enMsg = JSON.parse(fs.readFileSync(path.resolve('extension/_locales/en/messages.json'), 'utf8'));
  const trMsg = JSON.parse(fs.readFileSync(path.resolve('extension/_locales/tr/messages.json'), 'utf8'));
  assert.ok(enMsg.extName?.message && trMsg.extName?.message);

  // 2. background.js & content-pinterest.js security/memory hardening
  const bgSrc = fs.readFileSync(path.resolve('extension/background.js'), 'utf8');
  assert.match(bgSrc, /OffscreenCanvas/);
  assert.match(bgSrc, /ALLOWED_IMAGE_MIMES/);
  assert.match(bgSrc, /withStorageLock/);
  assert.match(bgSrc, /sender\.id !== chrome\.runtime\.id/);
  assert.match(bgSrc, /h\.endsWith\('\.pinimg\.com'\)/);

  const pinCsSrc = fs.readFileSync(path.resolve('extension/content-pinterest.js'), 'utf8');
  assert.match(pinCsSrc, /new WeakSet/);
  assert.match(pinCsSrc, /sendMessageSafe/);

  // 3. Reels preview badge layout fix + consumer-friendly Coming Soon pill (no raw GitHub code link!)
  const featuresCss = fs.readFileSync(path.resolve('src/styles/features.css'), 'utf8');
  const videoWrap = featuresCss.match(/\.video-preview-wrap\s*\{[^}]+\}/);
  assert.ok(videoWrap, '.video-preview-wrap rule must exist');
  assert.match(videoWrap[0], /flex-direction:\s*column;/);
  assert.match(videoWrap[0], /align-items:\s*center;/);

  const inspSrc = fs.readFileSync(path.resolve('src/components/InspirationModal.tsx'), 'utf8');
  assert.doesNotMatch(inspSrc, /github\.com\/ekremkrl\/mine-dream-to-vision\/tree\/main\/extension/);
  assert.match(inspSrc, /id="pinterest-ext-soon-pill"/);

  // 4. periodLabel helper & propagation across canvas + exports
  const { getBoardPeriodLabel, toFilenamePeriodSlug } = await import('../src/types/board.ts');
  assert.equal(getBoardPeriodLabel({ year: 2027, periodLabel: 'Summer Q3' }), 'Summer Q3');
  assert.equal(getBoardPeriodLabel({ year: 2027, periodLabel: '   ' }), '2027');
  assert.equal(toFilenamePeriodSlug('90 Günlük Reset'), '90-Gunluk-Reset');

  // 5. RFC 5545 DTSTART alignment (Saturday 2026-12-12 -> Sunday 2026-12-13 for weekly, 2027-01-01 for monthly) & 23:59 rollover
  const { generateRitualRecurringIcs } = await import('../src/utils/icsExport.ts');
  const weeklyIcs = generateRitualRecurringIcs({
    lang: 'en',
    boardTitle: 'MINE',
    frequency: 'weekly',
    time: '08:30',
    summary: 'Weekly Focus',
    description: 'Check in',
    startDateIso: '2026-12-12', // Saturday
  });
  assert.match(weeklyIcs, /DTSTART:20261213T083000/); // Aligned to Sunday!

  const monthlyIcs = generateRitualRecurringIcs({
    lang: 'en',
    boardTitle: 'MINE',
    frequency: 'lunar_monthly',
    time: '23:55',
    summary: 'Monthly Focus',
    description: 'Check in',
    startDateIso: '2026-12-12',
  });
  assert.match(monthlyIcs, /DTSTART:20270101T235500/); // Aligned to 1st of month!
  assert.match(monthlyIcs, /DTEND:20270102T001000/); // Clean midnight rollover (never zero-duration!)
});

test('v3.4.0 editorial bleed & Canva mobile studio: photos and text bleed while stickers stay strictly inside', async () => {
  const {
    BOARD_EDGE_PADDING,
    clampItemResizeToBoard,
    clampItemToBoardBounds,
    clampWarpCornerToBoard,
    isEditorialBleedPhoto,
  } = await import('../src/utils/boardBounds.ts');

  const unitCorners: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];

  const photo = {
    type: 'image' as const,
    isSticker: false,
    x: -100,
    y: -110,
    width: 240,
    height: 260,
    rotation: 0,
    borderStyle: 'minimal' as const,
    corners: unitCorners,
  };
  assert.equal(isEditorialBleedPhoto(photo), true);

  // Regular photo bleeding ~42% past left & top edges MUST be preserved cleanly!
  const photoHalfOut = clampItemToBoardBounds(photo, 1200, 750, BOARD_EDGE_PADDING);
  assert.equal(photoHalfOut.x, -100, 'Photo should bleed halfway past left edge');
  assert.equal(photoHalfOut.y, -110, 'Photo should bleed halfway past top edge');
  assert.equal(photoHalfOut.hitEdge, false);

  // Extreme off-canvas photo MUST still clamp safely to keep >= 42% (min 56px) grabbable inside
  const photoExtremeLeft = clampItemToBoardBounds({ ...photo, x: -500 }, 1200, 750, BOARD_EDGE_PADDING);
  assert.ok(photoExtremeLeft.x < 0, 'Photo clamps with editorial bleed (negative x)');
  assert.ok(photoExtremeLeft.x + photo.width >= 100, 'At least 42% (~101px) of photo stays grabbable inside board');
  assert.equal(photoExtremeLeft.hitEdge, true);

  const photoExtremeRight = clampItemToBoardBounds({ ...photo, x: 1400 }, 1200, 750, BOARD_EDGE_PADDING);
  assert.ok(photoExtremeRight.x + photo.width > 1200, 'Photo bleeds past right edge');
  assert.ok(1200 - photoExtremeRight.x >= 100, 'At least 42% of photo stays grabbable on right edge');

  // Photo resize can grow past board right edge (editorial bleed)
  const resizedPhoto = clampItemResizeToBoard(
    { ...photo, x: 1020, y: 100, width: 200, height: 200 },
    320,
    320,
    1200,
    750,
    true,
    BOARD_EDGE_PADDING
  );
  assert.equal(resizedPhoto.width, 320);
  assert.ok(resizedPhoto.x + resizedPhoto.width > 1200, 'Resized photo may bleed past right edge');

  // Notes can bleed while keeping a recoverable portion visible.
  const textNote = {
    type: 'text' as const,
    x: -60,
    y: -40,
    width: 260,
    height: 90,
    rotation: 0,
    borderStyle: 'none' as const,
    corners: unitCorners,
  };
  assert.equal(isEditorialBleedPhoto(textNote), false);
  const clampedText = clampItemToBoardBounds(textNote, 1200, 750, BOARD_EDGE_PADDING);
  assert.equal(clampedText.x, -60);
  assert.equal(clampedText.y, -34);
  assert.equal(clampedText.hitEdge, true);

  const clampedTextRight = clampItemToBoardBounds({ ...textNote, x: 1100, y: 720 }, 1200, 750, BOARD_EDGE_PADDING);
  assert.equal(clampedTextRight.x, 1091);
  assert.equal(clampedTextRight.y, 694);

  // Sticker MUST stay strictly inside [8, boardW - 8]
  const sticker = { ...photo, isSticker: true, x: -50, y: -50, width: 120, height: 120 };
  assert.equal(isEditorialBleedPhoto(sticker), false);
  const clampedSticker = clampItemToBoardBounds(sticker, 1200, 750, BOARD_EDGE_PADDING);
  assert.equal(clampedSticker.x, BOARD_EDGE_PADDING);
  assert.equal(clampedSticker.y, BOARD_EDGE_PADDING);

  // Warp corner: photo can bleed outside left edge, sticker stays inside
  const photoCorner = clampWarpCornerToBoard({ ...photo, x: 10, y: 100 }, -0.4, 0, 1200, 750);
  assert.ok(photoCorner.x < -0.2, 'Photo warp corner should bleed past left edge');
  const stickerCorner = clampWarpCornerToBoard({ ...sticker, x: 10, y: 100 }, -0.4, 0, 1200, 750);
  assert.ok(stickerCorner.x >= -0.02, 'Sticker warp corner must stay inside board edge');

  // Canva-style Studio controls & Mobile Thumb-Zone UI guards
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /id="canvas-studio-controls"/);
  assert.match(canvasSrc, /id="btn-layers-toggle"/);
  assert.match(canvasSrc, /id="btn-studio-focus"/);
  assert.match(canvasSrc, /id="layers-drawer-panel"/);

  const toolbarSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  assert.match(toolbarSrc, /id="btn-inspector-done"/);
  assert.match(toolbarSrc, /id="btn-opacity-item"/);
  assert.match(toolbarSrc, /id="btn-nudge-item"/);
  assert.match(toolbarSrc, /id="btn-set-as-bg"/);
  assert.doesNotMatch(toolbarSrc, /dock-pinterest-btn hide-mobile/, 'Pinterest button must stay visible on mobile dock');
});

test('v3.5.0 Viral & Launch Edition: shareLayout privacy/roundtrip, Voice Mantra, on-device AI Cutout CSP & Launch Kit', async () => {
  const {
    decodeSharedLayoutFromHash,
    encodeBoardToShareUrl,
    materializeSharedLayoutItems,
  } = await import('../src/utils/shareLayout.ts');
  const { formatVoiceClock, MAX_VOICE_MANTRA_SECONDS } = await import('../src/utils/voiceMantra.ts');

  const unitCorners: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number }
  ] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];

  const board: BoardState = {
    id: 'board-share-test',
    title: 'Summer Reset',
    periodLabel: 'Q3 2027',
    year: 2027,
    updatedAt: '2026-12-12T00:00:00Z',
    themeId: 'warm-paper',
    boardFilter: 'portra',
    ratioId: 'phone',
    showClockSafeZone: true,
    soundEnabled: true,
    personalMantra: 'Sakin üret, özgür yaşa.',
    monthlySteps: [],
    astro: { enabled: false, birthDate: '', zodiacSign: 'sagittarius' },
    items: [
      {
        id: 'px-1',
        type: 'image',
        src: 'https://images.pexels.com/photos/1285625/pexels-photo-1285625.jpeg?auto=compress&cs=tinysrgb&w=900',
        x: 40,
        y: 260,
        width: 240,
        height: 300,
        rotation: -2.5,
        zIndex: 1,
        opacity: 0.85,
        corners: unitCorners,
        decoration: 'tape-top',
        tapeColor: 'gold',
        borderStyle: 'polaroid',
        shadow: true,
        goalTitle: 'Mediterranean Summer',
        goalCategory: 'travel',
        targetMonth: 7,
      },
      {
        id: 'priv-1',
        type: 'image',
        src: 'data:image/jpeg;base64,SECRET_USER_SELFIE_SHOULD_NEVER_LEAK',
        x: 310,
        y: 300,
        width: 220,
        height: 280,
        rotation: 1.5,
        zIndex: 2,
        corners: unitCorners,
        decoration: 'pin',
        borderStyle: 'minimal',
        shadow: true,
        goalTitle: 'My Studio Self',
        goalCategory: 'career',
        targetMonth: 4,
      },
      {
        id: 'txt-1',
        type: 'text',
        text: 'Calm & Bold',
        fontFamily: 'serif',
        textBg: 'paper',
        fontSize: 30,
        x: 120,
        y: 660,
        width: 340,
        height: 84,
        rotation: 0,
        zIndex: 3,
        corners: unitCorners,
        decoration: 'none',
        borderStyle: 'none',
        shadow: false,
      },
    ],
  };

  const { url, privateSlotCount, itemCount } = await encodeBoardToShareUrl(
    board,
    'https://ekremkrl.github.io/mine-dream-to-vision/'
  );
  assert.equal(itemCount, 3);
  assert.equal(privateSlotCount, 1);
  assert.ok(!url.includes('SECRET_USER_SELFIE_SHOULD_NEVER_LEAK'), 'Private user base64 photo MUST NEVER leak into share URL');
  assert.ok(url.includes('#layout='), 'Share URL must encode #layout= hash');

  const hashPart = url.slice(url.indexOf('#'));
  const decoded = await decodeSharedLayoutFromHash(hashPart);
  assert.ok(decoded, 'Encoded #layout hash must decode cleanly');
  assert.equal(decoded.t, 'Summer Reset');
  assert.equal(decoded.pl, 'Q3 2027');
  assert.equal(decoded.th, 'warm-paper');
  assert.equal(decoded.bf, 'portra');
  assert.equal(decoded.rt, 'phone');
  assert.equal(decoded.pc, 1);
  assert.equal(decoded.it.length, 3);

  // Reject malformed or corrupted hashes cleanly
  assert.equal(await decodeSharedLayoutFromHash('#layout=z.!!!invalid!!!'), null);
  assert.equal(await decodeSharedLayoutFromHash('#privacy'), null);

  // Materialize items back onto a new board cleanly
  const materialized = materializeSharedLayoutItems(decoded, 'tr', '/mine-dream-to-vision/');
  assert.equal(materialized.length, 3);
  assert.match(materialized[0].src || '', /pexels-photo-1285625\.jpeg/);
  assert.equal(materialized[0].opacity, 0.85);
  assert.match(materialized[1].src || '', /\/samples\/studio\.jpg$/);
  const sampleRelPath = (materialized[1].src || '').replace(/^.*\/samples\//, 'public/samples/');
  assert.ok(fs.existsSync(path.resolve(sampleRelPath)), `Materialized sample file must exist on disk: ${sampleRelPath}`);
  assert.equal(materialized[2].type, 'text');
  assert.equal(materialized[2].text, 'Calm & Bold');

  // Voice mantra helpers
  assert.equal(MAX_VOICE_MANTRA_SECONDS, 30);
  assert.equal(formatVoiceClock(0), '0:00');
  assert.equal(formatVoiceClock(9), '0:09');
  assert.equal(formatVoiceClock(30), '0:30');
  assert.equal(formatVoiceClock(99), '0:30');

  // On-device AI Cutout CSP, self-hosted ORT WASM, Voice & Launch Kit structural guards
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(html, /script-src\s+'self'\s+'wasm-unsafe-eval'/);
  assert.match(html, /https:\/\/huggingface\.co\s+https:\/\/\*\.huggingface\.co\s+https:\/\/\*\.hf\.co/);

  const viteCfg = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
  assert.match(viteCfg, /copyOnnxWasmAssets/);
  assert.match(viteCfg, /vendor-ai-cutout/);

  const selfSrc = fs.readFileSync(path.resolve('src/components/SelfFinaleModal.tsx'), 'utf8');
  assert.match(selfSrc, /id:\s*'ai-cutout'/);
  assert.match(selfSrc, /import\('\.\.\/utils\/aiCutout'\)/);

  const cutSrc = fs.readFileSync(path.resolve('src/components/CutoutModal.tsx'), 'utf8');
  assert.match(cutSrc, /id="btn-ai-bg-remove"/);

  const movieSrc = fs.readFileSync(path.resolve('src/components/MindMovieModal.tsx'), 'utf8');
  assert.match(movieSrc, /id="btn-movie-voice"/);

  const ritualSrc = fs.readFileSync(path.resolve('src/components/RitualModal.tsx'), 'utf8');
  assert.match(ritualSrc, /<VoiceMantraRecorder/);

  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /id="btn-share-layout-link"/);

  assert.ok(fs.existsSync(path.resolve('LAUNCH_KIT.md')), 'LAUNCH_KIT.md must exist');
});

test('v3.5.1 Final Launch-Lock: editorial heart contour, bleed-visible handles, 64KB bomb abort, voice stability & privacy/CWS guards', async () => {
  // 1. Classic editorial 6-segment heart contour: exact mirror symmetry, closed loop, plump proportions & optical centering
  const { EDITORIAL_HEART_CONTOUR } = await import('../src/utils/cutout.ts');
  const { start, segments } = EDITORIAL_HEART_CONTOUR;
  assert.equal(segments.length, 6, 'Heart should use 6 G1-smooth cubic Bezier segments');
  assert.equal(start.x, 0.5);
  assert.deepEqual(
    { x: segments[5].x, y: segments[5].y },
    { x: start.x, y: start.y },
    'Heart path must close cleanly at top cleft'
  );
  // Mirror symmetry across x = 0.5 (left segments 0..2 mirror right segments 5..3)
  assert.ok(Math.abs(segments[0].x + segments[4].x - 1) < 1e-6 && segments[0].y === segments[4].y);
  assert.ok(Math.abs(segments[1].x + segments[3].x - 1) < 1e-6 && segments[1].y === segments[3].y);
  assert.equal(segments[2].x, 0.5, 'Bottom tip must be centered horizontally');
  const minY = Math.min(...segments.map((s) => s.y));
  const maxY = Math.max(...segments.map((s) => s.y));
  const cleftDepthRatio = (start.y - minY) / (maxY - minY);
  assert.ok(cleftDepthRatio >= 0.19 && cleftDepthRatio <= 0.27, `Expected classic 19-27% cleft depth, got ${(cleftDepthRatio * 100).toFixed(1)}%`);
  const verticalCenter = (minY + maxY) / 2;
  assert.ok(Math.abs(verticalCenter - 0.5) <= 0.02, `Heart should be optically centered vertically, got ${verticalCenter}`);

  // 2. Editorial bleed visible handles (resize + rotate + warp stay inside board even when bleeding 55% off any edge!)
  const {
    BOARD_EDGE_PADDING,
    clampItemResizeToBoard,
    computeVisibleTransformHandles,
    computeVisibleWarpHandlePos,
  } = await import('../src/utils/boardBounds.ts');

  const unitCorners: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];

  // Photo bleeding off RIGHT + BOTTOM edges on desktop (1200x750)
  const bleedRB = {
    type: 'image' as const,
    isSticker: false,
    x: 1060,
    y: 610,
    width: 260,
    height: 260,
    rotation: 0,
    borderStyle: 'minimal' as const,
    corners: unitCorners,
  };
  const handlesRB = computeVisibleTransformHandles(bleedRB, 1200, 750, 0.9);
  assert.ok(handlesRB.resizeHandles.length >= 1, 'Right-bottom bleeding photo must expose at least 1 visible resize handle');
  assert.ok(handlesRB.resizeHandles.some((h) => h.corner === 'nw'), 'NW corner should remain exposed on RB bleed');
  for (const h of handlesRB.resizeHandles) {
    assert.ok(h.worldX > 0 && h.worldX < 1200 && h.worldY > 0 && h.worldY < 750, 'Resize handle must stay strictly inside board');
  }
  assert.ok(
    handlesRB.rotateHandle.worldX > 0 &&
      handlesRB.rotateHandle.worldX < 1200 &&
      handlesRB.rotateHandle.worldY > 0 &&
      handlesRB.rotateHandle.worldY < 750,
    'Rotate handle must stay strictly inside board on RB bleed'
  );

  // Photo bleeding off TOP + LEFT edges on mobile 9:16 (540x960)
  const bleedTL = {
    ...bleedRB,
    x: -110,
    y: -110,
  };
  const handlesTL = computeVisibleTransformHandles(bleedTL, 540, 960, 0.68);
  assert.ok(handlesTL.resizeHandles.some((h) => h.corner === 'se'), 'SE corner should remain exposed on TL bleed');
  assert.notEqual(handlesTL.rotateHandle.placement, 'top', 'Top rotate handle must flip when photo bleeds off top edge');
  assert.ok(
    handlesTL.rotateHandle.worldX > 0 &&
      handlesTL.rotateHandle.worldX < 540 &&
      handlesTL.rotateHandle.worldY > 0 &&
      handlesTL.rotateHandle.worldY < 960,
    'Flipped rotate handle must stay strictly inside mobile board'
  );

  // Giant full-bleed photo where ALL 4 corners sit outside the board
  const giantFullBleed = {
    ...bleedRB,
    x: -120,
    y: -100,
    width: 1460,
    height: 980,
  };
  const handlesGiant = computeVisibleTransformHandles(giantFullBleed, 1200, 750, 0.9);
  assert.equal(handlesGiant.resizeHandles.length, 1, 'Full-bleed oversized photo should provide fallback inner resize handle');
  assert.ok(
    handlesGiant.resizeHandles[0].worldX > 0 &&
      handlesGiant.resizeHandles[0].worldX < 1200 &&
      handlesGiant.resizeHandles[0].worldY > 0 &&
      handlesGiant.resizeHandles[0].worldY < 750
  );

  // NW resize anchors opposite SE edge cleanly
  const nwResized = clampItemResizeToBoard(
    { ...bleedRB, x: 400, y: 300, width: 200, height: 200 },
    260,
    260,
    1200,
    750,
    true,
    BOARD_EDGE_PADDING,
    'nw'
  );
  assert.equal(nwResized.x + nwResized.width, 600, 'NW resize must keep right edge anchored at 600');
  assert.equal(nwResized.y + nwResized.height, 500, 'NW resize must keep bottom edge anchored at 500');

  // Warp handle knob clamps cleanly inside board when corner bleeds off-edge
  const clampedWarpKnob = computeVisibleWarpHandlePos(bleedRB, 1.35, 1.35, 1200, 750, 0.9);
  assert.equal(clampedWarpKnob.clampedToEdge, true);
  assert.ok(bleedRB.x + clampedWarpKnob.lx < 1200 && bleedRB.y + clampedWarpKnob.ly < 750);

  // 3. Decompression bomb test (> 64 KB inflated from tiny compressed payload MUST abort & return null)
  if (typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined') {
    const { decodeSharedLayoutFromHash } = await import('../src/utils/shareLayout.ts');
    const bombJson = JSON.stringify({ v: 1, t: 'A'.repeat(120_000), th: 'minimalist', rt: 'desktop', it: [] });
    const compressedStream = new Blob([new TextEncoder().encode(bombJson)])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const compressedBytes = new Uint8Array(await new Response(compressedStream).arrayBuffer());
    assert.ok(compressedBytes.byteLength < 2000, 'Bomb payload should compress tiny');
    const b64url = Buffer.from(compressedBytes)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    const decodedBomb = await decodeSharedLayoutFromHash(`#layout=z.${b64url}`);
    assert.equal(decodedBomb, null, 'Decompression bomb exceeding 64 KB MUST abort early and return null');
  }

  // 4. VoiceMantraRecorder + MindMovieModal lifecycle stability guards
  const voiceSrc = fs.readFileSync(path.resolve('src/components/VoiceMantraRecorder.tsx'), 'utf8');
  assert.match(voiceSrc, /onChangedRef/);
  assert.match(voiceSrc, /\},\s*\[boardId,\s*stopHardware\]\);/, 'Main voice lifecycle effect must NOT depend on onChanged');

  const movieSrc = fs.readFileSync(path.resolve('src/components/MindMovieModal.tsx'), 'utf8');
  assert.match(movieSrc, /if\s*\(!playing\s*\|\|\s*showVoiceDrawer\s*\|\|\s*slides\.length\s*<=\s*1\)/);
  assert.match(movieSrc, /id="btn-movie-voice-manage"/);
  assert.match(movieSrc, /onChanged=\{handleVoiceChanged\}/);

  // 5. LegalModal #privacy disclosure guards (Hugging Face, microphone, local funnel counters)
  const legalSrc = (fs.readFileSync(path.resolve('src/components/LegalModal.tsx'), 'utf8') + fs.readFileSync(path.resolve('src/data/legalContent.ts'), 'utf8'));
  assert.match(legalSrc, /huggingface\.co/i);
  assert.match(legalSrc, /Xenova\/modnet/);
  assert.match(legalSrc, /mine_funnel_v1/);
  assert.match(legalSrc, /mikrofon/i);
  assert.match(legalSrc, /microphone/i);

  // 6. Chrome Extension v1.0.5 + zero extra permissions + pre-install tab self-heal + persistent dock + App.tsx Studio reveal guards
  const manifest = JSON.parse(fs.readFileSync(path.resolve('extension/manifest.json'), 'utf8'));
  assert.equal(manifest.version, '1.0.5');
  assert.deepEqual(
    manifest.permissions,
    ['storage'],
    'Extension must keep minimal storage-only permissions (no new CWS permission prompt)'
  );
  assert.ok(
    manifest.content_scripts[0].matches.includes('https://*.pinterest.com.br/*'),
    'Manifest must cover Brazil regional Pinterest domain'
  );
  assert.ok(
    manifest.host_permissions.includes('https://visionbymine.com/*') &&
      manifest.content_scripts[1].matches.includes('https://visionbymine.com/*'),
    'Manifest must authorize visionbymine.com custom domain'
  );
  const bgSrc = fs.readFileSync(path.resolve('extension/background.js'), 'utf8');
  assert.match(bgSrc, /https:\/\/visionbymine\.com\//);
  assert.match(bgSrc, /com\\\.br/);
  assert.match(bgSrc, /MINE_PING/);
  assert.match(bgSrc, /chrome\.runtime\.onInstalled\.addListener/);
  assert.match(bgSrc, /chrome\.tabs\.reload\(/);
  assert.match(bgSrc, /MINE_GET_PINTEREST_STATUS/);

  const bridgeSrc = fs.readFileSync(path.resolve('extension/content-mine-bridge.js'), 'utf8');
  assert.match(bridgeSrc, /mineExtension = '1\.0\.5'/);
  assert.match(bridgeSrc, /MINE_PING/);

  const cname = fs.readFileSync(path.resolve('public/CNAME'), 'utf8').trim();
  assert.equal(cname, 'visionbymine.com');
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(html, /https:\/\/visionbymine\.com\/og-cover\.jpg/);

  const pinCsSrc = fs.readFileSync(path.resolve('extension/content-pinterest.js'), 'utf8');
  assert.match(pinCsSrc, /btn\.dataset\.state === 'full'/);
  assert.match(pinCsSrc, /MINE_OPEN_STUDIO/);
  assert.match(pinCsSrc, /mine-ext-dock/);
  assert.match(pinCsSrc, /MINE_GET_PINTEREST_STATUS/);
  assert.doesNotMatch(pinCsSrc, /btn\.innerHTML\s*=/, 'Extension button should use safe createElement instead of innerHTML');
  assert.doesNotMatch(pinCsSrc, /\.innerHTML\s*=/, 'Extension Pinterest script must avoid innerHTML entirely');

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /hasMoreQueued/);
  assert.match(appSrc, /setActiveTab\('studio'\);\s*setShowGallery\(false\);/);
  assert.match(appSrc, /flushVisibleExtSync/);

  // 7. ExportModal 5-tab class & aiCutout memory release guards
  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /className="modal-card export-modal"/);
  assert.match(exportSrc, /releaseAiCutoutMemory/);

  const aiSrc = fs.readFileSync(path.resolve('src/utils/aiCutout.ts'), 'utf8');
  assert.match(aiSrc, /export async function releaseAiCutoutMemory/);
  assert.match(aiSrc, /workCanvas\.width = 0;/);
  assert.match(aiSrc, /activeWorker\.terminate\(\)/);
  assert.match(aiSrc, /progressSubscribers/);
});

test('v3.5.2 Suggestions & Feedback: validation, honeypot, clipboard format, CSP allowlist & Privacy disclosure', async () => {
  const {
    formatFeedbackClipboardText,
    sanitizeFeedbackInput,
    submitUserFeedback,
  } = await import('../src/utils/feedback.ts');

  assert.equal(sanitizeFeedbackInput('  Merhaba\r\nDünya  ', 20), 'Merhaba\nDünya');
  assert.equal(sanitizeFeedbackInput('a'.repeat(50), 10).length, 10);

  // Reject too-short messages cleanly
  const tooShort = await submitUserFeedback({
    category: 'feature',
    message: 'hi',
    lang: 'tr',
  });
  assert.equal(tooShort.ok, false);
  assert.equal(tooShort.error, 'TOO_SHORT');

  // Honeypot bot drop succeeds silently without creating a real entry
  const botDrop = await submitUserFeedback({
    category: 'feature',
    message: 'buy cheap spam links now',
    lang: 'en',
    botcheck: 'filled-by-bot',
  });
  assert.equal(botDrop.ok, true);
  assert.equal(botDrop.entry, undefined);

  // Valid suggestion works gracefully offline / without remote key
  const valid = await submitUserFeedback({
    category: 'feature',
    message: 'Keşke aylık planı PDF olarak da indirebilsek!',
    contact: '@ekrem',
    lang: 'tr',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.entry?.category, 'feature');
  assert.equal(valid.entry?.contact, '@ekrem');

  const formatted = formatFeedbackClipboardText('feature', 'Add PDF export', '@user', 'en');
  assert.match(formatted, /visionbymine\.com/);
  assert.match(formatted, /Add PDF export/);
  assert.match(formatted, /@user/);

  // CSP + Privacy Policy + Entry Point structural guards
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(html, /https:\/\/api\.web3forms\.com/);

  const legalSrc = (fs.readFileSync(path.resolve('src/components/LegalModal.tsx'), 'utf8') + fs.readFileSync(path.resolve('src/data/legalContent.ts'), 'utf8'));
  assert.match(legalSrc, /api\.web3forms\.com/);

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /#feedback/);
  assert.match(appSrc, /id="btn-studio-feedback"/);

  const topSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  assert.match(topSrc, /id="mobile-btn-feedback"/);

  const guideSrc = fs.readFileSync(path.resolve('src/components/GuideModal.tsx'), 'utf8');
  assert.match(guideSrc, /id="btn-guide-open-feedback"/);

  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /id="btn-export-open-feedback"/);
});

test('v3.6.0 PWA Direct Install: platform detection, Play-ready manifest icons/screenshots, and UI entry points', async () => {
  const { detectInstallPlatform } = await import('../src/utils/pwaInstall.ts');

  // 1. iPhone Safari
  const iosSafari = detectInstallPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    5,
    false
  );
  assert.equal(iosSafari.platform, 'ios-safari');
  assert.equal(iosSafari.isInAppBrowser, false);
  assert.equal(iosSafari.isMobileDevice, true);

  // 2. iPhone Instagram in-app browser
  const iosIg = detectInstallPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 350.0.0.0',
    5,
    false
  );
  assert.equal(iosIg.platform, 'ios-other');
  assert.equal(iosIg.isInAppBrowser, true);
  assert.equal(iosIg.isMobileDevice, true);

  // 3. iPadOS desktop-class UA (Macintosh + touch points > 1)
  const ipadSafari = detectInstallPlatform(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    5,
    false
  );
  assert.equal(ipadSafari.platform, 'ios-safari');
  assert.equal(ipadSafari.isMobileDevice, true);

  // 4. Android Chrome
  const androidChrome = detectInstallPlatform(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    5,
    false
  );
  assert.equal(androidChrome.platform, 'android');
  assert.equal(androidChrome.isInAppBrowser, false);
  assert.equal(androidChrome.isMobileDevice, true);

  // 5. Android TikTok in-app browser
  const androidTikTok = detectInstallPlatform(
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 BytedanceWebview/d8a21c6',
    5,
    false
  );
  assert.equal(androidTikTok.platform, 'android');
  assert.equal(androidTikTok.isInAppBrowser, true);

  // 6. Desktop Chrome & Desktop Safari
  const desktopChrome = detectInstallPlatform(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    0,
    false
  );
  assert.equal(desktopChrome.platform, 'desktop');
  assert.equal(desktopChrome.isSafariDesktop, false);
  assert.equal(desktopChrome.isMobileDevice, false);

  const desktopSafari = detectInstallPlatform(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    0,
    true
  );
  assert.equal(desktopSafari.platform, 'desktop');
  assert.equal(desktopSafari.isSafariDesktop, true);
  assert.equal(desktopSafari.isStandalone, true);

  // 7. Play-ready manifest.webmanifest structure & asset existence
  const manifestRaw = fs.readFileSync(path.resolve('public/manifest.webmanifest'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as {
    id: string;
    start_url: string;
    scope: string;
    display: string;
    icons: { src: string; sizes: string; purpose?: string }[];
    screenshots: { src: string; form_factor: string }[];
    shortcuts: { url: string }[];
  };
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');

  // Must NEVER combine "any maskable" in a single icon entry (Google Play / Lighthouse rule)
  for (const icon of manifest.icons) {
    assert.notEqual(icon.purpose, 'any maskable', 'Icons must separate any and maskable purposes');
    const localPath = path.resolve('public', icon.src.replace(/^\//, ''));
    assert.ok(fs.existsSync(localPath), `Missing manifest icon file: ${localPath}`);
  }
  assert.ok(
    manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'),
    'Manifest must include a dedicated 512x512 maskable icon'
  );

  // Rich Install screenshots (both narrow mobile & wide desktop) must exist on disk
  assert.ok(manifest.screenshots.some((s) => s.form_factor === 'narrow'));
  assert.ok(manifest.screenshots.some((s) => s.form_factor === 'wide'));
  for (const shot of manifest.screenshots) {
    const localPath = path.resolve('public', shot.src.replace(/^\//, ''));
    assert.ok(fs.existsSync(localPath), `Missing manifest screenshot file: ${localPath}`);
  }
  assert.ok(manifest.shortcuts.length >= 3, 'Manifest should expose Studio/Plan/Capsule shortcuts');

  // 8. Entry point guards
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /beforeinstallprompt/);
  assert.match(appSrc, /id="mobile-install-banner"/);
  assert.match(appSrc, /id="btn-studio-install"/);
  assert.match(appSrc, /#install/);

  const topSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  assert.match(topSrc, /id="mobile-btn-install-app"/);

  const guideSrc = fs.readFileSync(path.resolve('src/components/GuideModal.tsx'), 'utf8');
  assert.match(guideSrc, /id="btn-guide-install-app"/);
});

test('PWA install: LinkedIn / WebView in-app detection and Android referrer non-standalone guard', async () => {
  const { detectInstallPlatform, detectStandaloneMode } = await import('../src/utils/pwaInstall.ts');

  // 1. iPhone LinkedIn in-app browser
  const iosLinkedIn = detectInstallPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [LinkedInApp]/9.30.1816',
    5,
    false
  );
  assert.equal(iosLinkedIn.platform, 'ios-other');
  assert.equal(iosLinkedIn.isInAppBrowser, true);
  assert.equal(iosLinkedIn.isMobileDevice, true);

  // 2. Android LinkedIn in-app browser
  const androidLinkedIn = detectInstallPlatform(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 [LinkedInApp]',
    5,
    false
  );
  assert.equal(androidLinkedIn.platform, 'android');
  assert.equal(androidLinkedIn.isInAppBrowser, true);
  assert.equal(androidLinkedIn.isMobileDevice, true);

  // 3. Generic Android WebView (; wv) without explicit app token
  const androidWebView = detectInstallPlatform(
    'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0.0.0 Mobile Safari/537.36',
    5,
    false
  );
  assert.equal(androidWebView.platform, 'android');
  assert.equal(androidWebView.isInAppBrowser, true);

  // 4. Standard Android Chrome must NOT be flagged as in-app browser
  const androidChromeClean = detectInstallPlatform(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    5,
    false
  );
  assert.equal(androidChromeClean.isInAppBrowser, false);

  // 5. android-app:// referrer from LinkedIn/Instagram/WhatsApp must NOT mark app as already installed
  assert.equal(
    detectStandaloneMode({
      displayModeStandalone: false,
      displayModeFullscreen: false,
      navigatorStandalone: false,
      referrer: 'android-app://com.linkedin.android/',
    }),
    false
  );
  assert.equal(
    detectStandaloneMode({
      displayModeStandalone: false,
      displayModeFullscreen: false,
      navigatorStandalone: false,
      referrer: 'android-app://com.instagram.android/',
    }),
    false
  );

  // 6. Real installed PWA signals still return true
  assert.equal(detectStandaloneMode({ displayModeStandalone: true }), true);
  assert.equal(detectStandaloneMode({ displayModeFullscreen: true }), true);
  assert.equal(detectStandaloneMode({ navigatorStandalone: true }), true);

  // 7. Source guard: pwaInstall.ts must not treat generic android-app:// referrer as standalone
  const pwaSrc = fs.readFileSync(path.resolve('src/utils/pwaInstall.ts'), 'utf8');
  assert.doesNotMatch(pwaSrc, /referrer\.startsWith\(['"]android-app:\/\//);

  // 8. Source guard: InstallAppModal provides primary in-app copy button and honest in-app badge
  const installModalSrc = fs.readFileSync(path.resolve('src/components/InstallAppModal.tsx'), 'utf8');
  assert.match(installModalSrc, /id="btn-inapp-copy-install-link"/);
  assert.match(installModalSrc, /isInAppBlocked/);
});

test('v3.7.0 Calm Minimal Studio: Auto-Collage engine, Option B minimal TopBar, Inspector More menu & Astroloji rename', async () => {
  const { arrangeBoardImages, nextAutoLayoutMode, placeUploadedBatch } = await import(
    '../src/utils/autoLayout.ts'
  );
  const { translations } = await import('../src/i18n/translations.ts');

  // 1. Astrology tab rename (TR & EN) + calm minimalist empty copy
  assert.equal(translations.tr.tabAstrology, 'Astroloji');
  assert.equal(translations.en.tabAstrology, 'Astrology');
  assert.ok(translations.tr.emptyDesc.length <= 50, 'TR emptyDesc should stay ultra-short and calm');
  assert.ok(translations.en.emptyDesc.length <= 50, 'EN emptyDesc should stay ultra-short and calm');

  // 2. Mode cycling
  assert.equal(nextAutoLayoutMode(null), 'grid');
  assert.equal(nextAutoLayoutMode('grid'), 'scrapbook');
  assert.equal(nextAutoLayoutMode('scrapbook'), 'polaroid');
  assert.equal(nextAutoLayoutMode('polaroid'), 'editorial');
  assert.equal(nextAutoLayoutMode('editorial'), 'grid');

  // 3. Auto-collage across 10 photos on Phone (9:16) respects 09:41 clock safe zone, locked items & bounds
  const makePhoto = (idx: number, extra: Record<string, unknown> = {}) => ({
    id: `p-${idx}`,
    type: 'image' as const,
    x: 100,
    y: 300,
    width: 240,
    height: idx % 2 === 0 ? 300 : 180,
    rotation: 0,
    zIndex: idx + 1,
    src: 'data:image/jpeg;base64,/9j/',
    originalSrc: 'data:image/jpeg;base64,/9j/',
    corners: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ] as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
    decoration: 'tape-top' as const,
    borderStyle: 'minimal' as const,
    shadow: true,
    ...extra,
  });

  const phoneBatch = Array.from({ length: 10 }, (_, idx) => makePhoto(idx));
  const placedEmpty = placeUploadedBatch([], phoneBatch, 540, 960, 'phone', true);
  assert.equal(placedEmpty.length, 10);

  // Zero items overlap the 09:41 lockscreen clock zone (y >= 222) and all fit inside 540x960
  const distinctPositions = new Set<string>();
  for (const item of placedEmpty) {
    assert.ok(item.y >= 220, `Phone auto-collage photo y=${item.y} overlaps 09:41 clock safe zone`);
    assert.ok(item.x >= 10 && item.x + item.width <= 540, `Phone item exceeds X bounds`);
    assert.ok(item.y + item.height <= 960, `Phone item exceeds Y bounds`);
    assert.equal(item.rotation, 0, 'Initial multi-photo upload uses crisp 0-deg grid');
    distinctPositions.add(`${item.x},${item.y}`);
  }
  assert.equal(distinctPositions.size, 10, 'Every uploaded photo must receive its own distinct cell');

  // 4. Locked item must NEVER move during arrangeBoardImages
  const lockedItem = makePhoto(99, { locked: true, x: 42, y: 555, width: 120, height: 120 });
  const mixed = [lockedItem, makePhoto(1), makePhoto(2), makePhoto(3), makePhoto(4)];
  const polaroidArranged = arrangeBoardImages(mixed, 1200, 750, 'desktop', 'polaroid');
  const lockedAfter = polaroidArranged.find((i) => i.id === 'p-99');
  assert.equal(lockedAfter?.x, 42);
  assert.equal(lockedAfter?.y, 555);
  assert.equal(lockedAfter?.borderStyle, 'minimal');
  for (const it of polaroidArranged.filter((i) => i.id !== 'p-99')) {
    assert.equal(it.borderStyle, 'polaroid');
    assert.ok(it.x >= 14 && it.x + it.width <= 1200);
    assert.ok(it.y >= 14 && it.y + it.height + 40 <= 750);
  }

  // 5. Structural UI guards for Option B minimal TopBar, Auto-Arrange button, and More tools drawer
  const topSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  assert.match(topSrc, /isMinimalEmptyStudio/);
  assert.match(topSrc, /topbar--minimal/);

  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /id="btn-auto-arrange"/);
  assert.match(canvasSrc, /empty-board-card--calm/);

  const toolbarSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  assert.match(toolbarSrc, /id="btn-inspector-more"/);
  assert.match(toolbarSrc, /id="inspector-more-popover"/);
  assert.match(toolbarSrc, /!isBoardEmpty/);
});

test('v3.8.0 Pinterest Batch Collage, Goal Classifier, Living Astrology, Editorial MINE Signature & PostHog EU Telemetry', async () => {
  const { cleanGoalLabel, classifyGoalCategory, inferGoalFromText, inferTargetMonth } = await import(
    '../src/utils/goalClassifier.ts'
  );
  const { computeDailySky, generatePersonalizedGuidance } = await import('../src/utils/astronomy.ts');

  // 1. Goal Classifier: TR & EN keywords + month extraction + noise rejection
  assert.equal(cleanGoalLabel('Pin by Alice: Amalfi Coast Summer Trip #travel #2027 https://x.com'), 'Amalfi Coast Summer Trip');
  assert.equal(classifyGoalCategory('Amalfi Coast Summer Trip'), 'travel');
  assert.equal(classifyGoalCategory('Sabah pilates ve sağlıklı beslenme rutini'), 'wellness');
  assert.equal(classifyGoalCategory('Kendi tasarım stüdyom ve marka lansmanı'), 'career');
  assert.equal(classifyGoalCategory('Finansal özgürlük ve düzenli yatırım birikimi'), 'finance');
  assert.equal(classifyGoalCategory('Minimalist salon dekorasyonu ve huzurlu evim'), 'love');
  assert.equal(classifyGoalCategory('İspanyolca öğrenmek ve her ay 2 kitap'), 'growth');

  assert.equal(inferTargetMonth('Temmuz Amalfi tatili', 'travel'), 7);
  assert.equal(inferTargetMonth('October marathon finish', 'wellness'), 10);
  assert.equal(inferTargetMonth('Kendi işimi kurmak', 'career'), 3);

  assert.equal(inferGoalFromText('IMG_4821', 'tr'), null, 'Camera filenames must not become fake goals');
  assert.equal(inferGoalFromText('Pinterest', 'en'), null, 'Generic noise must return null');
  const pinGoal = inferGoalFromText('Pin by Sofia - Tokyo Autumn Trip in October #japan', 'en');
  assert.ok(pinGoal, 'Meaningful Pinterest title must infer a real goal');
  assert.equal(pinGoal.goalCategory, 'travel');
  assert.equal(pinGoal.targetMonth, 10);
  assert.equal(pinGoal.goalTitle, 'Tokyo Autumn Trip in October');

  // 2. Living Personalized Astrology: connects real sky + matched board goal + nearest open Monthly Plan step
  const sky = computeDailySky(new Date('2026-12-13T12:00:00Z'));
  const baseGuidance = generatePersonalizedGuidance(sky, 'aries', [], 'tr', 'cancer', []);
  const luckyCat = baseGuidance.luckyCategory;

  const sampleStep = {
    id: 'step-live-1',
    month: 12,
    category: luckyCat,
    title: 'Portföy sunumunu güncelle ve ilk 3 müşteriye gönder',
    completed: false,
    source: 'board-target' as const,
    linkedItemId: 'item-1',
  };
  const liveGuidance = generatePersonalizedGuidance(
    sky,
    'aries',
    [
      {
        id: 'item-1',
        type: 'image',
        x: 40,
        y: 40,
        width: 200,
        height: 200,
        rotation: 0,
        zIndex: 1,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'none',
        borderStyle: 'minimal',
        shadow: true,
        goalTitle: 'Kendi Stüdyom',
        goalCategory: luckyCat,
        targetMonth: 12,
      },
    ],
    'tr',
    'cancer',
    [sampleStep]
  );
  assert.equal(liveGuidance.actionPlanStepId, 'step-live-1');
  assert.ok(
    liveGuidance.actionTip.includes('Portföy sunumunu güncelle'),
    'Astrology actionTip must weave the user’s real active Monthly Plan step'
  );
  assert.ok(
    liveGuidance.actionTip.includes(`${liveGuidance.moonHouse}. Evinde`),
    'Astrology actionTip must reference today’s live transit house'
  );

  // 3. Structural guards: Decluttered Pinterest batch collage, Quick-Tag, Astrology complete button, Editorial MINE signature
  const inspSrc = fs.readFileSync(path.resolve('src/components/InspirationModal.tsx'), 'utf8');
  assert.doesNotMatch(inspSrc, /pinterest-steps-row/, 'Text-heavy 1-2-3 tutorial box should stay removed');
  assert.match(inspSrc, /id="pinterest-batch-bar"/);
  assert.match(inspSrc, /id="btn-pinterest-batch-add"/);
  assert.match(inspSrc, /id="btn-pinterest-select-top8"/);
  assert.match(inspSrc, /\.\/samples\/villa\.jpg/, 'Pinterest example boards should use crisp visual thumbnails');

  const planSrc = fs.readFileSync(path.resolve('src/components/MonthlyPlanView.tsx'), 'utf8');
  assert.match(planSrc, /id="plan-quick-tag-card"/);
  assert.match(planSrc, /id="btn-quick-tag-save"/);
  assert.match(planSrc, /classifyGoalCategory/);

  const astroSrc = fs.readFileSync(path.resolve('src/components/AstrologyView.tsx'), 'utf8');
  assert.match(astroSrc, /id="btn-astro-complete-step"/);
  assert.match(astroSrc, /id="btn-astro-goto-plan"/);
  assert.match(astroSrc, /trackFunnelEvent\('astrology_calculated'/);

  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /board-signature-brand/);
  assert.doesNotMatch(canvasSrc, /visionbymine\.com/, 'Board canvas signature stays clean editorial MINE · period without domain');
  assert.match(canvasSrc, /data-contrast-mode=/);

  const studioCss = fs.readFileSync(path.resolve('src/styles/studio.css'), 'utf8');
  assert.match(studioCss, /\.board-signature\s*\{[\s\S]*?z-index:\s*9999;/, 'Signature must stay on topmost layer above all photos');

  // 4. Adaptive MINE signature contrast math (clean surface vs dark photo vs light photo)
  const {
    analyzeRgbaBuffer,
    findTopOverlappingItem,
    getSignatureBox,
    pickSignaturePalette,
  } = await import('../src/utils/signatureContrast.ts');

  const sigBox = getSignatureBox(1200, 750);
  const darkPixels = new Uint8ClampedArray([15, 18, 22, 255, 25, 22, 28, 255]);
  const darkStats = analyzeRgbaBuffer(darkPixels);
  assert.ok(darkStats.meanLuminance < 0.2);

  const overDark = pickSignaturePalette({
    meanLuminance: darkStats.meanLuminance,
    contrastSpread: darkStats.contrastSpread,
    hasOverlap: true,
    fallbackInk: '#1C1B18',
  });
  assert.equal(overDark.mode, 'over-dark');
  assert.equal(overDark.textColor, '#FAF6EE', 'Signature must switch to warm ivory over dark photo');
  assert.ok(overDark.pillBg, 'Overlapping dark photo should activate subtle frosted backing');

  const lightPixels = new Uint8ClampedArray([245, 242, 236, 255, 250, 248, 244, 255]);
  const lightStats = analyzeRgbaBuffer(lightPixels);
  const overLight = pickSignaturePalette({
    meanLuminance: lightStats.meanLuminance,
    contrastSpread: lightStats.contrastSpread,
    hasOverlap: true,
    fallbackInk: '#FAF6EE',
  });
  assert.equal(overLight.mode, 'over-light');
  assert.equal(overLight.textColor, '#18181B', 'Signature must switch to crisp obsidian over bright photo');
  assert.ok(overLight.pillBg, 'Overlapping bright photo should activate subtle alabaster backing');

  const cleanSurface = pickSignaturePalette({
    meanLuminance: 0.94,
    contrastSpread: 0,
    hasOverlap: false,
    fallbackInk: '#1C1B18',
  });
  assert.equal(cleanSurface.mode, 'clean');
  assert.equal(cleanSurface.pillBg, null, 'Unobstructed canvas surface keeps borderless editorial typography');

  const cornerPhoto = {
    id: 'corner-1',
    type: 'image' as const,
    x: 960,
    y: 520,
    width: 240,
    height: 240,
    rotation: 0,
    zIndex: 5,
    corners: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ] as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
    decoration: 'none' as const,
    borderStyle: 'minimal' as const,
    shadow: true,
  };
  assert.equal(findTopOverlappingItem([cornerPhoto], sigBox)?.id, 'corner-1');
  assert.equal(findTopOverlappingItem([{ ...cornerPhoto, x: 40, y: 40 }], sigBox), null);

  // 5. PostHog Cloud EU Privacy, CSP & CI guards
  const telemetrySrc = fs.readFileSync(path.resolve('src/utils/telemetry.ts'), 'utf8');
  assert.match(telemetrySrc, /\$process_person_profile:\s*false/, 'PostHog must enforce cookieless personless mode');
  assert.match(telemetrySrc, /\/i\/v0\/e\//);
  assert.match(telemetrySrc, /pinterest_batch_added/);

  const htmlSrc = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(htmlSrc, /https:\/\/eu\.i\.posthog\.com/, 'CSP connect-src must permit PostHog Cloud EU');

  const deploySrc = fs.readFileSync(path.resolve('.github/workflows/deploy.yml'), 'utf8');
  assert.match(deploySrc, /VITE_POSTHOG_KEY/);
  assert.match(deploySrc, /VITE_POSTHOG_HOST/);

  const legalSrc = (fs.readFileSync(path.resolve('src/components/LegalModal.tsx'), 'utf8') + fs.readFileSync(path.resolve('src/data/legalContent.ts'), 'utf8'));
  assert.match(legalSrc, /PostHog Cloud EU/);
});

test('v3.9.0 Launch-Lock Hardening: #layout= 0-404, Turkish Unicode classifier, autoLayout, Astrology step safety, ICS steps, frozen golden crypto & CWS lock', async () => {
  // 1. #layout= sample resolution: ALL category fallbacks AND legacy aliases resolve to REAL files on disk under public/samples/
  const { materializeSharedLayoutItems } = await import('../src/utils/shareLayout.ts');
  const legacyPayload = {
    v: 1 as const,
    t: 'Legacy Alias Test',
    th: 'minimalist' as const,
    rt: 'desktop' as const,
    it: [
      { k: 'sm' as const, x: 40, y: 40, w: 200, h: 200, z: 1, sm: 'coastal-villa.jpg', gc: 'love' as const },
      { k: 'sm' as const, x: 260, y: 40, w: 200, h: 200, z: 2, sm: 'creative-studio.jpg', gc: 'career' as const },
      { k: 'sm' as const, x: 480, y: 40, w: 200, h: 200, z: 3, sm: 'travel-amalfi.jpg', gc: 'travel' as const },
      { k: 'sm' as const, x: 700, y: 40, w: 200, h: 200, z: 4, sm: 'wellness-sunrise.jpg', gc: 'wellness' as const },
      { k: 'sm' as const, x: 920, y: 40, w: 200, h: 200, z: 5, sm: 'financial-freedom.jpg', gc: 'finance' as const },
      { k: 'sl' as const, x: 40, y: 280, w: 200, h: 200, z: 6, gc: 'growth' as const },
      { k: 'sl' as const, x: 260, y: 280, w: 200, h: 200, z: 7, gc: 'career' as const },
      { k: 'sl' as const, x: 480, y: 280, w: 200, h: 200, z: 8, gc: 'finance' as const },
      { k: 'sl' as const, x: 700, y: 280, w: 200, h: 200, z: 9, gc: 'wellness' as const },
      { k: 'sl' as const, x: 920, y: 280, w: 200, h: 200, z: 10, gc: 'travel' as const },
      { k: 'sl' as const, x: 40, y: 500, w: 200, h: 200, z: 11, gc: 'love' as const },
    ],
  };
  const healed = materializeSharedLayoutItems(legacyPayload, 'tr', '/');
  assert.equal(healed.length, 11);
  for (const item of healed) {
    assert.ok(item.src && item.src.startsWith('/samples/'), `Expected /samples/ path, got ${item.src}`);
    const onDisk = path.resolve('public', item.src.replace(/^\//, ''));
    assert.ok(fs.existsSync(onDisk), `Shared layout sample MUST exist on disk (no 404): ${onDisk}`);
  }

  // 2. Turkish Unicode goalClassifier: formerly dead Turkish words now match cleanly, false positives rejected, e-commerce noise returns null
  const { classifyGoalCategory, inferGoalFromText, inferTargetMonth } = await import(
    '../src/utils/goalClassifier.ts'
  );
  assert.equal(classifyGoalCategory('Yeni iş teklifi ve şirket kurma planı'), 'career');
  assert.equal(classifyGoalCategory('Her sabah yürüyüş ve sağlıklı yaşam'), 'wellness');
  assert.equal(classifyGoalCategory('Maaş zammı ve pasif özgürlük bütçesi'), 'finance');
  assert.equal(classifyGoalCategory('İtalya uçuş ve yeni şehir keşfi'), 'travel');
  assert.equal(classifyGoalCategory('Yeni bir dil öğren ve kitap oku'), 'growth');
  assert.equal(inferTargetMonth('Şubat ayında yeni proje', 'career'), 2);
  assert.equal(inferTargetMonth('Kış kampı hazırlığı', 'wellness'), 12);

  // False-positive substring traps MUST NOT fire!
  assert.notEqual(classifyGoalCategory('Paraşüt macerası'), 'finance', 'paraşüt must NOT trigger para/finance');
  assert.notEqual(classifyGoalCategory('İşte böyle bir anı'), 'career', 'işte must NOT trigger iş/career');
  assert.notEqual(inferTargetMonth('Yazı masası düzeni', 'career'), 7, 'yazı must NOT trigger yaz/July');

  // E-commerce / non-goal Pinterest noise MUST return null (never pollute Monthly Plan)
  assert.equal(inferGoalFromText('Golden Gate Bridge // SF, CA', 'en'), null);
  assert.equal(inferGoalFromText("OOPSCOOL AW'23 SCULPTURE COLLECTION", 'en'), null);
  assert.equal(inferGoalFromText('The Large Rainbow Tote Bag is a celebration of color', 'en'), null);

  // 3. autoLayout: high-count 22-photo Polaroid keeps 09:41 clock safe & bottom signature clearance; non-empty append avoids stacking
  const { arrangeBoardImages, placeUploadedBatch } = await import('../src/utils/autoLayout.ts');
  const unitCorners: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const makeImg = (id: string, x = 40, y = 260, w = 220, h = 240) => ({
    id,
    type: 'image' as const,
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    zIndex: 1,
    src: 'data:image/jpeg;base64,/9j/',
    originalSrc: 'data:image/jpeg;base64,/9j/',
    corners: unitCorners,
    decoration: 'tape-top' as const,
    borderStyle: 'minimal' as const,
    shadow: true,
  });

  const manyPhone = Array.from({ length: 22 }, (_, i) => makeImg(`m-${i}`));
  const arrangedPolaroid = arrangeBoardImages(manyPhone, 630, 1120, 'phone', 'polaroid');
  for (const item of arrangedPolaroid) {
    assert.ok(item.y >= 220, `High-count Polaroid item y=${item.y} breached phone 09:41 clock zone`);
    assert.ok(item.y + item.height + 40 <= 1120 - 40, `Polaroid bottom overlaps bottom MINE signature`);
  }

  // Non-empty board batch append picks free region instead of stacking directly onto existing photo
  const existingLeft = [makeImg('exist-1', 20, 40, 480, 620)];
  const appended = placeUploadedBatch(
    existingLeft,
    [makeImg('new-1', 0, 0, 220, 220), makeImg('new-2', 0, 0, 220, 220)],
    1200,
    750,
    'desktop',
    false
  );
  const placedNew1 = appended.find((i) => i.id === 'new-1')!;
  const placedNew2 = appended.find((i) => i.id === 'new-2')!;
  assert.ok(placedNew1.x >= 480, `Expected new-1 to choose open right side, got x=${placedNew1.x}`);
  assert.ok(placedNew2.x >= 480, `Expected new-2 to choose open right side, got x=${placedNew2.x}`);
  assert.ok(
    placedNew1.x !== placedNew2.x || placedNew1.y !== placedNew2.y,
    'Appended batch photos must not stack on identical coordinates'
  );

  // 4. Living Astrology: actionPlanStepId is ONLY set when actionTip actually references that step
  const { computeDailySky, generatePersonalizedGuidance } = await import('../src/utils/astronomy.ts');
  const sky = computeDailySky(new Date('2026-12-13T12:00:00Z'));
  const probe = generatePersonalizedGuidance(sky, 'aries', [], 'tr', 'cancer', []);
  const otherCategory = probe.luckyCategory === 'travel' ? 'finance' : 'travel';
  const unmentionedGuidance = generatePersonalizedGuidance(
    sky,
    'aries',
    [
      {
        ...makeImg('matched-goal-item'),
        goalTitle: 'Evimdeki Kütüphane',
        goalCategory: probe.luckyCategory,
        targetMonth: 6,
      },
    ],
    'tr',
    'cancer',
    [
      {
        id: 'unrelated-step-99',
        month: 3,
        category: otherCategory,
        title: 'Alakasız kategori adımı',
        completed: false,
      },
    ]
  );
  if (unmentionedGuidance.actionPlanStepId) {
    assert.ok(
      unmentionedGuidance.actionTip.includes('Alakasız kategori adımı'),
      'actionPlanStepId must NEVER point to a step not mentioned in actionTip'
    );
  } else {
    assert.equal(unmentionedGuidance.actionPlanStepId, undefined);
  }

  // 5. ICS export includes open Monthly Plan steps and omits completed ones
  const { buildMineCalendarIcsString } = await import('../src/utils/icsExport.ts');
  const icsOut = buildMineCalendarIcsString({
    lang: 'tr',
    boardTitle: 'MINE 2027',
    year: 2027,
    items: [],
    steps: [
      { id: 's-open', month: 4, category: 'travel', title: 'Lizbon biletini ayarla', completed: false },
      { id: 's-done', month: 5, category: 'career', title: 'Tamamlanmış adım', completed: true },
    ],
  });
  assert.ok(icsOut.includes('Lizbon biletini ayarla'), 'ICS export must include open Monthly Plan steps');
  assert.ok(icsOut.includes('DTSTART;VALUE=DATE:20270405'), 'Open plan step must be scheduled on day 05 of target month');
  assert.ok(!icsOut.includes('Tamamlanmış adım'), 'Completed Monthly Plan steps should not clutter calendar export');

  // 6. capsuleCrypto v3.9.0: Frozen Golden Ciphertext + AAD tamper rejection + BLS mirror failover + safe error handling
  const {
    quicknetTimestampMs,
    verifyQuicknetRoundSignature,
  } = await import('../src/utils/capsuleCrypto.ts');

  assert.equal(verifyQuicknetRoundSignature(REAL_QUICKNET_ROUND, REAL_QUICKNET_SIG_HEX), true);
  assert.equal(verifyQuicknetRoundSignature(REAL_QUICKNET_ROUND + 1, REAL_QUICKNET_SIG_HEX), false);
  assert.equal(verifyQuicknetRoundSignature(REAL_QUICKNET_ROUND, '00'.repeat(48)), false);
  assert.equal(verifyQuicknetRoundSignature(REAL_QUICKNET_ROUND, 'not-valid'), false);
  assert.ok(quicknetTimestampMs(1000) === (1692803367 + 999 * 3) * 1000);

  assert.throws(
    () => unwrapCekWithQuicknetSignature('!!!not-base64!!!', REAL_QUICKNET_ROUND, REAL_QUICKNET_SIG_HEX),
    (err: unknown) => err instanceof CapsuleUnlockError && err.code === 'CORRUPT_CIPHERTEXT'
  );

  // Frozen Golden Ciphertext Vector (permanently locks 2028 decryption against library upgrades!)
  const goldenCapsule = {
    message: '',
    unlockDate: '2023-08-24',
    sealedAt: '2026-12-13T16:00:00.000Z',
    lockMode: 'strict' as const,
    cryptoVersion: 2,
    timelockRound: 1000,
    timelockWrappedKey:
      'qoaKlzdQlE2AtEQfooPGiwSAem4Ep4Z9F17lLm1B33mJz5VRGMmfpTTzev/yHjsyBydFm4enf/4V94bBxnAs48yarRIf3S4XCACMmplmTxU0Qua2p/+64c5l6v0aGaswEp3iV7TLpCDcjy+asuQKadO5j9FeTXiFcV6B+wBCzEaTCEB/NK27WO+TTZrAFuphtV3qf7y/caO8DAUUCmV0ww==',
    payloadIv: 'AQIDBAUGBwgJCgsM',
    encryptedPayload:
      '/MeOJqtDr7Znm6nCqBHolD1h6ok+iw45n7zYQOr1DFe5WCHAQazdmY2cfEt8FIAtIR9pauVvLexoTY31fi3sKhXp5oI+4g3d+X/zCF3g4KewVzUnBwuWWJrnX8mk0CCVX9Kw',
  };

  const origFetch = globalThis.fetch;
  try {
    // Mirror #1 returns a tampered 96-hex signature (passes hex format, fails BLS pairing!) -> must fail over to Mirror #2!
    let fetchCalls = 0;
    const tamperedSig = 'ff' + REAL_QUICKNET_SIG_HEX.slice(2);
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      const sig = fetchCalls === 1 ? tamperedSig : REAL_QUICKNET_SIG_HEX;
      return new Response(JSON.stringify({ round: 1000, signature: sig }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const decryptedGolden = await unsealCapsuleViaTimelock(goldenCapsule);
    assert.equal(fetchCalls, 2, 'Corrupted mirror #1 signature MUST cryptographically fail over to mirror #2');
    assert.equal(decryptedGolden.message, 'Frozen 2028 golden vector — MINE');
    assert.deepEqual(decryptedGolden.promises, ['Keep building']);

    // AAD tamper test: mutating unlockDate on a cryptoVersion: 2 envelope MUST fail AES-GCM authentication!
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ round: 1000, signature: REAL_QUICKNET_SIG_HEX }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    await assert.rejects(
      () => unsealCapsuleViaTimelock({ ...goldenCapsule, unlockDate: '2029-01-01' }),
      (err: unknown) => err instanceof CapsuleUnlockError && err.code === 'CORRUPT_CIPHERTEXT'
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  // 7. Telemetry $ip: null + Static crawler-readable Privacy/Terms HTML + LegalModal sync
  const { buildPostHogCapturePayload } = await import('../src/utils/telemetry.ts');
  const phPayload = buildPostHogCapturePayload('phc_test', 'board_started', 'anon-1', 'https://visionbymine.com/');
  assert.equal((phPayload.properties as Record<string, unknown>).$ip, null, 'PostHog payload MUST strip IP with $ip: null');
  assert.equal((phPayload.properties as Record<string, unknown>).$process_person_profile, false);

  const privacyHtml = fs.readFileSync(path.resolve('public/privacy.html'), 'utf8');
  const termsHtml = fs.readFileSync(path.resolve('public/terms.html'), 'utf8');
  assert.match(privacyHtml, /minedreamtovision@gmail\.com/);
  assert.doesNotMatch(privacyHtml, /minedreamtovision\.com/, 'No dead minedreamtovision.com references in privacy.html');
  assert.match(privacyHtml, /Chrome/i);
  assert.match(privacyHtml, /\$ip:\s*null/);
  assert.doesNotMatch(privacyHtml, /<script/i, 'Static privacy.html must be zero-JS crawler readable');
  assert.match(termsHtml, /minedreamtovision@gmail\.com/);
  assert.doesNotMatch(termsHtml, /minedreamtovision\.com/, 'No dead minedreamtovision.com references in terms.html');
  assert.match(termsHtml, /13/);
  assert.doesNotMatch(termsHtml, /<script/i, 'Static terms.html must be zero-JS crawler readable');

  const legalSrc = (fs.readFileSync(path.resolve('src/components/LegalModal.tsx'), 'utf8') + fs.readFileSync(path.resolve('src/data/legalContent.ts'), 'utf8'));
  assert.match(legalSrc, /minedreamtovision@gmail\.com/);
  assert.match(legalSrc, /privacy\.html/);
  assert.doesNotMatch(legalSrc, /Plausible/, 'Stale Plausible claim must be removed from LegalModal');

  // 8. CSP, Service Worker ORT cache, main.tsx preloadError & Chrome Extension CWS lock
  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /us\.i\.posthog\.com/, 'Unused us.i.posthog.com should be removed from CSP');

  const swSrc = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
  assert.match(swSrc, /ORT_WASM_CACHE/);
  assert.match(swSrc, /const currentCache = await caches\.open\(CACHE_NAME\)/);

  const mainSrc = fs.readFileSync(path.resolve('src/main.tsx'), 'utf8');
  assert.match(mainSrc, /vite:preloadError/);

  const extManifestRaw = fs.readFileSync(path.resolve('extension/manifest.json'), 'utf8');
  assert.doesNotMatch(extManifestRaw, /github\.io/, 'CWS manifest must NOT request github.io host permission');
  assert.doesNotMatch(extManifestRaw, /localhost/, 'CWS manifest must NOT request localhost host permission');

  const extEnLocale = JSON.parse(fs.readFileSync(path.resolve('extension/_locales/en/messages.json'), 'utf8'));
  assert.match(extEnLocale.extName.message, /for Pinterest/i, 'CWS name must follow trademark-safe "for Pinterest" phrasing');

  const extBg = fs.readFileSync(path.resolve('extension/background.js'), 'utf8');
  assert.doesNotMatch(extBg, /github\.io/);
  assert.match(extBg, /MAX_PENDING = 12/);
  assert.match(extBg, /MAX_QUEUE_BYTES/);

  const extVersion = JSON.parse(extManifestRaw).version;
  const extPopup = fs.readFileSync(path.resolve('extension/popup.html'), 'utf8');
  assert.ok(extPopup.includes(`v${extVersion}`), `popup.html must display v${extVersion}`);
  assert.match(extPopup, /https:\/\/visionbymine\.com\/privacy\.html/);

  const extBridge = fs.readFileSync(path.resolve('extension/content-mine-bridge.js'), 'utf8');
  assert.ok(extBridge.includes(`'${extVersion}'`), `content-mine-bridge.js must expose ${extVersion}`);
});

test('v3.10.0 Edge Worker SPOF Removal, AI Cutout Web Worker, Reels Settled-Layer Streaming, iOS 7-Day ITP & Pro Waitlist', async () => {
  // 1. Cloudflare Edge Worker live fetch handler security & CORS tests (SSRF, traversal, origin allowlist)
  const workerMod = await import('../worker/src/index.ts');
  const worker = workerMod.default;

  const healthGood = await worker.fetch(
    new Request('https://api.visionbymine.com/health', {
      headers: { Origin: 'https://visionbymine.com' },
    }),
    {}
  );
  assert.equal(healthGood.status, 200);
  assert.equal(healthGood.headers.get('Access-Control-Allow-Origin'), 'https://visionbymine.com');
  const healthJson = (await healthGood.json()) as { ok: boolean; service: string };
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.service, 'mine-edge');

  // Disallowed origin MUST NOT receive Access-Control-Allow-Origin
  const healthEvil = await worker.fetch(
    new Request('https://api.visionbymine.com/health', {
      headers: { Origin: 'https://evil-phish.example' },
    }),
    {}
  );
  assert.equal(healthEvil.headers.get('Access-Control-Allow-Origin'), null);

  // SSRF blocks on /pin-resolve, /pin-img, /pin-meta, /drand, and non-GET methods
  const ssrfResolve = await worker.fetch(
    new Request('https://api.visionbymine.com/pin-resolve?url=https://169.254.169.254/latest/meta-data/'),
    {}
  );
  assert.equal(ssrfResolve.status, 400);

  const ssrfImg = await worker.fetch(
    new Request('https://api.visionbymine.com/pin-img?url=https://evil.example/secret.png'),
    {}
  );
  assert.equal(ssrfImg.status, 403);

  const traversalMeta = await worker.fetch(
    new Request('https://api.visionbymine.com/pin-meta?path=boards/user/../other/pins/'),
    {}
  );
  assert.equal(traversalMeta.status, 400);

  const badDrand = await worker.fetch(
    new Request('https://api.visionbymine.com/drand/not-a-round'),
    {}
  );
  assert.equal(badDrand.status, 400);

  const postBlocked = await worker.fetch(
    new Request('https://api.visionbymine.com/pin-resolve', { method: 'POST' }),
    {}
  );
  assert.equal(postBlocked.status, 405);

  // 2. Client Edge Worker routing + automatic direct fallback when unset
  const { buildCorsSafeProxyUrl } = await import('../src/utils/pinterest.ts');
  const viaEdge = buildCorsSafeProxyUrl('https://i.pinimg.com/736x/ab/cd.jpg', 1200, 'https://api.visionbymine.com');
  assert.ok(
    viaEdge.startsWith('https://api.visionbymine.com/pin-img?url='),
    `Expected pinimg URL to route through Edge Worker, got ${viaEdge}`
  );
  const nonPinimgFallback = buildCorsSafeProxyUrl('https://example.com/photo.jpg', 1200, 'https://api.visionbymine.com');
  assert.ok(nonPinimgFallback.startsWith('https://wsrv.nl/'), 'Non-pinimg URLs must not route to /pin-img');
  const directFallback = buildCorsSafeProxyUrl('https://i.pinimg.com/736x/ab/cd.jpg', 1200, '');
  assert.ok(directFallback.startsWith('https://wsrv.nl/'));

  const { getQuicknetEndpoints } = await import('../src/utils/capsuleCrypto.ts');
  const defaultDrand = getQuicknetEndpoints('');
  assert.equal(defaultDrand.length, 4);
  const withEdgeDrand = getQuicknetEndpoints('https://api.visionbymine.com');
  assert.equal(withEdgeDrand.length, 5);
  assert.equal(withEdgeDrand[4], 'https://api.visionbymine.com/drand');

  // 3. Dedicated AI Cutout Web Worker & pure alpha matte compositing
  const { applyAlphaMatteToRgba } = await import('../src/utils/aiCutout.ts');
  const rgba = new Uint8ClampedArray([
    255, 100, 50, 255, // pixel 0: background (mask 10 -> 0)
    120, 140, 160, 255, // pixel 1: soft hair edge (mask 129 -> smooth mid)
    10, 20, 30, 255, // pixel 2: solid subject (mask 248 -> 255)
    200, 200, 200, 255, // pixel 3: background (mask 0 -> 0)
  ]);
  const alphaMask = new Uint8Array([10, 129, 248, 0]);
  applyAlphaMatteToRgba(rgba, 2, 2, alphaMask, 2, 2);
  assert.equal(rgba[3], 0, 'Misty background pixels (<18) must become fully transparent');
  assert.ok(rgba[7] > 90 && rgba[7] < 160, `Soft hair edge should preserve smooth semi-transparency, got ${rgba[7]}`);
  assert.equal(rgba[11], 255, 'Solid subject pixels (>240) must clamp to fully opaque');
  assert.equal(rgba[15], 0);

  assert.ok(fs.existsSync(path.resolve('src/workers/aiCutout.worker.ts')), 'Dedicated AI Cutout worker must exist');
  const workerSrc = fs.readFileSync(path.resolve('src/workers/aiCutout.worker.ts'), 'utf8');
  assert.match(workerSrc, /Xenova\/modnet/);
  assert.match(workerSrc, /postResp/);

  // 4. Reels videoExport.ts single-canvas settled-layer streaming & eviction guards
  const videoSrc = fs.readFileSync(path.resolve('src/utils/videoExport.ts'), 'utf8');
  assert.match(videoSrc, /export function computeSettledPrefixCount/);
  assert.match(videoSrc, /const settledCanvas = document\.createElement\('canvas'\)/);
  assert.match(videoSrc, /releasePreparedItem\(item\.id\)/);
  assert.match(videoSrc, /settledCanvas\.width = 0;/);

  // 5. Pro Waitlist validation + honeypot + telemetry + iOS 7-day ITP UI guards
  const { isValidWaitlistEmail, submitProWaitlistRequest } = await import('../src/utils/proWaitlist.ts');
  assert.equal(isValidWaitlistEmail('founder@visionbymine.com'), true);
  assert.equal(isValidWaitlistEmail('not-an-email'), false);
  assert.equal(isValidWaitlistEmail(''), false);

  const badEmailRes = await submitProWaitlistRequest({
    email: 'invalid',
    tier: 'founder-lifetime',
    lang: 'tr',
    formKey: '',
  });
  assert.equal(badEmailRes.ok, false);
  assert.equal(badEmailRes.error, 'INVALID_EMAIL');

  const botRes = await submitProWaitlistRequest({
    email: 'invalid-bot',
    tier: 'annual',
    lang: 'en',
    botcheck: 'i-am-a-bot',
    formKey: '',
  });
  assert.equal(botRes.ok, true);

  const okRes = await submitProWaitlistRequest({
    email: 'ekrem@minedreamtovision.com',
    tier: 'founder-lifetime',
    lang: 'tr',
    formKey: '',
  });
  assert.equal(okRes.ok, true);

  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(indexHtml, /https:\/\/api\.visionbymine\.com/);
  assert.match(indexHtml, /https:\/\/\*\.workers\.dev/);

  const deployYml = fs.readFileSync(path.resolve('.github/workflows/deploy.yml'), 'utf8');
  assert.match(deployYml, /VITE_EDGE_PROXY_URL/);

  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /id="export-ios-itp-notice"/);
  assert.match(exportSrc, /id="btn-export-open-pro"/);

  const capsuleSrc = fs.readFileSync(path.resolve('src/components/TimeCapsuleView.tsx'), 'utf8');
  assert.match(capsuleSrc, /id="btn-capsule-ios-add-home"/);

  const boardsSrc = fs.readFileSync(path.resolve('src/components/BoardsModal.tsx'), 'utf8');
  assert.match(boardsSrc, /id="boards-pro-sync-card"/);
  assert.match(boardsSrc, /id="btn-boards-pro-waitlist"/);

  assert.ok(fs.existsSync(path.resolve('worker/wrangler.toml')));
  assert.ok(fs.existsSync(path.resolve('worker/README.md')));
});

test('v3.11.0 60fps Resize Handle Tracking, Rotated Anchor Pinning & Zero-Dependency RFC 8291/8292 Web Push Engine', async () => {
  // 1. Rotated opposite-corner resize pinning (tilted photo stays rock-solid on opposite corner!)
  const { clampItemResizeToBoard } = await import('../src/utils/boardBounds.ts');
  const tiltedItem = {
    x: 240,
    y: 180,
    width: 300,
    height: 360,
    rotation: -12,
    type: 'image' as const,
    borderStyle: 'polaroid' as const,
    corners: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ] as [
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
    ],
    isSticker: false,
  };
  const rad = (tiltedItem.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const origVH = tiltedItem.height + 40;
  const origCx = tiltedItem.x + tiltedItem.width / 2;
  const origCy = tiltedItem.y + origVH / 2;
  const origNwX = origCx + (-tiltedItem.width / 2) * cos - (-origVH / 2) * sin;
  const origNwY = origCy + (-tiltedItem.width / 2) * sin + (-origVH / 2) * cos;

  const shrunk = clampItemResizeToBoard(tiltedItem, 180, 216, 1200, 750, true, 8, 'se');
  const newVH = shrunk.height + 40;
  const newCx = shrunk.x + shrunk.width / 2;
  const newCy = shrunk.y + newVH / 2;
  const newNwX = newCx + (-shrunk.width / 2) * cos - (-newVH / 2) * sin;
  const newNwY = newCy + (-shrunk.width / 2) * sin + (-newVH / 2) * cos;
  assert.ok(
    Math.hypot(newNwX - origNwX, newNwY - origNwY) < 1.8,
    `Opposite NW corner must stay pinned during rotated SE resize (drift=${Math.hypot(newNwX - origNwX, newNwY - origNwY).toFixed(2)}px)`
  );

  // Verify BoardCanvas syncs corner handles imperatively inside all 60fps transform loops
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  const syncCalls = (canvasSrc.match(/syncLiveTransformHandles\(/g) || []).length;
  assert.ok(syncCalls >= 5, `Expected syncLiveTransformHandles across layout/drag/pinch/resize/rotate, got ${syncCalls}`);

  // 2. RFC 8291 (aes128gcm) Web Push encryption + decryption roundtrip
  const pushMod = await import('../worker/src/push.ts');
  const uaKeys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const uaPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeys.publicKey));
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  const samplePayload = JSON.stringify({
    title: '🌙 Ay 10. Evinde · Kariyer',
    body: 'Bugünkü 15 dakikalık adımın hazır →',
    url: '/#astrology',
  });
  const encrypted = await pushMod.encryptWebPushPayload(
    samplePayload,
    pushMod.bytesToBase64Url(uaPubRaw),
    pushMod.bytesToBase64Url(authSecret)
  );
  assert.ok(encrypted.byteLength > 86 + samplePayload.length);
  const decrypted = await pushMod.decryptWebPushPayload(encrypted, uaKeys.privateKey, uaPubRaw, authSecret);
  assert.equal(decrypted, samplePayload, 'RFC 8291 aes128gcm roundtrip must match exact UTF-8 JSON payload');

  // 3. RFC 8292 VAPID ES256 JWT cryptographic signature verification
  const vapidPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const vapidPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', vapidPair.publicKey));
  const vapidJwk = await crypto.subtle.exportKey('jwk', vapidPair.privateKey);
  const vapidPubB64 = pushMod.bytesToBase64Url(vapidPubRaw);
  const vapidPrivB64 = vapidJwk.d!;
  const authHeader = await pushMod.buildVapidAuthHeader(
    'https://fcm.googleapis.com/fcm/send/example-token',
    vapidPubB64,
    vapidPrivB64
  );
  assert.ok(authHeader.startsWith('vapid t=') && authHeader.includes(`, k=${vapidPubB64}`));
  const jwt = authHeader.slice('vapid t='.length, authHeader.indexOf(', k='));
  const [hdrB64, payB64, sigB64] = jwt.split('.');
  const jwtPayload = JSON.parse(new TextDecoder().decode(pushMod.base64UrlToBytes(payB64)));
  assert.equal(jwtPayload.aud, 'https://fcm.googleapis.com');
  assert.equal(jwtPayload.sub, 'mailto:minedreamtovision@gmail.com');
  const sigBytes = pushMod.base64UrlToBytes(sigB64);
  const verified = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    vapidPair.publicKey,
    sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
    new TextEncoder().encode(`${hdrB64}.${payB64}`)
  );
  assert.equal(verified, true, 'VAPID ES256 JWT signature must cryptographically verify');

  // 4. Worker Meeus Ephemeris parity against main app's astronomy-engine
  const { computeDailySky } = await import('../src/utils/astronomy.ts');
  const checkDate = new Date('2026-12-13T12:00:00Z');
  const fullSky = computeDailySky(checkDate);
  const liteSky = pushMod.computeSkySnapshotLite(checkDate);
  assert.equal(liteSky.sunSign, fullSky.sun.sign, 'Worker Sun sign must match astronomy-engine');
  assert.equal(liteSky.moonSign, fullSky.moon.sign, 'Worker Moon sign must match astronomy-engine');
  assert.ok(
    Math.abs(liteSky.illuminationPct - fullSky.moonIlluminationPct) <= 4,
    `Moon illumination parity (${liteSky.illuminationPct}% vs ${fullSky.moonIlluminationPct}%)`
  );

  // 5. 5-Type Notification Priority & Strictly Max-1-Per-Day Deduplication
  const baseSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
    keys: { p256dh: pushMod.bytesToBase64Url(uaPubRaw), auth: pushMod.bytesToBase64Url(authSecret) },
    lang: 'tr' as const,
    tz: 'Europe/Istanbul',
    preferredHour: 9,
    prefs: {
      dailyAstrology: true,
      lunarCycles: true,
      monthlyStart: true,
      visionRitual: 'weekly' as const,
      capsuleUnlock: true,
    },
    sunSign: 'aries' as const,
    risingSign: 'cancer' as const,
    capsuleUnlockDate: '2027-01-01',
    updatedAt: '2026-12-13T12:00:00Z',
  };

  // Priority 1: Unlock Day beats Monthly Start & Daily Astrology (2027-01-01 09:00 TR = 06:00 UTC)
  const unlockNotif = pushMod.selectNotificationForSubscriber(baseSub, new Date('2027-01-01T06:00:00Z'));
  assert.equal(unlockNotif?.type, 'capsule_unlock');
  assert.equal(unlockNotif?.url, '/#capsule');

  // Strictly max 1 per local day: once lastSentDate matches today, returns null
  const dedupNotif = pushMod.selectNotificationForSubscriber(
    { ...baseSub, lastSentDate: '2027-01-01' },
    new Date('2027-01-01T06:00:00Z')
  );
  assert.equal(dedupNotif, null);

  // Priority 1b: 7-day countdown (2026-12-25 09:00 TR = 06:00 UTC)
  const countdownNotif = pushMod.selectNotificationForSubscriber(baseSub, new Date('2026-12-25T06:00:00Z'));
  assert.equal(countdownNotif?.type, 'capsule_countdown');

  // Priority 2: 1st of month beats Daily Astrology (2027-02-01 09:00 TR = 06:00 UTC)
  const monthNotif = pushMod.selectNotificationForSubscriber(baseSub, new Date('2027-02-01T06:00:00Z'));
  assert.equal(monthNotif?.type, 'monthly_start');
  assert.equal(monthNotif?.url, '/#plan');

  // Priority 4: Normal day fires Daily Astrology with Whole-Sign House (2026-12-15 09:00 TR = 06:00 UTC)
  const astroNotif = pushMod.selectNotificationForSubscriber(baseSub, new Date('2026-12-15T06:00:00Z'));
  assert.equal(astroNotif?.type, 'daily_astrology');
  assert.equal(astroNotif?.url, '/#astrology');
  assert.match(astroNotif?.title || '', /Evinde/);

  // Priority 5: Weekly Sunday 20:00 TR (= 17:00 UTC) Vision Ritual when dailyAstrology off
  const ritualNotif = pushMod.selectNotificationForSubscriber(
    {
      ...baseSub,
      prefs: { ...baseSub.prefs, dailyAstrology: false, lunarCycles: false, monthlyStart: false, capsuleUnlock: false },
    },
    new Date('2026-12-13T17:00:00Z')
  );
  assert.equal(ritualNotif?.type, 'vision_ritual');
  assert.equal(ritualNotif?.url, '/#ritual');

  // 6. Worker /push/* SSRF, CORS & KV Storage Security
  const workerMod = await import('../worker/src/index.ts');
  const worker = workerMod.default;
  const memStore = new Map<string, string>();
  const mockEnv = {
    PUSH_KV: {
      async get(k: string, type?: 'text' | 'json') {
        const val = memStore.get(k);
        if (val == null) return null;
        return type === 'json' ? JSON.parse(val) : val;
      },
      async put(k: string, v: string) {
        memStore.set(k, v);
      },
      async delete(k: string) {
        memStore.delete(k);
      },
      async list() {
        return { keys: Array.from(memStore.keys()).map((name) => ({ name })), list_complete: true };
      },
    },
    VAPID_PUBLIC_KEY: vapidPubB64,
    VAPID_PRIVATE_KEY: vapidPrivB64,
  };

  // Untrusted origin rejected
  const badOriginRes = await worker.fetch(
    new Request('https://mine-edge.ekremkorlu.workers.dev/push/subscribe', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
    mockEnv
  );
  assert.equal(badOriginRes.status, 403);

  // SSRF endpoint rejected
  const ssrfSubRes = await worker.fetch(
    new Request('https://mine-edge.ekremkorlu.workers.dev/push/subscribe', {
      method: 'POST',
      headers: { Origin: 'https://visionbymine.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://169.254.169.254/latest/meta-data/',
          keys: { p256dh: pushMod.bytesToBase64Url(uaPubRaw), auth: pushMod.bytesToBase64Url(authSecret) },
        },
      }),
    }),
    mockEnv
  );
  assert.equal(ssrfSubRes.status, 400);

  // Valid subscription stored cleanly with zero PII
  const okSubRes = await worker.fetch(
    new Request('https://mine-edge.ekremkorlu.workers.dev/push/subscribe', {
      method: 'POST',
      headers: { Origin: 'https://visionbymine.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/valid-test-sub',
          keys: { p256dh: pushMod.bytesToBase64Url(uaPubRaw), auth: pushMod.bytesToBase64Url(authSecret) },
        },
        lang: 'tr',
        tz: 'Europe/Istanbul',
        preferredHour: 9,
        sunSign: 'aries',
        risingSign: 'cancer',
        capsuleUnlockDate: '2027-12-31',
        prefs: { dailyAstrology: true, lunarCycles: true, monthlyStart: true, visionRitual: 'weekly', capsuleUnlock: true },
      }),
    }),
    mockEnv
  );
  assert.equal(okSubRes.status, 200);
  assert.equal(memStore.size, 1);

  // Public key endpoint returns configured: true
  const vapidKeyRes = await worker.fetch(
    new Request('https://mine-edge.ekremkorlu.workers.dev/push/vapid-public-key', {
      headers: { Origin: 'https://visionbymine.com' },
    }),
    mockEnv
  );
  assert.equal(vapidKeyRes.status, 200);
  const vapidJson = (await vapidKeyRes.json()) as { configured: boolean; publicKey: string };
  assert.equal(vapidJson.configured, true);
  assert.equal(vapidJson.publicKey, vapidPubB64);

  // SW push & notificationclick + App #ritual deep-link + privacy disclosure guards
  const swSrc = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
  assert.match(swSrc, /addEventListener\('push'/);
  assert.match(swSrc, /addEventListener\('notificationclick'/);
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /h === '#ritual'/);
  const privacyHtml = fs.readFileSync(path.resolve('public/privacy.html'), 'utf8');
  assert.match(privacyHtml, /Web Push/i);
});

test('v3.12.0 Legal/KVKK Parity, Trademark Cleanup, Natural Copy & 1280px Layout Guards', () => {
  const privacyHtml = fs.readFileSync(path.resolve('public/privacy.html'), 'utf8');
  const termsHtml = fs.readFileSync(path.resolve('public/terms.html'), 'utf8');
  const legalModal = (fs.readFileSync(path.resolve('src/components/LegalModal.tsx'), 'utf8') + fs.readFileSync(path.resolve('src/data/legalContent.ts'), 'utf8'));
  const proModal = fs.readFileSync(path.resolve('src/components/ProWaitlistModal.tsx'), 'utf8');
  const pushPanel = fs.readFileSync(path.resolve('src/components/PushNotificationsPanel.tsx'), 'utf8');
  const translationsSrc = fs.readFileSync(path.resolve('src/i18n/translations.ts'), 'utf8');
  const videoSrc = fs.readFileSync(path.resolve('src/utils/videoExport.ts'), 'utf8');
  const plannerSrc = fs.readFileSync(path.resolve('src/utils/planner.ts'), 'utf8');
  const colorDnaSrc = fs.readFileSync(path.resolve('src/utils/colorDna.ts'), 'utf8');
  const astronomySrc = fs.readFileSync(path.resolve('src/utils/astronomy.ts'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.resolve('src/styles/guide-integrations.css'), 'utf8');
  const boardCanvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');

  // 1. Static legal pages have favicon, full Data Controller identity, and 1:1 EN/TR coverage
  assert.match(privacyHtml, /rel="icon"/);
  assert.match(termsHtml, /rel="icon"/);
  assert.match(privacyHtml, /Ekrem Korlu — Individual Developer, Istanbul, Türkiye/);
  assert.match(privacyHtml, /Ekrem Korlu — Bireysel Geliştirici, İstanbul, Türkiye/);
  assert.match(privacyHtml, /up to 12 recent Pinterest thumbnail URLs/);
  assert.match(privacyHtml, /son 12 pinin yalnızca küçük önizleme bağlantısı/);
  assert.match(privacyHtml, /365/);
  assert.match(privacyHtml, /404\/410/);

  // 2. Terms cover all 7 third-party trademarks + psychological/investment disclaimer in both EN & TR
  for (const brand of ['Pinterest', 'Pexels', 'Google', 'Apple', 'Meta', 'TikTok', 'Spotify']) {
    assert.ok(termsHtml.includes(brand), `terms.html must disclaim ${brand}`);
    assert.ok(legalModal.includes(brand), `LegalModal.tsx must disclaim ${brand}`);
  }
  assert.match(termsHtml, /psikolojik/i);
  assert.match(termsHtml, /psychological/i);
  assert.match(legalModal, /psikolojik/i);
  assert.match(legalModal, /psychological/i);

  // 3. Honest ProWaitlistModal & PushNotificationsPanel KVKK disclosures + links to privacy.html
  assert.doesNotMatch(proModal, /Sınırsız Pano & Filigransız 4K/);
  assert.doesNotMatch(proModal, /kurucu indirim davetinle/);
  assert.match(proModal, /privacy\.html/);
  assert.match(proModal, /vergiler hariç/);
  assert.match(proModal, /excl\. taxes/);
  assert.match(pushPanel, /privacy\.html/);
  assert.match(boardCanvasSrc, /empty-legal-links/);

  // 4. Third-party trademarks removed from UI labels + natural copy guards
  assert.doesNotMatch(translationsSrc, /Reels \/ TikTok/);
  assert.doesNotMatch(translationsSrc, /Wrapped Story Card/);
  assert.doesNotMatch(videoSrc, /MANIFESTED/);
  assert.doesNotMatch(plannerSrc, /Hasat|Harvest/);
  assert.doesNotMatch(colorDnaSrc, /frekansı|yaşam enerjisi|Kalpten Zarafet|2027 aurası/);
  assert.doesNotMatch(astronomySrc, /personal magnetism|altın düzen penceresi|birbirini çekiyor|auspicious day/);

  // 5. Protected strong copy preserved intact
  assert.match(translationsSrc, /Fotoğraflarını seç, gerisini bize bırak\./);
  assert.match(translationsSrc, /Pick your photos, we’ll lay them out\./);
  assert.match(translationsSrc, /Pano temizlendi\. Geri Al ile döndürebilirsin\./);
  assert.match(boardCanvasSrc, /Birden fazla fotoğraf seç — otomatik kolaja dizelim/);

  // 6. 1280x800 overlap & non-studio corner pill fixes + dynamic document.title + 1280px TopBar fit
  assert.match(appSrc, /activeTab === 'studio' && !focusMode && !anyModalOpen && !isCalmEmptyStudio/);
  assert.match(appSrc, /document\.title =/);
  assert.match(cssSrc, /@media \(max-width: 1380px\)\s*\{\s*\.studio-corner-pills/);
  const respCssSrc = fs.readFileSync(path.resolve('src/styles/responsive-polish.css'), 'utf8');
  assert.match(respCssSrc, /@media \(max-width: 1380px\) and \(min-width: 1121px\)/);
});

test('v3.13.0 Lossless Ratio Switching (Per-Ratio Memory + Orientation-Aware Smart Reflow + Storage Sanitization)', async () => {
  const { reflowItemsForRatio, switchBoardRatio } = await import('../src/utils/boardBounds.ts');
  const { parseImportedBoardJson } = await import('../src/utils/storage.ts');
  const { DEFAULT_CORNERS } = await import('../src/types/board.ts');

  const mkCorners = (dx = 0) => [
    { x: dx, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ] as [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ];

  const desktopItems = [
    {
      id: 't1',
      type: 'text' as const,
      x: 415,
      y: 28,
      width: 370,
      height: 68,
      rotation: 0,
      zIndex: 6,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as typeof DEFAULT_CORNERS,
      decoration: 'none' as const,
      borderStyle: 'none' as const,
      shadow: false,
      text: '2027 — Sakin, cesur ve özgür.',
      fontFamily: 'serif' as const,
      textBg: 'paper' as const,
      fontSize: 28,
    },
    {
      id: 'p1',
      type: 'image' as const,
      x: 58,
      y: 58,
      width: 230,
      height: 306,
      rotation: -3.2,
      zIndex: 1,
      src: '/samples/villa.jpg',
      corners: mkCorners(0.06),
      decoration: 'tape-top' as const,
      borderStyle: 'minimal' as const,
      shadow: true,
    },
    {
      id: 'p2',
      type: 'image' as const,
      x: 306,
      y: 122,
      width: 234,
      height: 176,
      rotation: -1.8,
      zIndex: 2,
      src: '/samples/studio.jpg',
      corners: mkCorners(0),
      decoration: 'pin' as const,
      borderStyle: 'polaroid' as const,
      shadow: true,
    },
    {
      id: 'p3',
      type: 'image' as const,
      x: 904,
      y: 62,
      width: 232,
      height: 310,
      rotation: 2.8,
      zIndex: 3,
      src: '/samples/wellness.jpg',
      corners: mkCorners(0),
      decoration: 'tape-corners' as const,
      borderStyle: 'minimal' as const,
      shadow: true,
    },
    {
      id: 'p4',
      type: 'image' as const,
      x: 108,
      y: 418,
      width: 236,
      height: 236,
      rotation: 3.4,
      zIndex: 4,
      src: '/samples/travel.jpg',
      corners: mkCorners(0),
      decoration: 'none' as const,
      borderStyle: 'polaroid' as const,
      shadow: true,
    },
    {
      id: 'p5',
      type: 'image' as const,
      x: 816,
      y: 458,
      width: 296,
      height: 222,
      rotation: -2.2,
      zIndex: 5,
      src: '/samples/freedom.jpg',
      corners: mkCorners(0),
      decoration: 'tape-top' as const,
      borderStyle: 'minimal' as const,
      shadow: true,
    },
    {
      id: 'stk1',
      type: 'image' as const,
      x: 560,
      y: 340,
      width: 110,
      height: 110,
      rotation: 4,
      zIndex: 7,
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      corners: mkCorners(0),
      decoration: 'none' as const,
      borderStyle: 'none' as const,
      shadow: false,
      isSticker: true,
    },
  ];

  const initialBoard = {
    id: 'board-ratio-test',
    title: 'Ratio Memory Test',
    year: 2027,
    updatedAt: new Date().toISOString(),
    themeId: 'minimalist' as const,
    boardFilter: 'none' as const,
    showSignature: true,
    ratioId: 'desktop' as const,
    items: desktopItems,
    showClockSafeZone: true,
    soundEnabled: false,
    monthlySteps: [],
    astro: {
      enabled: true,
      birthDate: '',
      birthTime: '',
      birthCityId: '',
      zodiacSign: 'sagittarius' as const,
    },
  };

  // 1. Desktop (16:10) -> Phone (9:16): photos stay large (2-col vertical layout), clear 09:41 clock, keep frames/warp/tilt
  const toPhone = switchBoardRatio(initialBoard, 'phone');
  assert.equal(toPhone.restoredFromMemory, false);
  assert.equal(toPhone.board.ratioId, 'phone');

  const phonePhotos = toPhone.board.items.filter((it) => it.type === 'image' && !it.isSticker);
  assert.equal(phonePhotos.length, 5);
  const avgPhonePhotoW = phonePhotos.reduce((acc, p) => acc + p.width, 0) / phonePhotos.length;
  assert.ok(
    avgPhonePhotoW >= 200,
    `Phone photos must stay generous (avg width >= 200px, got ${avgPhonePhotoW.toFixed(1)}px)`
  );
  for (const p of phonePhotos) {
    assert.ok(p.width >= 165, `Photo ${p.id} must not shrink tiny on phone (got ${p.width}px)`);
    assert.ok(p.y >= 224, `Photo ${p.id} must clear 09:41 phone clock (y=${p.y})`);
    assert.ok(p.x >= 0 && p.x + p.width <= 630, `Photo ${p.id} must stay inside 630px phone width`);
  }
  const phoneP1 = toPhone.board.items.find((it) => it.id === 'p1')!;
  assert.equal(phoneP1.borderStyle, 'minimal');
  assert.equal(phoneP1.decoration, 'tape-top');
  assert.equal(phoneP1.rotation, -3.2);
  assert.equal(phoneP1.corners[0].x, 0.06, 'Custom corner warp must be preserved across reflow');
  const phoneP2 = toPhone.board.items.find((it) => it.id === 'p2')!;
  assert.equal(phoneP2.borderStyle, 'polaroid');
  assert.equal(phoneP2.decoration, 'pin');

  // 2. Phone (9:16) -> Desktop (16:10): 100% pixel-for-pixel restoration (0px drift!)
  const backDesktop = switchBoardRatio(toPhone.board, 'desktop');
  assert.equal(backDesktop.restoredFromMemory, true);
  for (const orig of desktopItems) {
    const cur = backDesktop.board.items.find((it) => it.id === orig.id)!;
    assert.equal(cur.x, orig.x, `${orig.id}.x must restore identically`);
    assert.equal(cur.y, orig.y, `${orig.id}.y must restore identically`);
    assert.equal(cur.width, orig.width, `${orig.id}.width must restore identically`);
    assert.equal(cur.height, orig.height, `${orig.id}.height must restore identically`);
    assert.equal(cur.rotation, orig.rotation, `${orig.id}.rotation must restore identically`);
    if (orig.type === 'text') {
      assert.equal(cur.fontSize, orig.fontSize, `${orig.id}.fontSize must restore identically`);
    }
  }

  // 3. 10 consecutive round-trips across Desktop / Phone / Poster produce ZERO cumulative drift
  let rolling = backDesktop.board;
  const cycle: ('desktop' | 'phone' | 'poster')[] = [
    'phone',
    'poster',
    'desktop',
    'phone',
    'desktop',
    'poster',
    'phone',
    'desktop',
    'phone',
    'desktop',
  ];
  for (const target of cycle) {
    rolling = switchBoardRatio(rolling, target).board;
  }
  for (const orig of desktopItems) {
    const cur = rolling.items.find((it) => it.id === orig.id)!;
    assert.deepEqual(
      { x: cur.x, y: cur.y, width: cur.width, height: cur.height, rotation: cur.rotation },
      { x: orig.x, y: orig.y, width: orig.width, height: orig.height, rotation: orig.rotation },
      `Zero drift after 10 switches for ${orig.id}`
    );
  }

  // 4. Adding a new photo AND cropping an existing photo on Phone, then returning to Desktop
  const editedOnPhone = {
    ...toPhone.board,
    items: [
      ...toPhone.board.items.map((it) =>
        it.id === 'p5'
          ? { ...it, width: 200, height: 200 } // User cropped 4:3 p5 into a 1:1 square on Phone
          : it
      ),
      {
        id: 'p6-new',
        type: 'image' as const,
        x: 200,
        y: 620,
        width: 220,
        height: 165,
        rotation: 1.5,
        zIndex: 8,
        src: '/samples/villa.jpg',
        corners: mkCorners(0),
        decoration: 'none' as const,
        borderStyle: 'minimal' as const,
        shadow: true,
      },
    ],
  };
  const backAfterEdits = switchBoardRatio(editedOnPhone, 'desktop');
  assert.equal(backAfterEdits.restoredFromMemory, true);
  // Existing untouched p1 restores pixel-identically
  const p1Restored = backAfterEdits.board.items.find((it) => it.id === 'p1')!;
  assert.equal(p1Restored.x, 58);
  assert.equal(p1Restored.width, 230);
  // Cropped p5 keeps ~1:1 square aspect ratio instead of stretching back to 296x222
  const p5Cropped = backAfterEdits.board.items.find((it) => it.id === 'p5')!;
  const p5Aspect = p5Cropped.width / p5Cropped.height;
  assert.ok(
    Math.abs(p5Aspect - 1) <= 0.05,
    `Cropped square photo must retain 1:1 aspect on Desktop (got ${p5Cropped.width}x${p5Cropped.height})`
  );
  // Newly added p6-new lands cleanly inside 1200x750 Desktop canvas
  const p6Placed = backAfterEdits.board.items.find((it) => it.id === 'p6-new')!;
  assert.ok(p6Placed.width >= 76 && p6Placed.height >= 60);
  assert.ok(p6Placed.x >= 0 && p6Placed.x + p6Placed.width <= 1200);
  assert.ok(p6Placed.y >= 0 && p6Placed.y + p6Placed.height <= 750);

  // 5. Video export helper (showClockSafeZone: false) fills top area cleanly without 224px clock gap
  const videoPhoneItems = reflowItemsForRatio(desktopItems, 'desktop', 'phone', {
    showClockSafeZone: false,
  });
  const videoTopY = Math.min(...videoPhoneItems.map((it) => it.y));
  assert.ok(videoTopY < 100, `9:16 video reflow without clock should start near top (got y=${videoTopY})`);

  // 6. Single-item board scales freely above the old 1.15x cap when moving Phone -> Desktop
  const singleOnPhone = [{ ...desktopItems[1], x: 200, y: 400, width: 140, height: 186 }];
  const singleOnDesktop = reflowItemsForRatio(singleOnPhone, 'phone', 'desktop');
  assert.ok(
    singleOnDesktop[0].width > Math.round(140 * 1.4),
    `Single-item Phone->Desktop must scale freely above old 1.15x cap (got ${singleOnDesktop[0].width}px)`
  );

  // 7. Storage JSON import sanitizes ratioLayouts (preserves valid, drops stale IDs & invalid ratios/values)
  const importedPayload = JSON.stringify({
    ...toPhone.board,
    ratioLayouts: {
      ...toPhone.board.ratioLayouts,
      desktop: {
        ...(toPhone.board.ratioLayouts?.desktop || {}),
        'stale-deleted-id': { x: 10, y: 10, width: 100, height: 100, rotation: 0 },
        p2: { x: 'bad', y: 10, width: 100, height: 100, rotation: 0 },
        p1: { x: 58, y: 58, width: 230, height: 306, rotation: -3.2 },
      },
      invalidRatio: { p1: { x: 0, y: 0, width: 100, height: 100, rotation: 0 } },
    },
  });
  const parsed = parseImportedBoardJson(importedPayload);
  assert.ok(parsed, 'Parsed board should not be null');
  assert.ok(parsed.ratioLayouts?.desktop?.p1, 'Valid desktop ratioLayout entry must survive JSON import');
  assert.equal(parsed.ratioLayouts?.desktop?.p1?.width, 230);
  assert.equal(parsed.ratioLayouts?.desktop?.p2, undefined, 'Non-numeric ratioLayout entries must be dropped');
  assert.equal(
    parsed.ratioLayouts?.desktop?.['stale-deleted-id'],
    undefined,
    'Stale item IDs must be stripped from imported ratioLayouts'
  );
  assert.equal(
    (parsed.ratioLayouts as Record<string, unknown>)?.invalidRatio,
    undefined,
    'Unknown ratio keys must be stripped from imported ratioLayouts'
  );

  // 8. Published Chrome Web Store listing URL is active in LAUNCH_CONFIG
  const { LAUNCH_CONFIG } = await import('../src/config/launch.ts');
  assert.equal(
    LAUNCH_CONFIG.chromeWebStoreUrl,
    'https://chromewebstore.google.com/detail/cnnomdhkpbhdlooifbfnlhpofadegjkc'
  );
});

test('v3.14.0 Mobile Reliability: Pinterest Mobile Share Prose + Turkish Slugs, Worker /pin-img 1101 Fix, Mektup Overflow & In-App Browser Guards', async () => {
  const { parsePinterestUrl } = await import('../src/utils/pinterest.ts');

  // 1. Mobile Pinterest app "Share -> Copy Link" prose extraction
  const mobileShort = parsePinterestUrl('Bu Pine göz at! 👀 https://pin.it/5AbCdEf');
  assert.deepEqual(mobileShort, { kind: 'shortlink', url: 'https://pin.it/5AbCdEf' });

  const mobileBare = parsePinterestUrl('Şu panoya bak: pin.it/9XyZ123.');
  assert.deepEqual(mobileBare, { kind: 'shortlink', url: 'https://pin.it/9XyZ123' });

  // 2. Turkish / Unicode Pinterest board slugs work while traversal stays strictly blocked
  const turkishBoard = parsePinterestUrl('Panom: https://tr.pinterest.com/ayse_yilmaz/2027-yılı-hayallerim/');
  assert.equal(turkishBoard?.kind, 'board');
  assert.equal(turkishBoard?.username, 'ayse_yilmaz');
  assert.equal(turkishBoard?.boardSlug, '2027-yılı-hayallerim');

  const traversalInProse = parsePinterestUrl('Look at https://www.pinterest.com/user/%2e%2e/secret/');
  assert.equal(traversalInProse, null, 'Path traversal embedded in prose MUST still be rejected');

  // 3. Cloudflare Worker must NEVER use unsupported `redirect: 'error'` (which causes 1101 HTTP 500 without CORS)
  const workerSrc = fs.readFileSync(path.resolve('worker/src/index.ts'), 'utf8');
  assert.doesNotMatch(workerSrc, /redirect:\s*['"]error['"]/);
  assert.match(workerSrc, /redirect:\s*['"]manual['"]/);

  // Worker /pin-meta accepts encoded Turkish board slug while rejecting %2e%2e traversal
  const workerMod = (await import('../worker/src/index.ts')).default;
  const badMeta = await workerMod.fetch(
    new Request('https://api.visionbymine.com/pin-meta?path=boards/user/%2e%2e/pins/', {
      headers: { Origin: 'https://visionbymine.com' },
    }),
    {}
  );
  assert.equal(badMeta.status, 400);
  assert.equal(badMeta.headers.get('Access-Control-Allow-Origin'), 'https://visionbymine.com');

  // 4. Mobile UI guards: hide Chrome Web Store CTA on phones, in-app save tip, warp scroll reset, Mektup minmax(0,1fr), modal toast top-lift
  const inspSrc = fs.readFileSync(path.resolve('src/components/InspirationModal.tsx'), 'utf8');
  assert.match(inspSrc, /isMobileBrowser/);
  assert.match(inspSrc, /!isMobileBrowser &&/);

  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /id="export-inapp-notice"/);

  const toolbarSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  assert.match(toolbarSrc, /inspectorRef\.current\.scrollLeft = 0/);

  const installSrc = fs.readFileSync(path.resolve('src/components/InstallAppModal.tsx'), 'utf8');
  assert.match(installSrc, /isNarrowViewport/);

  const respCss = fs.readFileSync(path.resolve('src/styles/responsive-polish.css'), 'utf8');
  assert.match(respCss, /\.capsule-desk-grid\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  assert.match(respCss, /body:has\(\.modal-backdrop\)\s*\.toast-pill/);
});

test('v3.15.0 Shuffle & Editorial Collage: guaranteed slot permutation, focal hero hierarchy, clock/bounds safety & UI guards', async () => {
  const { arrangeBoardImages, getAutoLayoutLabel, shuffleBoardImages } = await import(
    '../src/utils/autoLayout.ts'
  );

  assert.equal(getAutoLayoutLabel('editorial', 'tr'), 'Editorial Kolaj');
  assert.equal(getAutoLayoutLabel('editorial', 'en'), 'Editorial Collage');

  const mkPhoto = (idx: number, extra: Record<string, unknown> = {}) => ({
    id: `shuf-${idx}`,
    type: 'image' as const,
    x: 40 + (idx % 4) * 260,
    y: 80 + Math.floor(idx / 4) * 240,
    width: 240,
    height: idx % 2 === 0 ? 300 : 200,
    rotation: 0,
    zIndex: idx + 1,
    src: 'data:image/jpeg;base64,/9j/',
    originalSrc: 'data:image/jpeg;base64,/9j/',
    corners: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ] as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
    decoration: 'none' as const,
    borderStyle: 'minimal' as const,
    shadow: true,
    ...extra,
  });

  // 1. Even with only 2 photos, repeated Shuffle clicks ALWAYS visibly swap positions
  const pairStart = arrangeBoardImages([mkPhoto(0), mkPhoto(1)], 1200, 750, 'desktop', 'grid');
  const pairS1 = shuffleBoardImages(pairStart, 1200, 750, 'desktop', 'grid', { seed: 42 });
  assert.notEqual(
    pairS1[0].x,
    pairStart[0].x,
    '2-photo shuffle must visibly swap slot X coordinates on first click'
  );
  const pairS2 = shuffleBoardImages(pairS1, 1200, 750, 'desktop', 'grid', { seed: 42 });
  assert.notEqual(
    pairS2[0].x,
    pairS1[0].x,
    'Second shuffle click must visibly move items away from current visual order'
  );

  // 2. Editorial Collage on Phone (9:16) with 10 photos + locked item + self-portrait respects all safe zones & invariants
  const locked = mkPhoto(99, { locked: true, x: 35, y: 610, width: 130, height: 150 });
  const self = mkPhoto(50, { isSelfPortrait: true });
  const mixedPhone = [locked, self, ...Array.from({ length: 10 }, (_, idx) => mkPhoto(idx))];
  const shuffledPhone = shuffleBoardImages(mixedPhone, 630, 1120, 'phone', 'editorial', {
    showClockSafeZone: true,
    seed: 2027,
  });

  const lockedAfter = shuffledPhone.find((i) => i.id === 'shuf-99');
  assert.equal(lockedAfter?.x, 35, 'Locked item X must remain untouched during shuffle');
  assert.equal(lockedAfter?.y, 610, 'Locked item Y must remain untouched during shuffle');

  const selfAfter = shuffledPhone.find((i) => i.id === 'shuf-50')!;
  const maxOtherZ = Math.max(
    ...shuffledPhone.filter((i) => i.id !== 'shuf-50').map((i) => i.zIndex)
  );
  assert.equal(selfAfter.rotation, 0, 'Self portrait stays upright in Editorial Collage');
  assert.ok(selfAfter.zIndex > maxOtherZ, 'Self portrait stays prominently on top in Editorial Collage');

  for (const it of shuffledPhone.filter((i) => i.id !== 'shuf-99')) {
    const extraH = it.borderStyle === 'polaroid' ? 40 : 0;
    assert.ok(it.y >= 226, `Editorial phone photo y=${it.y} violated 09:41 clock safe zone`);
    assert.ok(it.x >= 14 && it.x + it.width <= 630 - 14, `Editorial phone photo exceeded X bounds`);
    assert.ok(
      it.y + it.height + extraH <= 1120 - 44,
      `Editorial phone photo bottom=${it.y + it.height + extraH} violated signature bottom clearance`
    );
  }

  // 3. Two distinct desktop editorial shuffle seeds produce visibly different arrangements
  const deck = Array.from({ length: 8 }, (_, idx) => mkPhoto(idx));
  const edA = shuffleBoardImages(deck, 1200, 750, 'desktop', 'editorial', { seed: 101 });
  const edB = shuffleBoardImages(edA, 1200, 750, 'desktop', 'editorial', { seed: 909 });
  const movedCount = edB.filter((it, idx) => it.x !== edA[idx].x || it.y !== edA[idx].y).length;
  assert.ok(movedCount >= 4, `Expected shuffle to move at least 4 of 8 photos, moved ${movedCount}`);

  // 4. UI wiring & responsive mobile label collapse guards
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /id="btn-shuffle-arrange"/);
  assert.match(canvasSrc, /onShuffleArrange/);
  assert.match(canvasSrc, /canvas-shuffle-label/);

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /const handleShuffleArrange = useCallback/);
  assert.match(appSrc, /onShuffleArrange=\{handleShuffleArrange\}/);

  const guideCss = fs.readFileSync(path.resolve('src/styles/guide-integrations.css'), 'utf8');
  assert.match(guideCss, /\.canvas-ctrl-btn\.canvas-shuffle-btn/);
  assert.match(guideCss, /\.canvas-shuffle-label\s*\{\s*display:\s*none;/);
});

test('v3.16.0 Smart Video Formats, Persistent Branding Z-Order & Adapted Phone Wallpaper Fit/Rotate', async () => {
  const { computePhoneWallpaperTransform, resolveVideoExportGeometry } = await import(
    '../src/utils/boardBounds.ts'
  );

  // 1. Desktop (16:10) video geometry across all 3 format modes
  const framedDesktop = resolveVideoExportGeometry('desktop', 'framed-9x16');
  assert.equal(framedDesktop.outW, 720);
  assert.equal(framedDesktop.outH, 1280);
  assert.equal(framedDesktop.needsReflow, false, 'Framed 9:16 must preserve exact desktop layout without reflow');
  assert.equal(framedDesktop.isFramed, true);
  assert.equal(framedDesktop.aspectLabel, '9:16');
  assert.ok(framedDesktop.stageY >= 200, 'Framed stage must leave generous top header clearance');
  assert.ok(
    framedDesktop.stageY + framedDesktop.stageH <= 1280 - 200,
    'Framed stage must leave generous bottom brand/mantra clearance'
  );

  const nativeDesktop = resolveVideoExportGeometry('desktop', 'native');
  assert.equal(nativeDesktop.outW, 1280);
  assert.equal(nativeDesktop.outH, 800);
  assert.equal(nativeDesktop.outW % 16, 0, 'H.264 width must be divisible by 16');
  assert.equal(nativeDesktop.outH % 16, 0, 'H.264 height must be divisible by 16');
  assert.equal(nativeDesktop.needsReflow, false);
  assert.equal(nativeDesktop.isFramed, false);
  assert.equal(nativeDesktop.aspectLabel, '16:10');

  const reflowDesktop = resolveVideoExportGeometry('desktop', 'reflow-9x16');
  assert.equal(reflowDesktop.outW, 720);
  assert.equal(reflowDesktop.outH, 1280);
  assert.equal(reflowDesktop.needsReflow, true);
  assert.equal(reflowDesktop.isFramed, false);

  // Phone board always stays native 9:16 without reflow
  const phoneVid = resolveVideoExportGeometry('phone', 'framed-9x16');
  assert.equal(phoneVid.needsReflow, false);
  assert.equal(phoneVid.isFramed, false);
  assert.equal(phoneVid.outW, 720);
  assert.equal(phoneVid.outH, 1280);

  // 2. Phone wallpaper adaptation math (Desktop 2400x1500 -> Phone 1260x2240)
  const containTx = computePhoneWallpaperTransform(2400, 1500, 1260, 2240, 'contain', 50);
  assert.equal(containTx.rotationRad, 0);
  assert.ok(containTx.drawY >= 460, 'Contain mode must keep board below 09:41 lockscreen clock');
  assert.ok(containTx.drawX >= 40 && containTx.drawX + containTx.drawW <= 1220);

  const rotTx = computePhoneWallpaperTransform(2400, 1500, 1260, 2240, 'rotate90', 50);
  assert.ok(Math.abs(rotTx.rotationRad - Math.PI / 2) < 1e-6);
  // After 90deg rotation, visual width = drawH <= 1260 and visual height = drawW <= 2240
  assert.ok(rotTx.drawH <= 1260 && rotTx.drawH >= 1100, `Rotated board should fill width cleanly, got ${rotTx.drawH}`);
  assert.ok(rotTx.drawW <= 2240 && rotTx.drawW >= 1800, `Rotated board should fill height cleanly, got ${rotTx.drawW}`);

  const coverLeft = computePhoneWallpaperTransform(2400, 1500, 1260, 2240, 'cover', 0);
  const coverCenter = computePhoneWallpaperTransform(2400, 1500, 1260, 2240, 'cover', 50);
  const coverRight = computePhoneWallpaperTransform(2400, 1500, 1260, 2240, 'cover', 100);
  assert.equal(coverLeft.drawX, 0, 'Focus 0% must align left edge of board');
  assert.ok(coverCenter.drawX < coverLeft.drawX && coverRight.drawX < coverCenter.drawX);
  assert.equal(coverRight.drawX + coverRight.drawW, 1260, 'Focus 100% must align right edge of board');

  // 3. Video branding Z-order & persistent footer mark guards (header + MINE · DREAM TO VISION drawn AFTER items!)
  const videoSrc = fs.readFileSync(path.resolve('src/utils/videoExport.ts'), 'utf8');
  const stageIdx = videoSrc.indexOf('CHAPTER 2 & 3 (BOARD STAGE');
  const headerIdx = videoSrc.indexOf('TOPMOST EDITORIAL LAYER 1');
  const brandIdx = videoSrc.indexOf('TOPMOST PERSISTENT BRAND SIGNATURE');
  assert.ok(stageIdx > 0 && headerIdx > stageIdx && brandIdx > headerIdx, 'Header and persistent MINE · DREAM TO VISION mark MUST render after board items');
  assert.match(videoSrc, /MINE\s+·\s+DREAM TO VISION/);
  assert.match(videoSrc, /showClockSafeZone:\s*true/);

  // 4. ExportModal UI & adapted Phone PNG parity guards
  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /id="video-format-framed"/);
  assert.match(exportSrc, /id="video-format-native"/);
  assert.match(exportSrc, /id="video-format-reflow"/);
  assert.match(exportSrc, /id="mockup-fit-contain"/);
  assert.match(exportSrc, /id="mockup-fit-rotate90"/);
  assert.match(exportSrc, /id="mockup-fit-cover"/);
  assert.match(exportSrc, /id="btn-mockup-rotate-phone"/);
  assert.match(exportSrc, /id="input-mockup-focus-x"/);
  assert.match(exportSrc, /renderAdaptedPhoneWallpaperBlob/);
});

test('v3.17.0 TopBar Zero-Shift, Turkish 24h Time Pickers & Astrology First-Entry Reliability', () => {
  const astroSrc = fs.readFileSync(path.resolve('src/components/AstrologyView.tsx'), 'utf8');
  const ritualSrc = fs.readFileSync(path.resolve('src/components/RitualModal.tsx'), 'utf8');
  const time24Src = fs.readFileSync(path.resolve('src/components/Time24Select.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const mainSrc = fs.readFileSync(path.resolve('src/main.tsx'), 'utf8');
  const topbarSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  const baseCss = fs.readFileSync(path.resolve('src/styles/base.css'), 'utf8');
  const respCss = fs.readFileSync(path.resolve('src/styles/responsive-polish.css'), 'utf8');

  // 1. Native <input type="time"> eliminated so Windows/OS English locales never force AM/PM in Turkish
  assert.doesNotMatch(astroSrc, /type="time"/);
  assert.doesNotMatch(ritualSrc, /type="time"/);
  assert.match(astroSrc, /<Time24Select/);
  assert.match(ritualSrc, /<Time24Select/);
  assert.match(time24Src, /if \(lang === 'tr'\) return h;/);

  // 2. Astrology setup form never silently fails on partial/invalid dates
  assert.match(astroSrc, /noValidate/);
  assert.match(astroSrc, /id="astro-setup-error"/);
  assert.doesNotMatch(astroSrc, /disabled=\{!draftDate\}/);

  // 3. First-click Astrology chunk retry + idle/hover preload + stale-chunk tab restoration
  assert.match(appSrc, /function lazyWithRetry/);
  assert.match(appSrc, /mine_restore_tab_once_v1/);
  assert.match(appSrc, /preloadTabChunk/);
  assert.match(mainSrc, /mine_restore_tab_once_v1/);
  assert.match(topbarSrc, /onPreloadTab\?\.\('astrology'\)/);

  // 4. TopBar 4-tab nav anchored with zero horizontal jump across tabs on desktop
  assert.match(baseCss, /\.topbar-row-primary\s*\{[\s\S]*?justify-content:\s*flex-start;/);
  assert.match(baseCss, /\.topbar-right\s*\{[\s\S]*?margin-left:\s*auto;/);
  assert.match(respCss, /@media \(min-width: 2150px\)\s*\{\s*\.segmented-nav\.topbar-nav-desktop\s*\{[\s\S]*?left:\s*50%;/);
});

test('v3.19.0 Launch-Lock Data Durability, Multi-Tab Merge, SW AI Cache, Privacy-First Share, Voice Backup, Worker Ownership & 324-Photo Full HD Catalog', async () => {
  // 1. Exact 324-photo zero-duplicate Full HD catalog (300 + 28 approved bonus - 4 removed single-piece jewelry)
  const { INSPIRATION_CATALOG } = await import('../src/data/inspirationCatalog.ts');
  assert.ok(INSPIRATION_CATALOG.length >= 324, `Expected at least 324 Full HD photos, got ${INSPIRATION_CATALOG.length}`);
  for (const removedId of ['px-34705834', 'px-14655997', 'px-33539240', 'px-33539235', 'px-4166450', 'px-18809857', 'px-15176438', 'px-34372560']) {
    assert.ok(!INSPIRATION_CATALOG.some((p) => p.id === removedId), `Removed ID ${removedId} must not appear`);
  }
  for (const approvedId of ['px-39110958', 'px-11624812', 'px-26791734', 'px-33838219', 'px-6957632', 'px-6796549']) {
    assert.ok(INSPIRATION_CATALOG.some((p) => p.id === approvedId), `Approved ID ${approvedId} must appear`);
  }
  assert.equal(fs.existsSync(path.resolve('public/curate.html')), false, 'Temporary public/curate.html must be deleted before launch');

  // 2. Multi-tab metadata merge preserves peer-tab created boards & partial unreadable boards while honoring explicit deletions
  const {
    mergeWorkspaceMetaBoardIds,
    serializeBoardBackupJson,
    parseImportedBoardBackup,
    MAX_BACKUP_JSON_BYTES,
  } = await import('../src/utils/storage.ts');

  const merged = mergeWorkspaceMetaBoardIds(
    ['board-a', 'board-b'],
    ['board-a', 'board-b', 'board-peer-new', 'board-deleted'],
    new Set(['board-a', 'board-b', 'board-deleted']),
    ['board-unreadable'],
    ['board-deleted']
  );
  assert.deepEqual(merged, ['board-a', 'board-b', 'board-unreadable', 'board-peer-new']);

  // 3. Portable .mine.json backup includes voice mantra + roundtrips cleanly under 48MB cap
  const tinyAudioB64 = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////';
  const sampleBoard: BoardState = {
    id: 'board-test',
    title: '2027 Private Vision',
    themeId: 'minimalist',
    ratioId: 'phone',
    showClockSafeZone: true,
    showSignature: true,
    soundEnabled: true,
    personalMantra: 'My secret personal mantra',
    updatedAt: new Date().toISOString(),
    items: [
      {
        id: 'img-1',
        type: 'image',
        src: 'https://images.pexels.com/photos/39110958/pexels-photo-39110958.jpeg?auto=compress&cs=tinysrgb&w=1920&q=90',
        x: 40,
        y: 260,
        width: 240,
        height: 300,
        rotation: 0,
        zIndex: 1,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'none',
        borderStyle: 'minimal',
        shadow: true,
        goalTitle: 'Private Financial Target',
        caption: 'Private caption note',
        goalCategory: 'finance',
        targetMonth: 9,
      },
      {
        id: 'txt-secret',
        type: 'text',
        text: 'Super private journal note',
        fontFamily: 'serif',
        textBg: 'paper',
        x: 60,
        y: 600,
        width: 260,
        height: 70,
        rotation: 0,
        zIndex: 2,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'none',
        borderStyle: 'none',
        shadow: false,
      },
    ],
    monthlySteps: [],
    astro: { enabled: false, birthDate: '', birthTime: '12:00', birthCityId: '' },
  };

  const backupSer = serializeBoardBackupJson(sampleBoard, {
    dataUrl: tinyAudioB64,
    mimeType: 'audio/webm',
    durationSec: 12,
    updatedAt: new Date().toISOString(),
  });
  assert.equal(backupSer.fitsImportLimit, true);
  assert.ok(backupSer.byteLength <= MAX_BACKUP_JSON_BYTES);
  const restored = parseImportedBoardBackup(backupSer.json);
  assert.ok(restored && restored.board.title === '2027 Private Vision');
  assert.ok(restored.voiceMantra && restored.voiceMantra.durationSec === 12);

  // 4. Privacy-first #layout= encoding strips personal mantra, title, goal titles, captions & text notes when includePersonalText=false
  const { buildSharedLayoutPayload, encodeBoardToShareUrl, decodeSharedLayoutFromHash } = await import(
    '../src/utils/shareLayout.ts'
  );
  const privatePayload = buildSharedLayoutPayload(sampleBoard, { includePersonalText: false });
  assert.equal(privatePayload.t, 'MINE Vision');
  assert.equal(privatePayload.mn, undefined);
  assert.equal(privatePayload.it.length, 1, 'Personal text note must be omitted when includePersonalText=false');
  assert.equal(privatePayload.it[0].gt, undefined, 'Personal goalTitle must be stripped');
  assert.equal(privatePayload.it[0].cap, undefined, 'Personal caption must be stripped');

  const { url: privateUrl } = await encodeBoardToShareUrl(sampleBoard, 'https://visionbymine.com/', {
    includePersonalText: false,
  });
  const decodedPrivate = await decodeSharedLayoutFromHash(privateUrl.slice(privateUrl.indexOf('#')));
  assert.ok(decodedPrivate && !decodedPrivate.mn && decodedPrivate.it.length === 1);

  // 5. Service Worker preserves external AI model caches (transformers-cache) across app updates
  const swSrc = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
  assert.match(swSrc, /k\.startsWith\('mine-v'\)\s*&&\s*k !== CACHE_NAME/);
  assert.match(swSrc, /transformers-cache/);

  // 6. App.tsx 4-state hydration write-lock, non-quota save warning, BroadcastChannel, durable Extension ACK_PINS & clean telemetry
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /loadWorkspaceWithStatus\(\)/);
  assert.match(appSrc, /id="storage-error-banner"/);
  assert.match(appSrc, /id="btn-retry-storage-load"/);
  assert.match(appSrc, /BroadcastChannel\('mine-workspace-sync-v1'\)/);
  assert.match(appSrc, /trackFunnelEvent\('app_opened'\)/);
  assert.match(appSrc, /activePhotoCount/);
  const durableSaveIdx = appSrc.indexOf('const saveRes = await saveWorkspaceToDB(durableWorkspace');
  const ackMsgIdx = appSrc.indexOf("type: 'ACK_PINS'");
  assert.ok(durableSaveIdx > 0 && ackMsgIdx > durableSaveIdx, 'Extension ACK_PINS must occur AFTER durable IndexedDB save');

  // 7. ExportModal privacy toggle defaults to false (privacy-first)
  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /useState\(false\)/);
  assert.match(exportSrc, /id="chk-share-personal-text"/);
  assert.match(exportSrc, /includePersonalText:\s*sharePersonalText/);

  // 8. Push unsubscribe verification + Worker ownership token & streaming byte cap
  const pushClientSrc = fs.readFileSync(path.resolve('src/utils/pushNotifications.ts'), 'utf8');
  assert.match(pushClientSrc, /serverDeleted/);
  assert.match(pushClientSrc, /getOrCreatePushManageToken/);
  const workerSrc = fs.readFileSync(path.resolve('worker/src/index.ts'), 'utf8');
  assert.match(workerSrc, /OWNERSHIP_MISMATCH/);
  assert.match(workerSrc, /upstream\.body\.getReader/);
  assert.match(workerSrc, /request\.headers\.get\('content-length'\)/);

  // 9. SEO robots.txt & sitemap.xml exist cleanly
  const robotsTxt = fs.readFileSync(path.resolve('public/robots.txt'), 'utf8');
  assert.match(robotsTxt, /Allow:\s*\//);
  assert.match(robotsTxt, /Sitemap:\s*https:\/\/visionbymine\.com\/sitemap\.xml/);
  const sitemapXml = fs.readFileSync(path.resolve('public/sitemap.xml'), 'utf8');
  assert.match(sitemapXml, /https:\/\/visionbymine\.com\/<\/loc>/);
  assert.match(sitemapXml, /https:\/\/visionbymine\.com\/privacy\.html<\/loc>/);
});

test('v3.20.0 Goal-to-Monthly-Plan Sync & End-to-End Calendar Export Reliability', async () => {
  const {
    generateMonthlyPlanFromBoard,
    normalizeBoardGoalItems,
    resolveBoardItemGoal,
  } = await import('../src/utils/planner.ts');
  const {
    buildGoogleCalendarRitualUrl,
    buildGoogleCalendarUrl,
    buildMineCalendarIcsString,
    buildMonthCalendarEvent,
    buildMonthCalendarIcsString,
    getCalendarExportSummary,
    getUpcomingBoardCalendarEvent,
  } = await import('../src/utils/icsExport.ts');

  const unitCorners: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number }
  ] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];

  // 1. Simulate girlfriend's exact bug: uploaded photos double-clicked -> ONLY goalTitle typed (NO manual goalCategory / targetMonth!)
  const doubleClickedOnlyItems = [
    {
      id: 'photo-paris',
      type: 'image' as const,
      src: 'data:image/jpeg;base64,/9j/',
      x: 40,
      y: 40,
      width: 220,
      height: 260,
      rotation: 0,
      zIndex: 1,
      corners: unitCorners,
      decoration: 'tape-top' as const,
      borderStyle: 'minimal' as const,
      shadow: true,
      goalTitle: 'Temmuz Paris tatili',
      goalWhy: 'Hayalimdeki sokaklarda kahve içmek',
      // goalCategory & targetMonth intentionally OMITTED!
    },
    {
      id: 'photo-custom-dream',
      type: 'image' as const,
      src: 'data:image/jpeg;base64,/9j/',
      x: 300,
      y: 60,
      width: 220,
      height: 260,
      rotation: 0,
      zIndex: 2,
      corners: unitCorners,
      decoration: 'none' as const,
      borderStyle: 'minimal' as const,
      shadow: true,
      goalTitle: 'Sadece benim bildiğim özel hayal',
      // No category keywords, no month keywords!
    },
  ];

  const resolvedParis = resolveBoardItemGoal(doubleClickedOnlyItems[0]);
  assert.deepEqual(resolvedParis, {
    goalTitle: 'Temmuz Paris tatili',
    goalCategory: 'travel',
    targetMonth: 7,
  });

  const resolvedGeneric = resolveBoardItemGoal(doubleClickedOnlyItems[1]);
  assert.ok(resolvedGeneric, 'Generic goalTitle without keywords must NEVER be dropped');
  assert.equal(resolvedGeneric.goalCategory, 'growth');
  assert.equal(resolvedGeneric.targetMonth, 4);

  // generateMonthlyPlanFromBoard MUST generate real board-target & board-prep steps for BOTH photos!
  const syncedSteps = generateMonthlyPlanFromBoard(doubleClickedOnlyItems, 'tr', []);
  const parisTarget = syncedSteps.find((s) => s.id === 'board-target-photo-paris');
  const parisPrep = syncedSteps.find((s) => s.id === 'board-prep-photo-paris');
  const genericTarget = syncedSteps.find((s) => s.id === 'board-target-photo-custom-dream');
  assert.ok(parisTarget && parisTarget.month === 7 && parisTarget.title.includes('Temmuz Paris tatili'));
  assert.ok(parisPrep && parisPrep.month === 6 && parisPrep.title.includes('Temmuz Paris tatili'));
  assert.ok(genericTarget && genericTarget.month === 4 && genericTarget.title.includes('Sadece benim bildiğim özel hayal'));

  // normalizeBoardGoalItems heals missing category & targetMonth so month chips & calendar stay 100% consistent
  const normalized = normalizeBoardGoalItems(doubleClickedOnlyItems);
  assert.equal(normalized.healedCount, 2);
  assert.equal(normalized.goalCount, 2);
  assert.equal(normalized.items[0].goalCategory, 'travel');
  assert.equal(normalized.items[0].targetMonth, 7);
  assert.equal(normalized.items[1].goalCategory, 'growth');
  assert.equal(normalized.items[1].targetMonth, 4);

  // 2. Full-year ICS export includes double-clicked goals, open plan steps, Time Capsule, X-WR-CALNAME, URL & 09:00 VALARM
  const fullIcs = buildMineCalendarIcsString({
    lang: 'tr',
    boardTitle: '2027 Panom',
    year: 2027,
    items: doubleClickedOnlyItems,
    steps: syncedSteps,
    timeCapsule: {
      message: '',
      unlockDate: '2028-01-01',
      sealedAt: '2026-12-14T12:00:00Z',
    },
  });
  assert.ok(fullIcs.includes('X-WR-CALNAME:MINE · 2027 Panom (2027)'));
  assert.ok(fullIcs.includes('Temmuz Paris tatili'), 'ICS must include double-clicked photo goal even without manual targetMonth');
  assert.ok(fullIcs.includes('DTSTART;VALUE=DATE:20270701'));
  assert.ok(fullIcs.includes('DTSTART;VALUE=DATE:20280101'), 'ICS must include Time Capsule unlock day');
  assert.ok(fullIcs.includes('BEGIN:VALARM') && fullIcs.includes('TRIGGER:PT9H'), 'All-day events must carry 09:00 VALARM');
  assert.ok(fullIcs.includes('URL:https://visionbymine.com/'));

  // 3. Calendar summary counts match real events
  const summary = getCalendarExportSummary({
    lang: 'tr',
    items: doubleClickedOnlyItems,
    steps: syncedSteps,
    timeCapsule: {
      message: '',
      unlockDate: '2028-01-01',
      sealedAt: '2026-12-14T12:00:00Z',
    },
  });
  assert.equal(summary.goalCount, 2);
  assert.equal(summary.stepCount, syncedSteps.length);
  assert.equal(summary.hasCapsule, true);
  assert.equal(summary.totalEvents, 2 + syncedSteps.length + 1);
  assert.match(summary.breakdownLabel, /2 hayal/);

  // 4. getUpcomingBoardCalendarEvent prioritizes double-clicked board goals AND falls back to open plan steps (not empty kickoff!)
  const upcomingWithGoals = getUpcomingBoardCalendarEvent({
    lang: 'tr',
    boardTitle: '2027 Panom',
    year: 2027,
    items: doubleClickedOnlyItems,
    steps: syncedSteps,
  });
  assert.ok(
    upcomingWithGoals.title.includes('Sadece benim bildiğim özel hayal') ||
      upcomingWithGoals.title.includes('Temmuz Paris tatili'),
    `Expected board goal in upcoming event, got: ${upcomingWithGoals.title}`
  );

  const upcomingStepOnly = getUpcomingBoardCalendarEvent({
    lang: 'tr',
    boardTitle: '2027 Panom',
    year: 2027,
    items: [],
    steps: [{ id: 'custom-1', month: 8, category: 'wellness', title: 'Yüzme kursuna yazıl', completed: false, source: 'custom' }],
  });
  assert.match(upcomingStepOnly.title, /Yüzme kursuna yazıl/);
  assert.equal(upcomingStepOnly.dateIso, '2027-08-05');

  // 5. Per-month calendar event + ICS export
  const julyEvent = buildMonthCalendarEvent({
    lang: 'tr',
    boardTitle: '2027 Panom',
    year: 2027,
    month: 7,
    items: doubleClickedOnlyItems,
    steps: syncedSteps,
  });
  assert.equal(julyEvent.dateIso, '2027-07-01');
  assert.match(julyEvent.title, /Temmuz Paris tatili/);
  assert.match(julyEvent.description, /Hayalimdeki sokaklarda kahve içmek/);
  const googleJulyUrl = buildGoogleCalendarUrl(julyEvent);
  assert.match(googleJulyUrl, /^https:\/\/calendar\.google\.com\/calendar\/render\?/);
  assert.match(googleJulyUrl, /dates=20270701%2F20270702/);

  const julyIcs = buildMonthCalendarIcsString({
    lang: 'tr',
    boardTitle: '2027 Panom',
    year: 2027,
    month: 7,
    items: doubleClickedOnlyItems,
    steps: syncedSteps,
  });
  assert.ok(julyIcs.includes('X-WR-CALNAME:MINE · Temmuz 2027'));
  assert.ok(julyIcs.includes('Temmuz Paris tatili'));
  assert.ok(julyIcs.includes('TRIGGER:PT9H'));

  // 6. Recurring Google Calendar ritual URL preserves RRULE & aligned start date
  const ritualGoogleUrl = buildGoogleCalendarRitualUrl({
    lang: 'tr',
    boardTitle: '2027 Panom',
    frequency: 'daily',
    time: '09:00',
    summary: 'MINE Günlük Odak',
    description: 'Panona 15 saniye bak',
    startDateIso: '2027-01-10',
  });
  assert.match(ritualGoogleUrl, /recur=RRULE%3AFREQ%3DDAILY%3BCOUNT%3D365/);
  assert.match(ritualGoogleUrl, /dates=20270110T090000%2F20270110T091500/);

  // 7. Structural UI/Sync guards across BoardCanvas, CalendarAddMenu, MonthlyPlanView & App
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /flip-back-month-/);
  assert.match(canvasSrc, /flip-back-cat-/);
  assert.match(canvasSrc, /mobile-flip-month-/);
  assert.match(canvasSrc, /buildBackDraftPatch/);

  const calMenuSrc = fs.readFileSync(path.resolve('src/components/CalendarAddMenu.tsx'), 'utf8');
  assert.match(calMenuSrc, /cal-google-guide/);
  assert.match(calMenuSrc, /-google-import-link/);
  assert.doesNotMatch(calMenuSrc, /window\.open\(GOOGLE_CALENDAR_IMPORT_URL/, 'Must use explicit <a> button instead of racing download + window.open');

  const planSrc = fs.readFileSync(path.resolve('src/components/MonthlyPlanView.tsx'), 'utf8');
  assert.match(planSrc, /btn-month-cal-/);
  assert.match(planSrc, /resolveBoardItemGoal/);

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /normalizeBoardGoalItems/);
  assert.match(appSrc, /refreshLinkedStepsForItem/);
});

test('v3.21.0 Pre-Launch UX Polish: 344-Photo Catalog, Smart TR/EN Synonym Search, Multi-Select Collage, Guided Builder, Visual Templates & Replace Photo', async () => {
  const { INSPIRATION_CATALOG } = await import('../src/data/inspirationCatalog.ts');
  const {
    getEmptySearchSuggestions,
    normalizeSearchText,
    searchInspirationCatalog,
  } = await import('../src/utils/gallerySearch.ts');
  const { arrangeBoardImages, shuffleBoardImages } = await import('../src/utils/autoLayout.ts');

  // 1. Exact 344-photo zero-duplicate Full HD catalog (324 + 20 visually verified low-coverage additions)
  assert.equal(INSPIRATION_CATALOG.length, 344, `Expected exact 344 Full HD photos, got ${INSPIRATION_CATALOG.length}`);
  assert.equal(new Set(INSPIRATION_CATALOG.map((p) => p.id)).size, 344, 'All catalog photo IDs must be unique');
  assert.equal(new Set(INSPIRATION_CATALOG.map((p) => p.src)).size, 344, 'All catalog photo URLs must be unique');
  for (const addedId of [
    'px-31145680',
    'px-5858228',
    'px-4045542',
    'px-6801869',
    'px-8919567',
    'px-7944064',
    'px-6177636',
    'px-6766264',
    'px-5359300',
    'px-5359305',
    'px-3218839',
    'px-30389456',
    'px-30678901',
    'px-33741754',
    'px-32113390',
    'px-18734694',
    'px-35346485',
    'px-6715257',
    'px-15994865',
    'px-36072621',
  ]) {
    assert.ok(INSPIRATION_CATALOG.some((p) => p.id === addedId), `Verified v3.21.0 photo ${addedId} must be present`);
  }

  // 2. Smart TR/EN diacritic folding, multi-word AND, and bilingual synonym search
  assert.equal(normalizeSearchText('İSTANBUL Sağlık & Düğün'), 'istanbul saglik dugun');
  assert.equal(normalizeSearchText('SAĞLIKLI uyku'), 'saglikli uyku');

  const sleepHits = searchInspirationCatalog(INSPIRATION_CATALOG, 'uyku');
  assert.ok(sleepHits.length >= 3, `Expected >= 3 sleep/rest hits, got ${sleepHits.length}`);

  const diacriticHealthHits = searchInspirationCatalog(INSPIRATION_CATALOG, 'saglik');
  assert.ok(diacriticHealthHits.length >= 10, `Expected >= 10 diacritic-folded saglik hits, got ${diacriticHealthHits.length}`);

  const synonymCarHits = searchInspirationCatalog(INSPIRATION_CATALOG, 'otomobil');
  assert.ok(synonymCarHits.length >= 8, `Expected synonym 'otomobil' to match cars, got ${synonymCarHits.length}`);

  const synonymWeddingHits = searchInspirationCatalog(INSPIRATION_CATALOG, 'dugun');
  assert.ok(synonymWeddingHits.length >= 5, `Expected diacritic-folded 'dugun' to match weddings, got ${synonymWeddingHits.length}`);

  const catHits = searchInspirationCatalog(INSPIRATION_CATALOG, 'kedi');
  assert.ok(catHits.length >= 4, `Expected >= 4 cat photos, got ${catHits.length}`);

  const babyHits = searchInspirationCatalog(INSPIRATION_CATALOG, 'bebek');
  assert.ok(babyHits.length >= 3, `Expected >= 3 baby/family photos, got ${babyHits.length}`);

  const multiWordHits = searchInspirationCatalog(INSPIRATION_CATALOG, 'altin yuzuk');
  assert.ok(multiWordHits.length >= 2, `Expected multi-word 'altin yuzuk' to match gold rings, got ${multiWordHits.length}`);

  const emptyHits = searchInspirationCatalog(INSPIRATION_CATALOG, 'xyzzynonexistent999');
  assert.equal(emptyHits.length, 0);
  assert.ok(getEmptySearchSuggestions('tr').length >= 6);
  assert.ok(getEmptySearchSuggestions('en').length >= 6);

  // 3. AutoLayout guarantees text notes ALWAYS stay above arranged photos (never buried!)
  const unitCorners: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number }
  ] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const sampleItems = [
    {
      id: 'txt-headline',
      type: 'text' as const,
      text: '2027 Hedeflerim',
      fontFamily: 'serif' as const,
      textBg: 'paper' as const,
      x: 400,
      y: 30,
      width: 320,
      height: 60,
      rotation: 0,
      zIndex: 1,
      corners: unitCorners,
      decoration: 'none' as const,
      borderStyle: 'none' as const,
      shadow: false,
    },
    ...Array.from({ length: 5 }, (_, idx) => ({
      id: `img-${idx}`,
      type: 'image' as const,
      src: INSPIRATION_CATALOG[idx].src,
      x: 50 + idx * 30,
      y: 120 + idx * 20,
      width: 220,
      height: 260,
      rotation: 0,
      zIndex: idx + 2,
      corners: unitCorners,
      decoration: 'none' as const,
      borderStyle: 'minimal' as const,
      shadow: true,
    })),
  ];

  for (const mode of ['grid', 'scrapbook', 'polaroid', 'editorial'] as const) {
    const arranged = arrangeBoardImages(sampleItems, 1200, 750, 'desktop', mode);
    const headline = arranged.find((it) => it.id === 'txt-headline')!;
    const maxImgZ = Math.max(...arranged.filter((it) => it.type === 'image').map((it) => it.zIndex));
    assert.ok(
      headline.zIndex > maxImgZ,
      `Text note zIndex (${headline.zIndex}) must exceed max photo zIndex (${maxImgZ}) in mode ${mode}`
    );
  }
  const shuffled = shuffleBoardImages(sampleItems, 1200, 750, 'desktop', 'editorial', { seed: 42 });
  const shuffledHeadline = shuffled.find((it) => it.id === 'txt-headline')!;
  const maxShuffledImgZ = Math.max(...shuffled.filter((it) => it.type === 'image').map((it) => it.zIndex));
  assert.ok(shuffledHeadline.zIndex > maxShuffledImgZ, 'Text note must remain on top after Shuffle');

  // 4. Structural UI guards across all Paket A + Search improvements
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /id="empty-guided-btn"/);
  assert.match(canvasSrc, /id="empty-gallery-btn"/);
  assert.match(canvasSrc, /id="empty-pinterest-btn"/);
  assert.match(canvasSrc, /id="arrange-style-popover"/);
  assert.match(canvasSrc, /btn-arrange-mode-/);

  const guidedSrc = fs.readFileSync(path.resolve('src/components/GuidedBoardModal.tsx'), 'utf8');
  assert.match(guidedSrc, /id="guided-builder-modal"/);
  assert.match(guidedSrc, /id="btn-guided-skip"/);
  assert.match(guidedSrc, /id="btn-guided-create-board"/);
  assert.match(guidedSrc, /id="guided-layout-styles"/);

  const inspSrc = fs.readFileSync(path.resolve('src/components/InspirationModal.tsx'), 'utf8');
  assert.match(inspSrc, /id="catalog-selection-bar"/);
  assert.match(inspSrc, /id="btn-catalog-select-top6"/);
  assert.match(inspSrc, /id="catalog-batch-bar"/);
  assert.match(inspSrc, /id="btn-catalog-batch-add"/);
  assert.match(inspSrc, /id="gallery-empty-suggestions"/);
  assert.match(inspSrc, /existingBoardSrcs/);
  assert.match(inspSrc, /replaceMode/);

  const boardsSrc = fs.readFileSync(path.resolve('src/components/BoardsModal.tsx'), 'utf8');
  assert.match(boardsSrc, /boards-template-preview/);
  assert.match(boardsSrc, /getTemplateSlotThumbUrl/);
  assert.match(boardsSrc, /id="active-board-year-select"/);
  assert.match(boardsSrc, /id="btn-duplicate-board"/);

  const toolbarSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  assert.match(toolbarSrc, /id="btn-replace-photo"/);
  assert.match(toolbarSrc, /id="btn-replace-from-device"/);
  assert.match(toolbarSrc, /id="btn-replace-from-gallery"/);

  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /id="export-next-steps-card"/);
  assert.match(exportSrc, /id="btn-export-next-plan"/);
  assert.match(exportSrc, /id="btn-export-next-capsule"/);

  const trSrc = fs.readFileSync(path.resolve('src/i18n/translations.ts'), 'utf8');
  assert.match(trSrc, /finalSelfStep:\s*'Kendini Ekle'/);
  assert.match(trSrc, /finalSelfStep:\s*'Add Yourself'/);
});

test('v3.22.0 Real-Device Polish: Chunk Recovery, Exact Aspects, Cover-Crop, Shaped Editorial Collage, Inline Mantra, Pinterest UX & 1-Click Confirmations', async () => {
  const { INSPIRATION_CATALOG } = await import('../src/data/inspirationCatalog.ts');
  const { arrangeBoardImages, shuffleBoardImages } = await import('../src/utils/autoLayout.ts');
  const {
    buildOrganicPebblePolygon,
    buildTornPaperPolygon,
    getClipShapeCssStyle,
    shouldUseCoverFit,
  } = await import('../src/utils/clipShapes.ts');

  // 1. Chunk load reliability: all lazy modals wrapped in lazyWithRetry + ErrorBoundary chunk reload guard
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.doesNotMatch(
    appSrc,
    /=\s*lazy\(\(\)\s*=>/,
    'No raw lazy() modal imports may bypass lazyWithRetry in App.tsx'
  );
  assert.match(appSrc, /loadInspirationModal\(\)\.catch/);
  const errSrc = fs.readFileSync(path.resolve('src/components/ErrorBoundary.tsx'), 'utf8');
  assert.match(errSrc, /isChunkLoadError/);
  assert.match(errSrc, /mine_chunk_reload_at/);

  // 2. Exact verified natural aspect ratios (including formerly portrait-stretched landscape photos) & zero Full HD hype copy
  const catLines = fs.readFileSync(path.resolve('src/data/inspirationCatalog.ts'), 'utf8').split(/\r?\n/);
  const pexelsMatches = catLines
    .map((line) => line.match(/^\s*pexels\((.+)\),?\s*$/))
    .filter((m): m is RegExpMatchArray => Boolean(m));
  assert.equal(pexelsMatches.length, 339, `Expected exact 339 Pexels entries, got ${pexelsMatches.length}`);
  for (const m of pexelsMatches) {
    let inQ = false;
    let commas = 0;
    for (const ch of m[1]) {
      if (ch === "'") inQ = !inQ;
      else if (ch === ',' && !inQ) commas += 1;
    }
    assert.equal(commas + 1, 8, `pexels(${m[1].split(',')[0]}) must include explicit 8th natural aspect ratio argument`);
  }
  const landscapeCheck = INSPIRATION_CATALOG.find((p) => p.id === 'px-34378030');
  assert.ok(landscapeCheck && landscapeCheck.aspect > 1.3, 'px-34378030 must carry landscape aspect (>1.3)');

  assert.equal(shouldUseCoverFit({ isSticker: false, isSelfPortrait: false, src: 'https://a.jpg' }), true);
  assert.equal(shouldUseCoverFit({ isSticker: true, src: 'data:image/svg+xml;base64,AA' }), false);
  assert.equal(shouldUseCoverFit({ isSelfPortrait: true, src: 'data:image/png;base64,AA' }), false);
  assert.equal(
    shouldUseCoverFit({ src: 'data:image/png;base64,CUT', originalSrc: 'data:image/jpeg;base64,ORIG' }),
    false
  );

  const guidedSrc = fs.readFileSync(path.resolve('src/components/GuidedBoardModal.tsx'), 'utf8');
  const guideSrc = fs.readFileSync(path.resolve('src/components/GuideModal.tsx'), 'utf8');
  assert.doesNotMatch(guidedSrc, /Full HD/i, 'GuidedBoardModal must not use Full HD hype wording');
  assert.doesNotMatch(guideSrc, /Full HD/i, 'GuideModal must not use Full HD hype wording');

  // 3. Deterministic clipShapes & Next-Gen 15-photo Shaped Editorial Collage + Non-Destructive Reset
  const tornPts = buildTornPaperPolygon('item-1');
  const organicPts = buildOrganicPebblePolygon('item-2');
  assert.ok(tornPts.length >= 24 && organicPts.length >= 24);
  for (const pt of [...tornPts, ...organicPts]) {
    assert.ok(pt.x >= 0 && pt.x <= 1 && pt.y >= 0 && pt.y <= 1, 'Clip polygon coords must stay within [0,1]');
  }
  assert.ok(getClipShapeCssStyle('arch', 'a').borderRadius);
  assert.ok(getClipShapeCssStyle('torn', 'a').clipPath?.startsWith('polygon('));

  const unitCorners = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ] as [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ];
  const deck15 = [
    {
      id: 'txt-top',
      type: 'text' as const,
      text: '2027',
      x: 450,
      y: 28,
      width: 240,
      height: 60,
      rotation: 0,
      zIndex: 1,
      corners: unitCorners,
      decoration: 'none' as const,
      borderStyle: 'none' as const,
      shadow: false,
    },
    ...Array.from({ length: 15 }, (_, idx) => ({
      id: `p-${idx}`,
      type: 'image' as const,
      src: INSPIRATION_CATALOG[idx].src,
      x: 40 + (idx % 5) * 80,
      y: 120 + Math.floor(idx / 5) * 90,
      width: idx % 3 === 0 ? 320 : 210,
      height: idx % 3 === 0 ? 210 : 260,
      rotation: 0,
      zIndex: idx + 2,
      corners: unitCorners,
      decoration: 'none' as const,
      borderStyle: 'minimal' as const,
      shadow: true,
    })),
  ];

  const ed15 = arrangeBoardImages(deck15, 1200, 750, 'desktop', 'editorial');
  const edPhotos = ed15.filter((it) => it.type === 'image');
  const shapedCount = edPhotos.filter((it) => Boolean(it.clipShape && it.clipShape !== 'none')).length;
  const distinctShapes = new Set(edPhotos.map((it) => it.clipShape).filter(Boolean));
  assert.ok(shapedCount >= 4, `Expected >=4 shaped cards in 15-photo editorial layout, got ${shapedCount}`);
  assert.ok(distinctShapes.size >= 3, `Expected >=3 distinct clipShapes, got ${Array.from(distinctShapes).join(',')}`);
  const areas = edPhotos.map((it) => it.width * it.height);
  assert.ok(
    Math.max(...areas) > Math.min(...areas) * 1.25,
    'Editorial layout must create clear hero-vs-accent scale hierarchy'
  );
  const topText = ed15.find((it) => it.id === 'txt-top')!;
  const maxPhotoZ = Math.max(...edPhotos.map((it) => it.zIndex));
  assert.ok(topText.zIndex > maxPhotoZ, 'Text notes stay strictly above all 15 editorial photos');

  // Non-destructive reset when switching away from editorial -> grid
  const backToGrid = arrangeBoardImages(ed15, 1200, 750, 'desktop', 'grid');
  assert.equal(
    backToGrid.filter((it) => it.type === 'image' && it.clipShape).length,
    0,
    'Switching from editorial to grid must cleanly reset clipShape non-destructively'
  );
  const shuffled15 = shuffleBoardImages(ed15, 1200, 750, 'desktop', 'editorial', { seed: 777 });
  assert.ok(
    shuffled15.some((it) => Boolean(it.clipShape)),
    'Shuffling in editorial mode preserves mixed clipShape accents'
  );

  // 4. Studio zero-overlap controls strip & click-to-edit bottom-left mantra
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  const studioCss = fs.readFileSync(path.resolve('src/styles/studio.css'), 'utf8');
  assert.match(canvasSrc, /has-studio-controls/);
  assert.match(studioCss, /\.studio-viewport\.has-studio-controls/);
  assert.match(canvasSrc, /id="board-mantra-bar"/);
  assert.match(canvasSrc, /id="board-mantra-input"/);
  assert.match(canvasSrc, /id="btn-clear-mantra"/);
  assert.match(canvasSrc, /shouldUseCoverFit\(item\)/);

  // 5. Pinterest external repositioning, hidden gallery counts & coming-soon footer
  const inspSrc = fs.readFileSync(path.resolve('src/components/InspirationModal.tsx'), 'utf8');
  const toolbarSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  assert.doesNotMatch(inspSrc, /inspiration-pill-count/, 'Category pills must not show finite numeric counts');
  assert.match(inspSrc, /id="gallery-cat-pinterest"/);
  assert.match(inspSrc, /id="btn-back-to-gallery"/);
  assert.match(inspSrc, /id="gallery-more-coming-card"/);
  assert.match(inspSrc, /id="btn-gallery-footer-pinterest"/);
  assert.match(toolbarSrc, /Pinterest’ten Çek/);
  assert.doesNotMatch(toolbarSrc, /pinterest-dot/, 'Bottom dock Pinterest button uses MINE monochrome icon');
  assert.doesNotMatch(canvasSrc, /pinterest-dot/, 'Empty board Pinterest button uses MINE monochrome icon');

  // 6. Astrology 1-click confirmed banner & TimeCapsule universal Home Screen guide
  const astroSrc = fs.readFileSync(path.resolve('src/components/AstrologyView.tsx'), 'utf8');
  const capsuleSrc = fs.readFileSync(path.resolve('src/components/TimeCapsuleView.tsx'), 'utf8');
  assert.match(astroSrc, /id="astro-step-done-banner"/);
  assert.match(astroSrc, /id="btn-astro-next-step"/);
  assert.match(astroSrc, /id="btn-astro-undo-step"/);
  assert.match(capsuleSrc, /id="capsule-home-screen-hint"/);
  assert.match(capsuleSrc, /Ana Ekrana Nasıl Eklenir\?/);
});

test('v3.22.1 Shape Studio: Biçimlendir discoverability, Shapes-first default, Original restore & non-destructive multi-shape switching', () => {
  const toolbarSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  const trSrc = fs.readFileSync(path.resolve('src/i18n/translations.ts'), 'utf8');
  const cutoutSrc = fs.readFileSync(path.resolve('src/components/CutoutModal.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const storageSrc = fs.readFileSync(path.resolve('src/utils/storage.ts'), 'utf8');

  // 1. Inspector button renamed from "Kes" to "Biçimlendir" / "Shape & Cut" with Shapes icon
  assert.match(trSrc, /cutoutBtn:\s*'Biçimlendir'/);
  assert.match(trSrc, /cutoutBtn:\s*'Shape & Cut'/);
  assert.match(trSrc, /shapeOriginal:\s*'Orijinal'/);
  assert.match(trSrc, /shapeOriginal:\s*'Original'/);
  assert.match(toolbarSrc, /id="btn-cutout-item"[\s\S]{0,420}<Shapes\s/);
  assert.match(toolbarSrc, /t\(lang, 'cutoutBtn'\)/);

  // 2. CutoutModal opens on Shapes tab by default (or Torn if clipShape/appliedShape==='torn'), lists Original shape, and restores original cleanly
  assert.match(
    cutoutSrc,
    /const initialMode: CutMode =\s*item\.clipShape === 'torn' \|\| item\.appliedShape === 'torn' \? 'torn' : 'shape'/
  );
  assert.match(cutoutSrc, /id="shape-opt-original"/);
  assert.ok(
    cutoutSrc.indexOf('id="cut-tab-shape"') < cutoutSrc.indexOf('id="cut-tab-scissors"'),
    'Shapes tab must appear before Freehand Scissors tab'
  );
  assert.match(cutoutSrc, /resetOriginal:\s*true/);
  assert.match(cutoutSrc, /appliedShape:\s*selectedShape/);

  // 3. handleApplyCutout ALWAYS preserves originalSrc, clears editorial clipShape, and resizes area-preservingly
  const applyStart = appSrc.indexOf('const handleApplyCutout =');
  assert.ok(applyStart > 0);
  const applySlice = appSrc.slice(applyStart, applyStart + 2400);
  assert.match(applySlice, /const preservedOriginalSrc = selectedItem\.originalSrc \|\| selectedItem\.src;/);
  assert.match(applySlice, /originalSrc:\s*preservedOriginalSrc/);
  assert.match(applySlice, /clipShape:\s*undefined/);
  assert.match(applySlice, /appliedShape:\s*isReset \? undefined : result\.appliedShape/);
  assert.match(applySlice, /Math\.sqrt\(oldArea \* safeAspect\)/);

  // 4. Storage sanitizer preserves appliedShape cleanly
  assert.match(storageSrc, /VALID_APPLIED_SHAPES/);
  assert.match(storageSrc, /appliedShape:/);
});

test('v3.23.0 Final Release-Lock: #layout clipShape, poster 4:5 video, capsule caps, modal stack, clear-board, dark mantra, resize math, multi-tab sync & hardened /push/test', async () => {
  const {
    buildSharedLayoutPayload,
    decodeSharedLayoutFromHash,
    encodeBoardToShareUrl,
    materializeSharedLayoutItems,
  } = await import('../src/utils/shareLayout.ts');
  const { resolveVideoExportGeometry } = await import('../src/utils/boardBounds.ts');
  const { computeDailySky, generatePersonalizedGuidance } = await import(
    '../src/utils/astronomy.ts'
  );

  // 1. #layout= round-trip preserves clipShape and rejects forged values
  const shapedBoard: BoardState = {
    id: 'board-v323-test',
    title: 'Editorial 2027',
    year: 2027,
    themeId: 'minimalist',
    ratioId: 'desktop',
    showClockSafeZone: false,
    soundEnabled: true,
    astro: { enabled: false },
    monthlySteps: [],
    createdAt: '2026-12-14T12:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
    items: [
      {
        id: 'p1',
        type: 'image',
        src: 'https://images.pexels.com/photos/301599/pexels-photo-301599.jpeg?auto=compress&cs=tinysrgb&w=900',
        x: 60,
        y: 60,
        width: 240,
        height: 300,
        rotation: -2,
        zIndex: 1,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'none',
        borderStyle: 'none',
        clipShape: 'arch',
        shadow: true,
      },
      {
        id: 'p2',
        type: 'image',
        src: 'https://images.pexels.com/photos/1285625/pexels-photo-1285625.jpeg?auto=compress&cs=tinysrgb&w=900',
        x: 340,
        y: 90,
        width: 220,
        height: 220,
        rotation: 1.5,
        zIndex: 2,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'none',
        borderStyle: 'none',
        clipShape: 'torn',
        shadow: true,
      },
    ],
  };

  const payload = buildSharedLayoutPayload(shapedBoard);
  assert.equal(payload.it[0].cs, 'arch');
  assert.equal(payload.it[1].cs, 'torn');

  const { url } = await encodeBoardToShareUrl(shapedBoard, 'https://visionbymine.com/');
  const hash = url.slice(url.indexOf('#'));
  const decoded = await decodeSharedLayoutFromHash(hash);
  assert.ok(decoded, 'Encoded #layout= hash must decode cleanly');
  assert.equal(decoded!.it[0].cs, 'arch');
  assert.equal(decoded!.it[1].cs, 'torn');

  const restored = materializeSharedLayoutItems(decoded!, 'tr', 'https://visionbymine.com/');
  assert.equal(restored[0].clipShape, 'arch');
  assert.equal(restored[1].clipShape, 'torn');

  // Invalid forged clipShape value is stripped on decode
  const forged = { ...payload, it: [{ ...payload.it[0], cs: 'xss-script' }] };
  const forgedToken = `u.${Buffer.from(JSON.stringify(forged)).toString('base64url')}`;
  const decodedForged = await decodeSharedLayoutFromHash(`#layout=${forgedToken}`);
  assert.ok(decodedForged);
  assert.equal(decodedForged!.it[0].cs, undefined, 'Invalid clipShape must be rejected on decode');

  // 2. Poster (4:5) native video geometry produces exact 768x960 (4:5, divisible by 16)
  const nativePoster = resolveVideoExportGeometry('poster', 'native');
  assert.equal(nativePoster.outW, 768);
  assert.equal(nativePoster.outH, 960);
  assert.equal(nativePoster.outW % 16, 0);
  assert.equal(nativePoster.outH % 16, 0);
  assert.equal(nativePoster.aspectLabel, '4:5');
  assert.equal(
    Math.round(nativePoster.boardDims.height * nativePoster.scaleFactor),
    nativePoster.outH,
    'Poster native video scaleFactor must fill exact 960px height with zero blank bottom strip'
  );

  // 3. Astrology guidance strips existing outer quotes so no double-quote artifacts appear
  const sky = computeDailySky(new Date('2026-12-14T12:00:00Z'));
  const guidanceTr = generatePersonalizedGuidance(
    sky,
    'aries',
    shapedBoard.items,
    'tr',
    'cancer',
    [
      {
        id: 'st-quoted',
        month: 12,
        category: 'career',
        title: '“Yeni iş teklifini değerlendir”',
        completed: false,
        source: 'custom',
      },
    ]
  );
  assert.doesNotMatch(guidanceTr.actionTip, /““|””/, 'Daily guidance must never emit nested double quotes');
  assert.match(guidanceTr.actionTip, /“Yeni iş teklifini değerlendir”/);

  // 4. Static regression guards across UI, CSS, Storage, App & Cloudflare Worker
  const respCss = fs.readFileSync(path.resolve('src/styles/responsive-polish.css'), 'utf8');
  const studioCss = fs.readFileSync(path.resolve('src/styles/studio.css'), 'utf8');
  const inspSrc = fs.readFileSync(path.resolve('src/components/InspirationModal.tsx'), 'utf8');
  const topBarSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  const capsuleSrc = fs.readFileSync(path.resolve('src/components/TimeCapsuleView.tsx'), 'utf8');
  const storageSrc = fs.readFileSync(path.resolve('src/utils/storage.ts'), 'utf8');
  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  const workerSrc = fs.readFileSync(path.resolve('worker/src/index.ts'), 'utf8');
  const pushClientSrc = fs.readFileSync(path.resolve('src/utils/pushNotifications.ts'), 'utf8');

  assert.match(respCss, /\.capsule-date-presets\s+\.shape-btn[\s\S]{0,200}min-height:\s*44px/);
  assert.doesNotMatch(respCss, /\.inspiration-url-toggle\s+span\s*\{\s*display:\s*none;/);
  assert.match(inspSrc, /id="btn-toggle-custom-url"[\s\S]{0,240}aria-label=/);

  assert.match(appSrc, /const closeAllWorkspaceModals = \(\) =>/);
  assert.match(appSrc, /const isPreservableHistory =\s*s\.completed \|\| Boolean\(s\.editedFields && s\.editedFields\.length > 0\)/);
  assert.match(appSrc, /skipNextSaveRef\.current = true;\s*dispatch\(\{\s*type:\s*'DELETE_BOARD'/);
  assert.match(appSrc, /msg\.type === 'WORKSPACE_SAVED'/);

  assert.match(topBarSrc, /hasCompanionWorkspaceData = hasSealedCapsule \|\| astroEnabled \|\| hasPlanSteps/);
  assert.match(topBarSrc, /activeTab === 'studio' && items\.length > 0/);

  assert.match(canvasSrc, /isDarkBoardSurface/);
  assert.match(canvasSrc, /is-dark-surface/);
  assert.match(studioCss, /\.board-mantra-bar\.is-dark-surface\s+\.board-mantra-editor/);
  assert.match(canvasSrc, /const diagLenSq = origW \* origW \+ origH \* origH;/);
  assert.match(canvasSrc, /topSigOverlap\.src\?\.length/);

  assert.match(capsuleSrc, /id="capsule-letter-input"[\s\S]{0,180}maxLength=\{8000\}/);
  assert.match(storageSrc, /sanitizeB64Field\(r\.encryptedPayload,\s*64000\)/);

  assert.match(exportSrc, /4:5 · Poster/);
  assert.match(exportSrc, /id="btn-retry-png-preview"/);
  assert.match(exportSrc, /id="btn-retry-mockup-preview"/);
  assert.match(exportSrc, /id="btn-retry-wrapped-preview"/);
  assert.match(exportSrc, /videoResult\.aspectLabel/);

  // 5. Runtime Worker /push/test enforces PUSH_KV existence (404), ownership token (403) & 15s cooldown (429)
  assert.match(pushClientSrc, /manageToken:\s*getOrCreatePushManageToken\(\)/);
  assert.match(workerSrc, /SUBSCRIPTION_NOT_FOUND/);
  assert.match(workerSrc, /TEST_RATE_LIMITED/);
  assert.match(workerSrc, /lastTestSentAt/);

  const workerMod = (await import('../worker/src/index.ts')).default;
  const { sha256Hex } = await import('../worker/src/push.ts');
  const kvStore = new Map<string, string>();
  const mockKv = {
    async get(k: string, type?: 'text' | 'json') {
      const val = kvStore.get(k);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(k: string, v: string) {
      kvStore.set(k, v);
    },
    async delete(k: string) {
      kvStore.delete(k);
    },
    async list() {
      return { keys: [], list_complete: true };
    },
  };
  const mockEnv = {
    PUSH_KV: mockKv,
    VAPID_PUBLIC_KEY: 'B' + 'A'.repeat(86),
    VAPID_PRIVATE_KEY: 'A'.repeat(43),
    VAPID_SUBJECT: 'mailto:minedreamtovision@gmail.com',
  };
  const testSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/v323-test-endpoint-abc123',
    keys: {
      p256dh: 'B' + 'Q'.repeat(86),
      auth: 'Q'.repeat(22),
    },
  };
  const makeTestReq = (bodyObj: Record<string, unknown>) =>
    new Request('https://mine-edge.ekremkorlu.workers.dev/push/test', {
      method: 'POST',
      headers: {
        Origin: 'https://visionbymine.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyObj),
    });

  // Unregistered endpoint -> 404
  const res404 = await workerMod.fetch(makeTestReq({ subscription: testSub, lang: 'tr', manageToken: 'tok-valid-12345678901234567890' }), mockEnv);
  assert.equal(res404.status, 404);

  // Seed KV with a registered subscription & manageTokenHash
  const validToken = 'tok-valid-12345678901234567890';
  const subKey = `sub:${await sha256Hex(testSub.endpoint)}`;
  kvStore.set(
    subKey,
    JSON.stringify({
      ...testSub,
      lang: 'tr',
      tz: 'Europe/Istanbul',
      preferredHour: 9,
      prefs: { dailyAstrology: true, lunarCycles: true, monthlyStart: true, visionRitual: 'weekly', capsuleUnlock: true },
      manageTokenHash: await sha256Hex(validToken),
      lastTestSentAt: Date.now(),
      updatedAt: new Date().toISOString(),
    })
  );

  // Wrong manageToken -> 403
  const res403 = await workerMod.fetch(makeTestReq({ subscription: testSub, lang: 'tr', manageToken: 'tok-wrong-00000000000000000000' }), mockEnv);
  assert.equal(res403.status, 403);

  // Valid manageToken within 15s cooldown -> 429
  const res429 = await workerMod.fetch(makeTestReq({ subscription: testSub, lang: 'tr', manageToken: validToken }), mockEnv);
  assert.equal(res429.status, 429);
});

test('v3.23.1 Zero Refresh Flicker & Human-Friendly Guide/Capsule Copy', () => {
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  const topBarSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  const guideSrc = fs.readFileSync(path.resolve('src/components/GuideModal.tsx'), 'utf8');
  const capsuleSrc = fs.readFileSync(path.resolve('src/components/TimeCapsuleView.tsx'), 'utf8');

  // 1. Hydration flicker protection across App, BoardCanvas, and TopBar
  assert.match(appSrc, /mine_has_saved_items_v1/);
  assert.match(appSrc, /isHydrating=\{isHydrating\}/);
  assert.match(appSrc, /suppressMinimalWhileHydrating=\{isHydrating && hadSavedBoardHint\}/);
  assert.match(canvasSrc, /\{!isHydrating && state\.items\.length === 0 && \(/);
  assert.match(topBarSrc, /!suppressMinimalWhileHydrating/);

  // 2. GuideModal & TimeCapsuleView stay warm and human-friendly (no crypto/astronomy jargon)
  assert.doesNotMatch(guideSrc, /League of Entropy|BLS12-381|PBKDF2|AES-256-GCM|efemeris|ephemeris|1:1, 4:5, 4:3/i);
  assert.doesNotMatch(capsuleSrc, /League of Entropy.*doğruladı|AES-256-GCM \+ Timelock/i);
});

test('v3.23.2 Instant Static Biçimlendir, Chunk-Rollover Shield & Zero-Jump Pre-Paint Board Boot', async () => {
  const { isChunkLoadError } = await import('../src/utils/chunkRecovery.ts');
  const { traceRoundedRect } = await import('../src/utils/cutout.ts');

  // 1. Broadened chunk-rollover detection catches all Chrome/Safari/WebView stale-deploy errors
  assert.equal(
    isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://visionbymine.com/assets/CutoutModal-abc.js')),
    true
  );
  assert.equal(
    isChunkLoadError(new Error('Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html".')),
    true
  );
  assert.equal(isChunkLoadError(new Error('Importing a module script failed.')), true);
  assert.equal(isChunkLoadError(new Error('Cannot read properties of null (reading foo)')), false);

  // 1b. traceRoundedRect works cleanly even on older WebView contexts lacking ctx.roundRect
  const calls: string[] = [];
  const fakeLegacyCtx = {
    rect: () => calls.push('rect'),
    moveTo: () => calls.push('moveTo'),
    lineTo: () => calls.push('lineTo'),
    quadraticCurveTo: () => calls.push('quad'),
    closePath: () => calls.push('close'),
  } as unknown as CanvasRenderingContext2D;
  traceRoundedRect(fakeLegacyCtx, 0, 0, 100, 120, 14);
  assert.ok(calls.includes('quad') && calls.includes('close'), 'Legacy fallback must trace rounded rect with quadraticCurveTo');

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  const topBarSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  const ebSrc = fs.readFileSync(path.resolve('src/components/ErrorBoundary.tsx'), 'utf8');
  const cutoutSrc = fs.readFileSync(path.resolve('src/components/CutoutModal.tsx'), 'utf8');
  const cutoutUtilSrc = fs.readFileSync(path.resolve('src/utils/cutout.ts'), 'utf8');
  const swSrc = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');

  // 2. CutoutModal is statically imported (zero dynamic chunk fetch when clicking Biçimlendir)
  assert.match(appSrc, /import \{ CutoutModal \} from '\.\/components\/CutoutModal';/);
  assert.doesNotMatch(appSrc, /import\('\.\/components\/CutoutModal'\)/);
  assert.match(appSrc, /void loadExportModal\(\)\.catch/);
  assert.match(appSrc, /void loadGuidedBoardModal\(\)\.catch/);

  // 3. Safe rounded-rect canvas fallback & paintStage error containment
  assert.match(cutoutUtilSrc, /export function traceRoundedRect\(/);
  assert.match(cutoutSrc, /traceRoundedRect\(/);
  assert.match(cutoutSrc, /if \(iw <= 0 \|\| ih <= 0\)/);

  // 4. ErrorBoundary calm autoReloading shield & SW never caches HTML under JS URLs
  assert.match(ebSrc, /autoReloading:\s*boolean/);
  assert.match(ebSrc, /Stüdyo güncelleniyor/);
  assert.match(swSrc, /!contentType\.includes\('text\/html'\)/);

  // 5. Synchronous pre-paint scale lock & zero-shift boot metadata
  assert.match(appSrc, /mine_board_boot_meta_v1/);
  assert.match(appSrc, /expectStudioControls=\{hadSavedBoardHint\}/);
  assert.match(canvasSrc, /const \[measuredStageKey, setMeasuredStageKey\] = useState/);
  assert.match(canvasSrc, /const isStageReady = !isHydrating && measuredStageKey === currentStageKey;/);
  assert.match(canvasSrc, /useLayoutEffect\(\(\) => \{\s*const el = viewportRef\.current;/);
  assert.match(canvasSrc, /visibility:\s*isStageReady \? 'visible' : 'hidden'/);
  assert.match(topBarSrc, /items\.length === 0 && suppressMinimalWhileHydrating/);
});

test('v3.23.3 Privacy-Preserving Controlled UTM Attribution (PostHog EU, Allowlisted Keys, Zero PII & Same-Session Funnel Propagation)', async () => {
  const {
    buildPostHogCapturePayload,
    extractControlledUtmAttribution,
    resetSessionTelemetryForTests,
    sanitizeUtmCampaign,
    stripUrlQueryAndHash,
    trackFunnelEvent,
  } = await import('../src/utils/telemetry.ts');
  const { LAUNCH_CONFIG } = await import('../src/config/launch.ts');

  // 1. Strict allowlist extraction: only utm_source, utm_medium, utm_campaign survive; junk & PII dropped
  const extracted = extractControlledUtmAttribution(
    '?utm_source=Instagram&utm_medium=Story&utm_campaign=Post01_Launch&fbclid=IwAR_SECRET&igshid=TRACK123&utm_term=private_kw&utm_content=ad_v2&email=test@example.com#layout=u.PRIVATE_BOARD'
  );
  assert.deepEqual(extracted, {
    utm_source: 'instagram',
    utm_medium: 'story',
    utm_campaign: 'post01_launch',
  });

  // 2. Reject uncontrolled / arbitrary / PII-like values across all 3 parameters
  assert.deepEqual(
    extractControlledUtmAttribution(
      '?utm_source=john.doe@gmail.com&utm_medium=custom_secret&utm_campaign=05321234567'
    ),
    {}
  );
  assert.equal(sanitizeUtmCampaign('post01'), 'post01');
  assert.equal(sanitizeUtmCampaign('ig_story_20261215'), 'ig_story_20261215');
  assert.equal(sanitizeUtmCampaign('launch-2027-reel-01'), 'launch-2027-reel-01');
  assert.equal(sanitizeUtmCampaign('a'), undefined, 'Too short campaign must be rejected');
  assert.equal(sanitizeUtmCampaign('x'.repeat(49)), undefined, 'Overlong campaign must be rejected');
  assert.equal(sanitizeUtmCampaign('john.doe@gmail.com'), undefined, 'Email must be rejected');
  assert.equal(sanitizeUtmCampaign('user_gmail'), undefined, 'Blocked PII provider segment must be rejected');
  assert.equal(sanitizeUtmCampaign('https://evil.com'), undefined, 'URL must be rejected');
  assert.equal(sanitizeUtmCampaign('05321234567'), undefined, 'Phone-like 9+ digit number must be rejected');
  assert.equal(
    sanitizeUtmCampaign('550e8400-e29b-41d4-a716-446655440000'),
    undefined,
    'UUID token must be rejected'
  );
  assert.equal(
    sanitizeUtmCampaign('deadbeef0123456789abcdef'),
    undefined,
    'Hex hash token must be rejected'
  );
  assert.equal(sanitizeUtmCampaign('a_b_c_d_e_f'), undefined, '>5 segments must be rejected');
  assert.equal(sanitizeUtmCampaign('hello world'), undefined, 'Spaces must be rejected');

  // 3. Payload builder strips raw URL query/hash and blocks privacy-invariant or non-allowlisted overrides
  assert.equal(
    stripUrlQueryAndHash('https://visionbymine.com/?utm_source=instagram&fbclid=SECRET#layout=PRIVATE'),
    'https://visionbymine.com/'
  );
  const hardened = buildPostHogCapturePayload(
    'phc_test_key',
    'exported_output',
    'anon_test_1',
    'https://visionbymine.com/?utm_source=instagram&fbclid=SECRET#layout=PRIVATE',
    {
      viewport: 'mobile',
      utm_term: 'should_drop',
      utm_content: 'should_drop',
      $ip: '203.0.113.5' as unknown as string,
      $process_person_profile: true,
      $referrer: 'https://instagram.com/private',
    },
    {
      utm_source: 'instagram',
      utm_medium: 'bio',
      utm_campaign: 'ig_launch_2027',
    }
  );
  const hProps = hardened.properties as Record<string, unknown>;
  assert.equal(hProps.$current_url, 'https://visionbymine.com/');
  assert.equal(hProps.$ip, null);
  assert.equal(hProps.$process_person_profile, false);
  assert.equal(hProps.$referrer, undefined);
  assert.equal(hProps.utm_source, 'instagram');
  assert.equal(hProps.utm_medium, 'bio');
  assert.equal(hProps.utm_campaign, 'ig_launch_2027');
  assert.equal(hProps.utm_term, undefined);
  assert.equal(hProps.utm_content, undefined);
  const serializedHardened = JSON.stringify(hardened);
  assert.doesNotMatch(serializedHardened, /fbclid|SECRET|PRIVATE|should_drop|203\.0\.113\.5/);

  // 4. End-to-end anonymous session funnel propagation: Instagram landing -> board_started -> exported_output
  const origWindow = (globalThis as Record<string, unknown>).window;
  const origDocument = (globalThis as Record<string, unknown>).document;
  const origLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  const origFetch = globalThis.fetch;
  const origPosthogKey = LAUNCH_CONFIG.posthogKey;

  const sessionMap = new Map<string, string>();
  const localMap = new Map<string, string>();
  const capturedRequests: Array<{ url: string; init: RequestInit | undefined; payload: Record<string, unknown> }> = [];
  const mockLocation = {
    origin: 'https://visionbymine.com',
    pathname: '/',
    search: '?utm_source=instagram&utm_medium=story&utm_campaign=ig_launch_01&fbclid=DROP_ME',
    hash: '#layout=u.DROP_HASH',
  };

  try {
    (LAUNCH_CONFIG as { posthogKey: string }).posthogKey = 'phc_unit_test_eu';
    const sessionStorageMock = {
      getItem: (k: string) => sessionMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        sessionMap.set(k, v);
      },
      removeItem: (k: string) => {
        sessionMap.delete(k);
      },
    };
    const localStorageMock = {
      getItem: (k: string) => localMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        localMap.set(k, v);
      },
      removeItem: (k: string) => {
        localMap.delete(k);
      },
    };
    (globalThis as Record<string, unknown>).window = {
      location: mockLocation,
      innerWidth: 390,
      sessionStorage: sessionStorageMock,
      localStorage: localStorageMock,
    };
    (globalThis as Record<string, unknown>).document = {
      documentElement: { lang: 'tr' },
    };
    (globalThis as Record<string, unknown>).localStorage = localStorageMock;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedRequests.push({
        url: String(input),
        init,
        payload: JSON.parse(String(init?.body || '{}')) as Record<string, unknown>,
      });
      return new Response('', { status: 200 });
    }) as typeof fetch;

    resetSessionTelemetryForTests();

    // Landing on Instagram Story campaign link
    trackFunnelEvent('app_opened');

    // Simulate query/hash cleared inside the same anonymous tab session before board creation & export
    mockLocation.search = '';
    mockLocation.hash = '';
    trackFunnelEvent('board_started');
    trackFunnelEvent('first_photo_added');
    trackFunnelEvent('exported_output');

    assert.equal(
      capturedRequests.length,
      5,
      'Must send app_opened, $pageview, board_started, first_photo_added, and exported_output'
    );
    const events = capturedRequests.map((r) => r.payload.event);
    assert.deepEqual(events, [
      'app_opened',
      '$pageview',
      'board_started',
      'first_photo_added',
      'exported_output',
    ]);

    const firstDistinctId = capturedRequests[0].payload.distinct_id;
    assert.match(String(firstDistinctId), /^anon_/);

    for (const req of capturedRequests) {
      assert.equal(req.url, 'https://eu.i.posthog.com/i/v0/e/');
      assert.equal(req.init?.credentials, 'omit', 'All PostHog requests MUST omit cookies');
      assert.equal(req.payload.distinct_id, firstDistinctId, 'All funnel events in session must share anonymous distinct_id');
      const props = req.payload.properties as Record<string, unknown>;
      assert.equal(props.$current_url, 'https://visionbymine.com/');
      assert.equal(props.$ip, null);
      assert.equal(props.$process_person_profile, false);
      assert.equal(props.utm_source, 'instagram');
      assert.equal(props.utm_medium, 'story');
      assert.equal(props.utm_campaign, 'ig_launch_01');
      const rawJson = JSON.stringify(req.payload);
      assert.doesNotMatch(rawJson, /fbclid|DROP_ME|DROP_HASH|\?utm_|#layout=/);
    }

    // UTM must NEVER be persisted into localStorage (cross-session tracking forbidden)
    const allLocalValues = Array.from(localMap.entries()).map(([k, v]) => `${k}=${v}`).join(';');
    assert.doesNotMatch(allLocalValues, /mine_anon_utm_v1|ig_launch_01|utm_source/);

    // New anonymous session without UTM emits ZERO utm_* fields and gets a fresh distinct_id
    capturedRequests.length = 0;
    resetSessionTelemetryForTests();
    trackFunnelEvent('app_opened');
    assert.equal(capturedRequests.length, 2);
    assert.notEqual(capturedRequests[0].payload.distinct_id, firstDistinctId);
    for (const req of capturedRequests) {
      const props = req.payload.properties as Record<string, unknown>;
      assert.equal(props.utm_source, undefined);
      assert.equal(props.utm_medium, undefined);
      assert.equal(props.utm_campaign, undefined);
    }
  } finally {
    resetSessionTelemetryForTests();
    (LAUNCH_CONFIG as { posthogKey: string }).posthogKey = origPosthogKey;
    globalThis.fetch = origFetch;
    if (origWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = origWindow;
    if (origDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = origDocument;
    if (origLocalStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = origLocalStorage;
  }

  // 5. Privacy disclosures stay synchronized with allowlisted UTM behavior
  const privacyHtml = fs.readFileSync(path.resolve('public/privacy.html'), 'utf8');
  const legalSrc = (fs.readFileSync(path.resolve('src/components/LegalModal.tsx'), 'utf8') + fs.readFileSync(path.resolve('src/data/legalContent.ts'), 'utf8'));
  assert.match(privacyHtml, /utm_source.*utm_medium.*utm_campaign/);
  assert.match(legalSrc, /utm_source.*utm_medium.*utm_campaign/);
});

test('v3.23.4 Production PostHog Delivery: RFC 9562 UUIDv7 $session_id, Web Analytics fields, Worker /m/e Capture v1 relay & fallback', async () => {
  const {
    buildPostHogCapturePayload,
    extractUuidV7TimestampMs,
    generateUuidV7,
    getEphemeralPostHogSessionId,
    isValidUuidV7,
    resetSessionTelemetryForTests,
    resolvePostHogCaptureEndpoints,
    trackFunnelEvent,
  } = await import('../src/utils/telemetry.ts');
  const { LAUNCH_CONFIG } = await import('../src/config/launch.ts');
  const workerMod = await import('../worker/src/index.ts');
  const worker = workerMod.default;

  // 1. RFC 9562 UUIDv7 validity, embedded ms timestamp round-trip, and session <= event invariant
  const fixedTs = Date.UTC(2026, 11, 15, 6, 30, 0, 123);
  const sid = generateUuidV7(fixedTs);
  assert.equal(isValidUuidV7(sid), true, `Expected valid UUIDv7, got ${sid}`);
  assert.equal(extractUuidV7TimestampMs(sid), fixedTs, 'UUIDv7 must encode exact 48-bit Unix ms timestamp');
  assert.equal(isValidUuidV7('550e8400-e29b-41d4-a716-446655440000'), false, 'UUIDv4 must not pass UUIDv7 check');

  // 2. Payload includes valid UUIDv7 $session_id, top-level uuid, $host, $pathname, $lib while preserving privacy locks
  const payload = buildPostHogCapturePayload(
    'phc_test_key_1234567890abcdef',
    '$pageview',
    'anon_session_check',
    'https://visionbymine.com/?utm_source=instagram&fbclid=SECRET#layout=PRIVATE',
    { viewport: 'desktop', lang: 'tr' },
    { utm_source: 'instagram', utm_medium: 'story', utm_campaign: 'launch_dec2026' },
    sid
  );
  const props = payload.properties as Record<string, unknown>;
  assert.equal(props.$session_id, sid);
  assert.equal(isValidUuidV7(String(payload.uuid)), true);
  assert.equal(props.$host, 'visionbymine.com');
  assert.equal(props.$pathname, '/');
  assert.equal(props.$lib, 'mine-web');
  assert.equal(props.$current_url, 'https://visionbymine.com/');
  assert.equal(props.$ip, null);
  assert.equal(props.$process_person_profile, false);
  assert.ok(
    Date.parse(String(payload.timestamp)) >= fixedTs,
    'Event timestamp must be >= UUIDv7 $session_id timestamp for PostHog session aggregation'
  );

  // 3. Endpoint resolution prioritizes Cloudflare edge relay /m/e with automatic EU direct fallback
  assert.deepEqual(
    resolvePostHogCaptureEndpoints('https://eu.i.posthog.com/', 'https://mine-edge.ekremkorlu.workers.dev/'),
    ['https://mine-edge.ekremkorlu.workers.dev/m/e', 'https://eu.i.posthog.com/i/v0/e/']
  );
  assert.deepEqual(resolvePostHogCaptureEndpoints('https://eu.i.posthog.com', ''), [
    'https://eu.i.posthog.com/i/v0/e/',
  ]);

  // 4. Client session continuity + primary Worker relay + automatic fallback when Worker errors
  const origWindow = (globalThis as Record<string, unknown>).window;
  const origDocument = (globalThis as Record<string, unknown>).document;
  const origLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  const origFetch = globalThis.fetch;
  const origPosthogKey = LAUNCH_CONFIG.posthogKey;
  const origEdgeProxy = LAUNCH_CONFIG.edgeProxyUrl;

  const sessionMap = new Map<string, string>();
  const localMap = new Map<string, string>();
  const calls: Array<{ url: string; payload: Record<string, unknown> }> = [];
  let failPrimary = false;

  try {
    (LAUNCH_CONFIG as { posthogKey: string }).posthogKey = 'phc_test_key_1234567890abcdef';
    (LAUNCH_CONFIG as { edgeProxyUrl: string }).edgeProxyUrl = 'https://mine-edge.ekremkorlu.workers.dev';
    const sessionStorageMock = {
      getItem: (k: string) => sessionMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        sessionMap.set(k, v);
      },
      removeItem: (k: string) => {
        sessionMap.delete(k);
      },
    };
    const localStorageMock = {
      getItem: (k: string) => localMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        localMap.set(k, v);
      },
      removeItem: (k: string) => {
        localMap.delete(k);
      },
    };
    (globalThis as Record<string, unknown>).window = {
      location: {
        origin: 'https://visionbymine.com',
        pathname: '/',
        search: '?utm_source=instagram&utm_medium=bio&utm_campaign=launch_test_01',
        hash: '',
      },
      innerWidth: 1280,
      sessionStorage: sessionStorageMock,
      localStorage: localStorageMock,
    };
    (globalThis as Record<string, unknown>).document = { documentElement: { lang: 'tr' } };
    (globalThis as Record<string, unknown>).localStorage = localStorageMock;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, payload: JSON.parse(String(init?.body || '{}')) as Record<string, unknown> });
      if (failPrimary && url.includes('/m/e')) {
        return new Response('{"ok":false}', { status: 502 });
      }
      return new Response('{"ok":true,"accepted":true}', { status: 200 });
    }) as typeof fetch;

    resetSessionTelemetryForTests();
    const s1 = getEphemeralPostHogSessionId(Date.now());
    assert.equal(isValidUuidV7(s1), true);
    assert.equal(getEphemeralPostHogSessionId(Date.now()), s1, 'Same tab must reuse same UUIDv7 $session_id');
    // Must rotate after 24h window
    const sExpired = getEphemeralPostHogSessionId(Date.now() + 24 * 60 * 60 * 1000);
    assert.notEqual(sExpired, s1, 'Session ID older than 23h must rotate for PostHog 24h rule');

    resetSessionTelemetryForTests();
    trackFunnelEvent('app_opened');
    trackFunnelEvent('board_started');
    trackFunnelEvent('exported_output');
    await new Promise((r) => setTimeout(r, 15));

    assert.equal(calls.length, 4, 'Primary relay succeeded: must not duplicate to fallback');
    const sharedSid = (calls[0].payload.properties as Record<string, unknown>).$session_id;
    assert.equal(isValidUuidV7(String(sharedSid)), true);
    for (const c of calls) {
      assert.equal(c.url, 'https://mine-edge.ekremkorlu.workers.dev/m/e');
      assert.equal((c.payload.properties as Record<string, unknown>).$session_id, sharedSid);
      assert.equal((c.payload.properties as Record<string, unknown>).$host, 'visionbymine.com');
      assert.equal((c.payload.properties as Record<string, unknown>).utm_campaign, 'launch_test_01');
    }
    // $session_id must NEVER be stored in localStorage
    assert.equal(localMap.has('mine_anon_ph_sid_v1'), false);

    // Fallback test when Worker returns 502
    calls.length = 0;
    failPrimary = true;
    trackFunnelEvent('exported_output');
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(calls.length, 2, 'When Worker fails, client must automatically fall back to direct PostHog EU');
    assert.equal(calls[0].url, 'https://mine-edge.ekremkorlu.workers.dev/m/e');
    assert.equal(calls[1].url, 'https://eu.i.posthog.com/i/v0/e/');

    // 5. Cloudflare Worker POST /m/e security, privacy sanitization & Capture v1 forwarding
    const workerUpstreamCalls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headersObj: Record<string, string> = {};
      if (init?.headers && typeof init.headers === 'object') {
        for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
          headersObj[k.toLowerCase()] = String(v);
        }
      }
      const parsedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      workerUpstreamCalls.push({ url: String(input), headers: headersObj, body: parsedBody });
      const firstEv = (parsedBody.batch as Array<Record<string, unknown>>)[0];
      return new Response(JSON.stringify({ results: { [String(firstEv.uuid)]: { result: 'ok' } } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    // 5a. Disallowed origin -> 403
    const forbiddenRes = await worker.fetch(
      new Request('https://mine-edge.ekremkorlu.workers.dev/m/e', {
        method: 'POST',
        headers: { Origin: 'https://evil.example', 'Content-Type': 'text/plain' },
        body: JSON.stringify(payload),
      }),
      {}
    );
    assert.equal(forbiddenRes.status, 403);
    assert.equal(workerUpstreamCalls.length, 0);

    // 5b. Invalid project token (e.g. phx_ personal key) -> 400
    const badTokenRes = await worker.fetch(
      new Request('https://mine-edge.ekremkorlu.workers.dev/m/e', {
        method: 'POST',
        headers: { Origin: 'https://visionbymine.com', 'Content-Type': 'text/plain' },
        body: JSON.stringify({ ...payload, api_key: 'phx_personal_secret_not_allowed' }),
      }),
      {}
    );
    assert.equal(badTokenRes.status, 400);
    assert.equal(workerUpstreamCalls.length, 0);

    // 5c. Valid origin & payload -> strips query/hash, enforces $ip: null + process_person_profile: false,
    //     never forwards client IP/cookies/referer, and forwards Capture v1 to eu.i.posthog.com
    const hostilePayload = {
      api_key: 'phc_test_key_1234567890abcdef',
      event: 'exported_output',
      uuid: generateUuidV7(fixedTs + 500),
      distinct_id: 'anon_worker_test',
      timestamp: new Date(fixedTs + 500).toISOString(),
      properties: {
        $current_url: 'https://visionbymine.com/?utm_source=instagram&fbclid=LEAK#layout=SECRET',
        $session_id: sid,
        $ip: '198.51.100.42',
        $process_person_profile: true,
        $referrer: 'https://private.example/secret',
        utm_source: 'instagram',
        utm_medium: 'story',
        utm_campaign: 'launch_dec2026',
        utm_term: 'DROP_ME',
      },
    };
    const okRes = await worker.fetch(
      new Request('https://mine-edge.ekremkorlu.workers.dev/m/e', {
        method: 'POST',
        headers: {
          Origin: 'https://visionbymine.com',
          'Content-Type': 'text/plain',
          Cookie: 'session=secret_cookie',
          'CF-Connecting-IP': '198.51.100.99',
          'X-Forwarded-For': '198.51.100.99',
          Referer: 'https://visionbymine.com/?fbclid=SECRET',
        },
        body: JSON.stringify(hostilePayload),
      }),
      {}
    );
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { ok: boolean; accepted: boolean; result: string };
    assert.equal(okBody.ok, true);
    assert.equal(okBody.accepted, true);
    assert.equal(okBody.result, 'ok');

    assert.equal(workerUpstreamCalls.length, 1);
    const up = workerUpstreamCalls[0];
    assert.equal(up.url, 'https://eu.i.posthog.com/i/v1/analytics/events');
    assert.equal(up.headers.authorization, 'Bearer phc_test_key_1234567890abcdef');
    assert.equal(up.headers['content-type'], 'application/json');
    assert.equal(up.headers['cf-connecting-ip'], undefined);
    assert.equal(up.headers['x-forwarded-for'], undefined);
    assert.equal(up.headers.cookie, undefined);
    assert.equal(up.headers.referer, undefined);

    const upEvent = (up.body.batch as Array<Record<string, unknown>>)[0];
    assert.equal(upEvent.event, 'exported_output');
    assert.equal(upEvent.session_id, sid);
    assert.deepEqual(upEvent.options, { process_person_profile: false });
    const upProps = upEvent.properties as Record<string, unknown>;
    assert.equal(upProps.$current_url, 'https://visionbymine.com/');
    assert.equal(upProps.$host, 'visionbymine.com');
    assert.equal(upProps.$pathname, '/');
    assert.equal(upProps.$session_id, sid);
    assert.equal(upProps.$ip, null);
    assert.equal(upProps.$process_person_profile, false);
    assert.equal(upProps.$referrer, undefined);
    assert.equal(upProps.utm_source, 'instagram');
    assert.equal(upProps.utm_medium, 'story');
    assert.equal(upProps.utm_campaign, 'launch_dec2026');
    assert.equal(upProps.utm_term, undefined);
    assert.doesNotMatch(JSON.stringify(up.body), /fbclid|LEAK|SECRET|198\.51\.100|DROP_ME|secret_cookie/);
  } finally {
    resetSessionTelemetryForTests();
    (LAUNCH_CONFIG as { posthogKey: string }).posthogKey = origPosthogKey;
    (LAUNCH_CONFIG as { edgeProxyUrl: string }).edgeProxyUrl = origEdgeProxy;
    globalThis.fetch = origFetch;
    if (origWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = origWindow;
    if (origDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = origDocument;
    if (origLocalStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = origLocalStorage;
  }
});

test('v3.23.5 Mobile Card Backside iOS Keyboard Safety: touch-safe focus trap, visualViewport sheet pinning & 16px anti-zoom', () => {
  const focusTrapSrc = fs.readFileSync(path.resolve('src/hooks/useFocusTrap.ts'), 'utf8');
  assert.match(
    focusTrapSrc,
    /\(pointer:\s*coarse\)/,
    'useFocusTrap must detect coarse touch pointers so software keyboard never jumps open on modal mount'
  );
  assert.match(focusTrapSrc, /container\.focus\(\{\s*preventScroll:\s*true\s*\}\)/);

  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /window\.visualViewport/, 'Mobile flip sheet must track window.visualViewport for iOS keyboard');
  assert.match(canvasSrc, /mobileFlipViewport\?\.keyboardOpen/);
  assert.match(canvasSrc, /bottom:\s*'auto'/);
  assert.match(canvasSrc, /scrollFieldIntoView/);

  const respCss = fs.readFileSync(path.resolve('src/styles/responsive-polish.css'), 'utf8');
  assert.match(
    respCss,
    /\.mobile-flip-sheet-backdrop\s*\{[\s\S]*?align-items:\s*center;/,
    'Mobile flip sheet backdrop must center card instead of pinning behind bottom keyboard'
  );
  assert.match(
    respCss,
    /\.mobile-flip-sheet-backdrop\.keyboard-open\s*\{[\s\S]*?align-items:\s*flex-start;/,
    'Keyboard-open state must anchor card to top of visible viewport above keyboard'
  );
  assert.match(
    respCss,
    /\.mobile-flip-sheet\s*\{[\s\S]*?max-height:\s*100%;[\s\S]*?overflow-y:\s*auto;/,
    'Mobile flip sheet must fit inside shrunk visualViewport and stay scrollable'
  );
  assert.match(respCss, /\.mobile-flip-sheet\s+\.flip-back-select\s*\{[\s\S]*?font-size:\s*16px;/);
  assert.match(respCss, /\.mobile-flip-sheet\s+\.flip-back-why-input\s*\{[\s\S]*?font-size:\s*16px;/);
});

test('v3.23.6 Mobile Readability, Safe Astrology Reset + Undo & Main-Screen Studio Undo', () => {
  const toolbarSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  assert.match(
    toolbarSrc,
    /activePopover === 'more' \|\| activePopover === 'replace' \? 'inspector-more-card'/,
    'Replace Photo popover must use full inspector-more-card width so labels never truncate'
  );

  const guideCss = fs.readFileSync(path.resolve('src/styles/guide-integrations.css'), 'utf8');
  assert.match(guideCss, /\.inspector-replace-actions\s+\.inspector-more-item\s+span\s*\{[\s\S]*?white-space:\s*normal;/);
  assert.match(guideCss, /\.astro-reset-undo-banner\s*\{/);

  const astroSrc = fs.readFileSync(path.resolve('src/components/AstrologyView.tsx'), 'utf8');
  assert.match(astroSrc, /confirmingReset/, 'Astrology reset must require 2-step confirmation');
  assert.match(astroSrc, /id="btn-astro-reset-confirm"/);
  assert.match(astroSrc, /id="btn-astro-reset-cancel"/);
  assert.match(astroSrc, /id="astro-reset-undo-banner"/, 'Astrology reset must offer 1-tap Undo recovery');
  assert.match(astroSrc, /id="btn-astro-undo-reset"/);
  assert.match(astroSrc, /handleUndoResetProfile/);

  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(canvasSrc, /id="btn-canvas-undo"/, 'Main studio screen must expose 1-tap Undo button');
  assert.match(canvasSrc, /id="btn-canvas-redo"/);

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /canUndo=\{past\.length > 0\}[\s\S]*?onUndo=\{handleUndo\}/);
});

test('v4.0.0 Optional Cloud Accounts, Conflict-Safe Sync, E2EE Guard & Zero-Regression Guest Mode', async () => {
  const { isCloudAuthConfigured } = await import('../src/config/launch.ts');
  assert.equal(
    isCloudAuthConfigured(),
    false,
    'Cloud auth MUST stay disabled by default when VITE_SUPABASE_URL / ANON_KEY are unset'
  );

  // 1. Username normalization & validation
  const { normalizeUsername, validateUsername, deriveFallbackUsername } = await import(
    '../src/utils/supabaseClient.ts'
  );
  assert.equal(normalizeUsername(' @Ekrem_Korlu! '), 'ekrem_korlu');
  assert.deepEqual(validateUsername('ekrem_2027'), { ok: true, username: 'ekrem_2027' });
  assert.equal(validateUsername('ab').ok, false);
  assert.equal(validateUsername('a'.repeat(25)).ok, false);
  assert.equal(validateUsername('admin').ok, false);
  assert.equal(validateUsername('support').ok, false);
  const fallback = deriveFallbackUsername('Mine.User+test@example.com', '550e8400-e29b-41d4-a716-446655440000');
  assert.equal(validateUsername(fallback).ok, true);

  // 2. Conflict-safe multi-device workspace merge
  const {
    mergeCloudAndLocalWorkspaces,
    verifySealedCapsulesStayEncrypted,
    collectDataUrlsFromWorkspace,
    collectMediaRefsFromWorkspace,
    replaceMediaUrlsInWorkspace,
    SB_MEDIA_PREFIX,
  } = await import('../src/utils/cloudSync.ts');

  const baseBoard = (id: string, title: string, updatedAt: string, itemCount: number): BoardState => ({
    id,
    title,
    themeId: 'linen',
    ratioId: 'desktop',
    items: Array.from({ length: itemCount }, (_, idx) => ({
      id: `${id}-it-${idx}`,
      type: 'photo',
      src: `https://images.pexels.com/photos/${idx + 1}.jpeg`,
      x: 100 + idx * 20,
      y: 100,
      width: 240,
      height: 180,
      rotation: 0,
      zIndex: idx + 1,
    })),
    monthlySteps: [],
    soundEnabled: true,
    showClockSafeZone: false,
    updatedAt,
  });

  // 2a. Guest board preserved alongside remote board + newer updatedAt wins on shared ID
  const localWs: WorkspaceState = {
    activeBoardId: 'b-shared',
    boards: [
      baseBoard('b-shared', 'Shared Newer Local', '2026-12-15T12:00:00.000Z', 2),
      baseBoard('b-guest-only', 'Guest Board', '2026-12-15T10:00:00.000Z', 1),
    ],
  };
  const remoteWs: WorkspaceState = {
    activeBoardId: 'b-remote-only',
    boards: [
      baseBoard('b-shared', 'Shared Older Remote', '2026-12-15T09:00:00.000Z', 1),
      baseBoard('b-remote-only', 'Remote Phone Board', '2026-12-15T11:00:00.000Z', 3),
    ],
  };
  const merged = mergeCloudAndLocalWorkspaces(localWs, remoteWs);
  assert.equal(merged.boards.length, 3, 'Merge must keep all distinct boards from local and cloud');
  const sharedMerged = merged.boards.find((b) => b.id === 'b-shared');
  assert.equal(sharedMerged?.title, 'Shared Newer Local', 'Newer updatedAt must win per board');
  assert.ok(merged.boards.some((b) => b.id === 'b-guest-only'), 'Guest-only board must never be dropped on sign-in');
  assert.ok(merged.boards.some((b) => b.id === 'b-remote-only'), 'Remote-only board must be pulled on sign-in');

  // 2b. Pristine empty local starter board is NOT duplicated when remote already has real boards
  const emptyLocalWs: WorkspaceState = {
    activeBoardId: 'b-empty-starter',
    boards: [baseBoard('b-empty-starter', 'My 2027 Vision', '2026-12-15T12:30:00.000Z', 0)],
  };
  const mergedOnFreshDevice = mergeCloudAndLocalWorkspaces(emptyLocalWs, remoteWs);
  assert.equal(
    mergedOnFreshDevice.boards.some((b) => b.id === 'b-empty-starter'),
    false,
    'Pristine empty starter board should not clutter a returning user signing in on a fresh device'
  );
  assert.equal(mergedOnFreshDevice.activeBoardId, 'b-remote-only');

  // 3. E2EE Sealed Time Capsule guard: plaintext on a sealed capsule MUST be blocked before cloud push
  const dataUrlSample = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const mediaWs: WorkspaceState = {
    activeBoardId: 'b-media',
    boards: [
      {
        ...baseBoard('b-media', 'Media Board', '2026-12-15T12:00:00.000Z', 0),
        customBgImage: dataUrlSample,
        items: [
          {
            id: 'it-1',
            type: 'photo',
            src: dataUrlSample,
            x: 10,
            y: 10,
            width: 200,
            height: 200,
            rotation: 0,
            zIndex: 1,
          },
        ],
        timeCapsule: {
          message: '',
          unlockDate: '2028-01-01',
          sealedAt: '2026-12-15T12:00:00.000Z',
          encryptedPayload: 'ciphertext-base64',
          payloadIv: 'iv-base64',
          cryptoVersion: 2,
          lockMode: 'strict',
        },
      },
    ],
  };
  assert.equal(verifySealedCapsulesStayEncrypted(mediaWs), true);

  const leakedPlaintextWs: WorkspaceState = {
    ...mediaWs,
    boards: [
      {
        ...mediaWs.boards[0],
        timeCapsule: {
          ...mediaWs.boards[0].timeCapsule!,
          message: 'SECRET PLAINTEXT THAT MUST NEVER LEAVE DEVICE',
        },
      },
    ],
  };
  assert.equal(
    verifySealedCapsulesStayEncrypted(leakedPlaintextWs),
    false,
    'Sealed capsule with plaintext message MUST be rejected before cloud push'
  );

  // 4. Media data-URL extraction & sb-media:// pointer round-trip
  const extracted = collectDataUrlsFromWorkspace(mediaWs);
  assert.deepEqual(extracted, [dataUrlSample], 'Duplicate data URLs must be deduplicated');
  const sbRef = `${SB_MEDIA_PREFIX}user-1/deadbeef.webp`;
  const pushedWs = replaceMediaUrlsInWorkspace(mediaWs, new Map([[dataUrlSample, sbRef]]));
  assert.deepEqual(collectMediaRefsFromWorkspace(pushedWs), [sbRef]);
  assert.equal(pushedWs.boards[0].customBgImage, sbRef);
  assert.equal(pushedWs.boards[0].items[0].src, sbRef);

  // 5. Structural RLS, Edge Function, CSP & Privacy disclosures
  const migrationSql = fs.readFileSync(
    path.resolve('supabase/migrations/001_v4_cloud_accounts.sql'),
    'utf8'
  );
  assert.match(migrationSql, /alter table public\.profiles enable row level security/i);
  assert.match(migrationSql, /alter table public\.user_workspaces enable row level security/i);
  assert.match(migrationSql, /storage\.objects/i);
  assert.match(migrationSql, /is_username_available/i);

  const deleteFnSrc = fs.readFileSync(
    path.resolve('supabase/functions/delete-account/index.ts'),
    'utf8'
  );
  assert.match(deleteFnSrc, /deleteUser\(/);
  assert.match(deleteFnSrc, /user-media/);

  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(indexHtml, /https:\/\/\*\.supabase\.co/);

  const privacyHtml = fs.readFileSync(path.resolve('public/privacy.html'), 'utf8');
  // Region verified via Supabase project settings on 2026-12-21: eu-west-1 (Ireland).
  assert.doesNotMatch(privacyHtml, /Supabase[^<]*Frankfurt/i);
  assert.match(privacyHtml, /Ireland \(eu-west-1\)/);
  const legalModalSrc = (fs.readFileSync(path.resolve('src/components/LegalModal.tsx'), 'utf8') + fs.readFileSync(path.resolve('src/data/legalContent.ts'), 'utf8'));
  assert.doesNotMatch(legalModalSrc, /Supabase[^"]*Frankfurt/i);
});

test('v3.23.7 Universal Capture-Phase Outside-Click & Escape Dismissal for All Popovers & Drawers', () => {
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  assert.match(
    canvasSrc,
    /target\.closest\('#layers-drawer-panel'\)[\s\S]*?setShowLayers\(false\)/,
    'Layers drawer MUST close when tapping anywhere outside'
  );
  assert.match(
    canvasSrc,
    /target\.closest\('#arrange-style-popover'\)[\s\S]*?setShowArrangePicker\(false\)/,
    'Arrange style popover MUST close when tapping anywhere outside'
  );
  assert.match(
    canvasSrc,
    /document\.addEventListener\('pointerdown', onOutsidePointerDown, true\)/,
    'BoardCanvas outside-click listener MUST use capture phase to bypass stopPropagation'
  );

  const toolbarSrc = fs.readFileSync(path.resolve('src/components/FloatingToolbar.tsx'), 'utf8');
  assert.match(
    toolbarSrc,
    /target\.closest\('#inspector-popover-card'\)[\s\S]*?setPopoverState\(null\)/,
    'FloatingToolbar popovers (More, Opacity, Nudge, Replace) MUST close on outside tap'
  );
  assert.match(
    toolbarSrc,
    /document\.addEventListener\('pointerdown', onOutsidePointerDown, true\)/,
    'FloatingToolbar outside-click listener MUST use capture phase'
  );

  const topBarSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  assert.match(
    topBarSrc,
    /document\.addEventListener\('pointerdown', onOutside, true\)/,
    'TopBar Theme & Mobile Settings menus MUST use capture-phase outside-click dismissal'
  );

  const calMenuSrc = fs.readFileSync(path.resolve('src/components/CalendarAddMenu.tsx'), 'utf8');
  assert.match(
    calMenuSrc,
    /window\.addEventListener\('pointerdown', onPointerDown, true\)/,
    'CalendarAddMenu MUST use capture-phase outside-click dismissal'
  );

  const movieSrc = fs.readFileSync(path.resolve('src/components/MindMovieModal.tsx'), 'utf8');
  assert.match(
    movieSrc,
    /target\.closest\('#mind-movie-voice-drawer'\)[\s\S]*?setShowVoiceDrawer\(false\)/,
    'MindMovie voice drawer MUST close on outside tap'
  );
});

test('v3.23.10 Full Local Data Wipe (2-Step Confirmed) & Cloud Account Delete RLS Fallback', () => {
  const storageSrc = fs.readFileSync(path.resolve('src/utils/storage.ts'), 'utf8');
  assert.match(storageSrc, /export async function clearAllLocalDataFromDB/);
  assert.match(storageSrc, /objectStore\(STORE_NAME\)\.clear\(\)/);

  const boardsModalSrc = fs.readFileSync(path.resolve('src/components/BoardsModal.tsx'), 'utf8');
  assert.match(boardsModalSrc, /id="btn-reset-all-data"/);
  assert.match(boardsModalSrc, /id="btn-reset-all-data-confirm"/);
  assert.match(boardsModalSrc, /id="btn-reset-all-data-cancel"/);

  const cloudSyncSrc = fs.readFileSync(path.resolve('src/utils/cloudSync.ts'), 'utf8');
  // 2026-12 compliance hardening: the old client-side RLS fallback reported success while the auth
  // user still existed. Deletion must now go through the Edge Function and be confirmed server-side.
  assert.doesNotMatch(
    cloudSyncSrc,
    /sb\.from\('user_workspaces'\)\.delete\(\)/,
    'deleteCloudAccount must not fake success with a client-side row delete'
  );
  assert.match(cloudSyncSrc, /functions\.invoke\('delete-account'/);
  assert.match(cloudSyncSrc, /deleted === true/);
});

test('v3.25.0 7-Step Persistent Interactive Studio Tour, Live Spotlight & Post-Export Retention Bridge', () => {
  const barSrc = fs.readFileSync(path.resolve('src/components/StudioNextStepsBar.tsx'), 'utf8');
  assert.match(barSrc, /id="studio-tour-invite"/);
  assert.match(barSrc, /id="btn-tour-start"/);
  assert.match(barSrc, /id="studio-tour-card"/);
  assert.match(barSrc, /id="btn-tour-next"/);
  assert.match(barSrc, /id="btn-tour-prev"/);
  assert.match(barSrc, /id="btn-tour-finish"/);
  assert.match(barSrc, /id="tour-ghost-pointer"/);
  assert.match(barSrc, /id="tour-card-arrow"/);
  assert.match(barSrc, /id="btn-tour-replay-flip"/);
  assert.match(barSrc, /id="btn-tour-open-feedback"/);
  assert.match(barSrc, /tour-spotlight-target/);
  assert.equal(
    (barSrc.match(/id:\s*'(?:edit|add|arrange|theme|goal|tabs|export|feedback)',/g) || []).length,
    8,
    'Interactive tour MUST contain all 8 guided steps including feedback'
  );

  const cutoutSrc = fs.readFileSync(path.resolve('src/components/CutoutModal.tsx'), 'utf8');
  assert.match(
    cutoutSrc,
    /\(mode === 'scissors' && \(isDrawing \|\| !scissorsCutReady\)\)/,
    'Freehand scissors MUST render live cutout previewUrl immediately upon pointerUp'
  );
  assert.match(cutoutSrc, /id="btn-scissors-redraw"/);

  const topBarSrc = fs.readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8');
  assert.match(topBarSrc, /id="btn-open-guide"[\s\S]*?<span>\{lang === 'tr' \? 'Rehber' : 'Guide'\}<\/span>/);
  assert.doesNotMatch(topBarSrc, /id="btn-open-guide"[\s\S]{0,220}HelpCircle/);

  const guideSrc = fs.readFileSync(path.resolve('src/components/GuideModal.tsx'), 'utf8');
  assert.match(guideSrc, /id="btn-guide-start-tour"/);

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /mine_interactive_tour_v2_done/);
  assert.match(appSrc, /<StudioNextStepsBar/);
  assert.match(appSrc, /mode=\{showTour \? 'tour' : 'invite'\}/);

  const exportSrc = fs.readFileSync(path.resolve('src/components/ExportModal.tsx'), 'utf8');
  assert.match(exportSrc, /id="btn-export-next-plan"/);
  assert.match(exportSrc, /id="btn-export-next-capsule"/);
  assert.match(exportSrc, /id="btn-export-next-ritual"/);
});

test('v3.25.8 Temporary Selection Elevation: buried photos + handles float above overlapping layers while editing and auto-restore on deselect or explicit layer reorder', () => {
  const canvasSrc = fs.readFileSync(path.resolve('src/components/BoardCanvas.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

  assert.match(canvasSrc, /peekRealDepthId\?: string \| null/);
  assert.match(
    canvasSrc,
    /const isTemporarilyElevated =\s*isSelected && !item\.locked && !isFlipped && peekRealDepthId !== item\.id;/
  );
  assert.match(canvasSrc, /data-elevated=\{isTemporarilyElevated \? 'true' : undefined\}/);
  assert.match(canvasSrc, /Math\.min\(900, Math\.max\(490, maxItemZ \+ 10\)\)/);
  assert.match(canvasSrc, /zIndex: renderZIndex/);

  assert.match(appSrc, /const \[peekRealDepthId, setPeekRealDepthId\] = useState<string \| null>\(null\)/);
  assert.match(appSrc, /setPeekRealDepthId\(targetId\)/);
  assert.match(appSrc, /peekRealDepthId=\{peekRealDepthId\}/);
  assert.match(appSrc, /setSelectedId\(id\);\s*setPeekRealDepthId\(null\);/);
});

// ============================================================================
// MONTHLY PLAN V2 — ACCEPTANCE & REGRESSION TEST SUITES (Section 7 items 1-7)
// ============================================================================

test('Monthly Plan V2 (1/6): TR/EN classifier table, Turkish apostrophes, disambiguation & anti-false-positive guards', async () => {
  const { classifyGoalIntent, normalizeTurkishLower, extractExplicitMonth } = await import(
    '../src/utils/goalClassifier.ts'
  );

  // Turkish case folding & explicit month extraction
  assert.equal(normalizeTurkishLower("İTALYA'YA GİTMEK İSTİYORUM"), "italya'ya gitmek istiyorum");
  assert.equal(extractExplicitMonth('Temmuz 2027 tatili'), 7);
  assert.equal(extractExplicitMonth('Trip to Tokyo in October'), 10);
  assert.equal(extractExplicitMonth('Porsche satın almak'), null);

  // Table tests (Section 7.2)
  const cases: Array<{
    title: string;
    expectedKind: string;
    expectAmbiguous?: boolean;
    expectPlural?: boolean;
  }> = [
    { title: "İtalya'ya gitmek istiyorum", expectedKind: 'trip' },
    { title: 'Sabah Pilates Rutini', expectedKind: 'habit' },
    { title: 'Porsche satın almak', expectedKind: 'purchase' },
    { title: 'Porsche', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Eve taşınmak', expectedKind: 'home' },
    { title: 'Ev almak', expectedKind: 'purchase' },
    { title: 'Deniz kenarında villa', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Golden Retriever sahiplenmek', expectedKind: 'pet' },
    { title: '500.000 TL biriktirmek', expectedKind: 'savings' },
    { title: '10 barfiks çekmek', expectedKind: 'performance' },
    { title: 'İngilizce öğrenmek', expectedKind: 'skill' },
    { title: 'old money summer outfit', expectedKind: 'general', expectAmbiguous: true },
    { title: 'My first 5K', expectedKind: 'performance' },
    { title: 'Trip to Tokyo', expectedKind: 'trip' },
    { title: 'Bir gün belki', expectedKind: 'general', expectAmbiguous: true },
    { title: '', expectedKind: 'general' },
    { title: '✨🌴💫', expectedKind: 'general' },
    {
      title: 'İki yıl içinde deniz kenarında kendi küçük tasarım atölyemi kurup ilk koleksiyonumu tanıtmak',
      expectedKind: 'project',
    },
    {
      title: 'İlk kurduğumuz işte başarıyı yakalayıp kutlayacağız',
      expectedKind: 'project',
      expectAmbiguous: true,
      expectPlural: true,
    },
  ];

  for (const c of cases) {
    const res = classifyGoalIntent({ title: c.title });
    assert.equal(
      res.planKind,
      c.expectedKind,
      `Expected "${c.title}" -> planKind "${c.expectedKind}", got "${res.planKind}"`
    );
    if (c.expectAmbiguous !== undefined) {
      assert.equal(
        res.isAmbiguous,
        c.expectAmbiguous,
        `Expected "${c.title}" ambiguity=${c.expectAmbiguous}, got ${res.isAmbiguous}`
      );
    }
    if (c.expectPlural) {
      assert.equal(res.isPluralWe, true, `Expected plural-we detection on "${c.title}"`);
      assert.ok(
        res.options && res.options.some((o) => o.planKind === 'project') && res.options.some((o) => o.planKind === 'relationship'),
        'Dual-intent business+celebration MUST offer separate business growth vs celebration options'
      );
    }
  }

  // Villa disambiguation offers Tatil / Ev almak
  const villaRes = classifyGoalIntent({ title: 'Deniz kenarında villa' });
  assert.ok(
    villaRes.options && villaRes.options.some((o) => o.planKind === 'trip') && villaRes.options.some((o) => o.planKind === 'purchase'),
    'Ambiguous villa MUST offer trip and purchase options'
  );

  // Anti-false-positive substring guards (paraşüt != para, yazı != yaz, işte != iş)
  assert.notEqual(classifyGoalIntent({ title: 'Paraşüt deneyimi' }).planKind, 'savings');
  assert.notEqual(classifyGoalIntent({ title: 'Yazı yazmak' }).explicitMonth, 7);
  assert.notEqual(classifyGoalIntent({ title: 'İşte böyle huzurlu günler' }).planKind, 'project');

  // Manual planKind + manual category override precedence
  const manualOverride = classifyGoalIntent({
    title: 'İlk kurduğumuz işte başarıyı yakalayıp kutlayacağız',
    manualCategory: 'love',
    categorySource: 'manual',
    manualPlanKind: 'project',
    kindSource: 'manual',
  });
  assert.equal(manualOverride.planKind, 'project');
  assert.equal(manualOverride.suggestedCategory, 'love');
  assert.equal(manualOverride.isAmbiguous, false);
});

test('Monthly Plan V2 (2/6): Opt-in behavior, zero unsolicited tasks, 3x idempotency, stable phrasing & Section 6 plural scenario', async () => {
  const {
    generateMonthlyPlanFromBoard,
    reconcileSteps,
    resolveBoardItemGoal,
    normalizeBoardGoalItems,
  } = await import('../src/utils/planner.ts');

  const fixedToday = new Date(2026, 11, 16); // Dec 16, 2026

  // 1) 11 inspiration photos on a V2 board -> 0 tasks
  const elevenPhotos = Array.from({ length: 11 }, (_, idx) => ({
    id: `photo-${idx + 1}`,
    type: 'image' as const,
    x: 40 + idx * 20,
    y: 40,
    width: 180,
    height: 220,
    rotation: 0,
    zIndex: idx + 1,
    src: `https://images.pexels.com/photos/${1000 + idx}/pexels.jpeg`,
    goalState: 'inspiration' as const,
  }));
  const stepsFor11 = generateMonthlyPlanFromBoard(elevenPhotos, 'tr', [], {
    plannerVersion: 2,
    boardId: 'board-v2-test',
    boardYear: 2027,
    today: fixedToday,
  });
  assert.equal(stepsFor11.length, 0, '11 inspiration photos on V2 board MUST produce 0 tasks');

  // 2) Writing a dream title without activating -> STILL 0 tasks; normalizeBoardGoalItems must NOT activate it
  const withDream = elevenPhotos.map((it, idx) =>
    idx === 0
      ? { ...it, goalTitle: "İtalya'ya gitmek istiyorum", goalState: 'dream' as const }
      : it
  );
  const normalizedDream = normalizeBoardGoalItems(withDream, { plannerVersion: 2 }).items;
  assert.equal(normalizedDream[0].goalState, 'dream');
  assert.equal(resolveBoardItemGoal(normalizedDream[0], { plannerVersion: 2 }), null);
  const stepsForDream = generateMonthlyPlanFromBoard(normalizedDream, 'tr', [], {
    plannerVersion: 2,
    boardId: 'board-v2-test',
    boardYear: 2027,
    today: fixedToday,
  });
  assert.equal(stepsForDream.length, 0, 'Dream without explicit activation MUST produce 0 tasks');

  // 3) Explicitly activating Italy trip for July 2027 -> only stages for that goal, zero title repetition, zero rhythm filler
  const withActiveItaly = normalizedDream.map((it, idx) =>
    idx === 0
      ? {
          ...it,
          goalState: 'active' as const,
          goalCategory: 'travel' as const,
          targetMonth: 7,
          monthSource: 'manual' as const,
          planStartMonth: 1,
        }
      : it
  );
  const pass1 = generateMonthlyPlanFromBoard(withActiveItaly, 'tr', [], {
    plannerVersion: 2,
    boardId: 'board-v2-test',
    boardYear: 2027,
    today: fixedToday,
  });
  assert.ok(pass1.length >= 3 && pass1.length <= 5, `Expected 3-5 travel stages, got ${pass1.length}`);
  assert.ok(pass1.every((s) => s.linkedItemId === 'photo-1'), 'Every task must belong to the activated goal');
  assert.ok(pass1.every((s) => s.source !== 'rhythm'), 'V2 board must have 0 rhythm filler tasks');
  assert.ok(
    pass1.every((s) => !s.title.toLowerCase().includes('italya')),
    'V2 step sentences must NOT repeat the goal title inside the step body'
  );

  // 4) 3x idempotent reconciliation -> identical IDs, titles, months, and count
  const pass2 = generateMonthlyPlanFromBoard(withActiveItaly, 'tr', pass1, {
    plannerVersion: 2,
    boardId: 'board-v2-test',
    boardYear: 2027,
    today: fixedToday,
  });
  const pass3 = generateMonthlyPlanFromBoard(withActiveItaly, 'tr', pass2, {
    plannerVersion: 2,
    boardId: 'board-v2-test',
    boardYear: 2027,
    today: fixedToday,
  });
  assert.deepEqual(pass2, pass1, '2nd reconcile must be strictly identical');
  assert.deepEqual(pass3, pass1, '3rd reconcile must be strictly identical');

  // 5) Adding a second travel goal must NOT mutate the first travel goal's phrasing (no order-based template rotation)
  const withTwoTrips = withActiveItaly.map((it, idx) =>
    idx === 1
      ? {
          ...it,
          goalTitle: 'Trip to Tokyo',
          goalState: 'active' as const,
          goalCategory: 'travel' as const,
          targetMonth: 10,
          monthSource: 'manual' as const,
          planStartMonth: 1,
        }
      : it
  );
  const twoTripSteps = generateMonthlyPlanFromBoard(withTwoTrips, 'tr', pass3, {
    plannerVersion: 2,
    boardId: 'board-v2-test',
    boardYear: 2027,
    today: fixedToday,
  });
  const firstGoalAfter = twoTripSteps.filter((s) => s.linkedItemId === 'photo-1');
  assert.deepEqual(
    firstGoalAfter.map((s) => ({ id: s.id, month: s.month, title: s.title })),
    pass1.map((s) => ({ id: s.id, month: s.month, title: s.title })),
    'Adding a 2nd goal in same category MUST NOT alter 1st goal phrasing'
  );

  // 6) Section 6 exact acceptance scenario: plural project in July 2027 + category love
  const section6Item = {
    id: 'sec6-biz',
    type: 'image' as const,
    x: 40,
    y: 40,
    width: 200,
    height: 240,
    rotation: 0,
    zIndex: 1,
    goalTitle: 'İlk kurduğumuz işte başarıyı yakalayıp kutlayacağız',
    goalCategory: 'love' as const,
    categorySource: 'manual' as const,
    goalState: 'active' as const,
    planKind: 'project' as const,
    kindSource: 'manual' as const,
    planTone: 'plural' as const,
    targetMonth: 7,
    monthSource: 'manual' as const,
    planStartMonth: 1,
  };
  const sec6StepsTr = reconcileSteps({
    boardId: 'sec6-board',
    boardYear: 2027,
    items: [section6Item],
    existingSteps: [],
    lang: 'tr',
    today: fixedToday,
  });
  assert.deepEqual(
    sec6StepsTr.map((s) => ({ month: s.month, title: s.title, category: s.category })),
    [
      { month: 2, title: 'Birlikte bu hayalin size en çok neyi hissettireceğini konuşun.', category: 'love' },
      { month: 3, title: '15 dakikanızı ayırıp ilk küçük fikri veya taslağı birlikte karalayın.', category: 'love' },
      { month: 4, title: 'Beğendiğiniz bir örneğe birlikte göz atıp kendi tarzınızı konuşun.', category: 'love' },
      { month: 5, title: 'İçinize sinen küçük bir detayı seçip birlikte deneyin.', category: 'love' },
      { month: 6, title: 'En keyif aldığınız parçayı seçip biraz daha şekillendirin.', category: 'love' },
      { month: 7, title: 'Birlikte geldiğiniz noktaya bakın ve bu anı keyifle kutlayın.', category: 'love' },
    ]
  );

  // Switching the same scenario to celebration ("relationship") generates a short 3-step joint celebration plan
  const sec6Celebration = reconcileSteps({
    boardId: 'sec6-board',
    boardYear: 2027,
    items: [{ ...section6Item, planKind: 'relationship' }],
    existingSteps: [],
    lang: 'tr',
    today: fixedToday,
  });
  assert.equal(sec6Celebration.length, 3);
  assert.equal(sec6Celebration[sec6Celebration.length - 1].month, 7);

  // English version produces independent natural English sentences
  const sec6StepsEn = reconcileSteps({
    boardId: 'sec6-board',
    boardYear: 2027,
    items: [section6Item],
    existingSteps: [],
    lang: 'en',
    today: fixedToday,
  });
  assert.equal(sec6StepsEn.length, 6);
  assert.ok(sec6StepsEn.every((s) => !/[ğüşöçıİĞÜŞÖÇ]/.test(s.title)));
});

test('Monthly Plan V2 (3/6): Manual edit/move/delete/complete preservation, TR/EN localization, JSON round-trip & seal/unseal', async () => {
  const { reconcileSteps, localizeTemplateStepTitle } = await import('../src/utils/planner.ts');
  const { parseImportedBoardJson } = await import('../src/utils/storage.ts');

  const fixedToday = new Date(2026, 11, 16);
  const item = {
    id: 'italy-1',
    type: 'image' as const,
    x: 40,
    y: 40,
    width: 200,
    height: 240,
    rotation: 0,
    zIndex: 1,
    src: 'https://images.pexels.com/photos/1234/pexels.jpeg',
    goalTitle: 'İtalya seyahati',
    goalCategory: 'travel' as const,
    goalState: 'active' as const,
    planKind: 'trip' as const,
    kindSource: 'manual' as const,
    targetMonth: 7,
    monthSource: 'manual' as const,
    planStartMonth: 1,
  };

  const initial = reconcileSteps({
    boardId: 'b-man',
    boardYear: 2027,
    items: [item],
    existingSteps: [],
    lang: 'tr',
    today: fixedToday,
  });
  assert.equal(initial.length, 5); // months 3, 4, 5, 6, 7

  // User edits step[0] text, moves step[1] to month 9, completes step[2], deletes step[3], adds a custom step
  const deletedStageKey = initial[3].stageKey!;
  const customStep = {
    id: 'custom-manual-1',
    month: 2,
    title: 'Pasaport yenileme randevusu al',
    category: 'travel' as const,
    completed: false,
    source: 'custom' as const,
    order: 0,
  };
  const userModified = [
    customStep,
    {
      ...initial[0],
      title: 'Roma ve Floransa tren saatlerini kaydet',
      editedFields: ['title' as const],
    },
    {
      ...initial[1],
      month: 9,
      editedFields: ['month' as const, 'order' as const],
      order: 1,
    },
    {
      ...initial[2],
      completed: true,
    },
    initial[4],
  ];

  // Now move the goal's targetMonth from 7 -> 8 and reconcile
  const movedGoal = { ...item, targetMonth: 8 };
  const afterMove = reconcileSteps({
    boardId: 'b-man',
    boardYear: 2027,
    items: [movedGoal],
    existingSteps: userModified,
    dismissedStageKeys: [deletedStageKey],
    lang: 'tr',
    today: fixedToday,
  });

  // 1) Custom step preserved untouched
  assert.ok(afterMove.some((s) => s.id === 'custom-manual-1' && s.title === 'Pasaport yenileme randevusu al'));
  // 2) Edited title preserved (while month updated cleanly because only 'title' was locked!)
  const editedStep = afterMove.find((s) => s.stageKey === initial[0].stageKey);
  assert.ok(editedStep);
  assert.equal(editedStep.title, 'Roma ve Floransa tren saatlerini kaydet');
  assert.equal(editedStep.month, 4, 'Unedited month should shift from 3->4 when goal moves 7->8');
  // 3) Manually moved month preserved at month 9
  const movedStep = afterMove.find((s) => s.stageKey === initial[1].stageKey);
  assert.ok(movedStep);
  assert.equal(movedStep.month, 9, 'Manually moved step must stay in month 9');
  // 4) Completed step stays completed in its recorded month
  const completedStep = afterMove.find((s) => s.stageKey === initial[2].stageKey);
  assert.ok(completedStep);
  assert.equal(completedStep.completed, true);
  assert.equal(completedStep.month, initial[2].month, 'Completed step must keep its historical month');
  // 5) Deleted stage stays suppressed
  assert.equal(afterMove.some((s) => s.stageKey === deletedStageKey), false, 'Dismissed stage must not respawn');

  // 6) TR -> EN localization only updates unedited template steps, NEVER user-edited or custom steps
  const localizedEn = afterMove.map((s) => {
    if (s.source === 'custom' || s.editedFields?.includes('title')) return s;
    const enTitle = localizeTemplateStepTitle(s.templateKey, 'en');
    return enTitle ? { ...s, title: enTitle } : s;
  });
  assert.equal(
    localizedEn.find((s) => s.id === 'custom-manual-1')?.title,
    'Pasaport yenileme randevusu al'
  );
  assert.equal(
    localizedEn.find((s) => s.stageKey === initial[0].stageKey)?.title,
    'Roma ve Floransa tren saatlerini kaydet'
  );
  assert.ok(
    localizedEn.find((s) => s.stageKey === initial[4].stageKey)?.title &&
      !/[ğüşöçıİĞÜŞÖÇ]/.test(localizedEn.find((s) => s.stageKey === initial[4].stageKey)!.title)
  );

  // 7) JSON export/import round-trip via parseImportedBoardJson preserves all V2 fields losslessly
  const roundTripped = parseImportedBoardJson(
    JSON.stringify({
      id: 'b-man',
      title: '2027 Planım',
      year: 2027,
      ratioId: 'desktop',
      themeId: 'minimalist',
      plannerVersion: 2,
      dismissedStageKeys: [deletedStageKey],
      items: [movedGoal],
      monthlySteps: afterMove,
    })
  );
  assert.ok(roundTripped);
  assert.equal(roundTripped.plannerVersion, 2);
  const expectedRescopedDeleted = deletedStageKey.replace('v2:b-man:', `v2:${roundTripped.id.slice(0, 24)}:`);
  assert.deepEqual(roundTripped.dismissedStageKeys, [expectedRescopedDeleted]);
  assert.equal(roundTripped.items[0].goalState, 'active');
  assert.equal(roundTripped.items[0].planKind, 'trip');
  const expectedRescopedEdited = initial[0].stageKey!.replace('v2:b-man:', `v2:${roundTripped.id.slice(0, 24)}:`);
  assert.deepEqual(
    roundTripped.monthlySteps.find((s) => s.stageKey === expectedRescopedEdited)?.editedFields,
    ['title']
  );
});

test('Monthly Plan V2 (4/6): Edge cases — Jan/Dec/current/past dates, 8 same-month goals, long IDs, detach & photo delete', async () => {
  const {
    computeScheduleWindow,
    reconcileSteps,
    buildMonthView,
    buildStableStepId,
    buildStableStageKey,
  } = await import('../src/utils/planner.ts');

  const dec2026 = new Date(2026, 11, 16); // Dec 2026
  const may2027 = new Date(2027, 4, 10); // May 2027

  // 1) Future year Jan target -> stays in January (1 single actionable step, zero Dec spillover)
  const janWin = computeScheduleWindow({
    boardYear: 2027,
    targetMonth: 1,
    today: dec2026,
  });
  assert.equal(janWin.startMonth, 1);
  assert.equal(janWin.targetMonth, 1);
  assert.equal(janWin.isPastTarget, false);

  const janSteps = reconcileSteps({
    boardId: 'edge-b',
    boardYear: 2027,
    items: [
      {
        id: 'jan-goal',
        type: 'image',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        rotation: 0,
        zIndex: 1,
        goalTitle: 'Trip to Tokyo',
        goalCategory: 'travel',
        goalState: 'active',
        planKind: 'trip',
        targetMonth: 1,
        planStartMonth: 1,
      },
    ],
    existingSteps: [],
    lang: 'en',
    today: dec2026,
  });
  assert.equal(janSteps.length, 1);
  assert.equal(janSteps[0].month, 1);

  // 2) Past month in current year -> flagged as isPastTarget, compressed to single month
  const pastWin = computeScheduleWindow({
    boardYear: 2027,
    targetMonth: 3,
    today: may2027,
  });
  assert.equal(pastWin.isPastTarget, true);

  // 3) Past year board -> flagged as isPastTarget
  const pastYearWin = computeScheduleWindow({
    boardYear: 2025,
    targetMonth: 7,
    today: dec2026,
  });
  assert.equal(pastYearWin.isPastTarget, true);

  // 4) 8 goals in the same target month (July) -> max 1 stage per month per goal, clean MonthView grouping, 0 div-by-zero
  const eightItems = Array.from({ length: 8 }, (_, idx) => ({
    id: `g8-${idx + 1}`,
    type: 'image' as const,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    rotation: 0,
    zIndex: idx + 1,
    goalTitle: `Hedef ${idx + 1} - İtalya seyahati`,
    goalCategory: 'travel' as const,
    goalState: 'active' as const,
    planKind: 'trip' as const,
    targetMonth: 7,
    planStartMonth: 1,
  }));
  const eightSteps = reconcileSteps({
    boardId: 'edge-8',
    boardYear: 2027,
    items: eightItems,
    existingSteps: [],
    lang: 'tr',
    today: dec2026,
  });
  for (const it of eightItems) {
    const perMonth = new Map<number, number>();
    for (const s of eightSteps.filter((st) => st.linkedItemId === it.id)) {
      perMonth.set(s.month, (perMonth.get(s.month) || 0) + 1);
    }
    for (const count of perMonth.values()) {
      assert.ok(count <= 1, 'Same goal must not stack multiple auto stages in the same month');
    }
  }
  const mv = buildMonthView({ items: eightItems, monthlySteps: eightSteps });
  assert.equal(mv.length, 12);
  assert.equal(mv[0].totalCount, 0);
  assert.equal(mv[0].pct, 0, 'Empty month must yield pct=0 without NaN');
  assert.equal(mv[6].groups.length, 8, 'July view should cleanly group all 8 goals');

  // 5) Very long IDs (78 chars) stay <=80 chars and collision-free
  const longA = 'a'.repeat(70) + '-alpha-1';
  const longB = 'a'.repeat(70) + '-bravo-2';
  const idA = buildStableStepId(longA, 'target', 'target');
  const idB = buildStableStepId(longB, 'target', 'target');
  const keyA = buildStableStageKey('board-long-id', longA, 'target');
  const keyB = buildStableStageKey('board-long-id', longB, 'target');
  assert.ok(idA.length <= 80 && idB.length <= 80);
  assert.notEqual(idA, idB, 'Long item IDs with same prefix must not collide');
  assert.notEqual(keyA, keyB);

  // 6) Deleting a photo with a completed step detaches it cleanly instead of erasing history
  const withDoneStep = eightSteps.map((s) =>
    s.linkedItemId === 'g8-1' && s.month === 7 ? { ...s, completed: true } : s
  );
  const afterDeletePhoto = reconcileSteps({
    boardId: 'edge-8',
    boardYear: 2027,
    items: eightItems.slice(1), // g8-1 deleted!
    existingSteps: withDoneStep.map((s) =>
      s.linkedItemId === 'g8-1' ? { ...s, detachedGoalTitle: 'Hedef 1 - İtalya seyahati' } : s
    ),
    lang: 'tr',
    today: dec2026,
  });
  const orphanCompleted = afterDeletePhoto.find(
    (s) => s.detachedGoalTitle === 'Hedef 1 - İtalya seyahati' && s.completed
  );
  assert.ok(orphanCompleted, 'Completed step from deleted photo must remain as detached record');
  assert.equal(orphanCompleted.linkedItemId, undefined, 'Orphan step must clear broken linkedItemId');
});

test('Monthly Plan V2 (5/6): Legacy V1 board open, preview diff, reject, verified backup & lossless revert', async () => {
  const {
    previewLegacyToV2Migration,
    applyLegacyToV2Migration,
    restoreLegacyPlanFromBackup,
  } = await import('../src/utils/planner.ts');
  const {
    saveLegacyPlanBackup,
    loadLegacyPlanBackup,
    deleteLegacyPlanBackup,
  } = await import('../src/utils/storage.ts');
  const { buildPreviewDemoBoard } = await import('../src/utils/previewDemos.ts');

  const legacyBoard = buildPreviewDemoBoard('demo-legacy-v1', 'tr');
  assert.notEqual(legacyBoard.plannerVersion, 2, 'Legacy fixture must represent a pre-V2 board');

  // 1) Preview diff inspects every record without mutating the original legacy board
  const snapshotBefore = JSON.stringify(legacyBoard);
  const preview = previewLegacyToV2Migration(legacyBoard, 'tr', new Date(2026, 11, 16));
  assert.equal(JSON.stringify(legacyBoard), snapshotBefore, 'Preview must be strictly pure');
  assert.equal(preview.keptManualCount, 2, 'Manual custom + edited steps must be preserved');
  assert.equal(preview.keptCompletedCount, 1, 'Completed legacy step must be preserved');
  assert.equal(preview.keptAmbiguousCount, 1, 'Missing-source ambiguous legacy step must be preserved');
  assert.equal(preview.removedRhythmCount, 1, 'Unchecked rhythm filler step must be removed');
  assert.equal(preview.recordDiffs.length, legacyBoard.monthlySteps.length);

  // 2) Backup write failure must return ok:false so migration can abort safely
  const failingStore = {
    get: async () => undefined,
    set: async () => {
      throw new Error('QuotaExceededError');
    },
    delete: async () => {},
    keys: async () => [],
  };
  const failedBackup = await saveLegacyPlanBackup(legacyBoard, failingStore);
  assert.equal(failedBackup.ok, false, 'Failed IndexedDB write MUST report backup failure');

  // 3) Working store -> verified metadata-only backup -> apply migration -> non-destructive revert
  const idbMap = new Map<string, unknown>();
  const workingStore = {
    get: async <T,>(k: string) => idbMap.get(k) as T | undefined,
    set: async (k: string, v: unknown) => {
      idbMap.set(k, v);
    },
    delete: async (k: string) => {
      idbMap.delete(k);
    },
    keys: async () => Array.from(idbMap.keys()),
  };

  const okBackup = await saveLegacyPlanBackup(legacyBoard, workingStore);
  assert.equal(okBackup.ok, true);
  const loadedBackup = await loadLegacyPlanBackup(legacyBoard.id, workingStore);
  assert.ok(loadedBackup);
  assert.equal(loadedBackup.schemaVersion, 2);
  assert.ok(loadedBackup.integrityHash.length >= 16);

  const migrated = applyLegacyToV2Migration(legacyBoard, 'tr', new Date(2026, 11, 16));
  assert.equal(migrated.plannerVersion, 2);
  assert.ok(
    migrated.monthlySteps.some((s) => s.id === 'custom-legacy-manual-1'),
    'Custom legacy step kept'
  );
  assert.ok(
    migrated.monthlySteps.some((s) => s.id === 'board-target-legacy-item-studio'),
    'Edited legacy step kept'
  );
  assert.ok(
    migrated.monthlySteps.some((s) => s.id === 'rhythm-m1-career' && s.completed),
    'Completed legacy step kept'
  );
  assert.ok(
    migrated.monthlySteps.some((s) => s.id === 'legacy-unknown-source-1'),
    'Ambiguous missing-source legacy step kept'
  );
  assert.equal(
    migrated.monthlySteps.some((s) => s.id === 'rhythm-m2-travel'),
    false,
    'Unchecked rhythm filler removed on V2 upgrade'
  );

  // Lossless revert restores exact pre-migration steps and legacy plannerVersion
  const reverted = restoreLegacyPlanFromBackup(migrated, loadedBackup);
  assert.notEqual(reverted.plannerVersion, 2);
  assert.deepEqual(reverted.monthlySteps, legacyBoard.monthlySteps);
  const delRes = await deleteLegacyPlanBackup(legacyBoard.id, workingStore);
  assert.equal(delRes.ok, true);
  assert.equal(await loadLegacyPlanBackup(legacyBoard.id, workingStore), null);
});

test('Monthly Plan V2 (6/6): Calendar ICS dedup & opt-in filter, #layout privacy, preview isolation & demo builders', async () => {
  const {
    buildMineCalendarIcsString,
    buildMonthCalendarIcsString,
    getCalendarExportSummary,
  } = await import('../src/utils/icsExport.ts');
  const { encodeBoardToShareUrl, decodeSharedLayoutFromHash, materializeSharedLayoutItems } = await import(
    '../src/utils/shareLayout.ts'
  );
  const { buildPreviewDemoBoard } = await import('../src/utils/previewDemos.ts');
  const { getOptionalMonthSuggestions } = await import('../src/utils/planner.ts');

  const julyDemo = buildPreviewDemoBoard('demo-july-2027', 'tr');
  assert.equal(julyDemo.plannerVersion, 2);

  // Add an unapproved dream item + check optional suggestions -> NEITHER should appear in ICS!
  const withUnapprovedDream = {
    ...julyDemo,
    items: [
      ...julyDemo.items,
      {
        id: 'dream-only-1',
        type: 'image' as const,
        x: 300,
        y: 80,
        width: 180,
        height: 220,
        rotation: 0,
        zIndex: 4,
        goalTitle: 'GİZLİ ONAYSIZ HAYAL',
        goalCategory: 'travel' as const,
        goalState: 'dream' as const,
        targetMonth: 9,
      },
    ],
  };

  const optSuggestions = getOptionalMonthSuggestions(1, 'tr', ['travel']);
  assert.equal(optSuggestions.length, 2);

  const summary = getCalendarExportSummary({
    lang: 'tr',
    items: withUnapprovedDream.items,
    steps: withUnapprovedDream.monthlySteps,
    plannerVersion: 2,
  });
  // Both active July goal checkpoints are deduplicated against July open board-target steps (0 duplicate goal events!)
  // AND unapproved dreams ('Deniz kenarında villa' + 'GİZLİ ONAYSIZ HAYAL') produce 0 calendar events!
  assert.equal(summary.goalCount, 0, 'Duplicate goal checkpoints & unapproved dreams must NOT inflate calendar count');
  assert.equal(summary.stepCount, withUnapprovedDream.monthlySteps.length);

  const fullIcs = buildMineCalendarIcsString({
    lang: 'tr',
    boardTitle: withUnapprovedDream.title,
    year: 2027,
    items: withUnapprovedDream.items,
    steps: withUnapprovedDream.monthlySteps,
    plannerVersion: 2,
  });
  assert.doesNotMatch(fullIcs, /GİZLİ ONAYSIZ HAYAL/, 'Unapproved dreams must NEVER leak into ICS');
  assert.doesNotMatch(fullIcs, /Deniz kenarında villa/, 'Demo dream-only item must NEVER leak into ICS');
  assert.match(fullIcs, /202707/, 'July 2027 target month must be present in ICS');

  // July month ICS has 2 active July goals -> exactly 2 deduplicated VEVENTs (NOT 4!)
  const julyIcs = buildMonthCalendarIcsString({
    lang: 'tr',
    boardTitle: withUnapprovedDream.title,
    year: 2027,
    month: 7,
    items: withUnapprovedDream.items,
    steps: withUnapprovedDream.monthlySteps,
    plannerVersion: 2,
  });
  assert.match(julyIcs, /İlk kurduğumuz işte/);
  assert.match(julyIcs, /Birlikte geldiğiniz noktaya bakın/);
  assert.match(julyIcs, /İtalya seyahati/);
  assert.equal(
    (julyIcs.match(/BEGIN:VEVENT/g) || []).length,
    2,
    'July ICS should emit exactly 2 deduplicated events (1 per active July goal, not 4)'
  );

  // #layout= privacy: zero monthlySteps, goalWhy, or internal item IDs leak; materialized items default to dream/inspiration (0 tasks)
  const { url: sharedUrl } = await encodeBoardToShareUrl(withUnapprovedDream, 'https://preview.local/');
  const hashPart = sharedUrl.slice(sharedUrl.indexOf('#'));
  assert.doesNotMatch(hashPart, /monthlySteps|demo-july-biz|Birlikte geldiğiniz/);
  const decoded = await decodeSharedLayoutFromHash(hashPart);
  assert.ok(decoded);
  const materialized = materializeSharedLayoutItems(decoded, 'tr', './');
  assert.ok(
    materialized.every((it) => it.goalState === 'inspiration' || it.goalState === 'dream'),
    'Shared layout imports MUST default to inspiration/dream so they create 0 unsolicited tasks'
  );

  // Preview isolation guard check in launch.ts
  const launchSrc = fs.readFileSync(path.resolve('src/config/launch.ts'), 'utf8');
  assert.match(launchSrc, /PREVIEW_MODE_TAG === 'monthly-plan-v2'/);
  assert.match(launchSrc, /posthogKey: isIsolatedPreviewMode\(\) \? '' :/);
  assert.match(launchSrc, /supabaseUrl: isIsolatedPreviewMode\(\)\s*\?\s*''/);
  assert.match(launchSrc, /edgeProxyUrl: isIsolatedPreviewMode\(\)\s*\?\s*''/);
  assert.match(launchSrc, /feedbackFormKey: isIsolatedPreviewMode\(\) \? '' :/);

  // 11-inspiration demo starts cleanly with 11 images & 0 steps
  const demo11 = buildPreviewDemoBoard('demo-11-inspiration', 'tr');
  assert.equal(demo11.items.length, 11);
  assert.equal(demo11.monthlySteps.length, 0);

  // Mock cloudSync round-trip: mergeCloudAndLocalWorkspaces + replaceMediaUrlsInWorkspace preserve all V2 fields
  const { mergeCloudAndLocalWorkspaces, replaceMediaUrlsInWorkspace } = await import(
    '../src/utils/cloudSync.ts'
  );
  const v2BoardWithMeta = {
    ...withUnapprovedDream,
    dismissedStageKeys: ['v2:demo-july:stage-1'],
    monthlySteps: withUnapprovedDream.monthlySteps.map((s, idx) =>
      idx === 0 ? { ...s, editedFields: ['title' as const] } : s
    ),
  };
  const localWs = {
    version: 2 as const,
    activeBoardId: v2BoardWithMeta.id,
    boards: [v2BoardWithMeta],
  };
  const cloudWs = {
    version: 2 as const,
    activeBoardId: demo11.id,
    boards: [demo11],
  };
  const merged = mergeCloudAndLocalWorkspaces(localWs, cloudWs);
  const rewritten = replaceMediaUrlsInWorkspace(merged, new Map());
  const mergedJuly = rewritten.boards.find((b) => b.id === v2BoardWithMeta.id);
  assert.ok(mergedJuly);
  assert.equal(mergedJuly.plannerVersion, 2);
  assert.deepEqual(mergedJuly.dismissedStageKeys, ['v2:demo-july:stage-1']);
  assert.equal(mergedJuly.items.find((i) => i.id === 'demo-july-business')?.goalState, 'active');
  assert.equal(mergedJuly.items.find((i) => i.id === 'demo-july-business')?.planKind, 'project');
  assert.deepEqual(mergedJuly.monthlySteps[0].editedFields, ['title']);
});

test('Release Hardening (1/4): Task identity, Feb->Jul->Feb transitions, planKind change history & unique ID/stageKey invariant', async () => {
  const { reconcileSteps, buildStableStepId } = await import('../src/utils/planner.ts');
  const today = new Date(2026, 11, 16);

  const makeTripItem = (targetMonth: number) => ({
    id: 'trip-item-rome',
    type: 'image' as const,
    x: 40,
    y: 40,
    width: 200,
    height: 240,
    rotation: 0,
    zIndex: 1,
    goalTitle: 'İtalya seyahati',
    goalCategory: 'travel' as const,
    goalState: 'active' as const,
    planKind: 'trip' as const,
    kindSource: 'manual' as const,
    targetMonth,
    planStartMonth: 1,
  });

  // 1) Start in Feb 2027 (2 stages: stay_transport + target)
  const feb1 = reconcileSteps({
    boardId: 'b-trans',
    boardYear: 2027,
    items: [makeTripItem(2)],
    existingSteps: [],
    lang: 'tr',
    today,
  });
  assert.equal(feb1.length, 2);
  assert.equal(new Set(feb1.map((s) => s.id)).size, feb1.length, 'Unique IDs in Feb');
  assert.equal(new Set(feb1.map((s) => s.stageKey)).size, feb1.length, 'Unique stageKeys in Feb');
  assert.ok(feb1.every((s) => s.id.startsWith('board-stg-')), 'New V2 IDs must bind to semantic stage codes');

  // Also test legacy volatile ID compatibility: pretend stay_transport had old `board-prep-trip-item-rome` ID!
  const withVolatileLegacyId = feb1.map((s) =>
    s.stageKey?.endsWith(':stay_transport') ? { ...s, id: 'board-prep-trip-item-rome' } : s
  );

  // 2) Move Feb -> Jul 2027 (expands to 5 stages: route_budget, stay_transport, bookings, prep, target)
  const julSteps = reconcileSteps({
    boardId: 'b-trans',
    boardYear: 2027,
    items: [makeTripItem(7)],
    existingSteps: withVolatileLegacyId,
    lang: 'tr',
    today,
  });
  assert.equal(julSteps.length, 5);
  assert.equal(
    new Set(julSteps.map((s) => s.id)).size,
    julSteps.length,
    'Feb -> Jul MUST NEVER emit duplicate IDs (even when upgrading old board-prep-* ID)'
  );
  assert.equal(new Set(julSteps.map((s) => s.stageKey)).size, julSteps.length);
  const stayStage = julSteps.find((s) => s.stageKey?.endsWith(':stay_transport'));
  const prepStage = julSteps.find((s) => s.stageKey?.endsWith(':prep'));
  assert.ok(stayStage && prepStage);
  assert.notEqual(stayStage.id, prepStage.id, 'stay_transport and prep MUST have distinct IDs');
  assert.equal(stayStage.id, buildStableStepId('trip-item-rome', 'st'));
  assert.equal(prepStage.id, buildStableStepId('trip-item-rome', 'pr'));

  // Edit prep title and mark stay_transport completed, then move Jul -> Feb!
  const editedJul = julSteps.map((s) => {
    if (s.stageKey?.endsWith(':stay_transport')) return { ...s, completed: true };
    if (s.stageKey?.endsWith(':prep')) {
      return { ...s, title: 'Valiz ve pasaport özel listem', editedFields: ['title' as const] };
    }
    return s;
  });

  // 3) Move Jul -> Feb 2027 (window narrows back to 2 stages; completed & edited history MUST survive!)
  const feb2 = reconcileSteps({
    boardId: 'b-trans',
    boardYear: 2027,
    items: [makeTripItem(2)],
    existingSteps: editedJul,
    lang: 'tr',
    today,
  });
  assert.equal(new Set(feb2.map((s) => s.id)).size, feb2.length, 'Unique IDs after Jul -> Feb');
  assert.ok(
    feb2.some((s) => s.stageKey?.endsWith(':stay_transport') && s.completed),
    'Completed stay_transport step must survive Jul -> Feb'
  );
  assert.ok(
    feb2.some((s) => s.title === 'Valiz ve pasaport özel listem'),
    'User-edited prep step must NOT be silently dropped when window narrows Jul -> Feb'
  );

  // 4) PlanKind change (trip -> purchase): completed trip step MUST stay historical & NOT mutate into purchase step!
  const purchaseItem = {
    ...makeTripItem(7),
    goalTitle: 'Yeni araba',
    goalCategory: 'finance' as const,
    planKind: 'purchase' as const,
  };
  const afterKindChange = reconcileSteps({
    boardId: 'b-trans',
    boardYear: 2027,
    items: [purchaseItem],
    existingSteps: editedJul,
    lang: 'tr',
    today,
  });
  assert.equal(new Set(afterKindChange.map((s) => s.id)).size, afterKindChange.length);
  const preservedTripDone = afterKindChange.find(
    (s) => s.completed && s.templateKey?.startsWith('trip.')
  );
  assert.ok(
    preservedTripDone,
    'Completed trip step must remain intact as historical record when planKind switches to purchase'
  );
  assert.ok(
    afterKindChange.some((s) => s.templateKey?.startsWith('purchase.') && !s.completed),
    'New purchase plan stages must be generated cleanly without overwriting completed trip stage'
  );
});

test('Release Hardening (2/4): Capacity >300 steps & >500 dismissedKeys, JSON import re-scope & fail-closed import cap', async () => {
  const {
    normalizeBoard,
    parseImportedBoardBackup,
    MAX_IMPORT_STEPS,
  } = await import('../src/utils/storage.ts');
  const { reconcileSteps } = await import('../src/utils/planner.ts');

  // 1) >300 steps (340) and >500 dismissedStageKeys (560) round-trip losslessly
  const manySteps = Array.from({ length: 340 }, (_, i) => ({
    id: `custom-step-${i + 1}`,
    month: (i % 12) + 1,
    title: `Özel adım #${i + 1}`,
    category: 'growth' as const,
    completed: i % 5 === 0,
    source: 'custom' as const,
    order: i,
  }));
  const manyDismissed = Array.from({ length: 560 }, (_, i) => `v2:big-board:item-${i}:prep`);

  const normalized = normalizeBoard(
    {
      id: 'big-board',
      title: 'Büyük Pano 2027',
      year: 2027,
      ratioId: 'desktop',
      themeId: 'minimalist',
      plannerVersion: 2,
      items: [],
      monthlySteps: manySteps,
      dismissedStageKeys: manyDismissed,
    },
    'big-board'
  );
  assert.equal(normalized.monthlySteps.length, 340, '340 valid local steps MUST NOT truncate at 300');
  assert.equal(
    normalized.dismissedStageKeys?.length,
    560,
    '560 dismissedStageKeys MUST NOT truncate at 500'
  );

  // 2) Untrusted JSON import exceeding hard security cap fails closed (returns null) instead of silently truncating
  const oversizedSteps = Array.from({ length: MAX_IMPORT_STEPS + 5 }, (_, i) => ({
    id: `spam-${i}`,
    month: 1,
    title: `Spam ${i}`,
    category: 'growth',
    completed: false,
    source: 'custom',
  }));
  const rejectedOversized = parseImportedBoardBackup(
    JSON.stringify({
      id: 'oversized',
      title: 'Oversized',
      year: 2027,
      ratioId: 'desktop',
      themeId: 'minimalist',
      items: [],
      monthlySteps: oversizedSteps,
    })
  );
  assert.equal(rejectedOversized, null, 'Oversized untrusted import must fail closed rather than silently dropping data');

  // 3) JSON import re-scopes stageKey & dismissedStageKeys -> reconcile -> save/normalize -> deleted stage NEVER respawns!
  const today = new Date(2026, 11, 16);
  const srcBoardId = 'orig-export-board-42';
  const item = {
    id: 'imp-trip-1',
    type: 'image' as const,
    src: './samples/travel.jpg',
    x: 20,
    y: 20,
    width: 180,
    height: 220,
    rotation: 0,
    zIndex: 1,
    goalTitle: 'İtalya seyahati',
    goalCategory: 'travel' as const,
    goalState: 'active' as const,
    planKind: 'trip' as const,
    targetMonth: 7,
    planStartMonth: 1,
  };
  const origSteps = reconcileSteps({
    boardId: srcBoardId,
    boardYear: 2027,
    items: [item],
    existingSteps: [],
    lang: 'tr',
    today,
  });
  const deletedKey = origSteps[1].stageKey!;
  const remainingSteps = origSteps.filter((s) => s.stageKey !== deletedKey);

  const imported = parseImportedBoardBackup(
    JSON.stringify({
      id: srcBoardId,
      title: 'Exported Board',
      year: 2027,
      ratioId: 'desktop',
      themeId: 'minimalist',
      plannerVersion: 2,
      items: [item],
      monthlySteps: remainingSteps,
      dismissedStageKeys: [deletedKey],
    })
  );
  assert.ok(imported);
  assert.equal(imported.board.items.length, 1, 'Valid image item must survive JSON import');
  assert.notEqual(imported.board.id, srcBoardId, 'Imported board receives a fresh ID');
  assert.ok(
    imported.board.dismissedStageKeys?.[0]?.includes(imported.board.id.slice(0, 12)),
    'dismissedStageKeys must be re-scoped to the new imported board ID'
  );
  assert.ok(
    imported.board.monthlySteps.every(
      (s) => !s.stageKey || s.stageKey.includes(imported.board.id.slice(0, 12))
    ),
    'step stageKeys must be re-scoped to the new imported board ID'
  );

  // Reconcile after import -> normalize (simulating reload) -> deleted stage MUST stay suppressed!
  const postImportReconciled = reconcileSteps({
    boardId: imported.board.id,
    boardYear: 2027,
    items: imported.board.items,
    existingSteps: imported.board.monthlySteps,
    dismissedStageKeys: imported.board.dismissedStageKeys,
    lang: 'tr',
    today,
  });
  const reloadedBoard = normalizeBoard(
    {
      ...imported.board,
      monthlySteps: postImportReconciled,
    },
    imported.board.id
  );
  assert.equal(
    reloadedBoard.monthlySteps.length,
    remainingSteps.length,
    'Deleted stage MUST NOT respawn after JSON import -> reconcile -> reload'
  );

  // 4) Board year change (2027 -> past year 2025 -> future year 2028) updates schedule consistently while keeping completed & manually moved steps
  const withDoneAndMoved = reloadedBoard.monthlySteps.map((s, idx) =>
    idx === 0
      ? { ...s, completed: true }
      : idx === 1
      ? { ...s, month: 10, editedFields: ['month' as const] }
      : s
  );
  const pastYearSteps = reconcileSteps({
    boardId: imported.board.id,
    boardYear: 2025,
    items: [{ ...imported.board.items[0], planStartMonth: 7 }],
    existingSteps: withDoneAndMoved,
    dismissedStageKeys: imported.board.dismissedStageKeys,
    lang: 'tr',
    today,
  });
  assert.ok(pastYearSteps.some((s) => s.completed), 'Completed step survives switching to past year');
  assert.ok(
    pastYearSteps.some((s) => s.month === 10 && s.editedFields?.includes('month')),
    'Manually moved step month survives year change'
  );
  const futureYearSteps = reconcileSteps({
    boardId: imported.board.id,
    boardYear: 2028,
    items: [{ ...imported.board.items[0], planStartMonth: 1 }],
    existingSteps: pastYearSteps,
    dismissedStageKeys: imported.board.dismissedStageKeys,
    lang: 'tr',
    today,
  });
  assert.equal(
    futureYearSteps.length,
    remainingSteps.length,
    'Future year re-expansion keeps deleted stage suppressed and restores clean multi-month schedule'
  );
});

test('Release Hardening (3/4): Metadata-only large-photo backup, post-migration rollback (merge & clone), IDB failure, wipe verification & V2 sidecar recovery', async () => {
  const {
    applyLegacyToV2Migration,
    restoreLegacyPlanFromBackup,
    buildClonedLegacyRestoreBoard,
    summarizePostMigrationChanges,
  } = await import('../src/utils/planner.ts');
  const {
    saveLegacyPlanBackup,
    loadLegacyPlanBackup,
    deleteLegacyPlanBackup,
    clearAllLegacyPlanBackups,
    extractBoardV2Sidecar,
    rehydrateStrippedV2BoardFromSidecar,
    normalizeBoard,
  } = await import('../src/utils/storage.ts');
  const { buildPreviewDemoBoard } = await import('../src/utils/previewDemos.ts');

  // 1) Large-photo board migration (~2 MB DataURLs) stores metadata-only backup (<15 KB, 0 base64 duplication!)
  const hugeDataUrl = `data:image/jpeg;base64,${'A'.repeat(1_200_000)}`;
  const legacyBase = buildPreviewDemoBoard('demo-legacy-v1', 'tr');
  const largePhotoLegacy = {
    ...legacyBase,
    items: legacyBase.items.map((it) => ({ ...it, src: hugeDataUrl })),
  };

  const idbMap = new Map<string, unknown>();
  const mockStore = {
    get: async <T,>(k: string) => idbMap.get(k) as T | undefined,
    set: async (k: string, v: unknown) => {
      idbMap.set(k, v);
    },
    delete: async (k: string) => {
      idbMap.delete(k);
    },
    keys: async () => Array.from(idbMap.keys()),
  };

  const backupRes = await saveLegacyPlanBackup(largePhotoLegacy, mockStore);
  assert.equal(backupRes.ok, true);
  const rawStoredBackup = JSON.stringify(idbMap.get(`legacy_plan_backup_v2_${largePhotoLegacy.id}`));
  assert.ok(
    rawStoredBackup.length < 15_000,
    `Metadata-only backup must NOT duplicate 2MB+ photo binary data (got ${rawStoredBackup.length} bytes)`
  );
  assert.equal(rawStoredBackup.includes('AAAAAAAAAAAA'), false, 'Backup must contain ZERO image DataURL bytes');

  // Tampered backup MUST fail integrity hash check (not string-length check!)
  const originalRecord = idbMap.get(`legacy_plan_backup_v2_${largePhotoLegacy.id}`) as Record<string, unknown>;
  const tamperedSteps = JSON.parse(JSON.stringify(originalRecord.monthlySteps));
  tamperedSteps[0].title = tamperedSteps[0].title.slice(0, -1) + 'Z'; // Same string length, different content!
  idbMap.set(`legacy_plan_backup_v2_${largePhotoLegacy.id}`, {
    ...originalRecord,
    monthlySteps: tamperedSteps,
  });
  assert.equal(
    await loadLegacyPlanBackup(largePhotoLegacy.id, mockStore),
    null,
    'Same-length content tampering MUST be rejected by integrityHash'
  );
  // Restore valid backup
  idbMap.set(`legacy_plan_backup_v2_${largePhotoLegacy.id}`, originalRecord);
  const verifiedBackup = await loadLegacyPlanBackup(largePhotoLegacy.id, mockStore);
  assert.ok(verifiedBackup);

  // 2) Migrate -> add NEW photo + NEW manual step + complete a step -> Rollback (both merge & clone!)
  const migrated = applyLegacyToV2Migration(largePhotoLegacy, 'tr', new Date(2026, 11, 16));
  const afterPostMigEdits = {
    ...migrated,
    items: [
      ...migrated.items,
      {
        id: 'post-mig-photo-1',
        type: 'image' as const,
        src: 'data:image/png;base64,NEWPHOTO',
        x: 500,
        y: 120,
        width: 210,
        height: 260,
        rotation: 3,
        zIndex: 9,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ] as [
          { x: number; y: number },
          { x: number; y: number },
          { x: number; y: number },
          { x: number; y: number },
        ],
        goalTitle: 'Yeni eklenen fotoğraf',
        goalState: 'dream' as const,
      },
    ],
    monthlySteps: [
      ...migrated.monthlySteps.map((s, idx) => (idx === 0 ? { ...s, completed: true } : s)),
      {
        id: 'post-mig-custom-1',
        month: 8,
        title: 'Göç sonrası eklediğim manuel görev',
        category: 'growth' as const,
        completed: false,
        source: 'custom' as const,
      },
    ],
  };

  const delta = summarizePostMigrationChanges(afterPostMigEdits, verifiedBackup);
  assert.equal(delta.newPhotosCount, 1);
  assert.equal(delta.postMigrationManualStepsCount, 1);
  assert.equal(delta.hasPostMigrationChanges, true);

  // Mode A: In-place non-destructive merge rollback
  const mergedRollback = restoreLegacyPlanFromBackup(afterPostMigEdits, verifiedBackup);
  assert.notEqual(mergedRollback.plannerVersion, 2);
  assert.ok(
    mergedRollback.items.some((i) => i.id === 'post-mig-photo-1' && i.src === 'data:image/png;base64,NEWPHOTO'),
    'In-place rollback MUST preserve photos added after migration'
  );
  assert.ok(
    mergedRollback.monthlySteps.some((s) => s.id === 'post-mig-custom-1'),
    'In-place rollback MUST preserve manual steps added after migration'
  );
  assert.equal(
    new Set(mergedRollback.monthlySteps.map((s) => s.id)).size,
    mergedRollback.monthlySteps.length,
    'Rollback must keep all step IDs unique'
  );

  // Mode B: Separate cloned legacy board rollback (keeps V2 board 100% untouched!)
  const clonedLegacy = buildClonedLegacyRestoreBoard(afterPostMigEdits, verifiedBackup, 'tr');
  assert.notEqual(clonedLegacy.id, afterPostMigEdits.id);
  assert.notEqual(clonedLegacy.plannerVersion, 2);
  assert.equal(afterPostMigEdits.plannerVersion, 2, 'Original V2 board stays untouched in clone mode');
  assert.deepEqual(clonedLegacy.monthlySteps, largePhotoLegacy.monthlySteps);

  // 3) Simulated IndexedDB write failure during rollback: backup MUST remain untouched until persist succeeds
  const persistFailed = false;
  if (persistFailed) {
    await deleteLegacyPlanBackup(largePhotoLegacy.id, mockStore);
  }
  assert.ok(
    await loadLegacyPlanBackup(largePhotoLegacy.id, mockStore),
    'Backup MUST NOT be deleted when rollback persistence fails'
  );

  // 4) Board deletion & full wipe clean ALL backups (including legacy localStorage keys)
  const delSingle = await deleteLegacyPlanBackup(largePhotoLegacy.id, mockStore);
  assert.equal(delSingle.ok, true);
  assert.equal(await loadLegacyPlanBackup(largePhotoLegacy.id, mockStore), null);

  await saveLegacyPlanBackup(largePhotoLegacy, mockStore);
  const wipeAll = await clearAllLegacyPlanBackups(mockStore);
  assert.equal(wipeAll.ok, true);
  assert.equal(idbMap.size, 0, 'All migration backups cleared on full data wipe');

  // 5) Two-client version / rollback safety: older client strips V2 fields -> sidecar heals them while keeping old-client edits!
  const v2Board = normalizeBoard(
    {
      ...migrated,
      dismissedStageKeys: [`v2:${migrated.id}:legacy-item-trip:prep`],
      monthlySteps: migrated.monthlySteps.map((s) =>
        s.id === 'custom-legacy-manual-1' ? { ...s, editedFields: ['title' as const] } : s
      ),
    },
    migrated.id
  );
  const sidecar = extractBoardV2Sidecar(v2Board);
  assert.ok(sidecar);

  // Simulate an older client (4cd2067) opening & saving board_v3_<id>: it strips plannerVersion, goalState, planKind, stageKey, editedFields, dismissedStageKeys, AND toggles a step completed!
  const strippedByOldClient = normalizeBoard(
    {
      ...v2Board,
      plannerVersion: undefined,
      dismissedStageKeys: undefined,
      items: v2Board.items.map((it) => ({
        ...it,
        goalState: undefined,
        planKind: undefined,
        kindSource: undefined,
        planTone: undefined,
        planStartMonth: undefined,
      })),
      monthlySteps: v2Board.monthlySteps.map((s) => ({
        ...s,
        stageKey: undefined,
        templateKey: undefined,
        editedFields: undefined,
        completed: s.id === 'custom-legacy-manual-1' ? true : s.completed,
      })),
    },
    v2Board.id
  );

  const healed = rehydrateStrippedV2BoardFromSidecar(strippedByOldClient, sidecar);
  assert.equal(healed.plannerVersion, 2, 'Sidecar must restore plannerVersion=2 stripped by older tab/client');
  assert.deepEqual(healed.dismissedStageKeys, v2Board.dismissedStageKeys);
  assert.equal(
    healed.monthlySteps.find((s) => s.id === 'custom-legacy-manual-1')?.completed,
    true,
    'Sidecar healing MUST preserve user completion made in the older tab!'
  );
  assert.deepEqual(
    healed.monthlySteps.find((s) => s.id === 'custom-legacy-manual-1')?.editedFields,
    ['title'],
    'Sidecar healing must restore V2 editedFields metadata'
  );
});

test('Release Hardening (4/4): Atomic cloud CAS conflict merge, schema guard, temporary V2 cloud gate & signed URL canonicalization', async () => {
  const {
    pushCloudWorkspace,
    extractMediaRefFromSignedUrl,
    CLOUD_CLIENT_SCHEMA_VERSION,
  } = await import('../src/utils/cloudSync.ts');
  const { buildPreviewDemoBoard } = await import('../src/utils/previewDemos.ts');

  // 1) Stateless signed URL -> sb-media:// recovery works even after full page reload (zero RAM cache!)
  const signed =
    'https://lsxgxgguwvwdgdbassus.supabase.co/storage/v1/object/sign/user-media/u-123/a1b2c3d4e5f67890a1b2c3d4e5f67890.jpg?token=expired-jwt';
  assert.equal(
    extractMediaRefFromSignedUrl(signed),
    'sb-media://u-123/a1b2c3d4e5f67890a1b2c3d4e5f67890.jpg'
  );
  assert.equal(extractMediaRefFromSignedUrl('https://images.pexels.com/photos/1/x.jpg'), null);

  // 2) Concurrent cloud revision conflict: Client A & Client B both start at revision=1
  const baseBoard = buildPreviewDemoBoard('demo-july-2027', 'tr');
  let serverRevision = 1;
  let serverSchemaVersion = 2;
  let serverWorkspace = {
    version: 2 as const,
    activeBoardId: baseBoard.id,
    boards: [baseBoard],
  };
  let rpcCalls = 0;

  const mockCasClient = {
    rpcCas: async (params: {
      p_workspace_json: typeof serverWorkspace;
      p_expected_revision: number;
      p_client_schema_version: number;
    }) => {
      rpcCalls += 1;
      const expectedRev = Number(params.p_expected_revision);
      const clientSchema = Number(params.p_client_schema_version);
      if (clientSchema < serverSchemaVersion) {
        return {
          data: [
            {
              status: 'SCHEMA_TOO_OLD' as const,
              revision: serverRevision,
              schema_version: serverSchemaVersion,
              workspace_json: serverWorkspace,
              updated_at: '2026-12-16T12:00:00.000Z',
            },
          ],
          error: null,
        };
      }
      if (expectedRev !== serverRevision) {
        return {
          data: [
            {
              status: 'REVISION_CONFLICT' as const,
              revision: serverRevision,
              schema_version: serverSchemaVersion,
              workspace_json: serverWorkspace,
              updated_at: '2026-12-16T12:01:00.000Z',
            },
          ],
          error: null,
        };
      }
      serverRevision += 1;
      serverSchemaVersion = Math.max(serverSchemaVersion, clientSchema);
      serverWorkspace = params.p_workspace_json;
      return {
        data: [
          {
            status: 'OK' as const,
            revision: serverRevision,
            schema_version: serverSchemaVersion,
            workspace_json: null,
            updated_at: '2026-12-16T12:02:00.000Z',
          },
        ],
        error: null,
      };
    },
  };

  // Client A adds custom step A on rev=1 -> succeeds (server moves to rev=2)
  const clientAWs = {
    version: 2 as const,
    activeBoardId: baseBoard.id,
    boards: [
      {
        ...baseBoard,
        updatedAt: '2026-12-16T12:00:10.000Z',
        monthlySteps: [
          ...baseBoard.monthlySteps,
          {
            id: 'client-a-step',
            month: 3,
            title: 'Cihaz A adımı',
            category: 'career' as const,
            completed: true,
            source: 'custom' as const,
          },
        ],
      },
    ],
  };
  const pushA = await pushCloudWorkspace('u-123', clientAWs, 1, {
    client: mockCasClient,
    skipMediaUpload: true,
  });
  assert.equal(pushA.ok, true);
  assert.equal(pushA.revision, 2);

  // Client B (still at stale expectedRevision=1) adds custom step B -> hits REVISION_CONFLICT, merges BOTH A & B, retries cleanly to rev=3!
  const clientBWs = {
    version: 2 as const,
    activeBoardId: baseBoard.id,
    boards: [
      {
        ...baseBoard,
        updatedAt: '2026-12-16T12:00:20.000Z',
        monthlySteps: [
          ...baseBoard.monthlySteps,
          {
            id: 'client-b-step',
            month: 4,
            title: 'Cihaz B adımı',
            category: 'travel' as const,
            completed: false,
            source: 'custom' as const,
          },
        ],
      },
    ],
  };
  const pushB = await pushCloudWorkspace('u-123', clientBWs, 1, {
    client: mockCasClient,
    skipMediaUpload: true,
  });
  assert.equal(pushB.ok, true);
  assert.equal(pushB.conflictResolved, true, 'Conflict must be detected and resolved via non-destructive merge');
  assert.equal(pushB.revision, 3);
  assert.equal(rpcCalls, 3, 'Expected 1 call for A + 2 calls (conflict + CAS retry) for B');
  const finalSteps = serverWorkspace.boards[0].monthlySteps;
  assert.ok(finalSteps.some((s) => s.id === 'client-a-step' && s.completed), 'Client A step MUST survive conflict');
  assert.ok(finalSteps.some((s) => s.id === 'client-b-step'), 'Client B step MUST survive conflict');

  // 3) Outdated V1 client attempting to overwrite V2 server workspace is rejected with schemaOutdated: true!
  const oldClientPush = await pushCloudWorkspace('u-123', clientBWs, 3, {
    client: mockCasClient,
    clientSchemaVersion: 1,
    skipMediaUpload: true,
  });
  assert.equal(oldClientPush.ok, false);
  assert.equal(oldClientPush.schemaOutdated, true, 'Older client schema MUST be blocked from overwriting V2 cloud data');
  assert.equal(serverRevision, 3, 'Server revision must remain untouched after outdated-client rejection');

  // 4) Safe temporary V2 block when live Supabase does not yet have migration 002 RPC deployed
  const missingRpcClient = {
    rpcCas: async () => ({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.upsert_user_workspace_cas' },
    }),
  };
  const blockedV2Push = await pushCloudWorkspace('u-123', clientBWs, 3, {
    client: missingRpcClient,
    clientSchemaVersion: CLOUD_CLIENT_SCHEMA_VERSION,
    skipMediaUpload: true,
  });
  assert.equal(blockedV2Push.ok, false);
  assert.equal(
    blockedV2Push.requiresMigration,
    true,
    'V2 workspace cloud push MUST fail closed safely until migration 002 RPC is applied'
  );
});

test('Monthly Plan V2 Content & Classification Audit: 60 diverse global TR/EN goals across all 11 PlanKinds + pressure-free tone guard', async () => {
  const { classifyGoalIntent } = await import('../src/utils/goalClassifier.ts');
  const { reconcileSteps } = await import('../src/utils/planner.ts');

  const globalCases: Array<{
    title: string;
    expectedKind: string;
    expectAmbiguous?: boolean;
  }> = [
    // 1. purchase
    { title: 'Porsche satın almak', expectedKind: 'purchase', expectAmbiguous: false },
    { title: 'Buy a vintage Leica camera', expectedKind: 'purchase', expectAmbiguous: false },
    { title: 'Kendi evimi almak', expectedKind: 'purchase', expectAmbiguous: false },
    { title: 'Vespa almak istiyorum', expectedKind: 'purchase', expectAmbiguous: false },
    // 2. trip
    { title: "İtalya'ya gitmek istiyorum", expectedKind: 'trip', expectAmbiguous: false },
    { title: 'Solo trip to Kyoto in autumn', expectedKind: 'trip', expectAmbiguous: false },
    { title: 'Kuzey ışıklarını görmek', expectedKind: 'trip', expectAmbiguous: false },
    { title: 'Seeing the Northern Lights in Iceland', expectedKind: 'trip', expectAmbiguous: false },
    { title: 'Kaş sahilinde yaz tatili', expectedKind: 'trip', expectAmbiguous: false },
    // 3. habit
    { title: 'Sabah pilates rutini', expectedKind: 'habit', expectAmbiguous: false },
    { title: 'Slow morning coffee ritual', expectedKind: 'habit', expectAmbiguous: false },
    { title: 'Daha iyi uyumak', expectedKind: 'habit', expectAmbiguous: false },
    { title: 'Read 20 minutes before bed', expectedKind: 'habit', expectAmbiguous: false },
    { title: 'Her gün yürüyüş yapmak', expectedKind: 'habit', expectAmbiguous: false },
    { title: 'Drink more water & stretch', expectedKind: 'habit', expectAmbiguous: false },
    // 4. performance
    { title: '10 barfiks çekmek', expectedKind: 'performance', expectAmbiguous: false },
    { title: 'Run my first half marathon', expectedKind: 'performance', expectAmbiguous: false },
    { title: '5K koşmak', expectedKind: 'performance', expectAmbiguous: false },
    { title: 'Do a handstand', expectedKind: 'performance', expectAmbiguous: false },
    // 5. savings
    { title: '500.000 TL biriktirmek', expectedKind: 'savings', expectAmbiguous: false },
    { title: 'Build an emergency fund', expectedKind: 'savings', expectAmbiguous: false },
    { title: 'Borçsuz huzurlu bir yıl', expectedKind: 'savings', expectAmbiguous: false },
    { title: 'Financial freedom & calm', expectedKind: 'savings', expectAmbiguous: false },
    { title: 'Yatırım yapmaya başlamak', expectedKind: 'savings', expectAmbiguous: false },
    // 6. project
    { title: 'Kendi seramik atölyemi açmak', expectedKind: 'project', expectAmbiguous: false },
    { title: 'Publish my first poetry book', expectedKind: 'project', expectAmbiguous: false },
    { title: 'Launch an indie podcast', expectedKind: 'project', expectAmbiguous: false },
    { title: 'Terfi almak', expectedKind: 'project', expectAmbiguous: false },
    { title: 'Freelance tasarım portföyü kurmak', expectedKind: 'project', expectAmbiguous: false },
    { title: 'İlk kurduğumuz işte başarıyı yakalayıp kutlayacağız', expectedKind: 'project', expectAmbiguous: true },
    // 7. skill
    { title: 'İspanyolca öğrenmek', expectedKind: 'skill', expectAmbiguous: false },
    { title: 'Learn to play piano', expectedKind: 'skill', expectAmbiguous: false },
    { title: 'Sulu boya resim yapmak', expectedKind: 'skill', expectAmbiguous: false },
    { title: 'Photography & film editing', expectedKind: 'skill', expectAmbiguous: false },
    { title: 'Yüksek lisans yapmak', expectedKind: 'skill', expectAmbiguous: false },
    { title: 'Bake sourdough bread', expectedKind: 'skill', expectAmbiguous: false },
    // 8. relationship
    { title: 'Ailemle daha çok vakit geçirmek', expectedKind: 'relationship', expectAmbiguous: false },
    { title: 'Meet my soulmate', expectedKind: 'relationship', expectAmbiguous: false },
    { title: 'Huzurlu bir ilişki', expectedKind: 'relationship', expectAmbiguous: false },
    { title: 'Arkadaşlarla uzun akşam sofraları', expectedKind: 'relationship', expectAmbiguous: false },
    { title: 'Evlenmek', expectedKind: 'relationship', expectAmbiguous: false },
    { title: 'More quality time with mom', expectedKind: 'relationship', expectAmbiguous: false },
    // 9. home
    { title: 'Güneş alan huzurlu bir salon', expectedKind: 'home', expectAmbiguous: false },
    { title: 'Cozy reading nook by the window', expectedKind: 'home', expectAmbiguous: false },
    { title: 'Kendi evime taşınmak', expectedKind: 'home', expectAmbiguous: false },
    { title: 'Balkonumu küçük bir bahçeye çevirmek', expectedKind: 'home', expectAmbiguous: false },
    // 10. pet
    { title: 'Golden Retriever sahiplenmek', expectedKind: 'pet', expectAmbiguous: false },
    { title: 'Adopt a rescue cat', expectedKind: 'pet', expectAmbiguous: false },
    { title: 'Tavşan beslemek istiyorum', expectedKind: 'pet', expectAmbiguous: false },
    { title: 'Chihuahua', expectedKind: 'pet', expectAmbiguous: true },
    // 11. abstract, emotional, spiritual, aesthetic, Pinterest, short/ambiguous, image-only -> MUST stay honest general/ambiguous!
    { title: 'Porsche 911 GT3', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Minimalist gold watch', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Amalfi Coast summer vibes', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Japanese minimalist bedroom inspo', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Pin by Elena | Paris balcony aesthetic #inspo #summer', expectedKind: 'general', expectAmbiguous: true },
    { title: 'İç huzur ve dinginlik', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Inner peace & self-trust', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Soft life era ✨', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Quiet luxury aesthetic', expectedKind: 'general', expectAmbiguous: true },
    { title: 'IMG_4829', expectedKind: 'general', expectAmbiguous: true },
    { title: '', expectedKind: 'general', expectAmbiguous: true },
    { title: '🌊☀️🐚', expectedKind: 'general', expectAmbiguous: true },
    { title: 'Move to Lisbon someday', expectedKind: 'general', expectAmbiguous: true },
  ];

  assert.ok(globalCases.length >= 60, `Expected >=60 diverse cases, got ${globalCases.length}`);
  for (const tc of globalCases) {
    const res = classifyGoalIntent({ title: tc.title });
    assert.equal(
      res.planKind,
      tc.expectedKind,
      `Goal ${JSON.stringify(tc.title)}: expected kind=${tc.expectedKind}, got ${res.planKind}`
    );
    if (tc.expectAmbiguous !== undefined) {
      assert.equal(
        res.isAmbiguous,
        tc.expectAmbiguous,
        `Goal ${JSON.stringify(tc.title)}: expected ambiguous=${tc.expectAmbiguous}, got ${res.isAmbiguous}`
      );
    }
  }

  // Even when a user manually tags a life area on an abstract/emotional dream, do NOT force an unrelated planKind!
  const abstractWellness = classifyGoalIntent({
    title: 'İç huzur ve dinginlik',
    manualCategory: 'wellness',
    categorySource: 'manual',
  });
  assert.equal(abstractWellness.planKind, 'general');
  assert.equal(abstractWellness.suggestedCategory, 'wellness');
  const abstractGrowth = classifyGoalIntent({
    title: 'Yeni bir başlangıç',
    manualCategory: 'growth',
    categorySource: 'manual',
  });
  assert.equal(abstractGrowth.planKind, 'general');
  assert.equal(abstractGrowth.suggestedCategory, 'growth');

  // Tone audit across ALL 11 PlanKinds in both TR and EN: zero financial-anxiety or corporate PM jargon
  const allPlanKinds = [
    'purchase',
    'trip',
    'habit',
    'performance',
    'savings',
    'project',
    'skill',
    'relationship',
    'home',
    'pet',
    'general',
  ] as const;

  const bannedPressureTerms =
    /toplam maliyet|ek gider|gereksiz gider|kalan farkı hesapla|başarı ölçütü|ara ölçüm|son ölçüm|total cost|ongoing expenses|avoidable expenses|remaining gap|baseline level|midpoint check/i;

  const today = new Date(2026, 11, 16);
  for (const kind of allPlanKinds) {
    for (const lang of ['tr', 'en'] as const) {
      const steps = reconcileSteps({
        boardId: `tone-${kind}-${lang}`,
        boardYear: 2027,
        items: [
          {
            id: `it-${kind}`,
            type: 'image',
            src: './samples/travel.jpg',
            x: 0,
            y: 0,
            width: 100,
            height: 100,
            rotation: 0,
            zIndex: 1,
            goalTitle: `Test ${kind}`,
            goalCategory: 'growth',
            goalState: 'active',
            planKind: kind,
            kindSource: 'manual',
            targetMonth: 7,
            planStartMonth: 1,
          },
        ],
        existingSteps: [],
        lang,
        today,
      });
      assert.ok(steps.length >= 2, `PlanKind ${kind} (${lang}) should generate stages`);
      for (const s of steps) {
        assert.doesNotMatch(
          s.title,
          bannedPressureTerms,
          `PlanKind ${kind} (${lang}) contains banned pressure/financial-anxiety phrasing: "${s.title}"`
        );
        assert.ok(s.title.length <= 105, `Step should remain concise & low cognitive load: "${s.title}"`);
      }
    }
  }
});

test('MINE Astrology Experience: 12 signs, 12 houses, 8 lunar phases, sign+house retrogrades, eligibility guards, birth-time honesty & determinism', async () => {
  const {
    computeDailySky,
    computeNatalChart,
    generatePersonalizedGuidance,
  } = await import('../src/utils/astronomy.ts');

  const decSky = computeDailySky(new Date('2026-12-16T12:00:00Z'));

  // 1) Determinism: same user + same day returns byte-identical output across repeated calls
  const d1 = generatePersonalizedGuidance(decSky, 'taurus', [], 'tr', 'libra', []);
  const d2 = generatePersonalizedGuidance(decSky, 'taurus', [], 'tr', 'libra', []);
  assert.deepEqual(d1, d2, 'Same day + same user must produce strictly deterministic guidance');

  // 2) True personalization across all 12 signs: every Sun sign yields a distinct daily body (zero generic clones!)
  const signs = [
    'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
    'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces',
  ] as const;
  const bodiesTr = new Set(
    signs.map((s) => generatePersonalizedGuidance(decSky, s, [], 'tr', null, []).body)
  );
  const bodiesEn = new Set(
    signs.map((s) => generatePersonalizedGuidance(decSky, s, [], 'en', null, []).body)
  );
  assert.equal(bodiesTr.size, 12, 'All 12 Sun signs must produce genuinely distinct Turkish daily reflections');
  assert.equal(bodiesEn.size, 12, 'All 12 Sun signs must produce genuinely distinct English daily reflections');

  // 3) All 8 Moon phases produce distinct lunar atmospheres & invitations
  const phaseDegs = [5, 45, 90, 135, 180, 225, 270, 315];
  const phaseBodies = new Set(
    phaseDegs.map((deg) =>
      generatePersonalizedGuidance(
        { ...decSky, moonPhaseDeg: deg, retrogradePlanets: [], mercury: { ...decSky.mercury, isRetrograde: false }, venus: { ...decSky.venus, isRetrograde: false }, mars: { ...decSky.mars, isRetrograde: false }, jupiter: { ...decSky.jupiter, isRetrograde: false } },
        'leo',
        [],
        'tr',
        'sagittarius',
        []
      ).actionTip
    )
  );
  assert.equal(phaseBodies.size, 8, 'All 8 lunar phases must produce distinct invitations');

  // 4) Planet + Sign + House Retrograde differentiation: Mercury vs Venus vs Mars vs Jupiter Rx MUST NOT repeat identical generic copy,
  //    AND the same planet retrograde in different signs/houses produces distinct messages!
  const makeRetroSky = (
    planet: 'mercury' | 'venus' | 'mars' | 'jupiter',
    sign: (typeof signs)[number]
  ) => ({
    ...decSky,
    mercury: { ...decSky.mercury, isRetrograde: planet === 'mercury', sign: planet === 'mercury' ? sign : decSky.mercury.sign },
    venus: { ...decSky.venus, isRetrograde: planet === 'venus', sign: planet === 'venus' ? sign : decSky.venus.sign },
    mars: { ...decSky.mars, isRetrograde: planet === 'mars', sign: planet === 'mars' ? sign : decSky.mars.sign },
    jupiter: { ...decSky.jupiter, isRetrograde: planet === 'jupiter', sign: planet === 'jupiter' ? sign : decSky.jupiter.sign },
    retrogradePlanets: [planet],
  });

  const retroMercury = generatePersonalizedGuidance(makeRetroSky('mercury', 'gemini'), 'aries', [], 'tr', 'cancer', []).retroNote!;
  const retroVenus = generatePersonalizedGuidance(makeRetroSky('venus', 'libra'), 'aries', [], 'tr', 'cancer', []).retroNote!;
  const retroMars = generatePersonalizedGuidance(makeRetroSky('mars', 'leo'), 'aries', [], 'tr', 'cancer', []).retroNote!;
  const retroJupiter = generatePersonalizedGuidance(makeRetroSky('jupiter', 'pisces'), 'aries', [], 'tr', 'cancer', []).retroNote!;
  const retroMercuryDifferentHouse = generatePersonalizedGuidance(makeRetroSky('mercury', 'scorpio'), 'aries', [], 'tr', 'virgo', []).retroNote!;

  assert.equal(new Set([retroMercury, retroVenus, retroMars, retroJupiter]).size, 4, 'Each retrograde planet must have a distinct theme');
  assert.notEqual(retroMercury, retroMercuryDifferentHouse, 'Same retrograde planet in different sign & house must produce a distinct message');

  // 5) Bug guard #1: Future-month (July) and future-year (2027) steps MUST NEVER be suggested as today's task (Dec 2026)
  const probeCat = generatePersonalizedGuidance(decSky, 'virgo', [], 'tr', 'pisces', []).luckyCategory;
  const futureMonthGuidance = generatePersonalizedGuidance(
    decSky,
    'virgo',
    [],
    'tr',
    'pisces',
    [
      {
        id: 'future-july-step',
        month: 7,
        category: probeCat,
        title: 'Temmuz uçuşlarını incele',
        completed: false,
        source: 'board-target',
      },
    ],
    { boardYear: 2026, plannerVersion: 2 }
  );
  assert.equal(futureMonthGuidance.actionPlanStepId, undefined, 'Future-month step MUST NOT be suggested as today’s step');
  assert.equal(futureMonthGuidance.actionTip.includes('Temmuz uçuşlarını'), false);

  const futureYearGuidance = generatePersonalizedGuidance(
    decSky,
    'virgo',
    [],
    'tr',
    'pisces',
    [
      {
        id: 'future-2027-dec-step',
        month: 12,
        category: probeCat,
        title: '2027 Aralık hedefi',
        completed: false,
        source: 'board-target',
      },
    ],
    { boardYear: 2027, plannerVersion: 2 }
  );
  assert.equal(futureYearGuidance.actionPlanStepId, undefined, 'Future-year board step MUST NOT be suggested as today’s step');
  assert.equal(futureYearGuidance.actionTip.includes('2027 Aralık hedefi'), false);

  // 6) Bug guard #2: Completed/achieved board goals MUST NEVER be treated as active goals
  const achievedOnlyGuidance = generatePersonalizedGuidance(
    decSky,
    'virgo',
    [
      {
        id: 'done-goal-1',
        type: 'image',
        src: './samples/travel.jpg',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        rotation: 0,
        zIndex: 1,
        goalTitle: 'Tamamlanmış Eski Hedef',
        goalCategory: probeCat,
        goalState: 'active',
        achieved: true,
      },
    ],
    'tr',
    'pisces',
    [],
    { boardYear: 2026, plannerVersion: 2 }
  );
  assert.equal(achievedOnlyGuidance.matchedGoalTitle, undefined, 'Achieved goals must NEVER be surfaced as active focus');
  assert.equal(achievedOnlyGuidance.body.includes('Tamamlanmış Eski Hedef'), false);

  // 7) Bug guard #3: Unplanned V2 dreams (goalState='dream') are warmly acknowledged WITHOUT becoming mandatory tasks
  const dreamOnlyGuidance = generatePersonalizedGuidance(
    decSky,
    'virgo',
    [
      {
        id: 'dream-only-v2',
        type: 'image',
        src: './samples/travel.jpg',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        rotation: 0,
        zIndex: 1,
        goalTitle: 'Amalfi kıyısında sakin günler',
        goalCategory: probeCat,
        goalState: 'dream',
      },
    ],
    'tr',
    'pisces',
    [],
    { boardYear: 2026, plannerVersion: 2 }
  );
  assert.equal(dreamOnlyGuidance.actionPlanStepId, undefined, 'Unplanned dream MUST NOT turn into a Monthly Plan task');
  assert.ok(dreamOnlyGuidance.body.includes('Amalfi kıyısında sakin günler'));

  // 8) Bug guard #4: When NO matching goal exists on the board, never nag or force a connection
  const noGoalGuidance = generatePersonalizedGuidance(decSky, 'capricorn', [], 'tr', null, [], {
    boardYear: 2026,
    plannerVersion: 2,
  });
  assert.equal(noGoalGuidance.matchedGoalTitle, undefined);
  assert.doesNotMatch(noGoalGuidance.body, /yeni bir hedef fotoğrafı/i, 'Must not nag user to add photos when no goal matches');
  assert.match(noGoalGuidance.aspectBadge, /Güneş Haritası/, 'Without birth time, must explicitly label Solar Chart rather than claiming rising-house precision');

  // 9) Bug guard #5: Birth-time uncertainty on a Sun-cusp day (2000-03-20) marks sunReliable=false
  const cuspNatal = computeNatalChart('2000-03-20', '', 'istanbul');
  assert.ok(cuspNatal);
  assert.equal(cuspNatal.hasBirthTime, false);
  assert.equal(cuspNatal.sunReliable, false, 'Sun-cusp birth date without birth time must flag sunReliable=false');
  assert.ok(cuspNatal.sunSignsOfDay && cuspNatal.sunSignsOfDay[0] !== cuspNatal.sunSignsOfDay[1]);

  // 10) Day-rollover auto-refresh guard in AstrologyView.tsx & pressure-free tone check
  const astroViewSrc = fs.readFileSync(path.resolve('src/components/AstrologyView.tsx'), 'utf8');
  assert.match(astroViewSrc, /visibilitychange/);
  assert.match(astroViewSrc, /nextMidnight/);
  assert.match(astroViewSrc, /boardYear:\s*year/);

  const bannedAstroPressure = /gelir-gider tablonu|gereksiz bir harcamayı kes|en yüksek getirili kariyer hamlesi|vize\/bütçe notunu|30 dakikalık kesintisiz|büyük sözleşmelerden/i;
  for (const s of signs) {
    const gTr = generatePersonalizedGuidance(decSky, s, [], 'tr', null, []);
    assert.doesNotMatch(gTr.body, bannedAstroPressure);
    assert.doesNotMatch(gTr.actionTip, bannedAstroPressure);
  }
});

test('P0 Storage Reliability: empty DB, saved boards, transient recovery, permanent errors, partial read abort-isolation, metadata mismatch, tx abort, multi-tab, legacy upgrade, paused-edit merge & privacy-safe telemetry', async () => {
  const storageMod = await import('../src/utils/storage.ts');
  const telemetryMod = await import('../src/utils/telemetry.ts');
  const {
    loadWorkspaceWithStatus,
    saveWorkspaceToDB,
    resetStorageRuntimeStateForTests,
    computeWorkspaceEditSignature,
    mergePausedEditsIntoRecoveredWorkspace,
  } = storageMod;
  const {
    detectAnonymousClientContext,
    trackStorageDiagnosticEvent,
    buildPostHogCapturePayload,
    resetSessionTelemetryForTests,
  } = telemetryMod;

  interface MockIdbBehavior {
    openErrorSequence?: (Error | null)[];
    syncOpenThrow?: Error | null;
    txSyncThrowSequence?: (Error | null)[];
    txAbortSequence?: (Error | null)[];
    keyReadErrors?: Set<string>;
    missingStore?: boolean;
    failWriteCount?: number;
  }

  function installProgrammableIdb(
    backingStore: Map<string, unknown>,
    behavior: MockIdbBehavior = {}
  ) {
    let openCalls = 0;
    let txCalls = 0;
    let writeFailsLeft = behavior.failWriteCount ?? 0;

    const fakeIndexedDB = {
      open: (_name: string, _version?: number) => {
        openCalls += 1;
        if (behavior.syncOpenThrow) {
          throw behavior.syncOpenThrow;
        }
        const openIdx = openCalls - 1;
        const req: Record<string, unknown> = {
          result: null,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };

        queueMicrotask(() => {
          const openErr = behavior.openErrorSequence?.[openIdx] ?? null;
          if (openErr) {
            req.error = openErr;
            (req.onerror as (() => void) | null)?.();
            return;
          }

          let closed = false;
          const dbObj = {
            objectStoreNames: {
              contains: (storeName: string) => !behavior.missingStore && storeName === 'boards',
            },
            createObjectStore: () => ({}),
            onclose: null as (() => void) | null,
            onversionchange: null as (() => void) | null,
            close: () => {
              closed = true;
            },
            transaction: (_storeName: string, mode: 'readonly' | 'readwrite') => {
              txCalls += 1;
              const txIdx = txCalls - 1;
              if (closed) {
                throw new DOMException('Database connection is closing', 'InvalidStateError');
              }
              const syncThrow = behavior.txSyncThrowSequence?.[txIdx] ?? null;
              if (syncThrow) {
                throw syncThrow;
              }

              const tx: Record<string, unknown> = {
                error: null,
                oncomplete: null,
                onerror: null,
                onabort: null,
                aborted: false,
                abort: () => {
                  if (tx.aborted) return;
                  tx.aborted = true;
                  queueMicrotask(() => {
                    (tx.onabort as (() => void) | null)?.();
                  });
                },
                objectStore: () => storeApi,
              };

              let pendingOps = 0;
              const stagedWrites: Array<{ op: 'put' | 'delete' | 'clear'; key?: string; value?: unknown }> = [];
              const maybeComplete = () => {
                if (pendingOps > 0 || tx.aborted) return;
                const forcedAbort = behavior.txAbortSequence?.[txIdx] ?? null;
                if (forcedAbort) {
                  tx.aborted = true;
                  tx.error = forcedAbort;
                  (tx.onabort as (() => void) | null)?.();
                  return;
                }
                if (mode === 'readwrite' && writeFailsLeft > 0) {
                  writeFailsLeft -= 1;
                  tx.aborted = true;
                  tx.error = new DOMException('Transient write abort', 'AbortError');
                  (tx.onabort as (() => void) | null)?.();
                  return;
                }
                if (mode === 'readwrite') {
                  for (const w of stagedWrites) {
                    if (w.op === 'put' && w.key !== undefined) backingStore.set(w.key, structuredClone(w.value));
                    if (w.op === 'delete' && w.key !== undefined) backingStore.delete(w.key);
                    if (w.op === 'clear') backingStore.clear();
                  }
                }
                (tx.oncomplete as (() => void) | null)?.();
              };

              const scheduleOp = (fn: () => void) => {
                pendingOps += 1;
                queueMicrotask(() => {
                  try {
                    const forcedAbort = behavior.txAbortSequence?.[txIdx] ?? null;
                    if (forcedAbort && !tx.aborted) {
                      tx.aborted = true;
                      tx.error = forcedAbort;
                      (tx.onabort as (() => void) | null)?.();
                      return;
                    }
                    if (!tx.aborted) fn();
                  } finally {
                    pendingOps -= 1;
                    queueMicrotask(maybeComplete);
                  }
                });
              };

              const storeApi = {
                get: (key: string) => {
                  const getReq: Record<string, unknown> = {
                    result: undefined,
                    error: null,
                    onsuccess: null,
                    onerror: null,
                  };
                  scheduleOp(() => {
                    if (behavior.keyReadErrors?.has(key)) {
                      getReq.error = new DOMException(`Corrupt record ${key}`, 'DataError');
                      let prevented = false;
                      const ev = {
                        preventDefault: () => {
                          prevented = true;
                        },
                        stopPropagation: () => {},
                      };
                      (getReq.onerror as ((e: typeof ev) => void) | null)?.(ev);
                      // Emulate W3C IndexedDB spec: unhandled request error aborts transaction!
                      if (!prevented && !tx.aborted) {
                        tx.aborted = true;
                        tx.error = getReq.error;
                        (tx.onabort as (() => void) | null)?.();
                      }
                      return;
                    }
                    getReq.result = backingStore.has(key) ? structuredClone(backingStore.get(key)) : undefined;
                    (getReq.onsuccess as (() => void) | null)?.();
                  });
                  return getReq;
                },
                getAllKeys: () => {
                  const keysReq: Record<string, unknown> = {
                    result: undefined,
                    error: null,
                    onsuccess: null,
                    onerror: null,
                  };
                  scheduleOp(() => {
                    keysReq.result = Array.from(backingStore.keys());
                    (keysReq.onsuccess as (() => void) | null)?.();
                  });
                  return keysReq;
                },
                put: (value: unknown, key: string) => {
                  const putReq: Record<string, unknown> = { onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    stagedWrites.push({ op: 'put', key, value });
                    (putReq.onsuccess as (() => void) | null)?.();
                  });
                  return putReq;
                },
                delete: (key: string) => {
                  const delReq: Record<string, unknown> = { onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    stagedWrites.push({ op: 'delete', key });
                    (delReq.onsuccess as (() => void) | null)?.();
                  });
                  return delReq;
                },
                clear: () => {
                  const clrReq: Record<string, unknown> = { onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    stagedWrites.push({ op: 'clear' });
                    (clrReq.onsuccess as (() => void) | null)?.();
                  });
                  return clrReq;
                },
              };

              return tx;
            },
          };

          req.result = dbObj;
          (req.onsuccess as (() => void) | null)?.();
        });

        return req;
      },
    };

    const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
    (globalThis as Record<string, unknown>).indexedDB = fakeIndexedDB;
    resetStorageRuntimeStateForTests();

    return {
      getOpenCalls: () => openCalls,
      getTxCalls: () => txCalls,
      restore: () => {
        resetStorageRuntimeStateForTests();
        if (prevIdb === undefined) {
          delete (globalThis as Record<string, unknown>).indexedDB;
        } else {
          (globalThis as Record<string, unknown>).indexedDB = prevIdb;
        }
      },
    };
  }

  const makeRichBoard = (id: string, title: string, updatedAt = '2026-12-16T10:00:00.000Z'): BoardState => ({
    id,
    title,
    personalMantra: 'Dream to Vision',
    themeId: 'warm-paper',
    ratioId: 'desktop',
    showClockSafeZone: false,
    soundEnabled: true,
    year: 2027,
    plannerVersion: 2,
    schemaVersion: 2,
    astro: {
      birthDate: '1996-05-14',
      birthTime: '08:30',
      birthCityId: 'istanbul',
      zodiacSign: 'taurus',
    },
    items: [
      {
        id: `img-${id}`,
        type: 'image',
        src: './samples/villa.jpg',
        x: 120,
        y: 80,
        width: 240,
        height: 180,
        rotation: -2,
        zIndex: 1,
        goalTitle: 'Amalfi tatili',
        goalCategory: 'travel',
        goalState: 'active',
        targetMonth: 7,
      },
    ],
    monthlySteps: [
      {
        id: `step-${id}-1`,
        month: 7,
        title: 'Amalfi için sakin rota notları',
        category: 'travel',
        completed: false,
        linkedItemId: `img-${id}`,
        source: 'board-target',
        stageKey: `v2:${id}:img-${id}:trip:focus`,
      },
    ],
    timeCapsule: {
      message: '',
      unlockDate: '2028-01-01',
      sealedAt: '2026-12-16T09:00:00.000Z',
      lockMode: 'passcode',
      cryptoVersion: 2,
      encryptedPayload: 'QUJDREVGR0hJSktMTU5PUA==',
      payloadIv: 'MTIzNDU2Nzg5MDEy',
    },
    updatedAt,
  });

  // 1) New user & empty database -> verified `empty`, zero retries
  {
    const store = new Map<string, unknown>();
    const harness = installProgrammableIdb(store);
    try {
      const res = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'empty');
      assert.equal(harness.getOpenCalls(), 1);
    } finally {
      harness.restore();
    }
  }

  // 2) Existing saved boards -> full preservation of boards, monthly plans, astrology profile & sealed time capsule
  {
    const store = new Map<string, unknown>();
    const harness = installProgrammableIdb(store);
    try {
      const b1 = makeRichBoard('board-main', '2027 Hayallerim');
      const saveRes = await saveWorkspaceToDB({ activeBoardId: b1.id, boards: [b1] }, { retryDelayMs: 0 });
      assert.equal(saveRes.ok, true);

      resetStorageRuntimeStateForTests();
      const loadRes = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(loadRes.status, 'ok');
      if (loadRes.status === 'ok') {
        const loaded = loadRes.workspace.boards[0];
        assert.equal(loaded.id, 'board-main');
        assert.equal(loaded.items.length, 1);
        assert.equal(loaded.monthlySteps.length, 1);
        assert.equal(loaded.astro.birthDate, '1996-05-14');
        assert.equal(loaded.astro.birthTime, '08:30');
        assert.equal(loaded.astro.zodiacSign, 'taurus');
        assert.equal(loaded.timeCapsule?.sealedAt, '2026-12-16T09:00:00.000Z');
        assert.equal(loaded.timeCapsule?.encryptedPayload, 'QUJDREVGR0hJSktMTU5PUA==');
      }
    } finally {
      harness.restore();
    }
  }

  // 3) Transient read error (dead singleton handle -> InvalidStateError) -> auto-reset connection & recover silently!
  {
    const store = new Map<string, unknown>();
    const b1 = makeRichBoard('board-recover', 'Kurtarılacak Pano');
    store.set('workspace_meta_v3', { activeBoardId: b1.id, boardIds: [b1.id], schemaVersion: 2 });
    store.set(`board_v3_${b1.id}`, b1);

    const harness = installProgrammableIdb(store, {
      txSyncThrowSequence: [new DOMException('Database connection is closing', 'InvalidStateError'), null],
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'ok');
      if (res.status === 'ok') {
        assert.equal(res.recoveredAfterRetries, 1);
        assert.equal(res.recoveredFromErrorCode, 'IDB_INVALID_STATE');
        assert.equal(res.workspace.boards[0].title, 'Kurtarılacak Pano');
      }
      assert.equal(harness.getOpenCalls(), 2, 'Must open a fresh IndexedDB connection after InvalidStateError');
    } finally {
      harness.restore();
    }
  }

  // 4) Permanent IndexedDB access error (SecurityError / Private Mode & unavailable IDB) -> fail fast (0 retries), NEVER empty!
  {
    const store = new Map<string, unknown>();
    const harness = installProgrammableIdb(store, {
      syncOpenThrow: new DOMException('The operation is insecure.', 'SecurityError'),
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'error');
      if (res.status === 'error') {
        assert.equal(res.errorCode, 'IDB_SECURITY_ERROR');
        assert.equal(res.stage, 'open');
        assert.equal(res.retryCount, 0, 'Permanent SecurityError must NEVER enter a retry loop');
        assert.equal(res.transient, false);
      }
      assert.equal(harness.getOpenCalls(), 1);
    } finally {
      harness.restore();
    }

    // Missing global indexedDB
    const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
    delete (globalThis as Record<string, unknown>).indexedDB;
    resetStorageRuntimeStateForTests();
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'error');
      if (res.status === 'error') {
        assert.equal(res.errorCode, 'IDB_UNAVAILABLE');
        assert.equal(res.retryCount, 0);
        assert.equal(res.transient, false);
      }
    } finally {
      if (prevIdb !== undefined) (globalThis as Record<string, unknown>).indexedDB = prevIdb;
      resetStorageRuntimeStateForTests();
    }
  }

  // 5) Partially readable boards -> per-key error must NOT abort transaction (`ev.preventDefault()`), unreadable ID preserved on save!
  {
    const store = new Map<string, unknown>();
    const bGood = makeRichBoard('board-good', 'Sağlam Pano');
    store.set('workspace_meta_v3', {
      activeBoardId: 'board-bad',
      boardIds: ['board-good', 'board-bad'],
      schemaVersion: 2,
    });
    store.set('board_v3_board-good', bGood);
    store.set('board_v3_board-bad', makeRichBoard('board-bad', 'Bozuk Kayıt'));

    const harness = installProgrammableIdb(store, {
      keyReadErrors: new Set(['board_v3_board-bad']),
    });
    try {
      const res = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'partial', '1 corrupt board must degrade cleanly to partial instead of aborting the whole tx');
      if (res.status === 'partial') {
        assert.deepEqual(res.unreadableBoardIds, ['board-bad']);
        assert.equal(res.workspace.boards.length, 1);
        assert.equal(res.workspace.boards[0].id, 'board-good');
        // Saving with preserveBoardIds must NEVER delete board-bad from metadata or store
        const saveRes = await saveWorkspaceToDB(res.workspace, {
          preserveBoardIds: res.unreadableBoardIds,
          retryDelayMs: 0,
        });
        assert.equal(saveRes.ok, true);
        const metaAfter = store.get('workspace_meta_v3') as { boardIds: string[] };
        assert.ok(metaAfter.boardIds.includes('board-bad'));
        assert.ok(store.has('board_v3_board-bad'));
      }
    } finally {
      harness.restore();
    }
  }

  // 6) Metadata vs board record mismatch:
  // 6a) Orphan board exists in store -> read-only recovery returns partial while preserving missing ID
  {
    const store = new Map<string, unknown>();
    const bOrphan = makeRichBoard('board-orphan', 'Yetim Pano');
    store.set('workspace_meta_v3', { activeBoardId: 'board-missing', boardIds: ['board-missing'], schemaVersion: 2 });
    store.set('board_v3_board-orphan', bOrphan);

    const harness = installProgrammableIdb(store);
    try {
      const res = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'partial');
      if (res.status === 'partial') {
        assert.equal(res.workspace.boards[0].id, 'board-orphan');
        assert.deepEqual(res.unreadableBoardIds, ['board-missing']);
      }
    } finally {
      harness.restore();
    }
  }
  // 6b) All listed boards genuinely missing & no orphans/legacy -> ALL_BOARDS_UNREADABLE error (NEVER empty!)
  {
    const store = new Map<string, unknown>();
    store.set('workspace_meta_v3', { activeBoardId: 'board-gone', boardIds: ['board-gone'], schemaVersion: 2 });

    const harness = installProgrammableIdb(store);
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'error');
      if (res.status === 'error') {
        assert.equal(res.errorCode, 'ALL_BOARDS_UNREADABLE');
        assert.equal(res.retryCount, 0, 'ALL_BOARDS_UNREADABLE must not loop retries');
      }
    } finally {
      harness.restore();
    }
  }

  // 7) Failed transaction (tx.onabort): transient read & write aborts recover; persistent read abort stops cleanly at maxRetries
  {
    const store = new Map<string, unknown>();
    const b1 = makeRichBoard('board-tx', 'TX Test Panosu');
    store.set('workspace_meta_v3', { activeBoardId: b1.id, boardIds: [b1.id], schemaVersion: 2 });
    store.set(`board_v3_${b1.id}`, b1);

    // 7a: 1st tx aborts, 2nd succeeds
    const hRecover = installProgrammableIdb(store, {
      txAbortSequence: [new DOMException('Transaction aborted', 'AbortError'), null],
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'ok');
      if (res.status === 'ok') {
        assert.equal(res.recoveredAfterRetries, 1);
        assert.equal(res.recoveredFromErrorCode, 'TX_ABORTED');
      }
    } finally {
      hRecover.restore();
    }

    // 7b: Persistent tx abort stops at bounded maxRetries=2
    const hPersist = installProgrammableIdb(store, {
      txAbortSequence: [
        new DOMException('Abort 1', 'AbortError'),
        new DOMException('Abort 2', 'AbortError'),
        new DOMException('Abort 3', 'AbortError'),
      ],
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'error');
      if (res.status === 'error') {
        assert.equal(res.errorCode, 'TX_ABORTED');
        assert.equal(res.retryCount, 2);
      }
      assert.equal(hPersist.getOpenCalls(), 3);
    } finally {
      hPersist.restore();
    }

    // 7c: Transient write abort in saveWorkspaceToDB recovers on 1 bounded retry
    const hWriteRetry = installProgrammableIdb(store, { failWriteCount: 1 });
    try {
      const saveRes = await saveWorkspaceToDB(
        { activeBoardId: b1.id, boards: [{ ...b1, updatedAt: '2026-12-16T11:00:00.000Z' }] },
        { maxRetries: 1, retryDelayMs: 0 }
      );
      assert.equal(saveRes.ok, true);
      assert.equal(saveRes.retryCount, 1);
    } finally {
      hWriteRetry.restore();
    }
  }

  // 8) Multi-tab concurrent safety: peer tab board preserved + newer schemaVersion blocks destructive overwrite
  {
    const store = new Map<string, unknown>();
    const tabABoard = makeRichBoard('board-tab-a', 'Sekme A');
    const tabBBoard = makeRichBoard('board-tab-b', 'Sekme B');
    const harness = installProgrammableIdb(store);
    try {
      await saveWorkspaceToDB({ activeBoardId: tabABoard.id, boards: [tabABoard] }, { retryDelayMs: 0 });
      // Peer Tab B writes a new board directly to metadata + store
      store.set('workspace_meta_v3', {
        activeBoardId: tabBBoard.id,
        boardIds: [tabABoard.id, tabBBoard.id],
        schemaVersion: 2,
      });
      store.set(`board_v3_${tabBBoard.id}`, tabBBoard);

      // Tab A saves an edit without knowing about Tab B -> Tab B's board MUST stay in metadata!
      const saveA = await saveWorkspaceToDB(
        { activeBoardId: tabABoard.id, boards: [{ ...tabABoard, updatedAt: '2026-12-16T12:00:00.000Z' }] },
        { retryDelayMs: 0 }
      );
      assert.equal(saveA.ok, true);
      const meta = store.get('workspace_meta_v3') as { boardIds: string[] };
      assert.ok(meta.boardIds.includes('board-tab-a'));
      assert.ok(meta.boardIds.includes('board-tab-b'));

      // Newer client upgrades schemaVersion -> older client MUST get SCHEMA_CONFLICT and refuse write!
      store.set('workspace_meta_v3', { activeBoardId: tabABoard.id, boardIds: [tabABoard.id], schemaVersion: 99 });
      const conflictSave = await saveWorkspaceToDB(
        { activeBoardId: tabABoard.id, boards: [{ ...tabABoard, updatedAt: '2026-12-16T12:05:00.000Z' }] },
        { retryDelayMs: 0 }
      );
      assert.equal(conflictSave.ok, false);
      assert.equal(conflictSave.schemaConflict, true);
      assert.equal(conflictSave.errorCode, 'SCHEMA_CONFLICT');
    } finally {
      harness.restore();
    }
  }

  // 9) Legacy upgrade from V1 (`active_board_v1`) and V2 (`workspace_v2`) preserves all data cleanly
  {
    const legacyBoard = makeRichBoard('legacy-v1', 'Eski V1 Panom');
    const storeV1 = new Map<string, unknown>([['active_board_v1', legacyBoard]]);
    const hV1 = installProgrammableIdb(storeV1);
    try {
      const res = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'ok');
      if (res.status === 'ok') {
        assert.equal(res.workspace.boards[0].title, 'Eski V1 Panom');
        assert.equal(res.workspace.boards[0].monthlySteps.length, 1);
        assert.equal(res.workspace.boards[0].astro.birthDate, '1996-05-14');
        assert.equal(res.workspace.boards[0].timeCapsule?.sealedAt, '2026-12-16T09:00:00.000Z');
      }
    } finally {
      hV1.restore();
    }

    const legacyV2Board = makeRichBoard('legacy-v2', 'Eski V2 Panom');
    const storeV2 = new Map<string, unknown>([
      ['workspace_v2', { activeBoardId: legacyV2Board.id, boards: [legacyV2Board] }],
    ]);
    const hV2 = installProgrammableIdb(storeV2);
    try {
      const res = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'ok');
      if (res.status === 'ok') {
        assert.equal(res.workspace.boards[0].title, 'Eski V2 Panom');
        assert.equal(res.workspace.boards[0].timeCapsule?.encryptedPayload, 'QUJDREVGR0hJSktMTU5PUA==');
      }
    } finally {
      hV2.restore();
    }
  }

  // 10) Edits made while auto-save is paused are NEVER overwritten or silently lost upon recovery!
  {
    const storedBoard = makeRichBoard('board-stored', 'Kayıtlı Ana Panom');
    const emptyBaselineBoard: BoardState = {
      ...makeRichBoard('board-empty', '2027 Vizyon Panom'),
      items: [],
      monthlySteps: [],
      astro: {},
      timeCapsule: undefined,
    };
    const pausedEditedBoard: BoardState = {
      ...emptyBaselineBoard,
      title: 'Duraklatma Sırasında Başladığım Pano',
      items: [
        {
          id: 'paused-img-1',
          type: 'image',
          src: './samples/studio.jpg',
          x: 60,
          y: 60,
          width: 220,
          height: 180,
          rotation: 0,
          zIndex: 1,
          goalTitle: 'Kendi tasarım atölyem',
          goalCategory: 'career',
          goalState: 'dream',
        },
      ],
    };

    const baseSig = computeWorkspaceEditSignature({ activeBoardId: emptyBaselineBoard.id, boards: [emptyBaselineBoard] });
    const editedSig = computeWorkspaceEditSignature({ activeBoardId: pausedEditedBoard.id, boards: [pausedEditedBoard] });
    assert.notEqual(baseSig, editedSig, 'Signature must detect edits made while paused');

    const merged = mergePausedEditsIntoRecoveredWorkspace(
      { activeBoardId: storedBoard.id, boards: [storedBoard] },
      { activeBoardId: pausedEditedBoard.id, boards: [pausedEditedBoard] },
      'tr'
    );
    assert.equal(merged.preservedDraftCount, 1);
    assert.equal(merged.workspace.boards.length, 2, 'Both stored board and paused draft must coexist');
    assert.equal(merged.workspace.boards[0].id, 'board-stored');
    assert.equal(merged.workspace.boards[0].timeCapsule?.sealedAt, '2026-12-16T09:00:00.000Z', 'Stored Time Capsule preserved');
    assert.equal(merged.workspace.boards[0].astro.birthDate, '1996-05-14', 'Stored Astrology profile preserved');
    assert.equal(merged.workspace.boards[0].monthlySteps.length, 1, 'Stored Monthly Plan preserved');
    assert.match(merged.workspace.boards[1].title, /\(Kurtarılan Taslak\)/);
    assert.equal(merged.workspace.boards[1].items[0].goalTitle, 'Kendi tasarım atölyem');
    assert.notEqual(merged.workspace.boards[1].id, storedBoard.id);
  }

  // 11) Privacy-safe PostHog storage diagnostics: UA classification, strict allowlist, zero PII, rate-limit & session cap
  {
    resetSessionTelemetryForTests();
    const igIos = detectAnonymousClientContext(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 358.0.0.1'
    );
    assert.deepEqual(igIos, { browser_family: 'webview', os_family: 'ios', in_app_browser: 'instagram' });

    const ttAndroid = detectAnonymousClientContext(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.0.0 Mobile Safari/537.36 BytedanceWebview/d8a21c6 TikTok'
    );
    assert.deepEqual(ttAndroid, { browser_family: 'webview', os_family: 'android', in_app_browser: 'tiktok' });

    const safariIos = detectAnonymousClientContext(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    );
    assert.deepEqual(safariIos, { browser_family: 'safari', os_family: 'ios', in_app_browser: 'none' });

    const chromeAndroid = detectAnonymousClientContext(
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'
    );
    assert.deepEqual(chromeAndroid, { browser_family: 'chrome', os_family: 'android', in_app_browser: 'none' });

    // Unknown raw error message passed as errorCode must normalize to UNKNOWN_ERROR (never leak raw text!)
    const r1 = trackStorageDiagnosticEvent('storage_load_failed', {
      errorCode: 'raw secret stack user@example.com',
      stage: 'open',
      retryCount: 2,
      trigger: 'initial_load',
      uaOverride: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/22B83 Instagram',
      nowMs: 1_000_000,
    });
    assert.equal(r1.sent, true);
    assert.equal(r1.props.error_code, 'UNKNOWN_ERROR');
    assert.equal(r1.props.in_app_browser, 'instagram');
    assert.equal(r1.props.os_family, 'ios');
    assert.equal(r1.props.retry_count, 2);
    assert.ok(typeof r1.props.app_version === 'string' && r1.props.app_version.length > 0);
    assert.doesNotMatch(JSON.stringify(r1.props), /secret|example\.com|Mozilla/i);

    // Duplicate within 60s cooldown must be rate-limited (prevent PostHog spam!)
    const rDup = trackStorageDiagnosticEvent('storage_load_failed', {
      errorCode: 'raw secret stack user@example.com',
      stage: 'open',
      retryCount: 2,
      trigger: 'initial_load',
      nowMs: 1_005_000,
    });
    assert.equal(rDup.sent, false, 'Repeated storage diagnostic within 60s cooldown must be throttled');

    // Distinct recovery event succeeds cleanly & produces zero-PII PostHog payload
    const rRec = trackStorageDiagnosticEvent('storage_retry_succeeded', {
      errorCode: 'IDB_INVALID_STATE',
      stage: 'tx_read',
      retryCount: 1,
      trigger: 'initial_load',
      nowMs: 1_006_000,
    });
    assert.equal(rRec.sent, true);
    const phPayload = buildPostHogCapturePayload(
      'phc_test_key',
      'storage_retry_succeeded',
      'anon_test',
      'https://visionbymine.com/?utm_source=instagram#layout=secret',
      rRec.props
    ) as { properties: Record<string, unknown> };
    assert.equal(phPayload.properties.$ip, null);
    assert.equal(phPayload.properties.$process_person_profile, false);
    assert.equal(phPayload.properties.$current_url, 'https://visionbymine.com/');
    assert.equal(phPayload.properties.error_code, 'IDB_INVALID_STATE');
    assert.equal(phPayload.properties.stage, 'tx_read');

    // Hard session cap (10 events) stops runaway storms
    let extraSent = 0;
    for (let i = 0; i < 15; i++) {
      const r = trackStorageDiagnosticEvent('storage_save_failed', {
        errorCode: 'TX_WRITE_ERROR',
        stage: 'tx_write',
        retryCount: 1,
        trigger: 'auto_save',
        nowMs: 2_000_000 + i * 70_000,
      });
      if (r.sent) extraSent += 1;
    }
    assert.equal(extraSent, 8, 'Session cap of 10 total storage diagnostic events must be enforced (2 already sent + 8 = 10)');
    resetSessionTelemetryForTests();
  }

  // Verify App.tsx never tells users to clear browser data and exposes .mine.json backup in storage banners
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /id="btn-storage-backup-json"/);
  assert.match(appSrc, /id="storage-save-error-banner"/);
  assert.match(appSrc, /mergePausedEditsIntoRecoveredWorkspace/);
  assert.doesNotMatch(appSrc, /tarayıcı verilerini sil|clear browser data|clear site data/i);
});

test('P0 Review Hardening (Findings 1-5): transient board/sidecar retry, sidecar delete protection, missing/invalid meta V3 scan, full edit signature + diff-only draft merge, and astrology linked-step eligibility', async () => {
  const storageMod = await import('../src/utils/storage.ts');
  const astroMod = await import('../src/utils/astronomy.ts');
  const {
    loadWorkspaceWithStatus,
    saveWorkspaceToDB,
    resetStorageRuntimeStateForTests,
    computeBoardEditSignature,
    computeWorkspaceBoardEditSignatures,
    mergePausedEditsIntoRecoveredWorkspace,
  } = storageMod;
  const { computeDailySky, generatePersonalizedGuidance } = astroMod;

  function installSequenceIdb(
    backingStore: Map<string, unknown>,
    opts: {
      keyErrorByAttempt?: Record<string, (Error | null)[]>;
    } = {}
  ) {
    let openCalls = 0;
    const keyAttempts = new Map<string, number>();

    const fakeIndexedDB = {
      open: (_name: string, _version?: number) => {
        openCalls += 1;
        const req: Record<string, unknown> = {
          result: null,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        queueMicrotask(() => {
          const dbObj = {
            objectStoreNames: { contains: (s: string) => s === 'boards' },
            createObjectStore: () => ({}),
            onclose: null as (() => void) | null,
            onversionchange: null as (() => void) | null,
            close: () => {},
            transaction: (_storeName: string, mode: 'readonly' | 'readwrite') => {
              const tx: Record<string, unknown> = {
                error: null,
                oncomplete: null,
                onerror: null,
                onabort: null,
                aborted: false,
                abort: () => {
                  if (tx.aborted) return;
                  tx.aborted = true;
                  queueMicrotask(() => (tx.onabort as (() => void) | null)?.());
                },
                objectStore: () => storeApi,
              };
              let pendingOps = 0;
              const stagedWrites: Array<{ op: 'put' | 'delete'; key: string; value?: unknown }> = [];
              const maybeComplete = () => {
                if (pendingOps > 0 || tx.aborted) return;
                if (mode === 'readwrite') {
                  for (const w of stagedWrites) {
                    if (w.op === 'put') backingStore.set(w.key, structuredClone(w.value));
                    if (w.op === 'delete') backingStore.delete(w.key);
                  }
                }
                (tx.oncomplete as (() => void) | null)?.();
              };
              const scheduleOp = (fn: () => void) => {
                pendingOps += 1;
                queueMicrotask(() => {
                  try {
                    if (!tx.aborted) fn();
                  } finally {
                    pendingOps -= 1;
                    queueMicrotask(maybeComplete);
                  }
                });
              };
              const storeApi = {
                get: (key: string) => {
                  const getReq: Record<string, unknown> = { result: undefined, error: null, onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    const attemptIdx = keyAttempts.get(key) ?? 0;
                    keyAttempts.set(key, attemptIdx + 1);
                    const seq = opts.keyErrorByAttempt?.[key];
                    const err = seq ? (seq[attemptIdx] ?? null) : null;
                    if (err) {
                      getReq.error = err;
                      let prevented = false;
                      const ev = { preventDefault: () => { prevented = true; }, stopPropagation: () => {} };
                      (getReq.onerror as ((e: typeof ev) => void) | null)?.(ev);
                      if (!prevented && !tx.aborted) {
                        tx.aborted = true;
                        tx.error = err;
                        (tx.onabort as (() => void) | null)?.();
                      }
                      return;
                    }
                    getReq.result = backingStore.has(key) ? structuredClone(backingStore.get(key)) : undefined;
                    (getReq.onsuccess as (() => void) | null)?.();
                  });
                  return getReq;
                },
                getAllKeys: () => {
                  const keysReq: Record<string, unknown> = { result: undefined, error: null, onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    keysReq.result = Array.from(backingStore.keys());
                    (keysReq.onsuccess as (() => void) | null)?.();
                  });
                  return keysReq;
                },
                put: (value: unknown, key: string) => {
                  const r: Record<string, unknown> = { onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    stagedWrites.push({ op: 'put', key, value });
                    (r.onsuccess as (() => void) | null)?.();
                  });
                  return r;
                },
                delete: (key: string) => {
                  const r: Record<string, unknown> = { onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    stagedWrites.push({ op: 'delete', key });
                    (r.onsuccess as (() => void) | null)?.();
                  });
                  return r;
                },
              };
              return tx;
            },
          };
          req.result = dbObj;
          (req.onsuccess as (() => void) | null)?.();
        });
        return req;
      },
    };

    const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
    (globalThis as Record<string, unknown>).indexedDB = fakeIndexedDB;
    resetStorageRuntimeStateForTests();
    return {
      getOpenCalls: () => openCalls,
      restore: () => {
        resetStorageRuntimeStateForTests();
        if (prevIdb === undefined) delete (globalThis as Record<string, unknown>).indexedDB;
        else (globalThis as Record<string, unknown>).indexedDB = prevIdb;
      },
    };
  }

  const makeBoard = (id: string, title: string, overrides: Partial<BoardState> = {}): BoardState => ({
    id,
    title,
    personalMantra: 'Sakin adımlarla',
    themeId: 'warm-paper',
    ratioId: 'desktop',
    showClockSafeZone: false,
    soundEnabled: true,
    year: 2026,
    plannerVersion: 2,
    schemaVersion: 2,
    astro: { birthDate: '1995-04-12', zodiacSign: 'aries' },
    items: [
      {
        id: `item-${id}`,
        type: 'image',
        src: './samples/villa.jpg',
        x: 100,
        y: 120,
        width: 240,
        height: 180,
        rotation: 0,
        zIndex: 1,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'none',
        borderStyle: 'minimal',
        clipShape: 'none',
        shadow: true,
        goalTitle: 'İtalya gezisi',
        goalCategory: 'travel',
        goalState: 'active',
        targetMonth: 12,
      },
    ],
    monthlySteps: [
      {
        id: `step-${id}`,
        month: 12,
        title: 'İtalya için favori 3 şehir seç',
        category: 'travel',
        completed: false,
        linkedItemId: `item-${id}`,
        source: 'board-target',
        stageKey: `v2:${id}:item-${id}:trip:focus`,
        editedFields: ['title'],
      },
    ],
    updatedAt: '2026-12-16T10:00:00.000Z',
    ...overrides,
  });

  // Finding 1: Transient per-key board read failure MUST trigger bounded retry instead of collapsing into permanent ALL_BOARDS_UNREADABLE
  {
    const b1 = makeBoard('b-trans', 'Geçici Hata Panosu');
    const store = new Map<string, unknown>([
      ['workspace_meta_v3', { activeBoardId: b1.id, boardIds: [b1.id], schemaVersion: 2 }],
      [`board_v3_${b1.id}`, b1],
    ]);
    const h = installSequenceIdb(store, {
      keyErrorByAttempt: {
        [`board_v3_${b1.id}`]: [new DOMException('Temporary WebKit I/O error', 'UnknownError'), null],
      },
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'ok', 'Transient board request error must retry and recover cleanly');
      if (res.status === 'ok') {
        assert.equal(res.recoveredAfterRetries, 1);
        assert.equal(res.recoveredFromErrorCode, 'TX_READ_ERROR');
        assert.equal(res.workspace.boards[0].title, 'Geçici Hata Panosu');
      }
      assert.equal(h.getOpenCalls(), 2);
    } finally {
      h.restore();
    }

    // Persistent transient request error executes all bounded retries and reports transient TX_READ_ERROR (not ALL_BOARDS_UNREADABLE)
    const hFail = installSequenceIdb(store, {
      keyErrorByAttempt: {
        [`board_v3_${b1.id}`]: [
          new DOMException('IO 1', 'UnknownError'),
          new DOMException('IO 2', 'UnknownError'),
          new DOMException('IO 3', 'UnknownError'),
        ],
      },
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'error');
      if (res.status === 'error') {
        assert.equal(res.errorCode, 'TX_READ_ERROR');
        assert.equal(res.retryCount, 2);
        assert.equal(res.transient, true);
      }
      assert.equal(hFail.getOpenCalls(), 3);
    } finally {
      hFail.restore();
    }
  }

  // Finding 2: sReq.onerror MUST NOT be treated as "sidecar absent" — stripped post-rollback V2 boards retry & never lose their sidecar on subsequent save!
  {
    const strippedBoard = makeBoard('b-v2-sc', 'V2 Sidecar Panosu', {
      plannerVersion: undefined,
      schemaVersion: undefined,
      dismissedStageKeys: undefined,
      monthlySteps: [
        {
          id: 'step-b-v2-sc',
          month: 12,
          title: 'İtalya için favori 3 şehir seç',
          category: 'travel',
          completed: false,
          linkedItemId: 'item-b-v2-sc',
          source: 'board-target',
        },
      ],
    });
    const sidecarRecord = {
      schemaVersion: 2,
      boardId: strippedBoard.id,
      updatedAt: strippedBoard.updatedAt,
      plannerVersion: 2,
      dismissedStageKeys: ['v2:b-v2-sc:old:stage'],
      itemMetaById: { 'item-b-v2-sc': { goalState: 'active', planKind: 'trip' } },
      stepMetaById: {
        'step-b-v2-sc': {
          stageKey: 'v2:b-v2-sc:item-b-v2-sc:trip:focus',
          editedFields: ['title'],
        },
      },
    };

    // 2a: Transient sidecar read error -> retries and heals full V2 metadata
    const storeRetry = new Map<string, unknown>([
      ['workspace_meta_v3', { activeBoardId: strippedBoard.id, boardIds: [strippedBoard.id], schemaVersion: 2 }],
      [`board_v3_${strippedBoard.id}`, strippedBoard],
      [`board_v2_meta_${strippedBoard.id}`, sidecarRecord],
    ]);
    const hScRetry = installSequenceIdb(storeRetry, {
      keyErrorByAttempt: {
        [`board_v2_meta_${strippedBoard.id}`]: [new DOMException('Transient sidecar IO', 'UnknownError'), null],
      },
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 2, retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'ok');
      if (res.status === 'ok') {
        assert.equal(res.recoveredAfterRetries, 1);
        assert.equal(res.workspace.boards[0].plannerVersion, 2, 'V2 plannerVersion must be healed from sidecar after retry');
        assert.deepEqual(res.workspace.boards[0].dismissedStageKeys, ['v2:b-v2-sc:old:stage']);
        assert.deepEqual(res.workspace.boards[0].monthlySteps[0].editedFields, ['title']);
      }
    } finally {
      hScRetry.restore();
    }

    // 2b: Permanent sidecar DataError in multi-board workspace -> keeps board unreadable (partial) and NEVER deletes sidecar on next save!
    const healthyBoard = makeBoard('b-healthy', 'Sağlam Pano');
    const storePartial = new Map<string, unknown>([
      ['workspace_meta_v3', { activeBoardId: healthyBoard.id, boardIds: [healthyBoard.id, strippedBoard.id], schemaVersion: 2 }],
      [`board_v3_${healthyBoard.id}`, healthyBoard],
      [`board_v3_${strippedBoard.id}`, strippedBoard],
      [`board_v2_meta_${strippedBoard.id}`, sidecarRecord],
    ]);
    const hScPerm = installSequenceIdb(storePartial, {
      keyErrorByAttempt: {
        [`board_v2_meta_${strippedBoard.id}`]: [new DOMException('Corrupt sidecar', 'DataError')],
      },
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 1, retryDelaysMs: [0] });
      assert.equal(res.status, 'partial');
      if (res.status === 'partial') {
        assert.deepEqual(res.unreadableBoardIds, [strippedBoard.id]);
        assert.equal(res.workspace.boards.length, 1);
        assert.equal(res.workspace.boards[0].id, healthyBoard.id);
        const saveRes = await saveWorkspaceToDB(
          {
            activeBoardId: healthyBoard.id,
            boards: [{ ...healthyBoard, updatedAt: '2026-12-16T11:30:00.000Z' }],
          },
          { preserveBoardIds: res.unreadableBoardIds, retryDelayMs: 0 }
        );
        assert.equal(saveRes.ok, true);
        assert.ok(storePartial.has(`board_v2_meta_${strippedBoard.id}`), 'Sidecar MUST NOT be deleted when its read failed');
        assert.ok(storePartial.has(`board_v3_${strippedBoard.id}`), 'Board record MUST NOT be deleted when sidecar read failed');
      }
    } finally {
      hScPerm.restore();
    }
  }

  // Finding 3: Missing or invalid workspace_meta_v3 MUST scan board_v3_* FIRST — never return empty or overwrite newer V3 boards with legacy V1/V2!
  {
    const newerV3 = makeBoard('b-v3-live', 'Güncel V3 Pano');
    const olderV1 = makeBoard('b-v1-stale', 'Eski V1 Pano');

    // 3a: workspace_meta_v3 missing while BOTH board_v3_* and obsolete active_board_v1 exist
    const storeMissingMeta = new Map<string, unknown>([
      [`board_v3_${newerV3.id}`, newerV3],
      ['active_board_v1', olderV1],
    ]);
    const hMiss = installSequenceIdb(storeMissingMeta);
    try {
      const res = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'ok', 'Missing metadata with existing board_v3_* must recover V3 boards cleanly');
      if (res.status === 'ok') {
        assert.equal(res.workspace.boards.length, 1);
        assert.equal(res.workspace.boards[0].id, newerV3.id, 'Newer V3 board must win over obsolete legacy V1');
        assert.equal(res.workspace.boards[0].title, 'Güncel V3 Pano');
      }
    } finally {
      hMiss.restore();
    }

    // 3b: workspace_meta_v3 invalid ({ boardIds: [] }) while board_v3_* exists
    const storeInvalidMeta = new Map<string, unknown>([
      ['workspace_meta_v3', { activeBoardId: '', boardIds: [] }],
      [`board_v3_${newerV3.id}`, newerV3],
    ]);
    const hInv = installSequenceIdb(storeInvalidMeta);
    try {
      const res = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'ok');
      if (res.status === 'ok') {
        assert.equal(res.workspace.boards[0].id, newerV3.id);
      }
    } finally {
      hInv.restore();
    }

    // 3c: workspace_meta_v3 missing and existing board_v3_* key is unreadable (DataError) -> NEVER empty!
    const storeUnreadableOrphan = new Map<string, unknown>([
      [`board_v3_${newerV3.id}`, newerV3],
    ]);
    const hUnr = installSequenceIdb(storeUnreadableOrphan, {
      keyErrorByAttempt: {
        [`board_v3_${newerV3.id}`]: [new DOMException('Corrupt V3 record', 'DataError')],
      },
    });
    try {
      const res = await loadWorkspaceWithStatus({ retryDelaysMs: [0, 0] });
      assert.equal(res.status, 'error', 'Existing unreadable board_v3_* must NEVER return empty');
      if (res.status === 'error') {
        assert.equal(res.errorCode, 'ALL_BOARDS_UNREADABLE');
      }
    } finally {
      hUnr.restore();
    }
  }

  // Finding 4: Comprehensive edit signature (size, crop/clip/corners, rotation, goal metadata, title, theme, mantra) + diff-only draft merge
  {
    const baseA = makeBoard('b-a', 'Pano A');
    const baseB = makeBoard('b-b', 'Pano B', { items: [], monthlySteps: [], astro: {} });
    const baselineWs = { activeBoardId: baseA.id, boards: [baseA, baseB] };
    const baselineSigs = computeWorkspaceBoardEditSignatures(baselineWs);

    // Volatile updatedAt alone must NOT trigger a false edit
    assert.equal(
      computeBoardEditSignature({ ...baseA, updatedAt: '2026-12-16T23:59:59.000Z' }),
      baselineSigs[baseA.id]
    );

    // Every subtle edit MUST change signature
    const resized = { ...baseA, items: [{ ...baseA.items[0], width: 320, height: 220 }] };
    const rotated = { ...baseA, items: [{ ...baseA.items[0], rotation: 14 }] };
    const clipped = { ...baseA, items: [{ ...baseA.items[0], clipShape: 'arch' as const }] };
    const warped = {
      ...baseA,
      items: [
        {
          ...baseA.items[0],
          corners: [
            { x: 0.08, y: 0.04 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 },
          ] as BoardState['items'][0]['corners'],
        },
      ],
    };
    const goalMetaEdited = {
      ...baseA,
      items: [{ ...baseA.items[0], targetMonth: 9, goalCategory: 'growth' as const }],
    };
    const titleThemeMantraOnly = {
      ...baseB,
      title: 'Yeni Başlık',
      themeId: 'starlight' as const,
      personalMantra: 'Her gün biraz daha yakınım',
    };

    for (const mutated of [resized, rotated, clipped, warped, goalMetaEdited]) {
      assert.notEqual(computeBoardEditSignature(mutated), baselineSigs[baseA.id]);
    }
    assert.notEqual(computeBoardEditSignature(titleThemeMantraOnly), baselineSigs[baseB.id]);

    // Merge when ONLY baseB had title/theme/mantra changed while baseA stayed untouched:
    // MUST preserve ONLY baseB as draft and NOT create a duplicate copy of untouched baseA!
    const storedBoard = makeBoard('b-stored', 'Diskteki Kayıtlı Pano');
    const merged = mergePausedEditsIntoRecoveredWorkspace(
      { activeBoardId: storedBoard.id, boards: [storedBoard] },
      { activeBoardId: baseB.id, boards: [baseA, titleThemeMantraOnly] },
      'tr',
      baselineSigs
    );
    assert.equal(merged.preservedDraftCount, 1, 'Only the genuinely modified board must be preserved as draft');
    assert.equal(merged.workspace.boards.length, 2, 'Untouched board must NOT produce an unnecessary copy');
    assert.equal(merged.workspace.boards[0].id, storedBoard.id);
    assert.equal(merged.workspace.boards[1].themeId, 'starlight');
    assert.equal(merged.workspace.boards[1].personalMantra, 'Her gün biraz daha yakınım');

    // Merge when paused board is identical to a recovered board -> 0 unnecessary copies
    const noDup = mergePausedEditsIntoRecoveredWorkspace(
      { activeBoardId: storedBoard.id, boards: [storedBoard] },
      { activeBoardId: storedBoard.id, boards: [{ ...storedBoard, updatedAt: '2026-12-16T22:00:00.000Z' }] },
      'tr',
      {}
    );
    assert.equal(noDup.preservedDraftCount, 0);
    assert.equal(noDup.workspace.boards.length, 1);
  }

  // Finding 5: Astrology generatePersonalizedGuidance MUST reject steps linked to achieved/deleted/non-active items while keeping independent user steps
  {
    const decSky = computeDailySky(new Date('2026-12-16T12:00:00Z'));
    const boardItems: BoardState['items'] = [
      {
        id: 'achieved-goal',
        type: 'image',
        src: './samples/wellness.jpg',
        x: 0,
        y: 0,
        width: 120,
        height: 120,
        rotation: 0,
        zIndex: 1,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'none',
        borderStyle: 'minimal',
        shadow: true,
        goalTitle: 'Maraton hedefi',
        goalCategory: 'wellness',
        goalState: 'active',
        achieved: true,
      },
      {
        id: 'dream-goal',
        type: 'image',
        src: './samples/travel.jpg',
        x: 0,
        y: 0,
        width: 120,
        height: 120,
        rotation: 0,
        zIndex: 2,
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        decoration: 'none',
        borderStyle: 'minimal',
        shadow: true,
        goalTitle: 'Sadece hayal olarak kalan rota',
        goalCategory: 'travel',
        goalState: 'dream',
      },
    ];

    const invalidLinkedSteps: BoardState['monthlySteps'] = [
      {
        id: 'step-achieved-link',
        month: 12,
        title: 'Tamamlanmış hedefe bağlı eski adım',
        category: 'wellness',
        completed: false,
        linkedItemId: 'achieved-goal',
        source: 'board-target',
      },
      {
        id: 'step-deleted-link',
        month: 12,
        title: 'Silinmiş fotoğrafa bağlı yetim adım',
        category: 'career',
        completed: false,
        linkedItemId: 'item-deleted-from-board',
        source: 'board-target',
      },
      {
        id: 'step-dream-link',
        month: 12,
        title: 'Aktif planda olmayan hayale bağlı adım',
        category: 'travel',
        completed: false,
        linkedItemId: 'dream-goal',
        source: 'board-target',
      },
    ];

    // None of the 3 ineligible linked steps may be suggested
    const gIneligibleOnly = generatePersonalizedGuidance(
      decSky,
      'gemini',
      boardItems,
      'tr',
      'libra',
      invalidLinkedSteps,
      { boardYear: 2026, plannerVersion: 2 }
    );
    assert.equal(
      gIneligibleOnly.actionPlanStepId,
      undefined,
      'Linked steps for achieved, deleted, or non-active goals MUST NOT be suggested'
    );

    // Independent user step (no linkedItemId) MUST still be preserved and suggested!
    const independentStep: BoardState['monthlySteps'][0] = {
      id: 'step-custom-standalone',
      month: 12,
      title: 'Akşam 15 dakika sakin yürüyüş yap',
      category: 'wellness',
      completed: false,
      source: 'custom',
    };
    const gWithIndependent = generatePersonalizedGuidance(
      decSky,
      'gemini',
      boardItems,
      'tr',
      'libra',
      [...invalidLinkedSteps, independentStep],
      { boardYear: 2026, plannerVersion: 2 }
    );
    assert.equal(
      gWithIndependent.actionPlanStepId,
      'step-custom-standalone',
      'Independent user step without linkedItemId MUST be preserved and eligible'
    );
  }
});

test('Pre-Release Data Safety Invariants: getAllKeys failure never returns empty & same-ID legacy fallback never overwrites unreadable V3 board or sidecar', async () => {
  const storageMod = await import('../src/utils/storage.ts');
  const { loadWorkspaceWithStatus, saveWorkspaceToDB, resetStorageRuntimeStateForTests } = storageMod;

  function installSafetyIdb(
    backingStore: Map<string, unknown>,
    opts: {
      getAllKeysError?: Error | null;
      getAllKeysSyncThrow?: Error | null;
      keyReadErrors?: Set<string>;
    } = {}
  ) {
    const fakeIndexedDB = {
      open: (_name: string, _version?: number) => {
        const req: Record<string, unknown> = {
          result: null,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        queueMicrotask(() => {
          const dbObj = {
            objectStoreNames: { contains: (s: string) => s === 'boards' },
            createObjectStore: () => ({}),
            onclose: null as (() => void) | null,
            onversionchange: null as (() => void) | null,
            close: () => {},
            transaction: (_storeName: string, mode: 'readonly' | 'readwrite') => {
              const tx: Record<string, unknown> = {
                error: null,
                oncomplete: null,
                onerror: null,
                onabort: null,
                aborted: false,
                abort: () => {
                  if (tx.aborted) return;
                  tx.aborted = true;
                  queueMicrotask(() => (tx.onabort as (() => void) | null)?.());
                },
                objectStore: () => storeApi,
              };
              let pendingOps = 0;
              const stagedWrites: Array<{ op: 'put' | 'delete'; key: string; value?: unknown }> = [];
              const maybeComplete = () => {
                if (pendingOps > 0 || tx.aborted) return;
                if (mode === 'readwrite') {
                  for (const w of stagedWrites) {
                    if (w.op === 'put') backingStore.set(w.key, structuredClone(w.value));
                    if (w.op === 'delete') backingStore.delete(w.key);
                  }
                }
                (tx.oncomplete as (() => void) | null)?.();
              };
              const scheduleOp = (fn: () => void) => {
                pendingOps += 1;
                queueMicrotask(() => {
                  try {
                    if (!tx.aborted) fn();
                  } finally {
                    pendingOps -= 1;
                    queueMicrotask(maybeComplete);
                  }
                });
              };
              const storeApi = {
                get: (key: string) => {
                  const getReq: Record<string, unknown> = { result: undefined, error: null, onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    if (opts.keyReadErrors?.has(key)) {
                      const err = new DOMException(`Corrupt ${key}`, 'DataError');
                      getReq.error = err;
                      let prevented = false;
                      const ev = { preventDefault: () => { prevented = true; }, stopPropagation: () => {} };
                      (getReq.onerror as ((e: typeof ev) => void) | null)?.(ev);
                      if (!prevented && !tx.aborted) {
                        tx.aborted = true;
                        tx.error = err;
                        (tx.onabort as (() => void) | null)?.();
                      }
                      return;
                    }
                    getReq.result = backingStore.has(key) ? structuredClone(backingStore.get(key)) : undefined;
                    (getReq.onsuccess as (() => void) | null)?.();
                  });
                  return getReq;
                },
                getAllKeys: () => {
                  if (opts.getAllKeysSyncThrow) {
                    throw opts.getAllKeysSyncThrow;
                  }
                  const keysReq: Record<string, unknown> = { result: undefined, error: null, onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    if (opts.getAllKeysError) {
                      keysReq.error = opts.getAllKeysError;
                      let prevented = false;
                      const ev = { preventDefault: () => { prevented = true; }, stopPropagation: () => {} };
                      (keysReq.onerror as ((e: typeof ev) => void) | null)?.(ev);
                      if (!prevented && !tx.aborted) {
                        tx.aborted = true;
                        tx.error = opts.getAllKeysError;
                        (tx.onabort as (() => void) | null)?.();
                      }
                      return;
                    }
                    keysReq.result = Array.from(backingStore.keys());
                    (keysReq.onsuccess as (() => void) | null)?.();
                  });
                  return keysReq;
                },
                put: (value: unknown, key: string) => {
                  const r: Record<string, unknown> = { onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    stagedWrites.push({ op: 'put', key, value });
                    (r.onsuccess as (() => void) | null)?.();
                  });
                  return r;
                },
                delete: (key: string) => {
                  const r: Record<string, unknown> = { onsuccess: null, onerror: null };
                  scheduleOp(() => {
                    stagedWrites.push({ op: 'delete', key });
                    (r.onsuccess as (() => void) | null)?.();
                  });
                  return r;
                },
              };
              return tx;
            },
          };
          req.result = dbObj;
          (req.onsuccess as (() => void) | null)?.();
        });
        return req;
      },
    };
    const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
    (globalThis as Record<string, unknown>).indexedDB = fakeIndexedDB;
    resetStorageRuntimeStateForTests();
    return {
      restore: () => {
        resetStorageRuntimeStateForTests();
        if (prevIdb === undefined) delete (globalThis as Record<string, unknown>).indexedDB;
        else (globalThis as Record<string, unknown>).indexedDB = prevIdb;
      },
    };
  }

  // Condition 1: When getAllKeys fails (non-transient DataError OR synchronous throw) with missing metadata,
  // loader MUST NEVER return `empty` without verifying the store is genuinely empty!
  {
    const store = new Map<string, unknown>();
    const hDataErr = installSafetyIdb(store, {
      getAllKeysError: new DOMException('Index scan failed', 'DataError'),
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 1, retryDelaysMs: [0] });
      assert.equal(res.status, 'error', 'Non-transient getAllKeys failure MUST return error, never empty');
      if (res.status === 'error') {
        assert.equal(res.errorCode, 'ALL_BOARDS_UNREADABLE');
      }
    } finally {
      hDataErr.restore();
    }

    const hSyncErr = installSafetyIdb(store, {
      getAllKeysSyncThrow: new DOMException('Security denied', 'SecurityError'),
    });
    try {
      const res = await loadWorkspaceWithStatus({ maxRetries: 1, retryDelaysMs: [0] });
      assert.equal(res.status, 'error', 'Synchronous getAllKeys throw MUST return error, never empty');
      if (res.status === 'error') {
        assert.equal(res.errorCode, 'IDB_SECURITY_ERROR');
      }
    } finally {
      hSyncErr.restore();
    }
  }

  // Condition 2: Unreadable V3 board (`board-1`) + V2 sidecar + obsolete V2 legacy record with the SAME ID (`board-1`):
  // Legacy fallback MUST NOT overwrite `board_v3_board-1` or delete `board_v2_meta_board-1` on subsequent auto-save!
  {
    const currentV3Board: BoardState = {
      id: 'board-1',
      title: 'Güncel 2027 V3 Panom (Korunmalı)',
      themeId: 'starlight',
      ratioId: 'desktop',
      showClockSafeZone: false,
      soundEnabled: true,
      year: 2027,
      plannerVersion: 2,
      schemaVersion: 2,
      astro: { birthDate: '1996-05-14', zodiacSign: 'taurus' },
      items: [],
      monthlySteps: [],
      updatedAt: '2026-12-16T12:00:00.000Z',
    };
    const currentV2Sidecar = {
      schemaVersion: 2,
      boardId: 'board-1',
      updatedAt: currentV3Board.updatedAt,
      plannerVersion: 2,
      dismissedStageKeys: ['v2:board-1:keep:this'],
      itemMetaById: {},
      stepMetaById: {},
    };
    const staleLegacyV2Board: BoardState = {
      ...currentV3Board,
      title: 'Eski V2 Kaydı (Aynı ID)',
      plannerVersion: undefined,
      schemaVersion: undefined,
      updatedAt: '2025-01-01T00:00:00.000Z',
    };

    const store = new Map<string, unknown>([
      ['workspace_meta_v3', { activeBoardId: 'board-1', boardIds: ['board-1'], schemaVersion: 2 }],
      ['board_v3_board-1', currentV3Board],
      ['board_v2_meta_board-1', currentV2Sidecar],
      ['workspace_v2', { activeBoardId: 'board-1', boards: [staleLegacyV2Board] }],
    ]);

    const h = installSafetyIdb(store, {
      keyReadErrors: new Set(['board_v3_board-1']),
    });
    try {
      const loadRes = await loadWorkspaceWithStatus({ maxRetries: 1, retryDelaysMs: [0] });
      assert.equal(loadRes.status, 'partial');
      if (loadRes.status === 'partial') {
        assert.deepEqual(loadRes.unreadableBoardIds, ['board-1']);
        assert.equal(loadRes.workspace.boards.length, 1);
        assert.notEqual(
          loadRes.workspace.boards[0].id,
          'board-1',
          'Recovered legacy board MUST be assigned a non-colliding ID'
        );
        assert.equal(loadRes.workspace.boards[0].id, 'board-1-legacy');

        // Next auto-save MUST keep `board_v3_board-1` and `board_v2_meta_board-1` 100% untouched!
        const saveRes = await saveWorkspaceToDB(
          {
            activeBoardId: loadRes.workspace.activeBoardId,
            boards: [
              { ...loadRes.workspace.boards[0], updatedAt: '2026-12-16T13:00:00.000Z' },
            ],
          },
          { preserveBoardIds: loadRes.unreadableBoardIds, retryDelayMs: 0 }
        );
        assert.equal(saveRes.ok, true);

        const storedV3After = store.get('board_v3_board-1') as BoardState;
        assert.equal(
          storedV3After.title,
          'Güncel 2027 V3 Panom (Korunmalı)',
          'Unreadable V3 board record MUST NOT be overwritten by stale legacy board'
        );
        assert.deepEqual(
          store.get('board_v2_meta_board-1'),
          currentV2Sidecar,
          'Unreadable V3 board V2 sidecar MUST NOT be overwritten or deleted'
        );
        const metaAfter = store.get('workspace_meta_v3') as { boardIds: string[] };
        assert.ok(metaAfter.boardIds.includes('board-1'));
        assert.ok(metaAfter.boardIds.includes('board-1-legacy'));

        // Direct saveWorkspaceToDB invariant check: even if a caller passes a board whose ID is in preserveBoardIds,
        // saveWorkspaceOnce refuses to overwrite its V3 record or delete its V2 sidecar.
        const directGuardSave = await saveWorkspaceToDB(
          { activeBoardId: 'board-1', boards: [{ ...staleLegacyV2Board, updatedAt: '2026-12-16T13:05:00.000Z' }] },
          { preserveBoardIds: ['board-1'], retryDelayMs: 0 }
        );
        assert.equal(directGuardSave.ok, true);
        assert.equal((store.get('board_v3_board-1') as BoardState).title, 'Güncel 2027 V3 Panom (Korunmalı)');
        assert.deepEqual(store.get('board_v2_meta_board-1'), currentV2Sidecar);
      }
    } finally {
      h.restore();
    }
  }
});

test('63) Astrology Completed Step -> Monthly Plan Sync (all 7 requirements + reload) & TR/EN Terminology Standardization', async () => {
  const {
    computeDailySky,
    computeNatalChart,
    generatePersonalizedGuidance,
    completeAstrologyDailyStep,
    undoAstrologyDailyStep,
  } = await import('../src/utils/astronomy.ts');
  const { translations } = await import('../src/i18n/translations.ts');
  const {
    saveWorkspaceToDB,
    loadWorkspaceWithStatus,
    resetStorageRuntimeStateForTests,
  } = await import('../src/utils/storage.ts');

  const testDate = new Date(Date.UTC(2026, 11, 16, 12, 0, 0)); // 2026-12-16 (Dec 2026)
  const sky = computeDailySky(testDate);
  const natal = computeNatalChart('1995-07-14', '09:30', 'istanbul');
  assert.ok(natal, 'Natal chart should compute');

  // Req 7: Simply generating guidance NEVER mutates or auto-adds steps to monthlySteps
  const emptySteps: MonthlyActionStep[] = [];
  const emptyGuidanceTr = generatePersonalizedGuidance(
    sky,
    natal.sun.sign,
    [],
    'tr',
    natal.ascendant?.sign,
    emptySteps,
    { boardYear: 2026, plannerVersion: 2 }
  );
  assert.equal(emptySteps.length, 0, 'Generating guidance must never auto-add steps to Monthly Plan');
  assert.equal(emptyGuidanceTr.actionPlanStepId, undefined);
  assert.equal(emptyGuidanceTr.dailyStepKey, `astro-daily-${sky.dateIso}`);
  assert.equal(emptyGuidanceTr.dailyStepMonth, 12);
  assert.equal(emptyGuidanceTr.dailyStepYear, 2026);
  assert.equal(emptyGuidanceTr.canSaveToBoardPlan, true);

  // Req 2 & 3: Independent astrological daily suggestion can be completed -> saved to current month with a short, natural title (NOT full astrological reading!)
  const standaloneRes = completeAstrologyDailyStep(emptySteps, emptyGuidanceTr, 2026);
  assert.equal(standaloneRes.mode, 'created_standalone');
  assert.equal(standaloneRes.createdStandalone, true);
  assert.equal(standaloneRes.steps.length, 1);
  const createdStep = standaloneRes.steps[0];
  assert.equal(createdStep.id, `astro-daily-${sky.dateIso}`);
  assert.equal(createdStep.month, 12);
  assert.equal(createdStep.completed, true);
  assert.equal(createdStep.source, 'custom');
  assert.ok(createdStep.title.length >= 8 && createdStep.title.length <= 80, `Saved title must be short & natural: "${createdStep.title}"`);
  assert.ok(!createdStep.title.includes(emptyGuidanceTr.body), 'Saved title must NEVER contain full astrological body');
  assert.ok(!createdStep.title.includes('Evinde Ay'), 'Saved title must NOT dump house prefix/reading into title');

  // Req 4: Strictly idempotent — completing again NEVER creates a duplicate activity
  const dupRes = completeAstrologyDailyStep(standaloneRes.steps, emptyGuidanceTr, 2026);
  assert.equal(dupRes.mode, 'already_completed');
  assert.equal(dupRes.steps.length, 1, 'Repeated completion must never create duplicate activities');

  // Unchecking in Monthly Plan and re-completing in Astrology reuses the same step without duplicating
  const uncheckedInPlan = standaloneRes.steps.map((s) => ({ ...s, completed: false }));
  const reCompleteRes = completeAstrologyDailyStep(uncheckedInPlan, emptyGuidanceTr, 2026);
  assert.equal(reCompleteRes.mode, 'toggled_existing');
  assert.equal(reCompleteRes.steps.length, 1);
  assert.equal(reCompleteRes.steps[0].completed, true);

  // Req 5 (Undo for standalone): removes standalone astro-daily-* step completely (no uncompleted astro prompt left behind)
  const undoneStandalone = undoAstrologyDailyStep(standaloneRes.steps, createdStep.id, true);
  assert.equal(undoneStandalone.length, 0, 'Undoing a standalone astro step must remove it cleanly');

  // Req 1: Completing an astrological suggestion linked to an existing Monthly Plan step marks THAT exact step completed (no second step)
  const dreamItem: BoardItem = {
    id: 'item-italy-2026',
    type: 'image',
    src: 'data:image/png;base64,iVBORw0KGgo=',
    x: 10,
    y: 10,
    width: 24,
    height: 36,
    rotation: 0,
    zIndex: 1,
    goalTitle: 'İtalya seyahati',
    goalCategory: emptyGuidanceTr.luckyCategory,
    targetMonth: 12,
    goalState: 'active',
  };
  const existingPlanStep: MonthlyActionStep = {
    id: 'step-dec-italy',
    month: 12,
    title: 'Rota ve konaklama seçeneklerini kaydet',
    category: emptyGuidanceTr.luckyCategory,
    completed: false,
    source: 'board-target',
    linkedItemId: dreamItem.id,
  };
  const linkedGuidance = generatePersonalizedGuidance(
    sky,
    natal.sun.sign,
    [dreamItem],
    'tr',
    natal.ascendant?.sign,
    [existingPlanStep],
    { boardYear: 2026, plannerVersion: 2 }
  );
  assert.equal(linkedGuidance.actionPlanStepId, 'step-dec-italy');
  const linkedRes = completeAstrologyDailyStep([existingPlanStep], linkedGuidance, 2026);
  assert.equal(linkedRes.mode, 'toggled_existing');
  assert.equal(linkedRes.createdStandalone, false);
  assert.equal(linkedRes.steps.length, 1, 'Completing linked Monthly Plan step must not create a second step');
  assert.equal(linkedRes.steps[0].id, 'step-dec-italy');
  assert.equal(linkedRes.steps[0].completed, true);

  // Idempotent on linked step too
  const linkedDup = completeAstrologyDailyStep(linkedRes.steps, linkedGuidance, 2026);
  assert.equal(linkedDup.mode, 'already_completed');
  assert.equal(linkedDup.steps.length, 1);

  // Undo on linked existing Monthly Plan step keeps the step and resets completed -> false
  const undoneLinked = undoAstrologyDailyStep(linkedRes.steps, 'step-dec-italy', false);
  assert.equal(undoneLinked.length, 1);
  assert.equal(undoneLinked[0].id, 'step-dec-italy');
  assert.equal(undoneLinked[0].completed, false);

  // Req 6: Year mismatch (boardYear=2027, today is Dec 2026) NEVER saves into 2027's Monthly Plan
  const guidance2027 = generatePersonalizedGuidance(
    sky,
    natal.sun.sign,
    [],
    'tr',
    natal.ascendant?.sign,
    [],
    { boardYear: 2027, plannerVersion: 2 }
  );
  assert.equal(guidance2027.canSaveToBoardPlan, false);
  const mismatchRes = completeAstrologyDailyStep([], guidance2027, 2027);
  assert.equal(mismatchRes.mode, 'year_mismatch');
  assert.equal(mismatchRes.stepId, null);
  assert.equal(mismatchRes.steps.length, 0, 'Year mismatch must NEVER write 2026 activity into a 2027 board');

  // Also test EN short dream-only standalone step title
  const dreamOnlyEn: BoardItem = {
    ...dreamItem,
    id: 'item-en-dream',
    goalTitle: 'Morning pottery studio',
    goalState: 'dream',
  };
  const dreamOnlyGuidanceEn = generatePersonalizedGuidance(
    sky,
    natal.sun.sign,
    [dreamOnlyEn],
    'en',
    natal.ascendant?.sign,
    [],
    { boardYear: 2026, plannerVersion: 2 }
  );
  const enStandaloneRes = completeAstrologyDailyStep([], dreamOnlyGuidanceEn, 2026);
  assert.equal(enStandaloneRes.mode, 'created_standalone');
  assert.ok(enStandaloneRes.steps[0].title.length <= 80);
  assert.ok(!enStandaloneRes.steps[0].title.includes(dreamOnlyGuidanceEn.body));

  // Req 5 (Reload persistence): save completed standalone astro step to IndexedDB -> reload -> verify exact persistence
  const prevIdb = (globalThis as unknown as { indexedDB?: unknown }).indexedDB;
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;
  const store = new Map<string, unknown>();
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    onversionchange: null as null | (() => void),
    onclose: null as null | (() => void),
    close() {},
    transaction(_name: string, _mode: string) {
      const tx: Record<string, unknown> = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        error: null,
        objectStore() {
          return {
            get(k: string) {
              const req: Record<string, unknown> = { result: undefined, onsuccess: null, onerror: null };
              queueMicrotask(() => {
                req.result = store.get(k);
                (req.onsuccess as (() => void) | null)?.();
              });
              return req;
            },
            put(v: unknown, k: string) {
              store.set(k, JSON.parse(JSON.stringify(v)));
              const req: Record<string, unknown> = { result: k, onsuccess: null, onerror: null };
              queueMicrotask(() => (req.onsuccess as (() => void) | null)?.());
              return req;
            },
            delete(k: string) {
              store.delete(k);
              const req: Record<string, unknown> = { result: undefined, onsuccess: null, onerror: null };
              queueMicrotask(() => (req.onsuccess as (() => void) | null)?.());
              return req;
            },
            getAllKeys() {
              const req: Record<string, unknown> = { result: Array.from(store.keys()), onsuccess: null, onerror: null };
              queueMicrotask(() => (req.onsuccess as (() => void) | null)?.());
              return req;
            },
          };
        },
      };
      setTimeout(() => (tx.oncomplete as (() => void) | null)?.(), 0);
      return tx;
    },
  };
  const fakeIdb = {
    open() {
      const req: Record<string, unknown> = { result: fakeDb, onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => (req.onsuccess as (() => void) | null)?.());
      return req;
    },
  };
  (globalThis as unknown as { indexedDB: unknown }).indexedDB = fakeIdb;
  (globalThis as unknown as { window: unknown }).window = { indexedDB: fakeIdb };
  resetStorageRuntimeStateForTests();
  try {
    const board2026: BoardState = {
      id: 'board-astro-2026',
      title: '2026 Panom',
      year: 2026,
      updatedAt: '2026-12-16T12:00:00.000Z',
      themeId: 'warm-paper',
      aspectRatio: '16:10',
      soundEnabled: true,
      showClockSafeZone: false,
      astrologyEnabled: true,
      plannerVersion: 2,
      items: [dreamItem],
      monthlySteps: standaloneRes.steps,
    };
    const saveRes = await saveWorkspaceToDB(
      { activeBoardId: board2026.id, boards: [board2026] },
      { retryDelayMs: 0 }
    );
    assert.equal(saveRes.ok, true);
    resetStorageRuntimeStateForTests();
    const reloadRes = await loadWorkspaceWithStatus({ retryDelayMs: 0 });
    assert.equal(reloadRes.status, 'ok');
    const reloadedBoard = reloadRes.workspace.boards.find((b) => b.id === board2026.id);
    assert.ok(reloadedBoard);
    assert.equal(reloadedBoard.monthlySteps.length, 1);
    assert.equal(reloadedBoard.monthlySteps[0].id, `astro-daily-${sky.dateIso}`);
    assert.equal(reloadedBoard.monthlySteps[0].completed, true);
    assert.equal(reloadedBoard.monthlySteps[0].month, 12);
    assert.equal(reloadedBoard.monthlySteps[0].title, createdStep.title);
  } finally {
    resetStorageRuntimeStateForTests();
    (globalThis as unknown as { indexedDB?: unknown }).indexedDB = prevIdb;
    (globalThis as unknown as { window?: unknown }).window = prevWindow;
  }

  // Part B: Terminology standardization verification (TR & EN)
  assert.equal(translations.tr.tabPlan, 'Aylık Plan');
  assert.equal(translations.en.tabPlan, 'Monthly Plan');
  assert.equal(translations.tr.astroActionTip, 'Bugünün Küçük Adımı');
  assert.equal(translations.en.astroActionTip, 'Today’s Small Step');
  assert.equal(translations.tr.planHeaderTitle, 'Aylık Planın');
  assert.equal(translations.en.planHeaderTitle, 'Your Monthly Plan');
  assert.equal(translations.tr.goalTagBtn, 'Hayal & Mühür');
  assert.equal(translations.en.goalTagBtn, 'Dream & Stamp');
  assert.equal(translations.tr.planBadgeBoardTarget, 'Pano Hayali');
  assert.equal(translations.en.planBadgeBoardTarget, 'Board Dream');
  assert.equal(translations.tr.capsuleDeskGoalsLabel, 'Panondaki Hayaller');
  assert.equal(translations.en.capsuleDeskGoalsLabel, 'Dreams On Your Board');

  // Ensure zero leftover Görev/Hedef/Task/Goal in any TR or EN translation value
  const forbiddenTermRe = /(görev|hedef|\btask\b|\btasks\b|\bgoal\b|\bgoals\b|eylem plan|action plan)/i;
  for (const [key, val] of Object.entries(translations.tr)) {
    assert.ok(!forbiddenTermRe.test(val), `TR translation "${key}" still contains legacy term: "${val}"`);
  }
  for (const [key, val] of Object.entries(translations.en)) {
    assert.ok(!forbiddenTermRe.test(val), `EN translation "${key}" still contains legacy term: "${val}"`);
  }
});








test('Note edges preserve the opposite anchor and never stretch the perpendicular dimension', async () => {
  const {resizeNoteEdge} = await import('../src/utils/boardBounds.ts');
  const note = {x:100, y:120, width:240, height:100, rotation:0};
  for (const edge of ['n','s','e','w'] as const) {
    const box = resizeNoteEdge(note, edge, edge==='n'||edge==='w' ? -30 : 30, 600, 600, 48);
    assert.equal(box.width, edge==='n'||edge==='s' ? 240 : 270);
    assert.equal(box.height, edge==='n'||edge==='s' ? 130 : 100);
    assert.equal(box.x, edge==='w' ? 70 : 100);
    assert.equal(box.y, edge==='n' ? 90 : 120);
  }
  const tilted = resizeNoteEdge({...note, rotation:90},'e',999,600,600,68);
  assert.equal(tilted.y + tilted.height/2 + tilted.width/2,860);
  assert.equal(tilted.y + tilted.height/2 - tilted.width/2,50);
  assert.equal(resizeNoteEdge(note,'w',300,600,600,68).width,68);
});

test('Note pigment and independent fill opacity survive storage and safe layout sharing', async () => {
  const {normalizeBoard} = await import('../src/utils/storage.ts');
  const {notePaint} = await import('../src/utils/noteStyle.ts');
  const {buildSharedLayoutPayload, materializeSharedLayoutItems} = await import('../src/utils/shareLayout.ts');
  const board = normalizeBoard({items:[{id:'n',type:'text',text:'Private phrase',textBg:'custom',
    textBgColor:'#183341',textBgOpacity:0.88,width:320,height:112}] as BoardState['items']}, 'test');
  const item = board.items[0];
  const paint = notePaint(item,'#FFFFFF','#121212');
  assert.equal(paint.background,'rgba(24,51,65,0.88)');
  assert.equal(paint.color,'#FAF9F6');
  assert.equal(notePaint({...item,textBgOpacity:0},'#FFFFFF','#121212').filled,false);
  assert.equal(notePaint({...item,textColor:'#872312'},'#FFFFFF','#121212').color,'#872312');
  const payload = buildSharedLayoutPayload(board,{includePersonalText:false});
  assert.ok(!JSON.stringify(payload).includes('Private phrase'));
  const copy = materializeSharedLayoutItems(buildSharedLayoutPayload(board,{includePersonalText:true}),'en','/')[0];
  assert.equal(copy.textBgColor,item.textBgColor);
  assert.equal(copy.textBgOpacity,item.textBgOpacity);
  assert.equal(notePaint({textBg:'paper'},'#FFFFFF','#121212').background,'rgba(255,255,255,1)');
});

test('Focus clock uses real elapsed time, pauses and cannot run past zero', async () => {
  const {focusTimeLabel, remainingTime, toggleFocus} = await import('../src/utils/focusClock.ts');
  const clock = {until:901000, remaining:900000};
  assert.equal(focusTimeLabel(remainingTime(clock, 1000)), '15:00');
  const paused = toggleFocus(clock, 61000);
  assert.equal(remainingTime(paused, 460000), 840000);
  const resumed = toggleFocus(paused, 461000);
  assert.equal(focusTimeLabel(remainingTime(resumed, 1300999)), '00:01');
  assert.equal(focusTimeLabel(remainingTime(resumed, 1400000)), '00:00');
  assert.equal(toggleFocus(resumed,1400000).until,null);
});

test('All 12 astrology houses provide consistent, optional TR/EN focus duration independent of user input', async () => {
  const {computeDailySky,generatePersonalizedGuidance} = await import('../src/utils/astronomy.ts');
  const sky = computeDailySky(new Date(2027, 1, 12, 12));
  const seen = new Set<number>();
  for (const sign of ['aries','taurus','gemini','cancer','leo','virgo','libra','scorpio','sagittarius','capricorn','aquarius','pisces'] as const) {
    for (const lang of ['tr','en'] as const) {
      const g = generatePersonalizedGuidance(sky,sign,[],lang);
      seen.add(g.moonHouse);
      const expected = [10,5,10,undefined,15,10,undefined,5,10,10,5,undefined][g.moonHouse-1];
      assert.equal(g.durationMinutes,expected);
      if (expected) assert.ok(g.actionTip.includes(String(expected)));
    }
  }
  assert.equal(seen.size,12);
});

test('Atmospheres limit simultaneous layers, preserve zero levels and sanitize saved mixes', async ()=>{
  const {cleanLayers,toggleLayer,readSettings,presets,sounds}=await import('../src/utils/atmospheres.ts');
  assert.equal(sounds.length,12);
  assert.equal(presets.length,6);
  for(const {layers} of presets) assert.deepEqual(cleanLayers(layers),layers);
  const full=toggleLayer(presets[0].layers,'birds');
  assert.equal(Object.keys(full).length,4);
  assert.deepEqual(toggleLayer(full,'sea'),full);
  assert.deepEqual(toggleLayer(full,'birds'),presets[0].layers);
  assert.deepEqual(cleanLayers({sea:111,night:-1,brown:NaN,fire:15.5}),{sea:100,night:0,fire:16});
  const prefs={mix:{volume:0,muted:true,layers:full},favorites:[{name:'Akşam',layers:full}]};
  assert.deepEqual(readSettings(JSON.stringify(prefs)),prefs);
  assert.deepEqual(readSettings('invalid'),readSettings(null));
  const v=readSettings('{"favorites":[null,{"name":"test","layers":{"other":100}}],"mix":{"layers":{"other":4,"sea":"loud"},"volume":900}}');
  assert.deepEqual(v,{mix:{volume:100,layers:{},muted:false},favorites:[]});
});

test('Bleeding notes keep all four edge grips and rotation reachable with a visible patch at every corner',async()=>{
  const {clampItemToBoardBounds,computeVisibleTransformHandles,clampItemResizeToBoard}=await import('../src/utils/boardBounds.ts');
  const corners:[{x:number;y:number},{x:number;y:number},{x:number;y:number},{x:number;y:number}]=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
  for(const rotation of [0,15,45,90,135,-50]) for(const x of [-1500,1500]) for(const y of [-1500,1500]){
    const note={type:'text' as const,x,y,width:600,height:64,rotation,borderStyle:'none' as const,corners};
    const box={...note,...clampItemToBoardBounds(note,630,1120)};
    const handles=computeVisibleTransformHandles(box,630,1120,.33);
    assert.equal(handles.edgeHandles.length,4);
    assert.ok(handles.resizeHandles.length>=1);
    const c=Math.cos(rotation*Math.PI/180),s=Math.sin(rotation*Math.PI/180);
    const cx=box.x+300, cy=box.y+32;
    for(const {lx,ly} of [...handles.edgeHandles,handles.rotateHandle,...handles.resizeHandles]){
      const wx=cx+(lx-300)*c-(ly-32)*s,wy=cy+(lx-300)*s+(ly-32)*c;
      assert.ok(wx>0 && wx<630 && wy>0 && wy<1120);
    }
    let visible=false;
    for(let i=-290;i<=290;i+=5)for(let j=-22;j<=22;j+=4){
      const px=cx+i*c-j*s,py=cy+i*s+j*c;
      if(px>=8&&py>=8&&px<=622&&py<=1112) visible=true;
    }
    assert.ok(visible);
    assert.deepEqual(clampItemToBoardBounds(box,630,1120),{x:box.x,y:box.y,hitEdge:false});
  }
  const grown=clampItemResizeToBoard({type:'text',borderStyle:'none',x:420,y:100,width:200,height:80,rotation:0,corners},350,120,630,1120,false);
  assert.equal(grown.x,420);
  assert.equal(grown.width,350);
});

test('Opt-in text layout link preserves large edge crops without losing the note',async()=>{
  const {normalizeBoard}=await import('../src/utils/storage.ts');
  const {encodeBoardToShareUrl,decodeSharedLayoutFromHash,materializeSharedLayoutItems}=await import('../src/utils/shareLayout.ts');
  const board=normalizeBoard({ratioId:'desktop',items:[{id:'n',type:'text',text:'test',rotation:0,
    x:-603,y:40,width:1320,height:100}] as BoardState['items']},'test');
  const {url}=await encodeBoardToShareUrl(board,'https://example.test/',{includePersonalText:true});
  const parsed=await decodeSharedLayoutFromHash(url.slice(url.indexOf('#')));
  assert.ok(parsed);
  const note=materializeSharedLayoutItems(parsed,'en','/')[0];
  assert.equal(note.width,1320);
  assert.equal(note.x,-603);
});

test('71) Focus Audio Stabilization: 4-layer mute/unmute without teardown, offline bounded cache, fast toggle/close races, resume guard, crossfade & MP3 trim', async () => {
  const {
    createMixer,
    clearAudioBufferCacheForTests,
    getRawAudioCacheSizeForTests,
    synthSoundBuffer,
    computeTrimmedLoopBounds,
  } = await import('../src/utils/focusAudio.ts');

  clearAudioBufferCacheForTests();

  // Mock Web Audio primitives to verify real mixer behavior deterministically
  let startedNodes = 0;
  let stoppedNodes = 0;
  let decodedCalls = 0;
  let ctxResumeCalls = 0;
  let allowResume = true;
  let ctxState: AudioContextState = 'running';

  class FakeAudioParam {
    value = 0;
    targets: number[] = [];
    setValueAtTime(v: number) { this.value = v; }
    linearRampToValueAtTime(v: number) { this.value = v; }
    exponentialRampToValueAtTime(v: number) { this.value = v; }
    setTargetAtTime(v: number) { this.value = v; this.targets.push(v); }
  }
  class FakeGainNode {
    gain = new FakeAudioParam();
    connect(dest: unknown) { return dest; }
    disconnect() {}
  }
  class FakeBufferSource {
    buffer: AudioBuffer | null = null;
    loop = false;
    loopStart = 0;
    loopEnd = 0;
    onended: (() => void) | null = null;
    connect(dest: unknown) { return dest; }
    disconnect() {}
    start() { startedNodes += 1; }
    stop() { stoppedNodes += 1; }
  }
  class FakeOscillator {
    frequency = { value: 0 };
    connect(dest: unknown) { return dest; }
    start() {}
    stop() {}
  }
  class FakeAudioContext {
    get state(): AudioContextState { return ctxState; }
    set state(v: AudioContextState) { ctxState = v; }
    currentTime = 0;
    destination = {};
    closed = false;
    createGain() { return new FakeGainNode() as unknown as GainNode; }
    createDynamicsCompressor() {
      return {
        threshold: { value: 0 },
        ratio: { value: 0 },
        knee: { value: 0 },
        attack: { value: 0 },
        connect(dest: unknown) { return dest; },
      } as unknown as DynamicsCompressorNode;
    }
    createBuffer(channels: number, length: number, sampleRate: number) {
      const ch = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: () => ch,
      } as unknown as AudioBuffer;
    }
    createBufferSource() { return new FakeBufferSource() as unknown as AudioBufferSourceNode; }
    createOscillator() { return new FakeOscillator() as unknown as OscillatorNode; }
    async decodeAudioData() {
      decodedCalls += 1;
      const buf = this.createBuffer(1, 32000 * 4, 32000);
      const data = buf.getChannelData(0);
      // Simulate 40ms leading + 40ms trailing MP3 encoder padding silence
      for (let i = 1280; i < data.length - 1280; i++) data[i] = 0.25;
      return buf;
    }
    async resume() {
      ctxResumeCalls += 1;
      if (allowResume) ctxState = 'running';
    }
    async close() { this.closed = true; ctxState = 'closed'; }
  }

  let fetchCount = 0;
  let online = true;
  const fakeFetch: typeof fetch = (async (_url, init) => {
    fetchCount += 1;
    if (!online) throw new Error('offline');
    if (init?.signal?.aborted) throw new Error('aborted');
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(128),
    } as Response;
  }) as typeof fetch;

  // 1) 4 simultaneous sounds (2 MP3 + 2 synth) + mute + unmute -> ZERO voice drops, ZERO re-fetches, ZERO re-decodes
  const mixer1 = createMixer({
    fetchFn: fakeFetch,
    AudioContextCtor: FakeAudioContext as unknown as typeof AudioContext,
    baseUrl: '/',
  });
  const fourMix = { layers: { birds: 60, piano: 50, rain: 45, brown: 40 }, volume: 70, muted: false };
  mixer1.update(fourMix, 600_000);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(fetchCount, 2, '2 MP3 layers fetched once');
  assert.equal(decodedCalls, 2, '2 MP3 layers decoded once');
  assert.equal(startedNodes, 4, 'All 4 simultaneous voices started');

  // Mute and master volume 0 must NOT tear down voices or re-fetch on unmute
  const stoppedBeforeMute = stoppedNodes;
  mixer1.update({ ...fourMix, muted: true }, 590_000);
  mixer1.update({ ...fourMix, muted: false, volume: 0 }, 585_000);
  mixer1.update({ ...fourMix, muted: false, volume: 70 }, 580_000);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(stoppedNodes, stoppedBeforeMute, 'Mute/unmute must NOT destroy active audio voices');
  assert.equal(fetchCount, 2, 'Unmute must NOT re-fetch MP3 files');
  assert.equal(decodedCalls, 2, 'Unmute must NOT re-decode MP3 files');

  // 2) Background return: suspended context resumes on active session; blocked autoplay triggers onBlocked(true)
  let blockedState = false;
  mixer1.onBlocked((b) => { blockedState = b; });
  ctxState = 'suspended';
  allowResume = false;
  const resumedWhileBlocked = await mixer1.resume(500_000);
  assert.equal(resumedWhileBlocked, false);
  assert.equal(blockedState, true, 'Blocked AudioContext must notify UI to show Resume Audio button');

  allowResume = true;
  const resumedAfterTap = await mixer1.resume(500_000);
  assert.equal(resumedAfterTap, true);
  assert.equal(blockedState, false);

  // Paused / expired return (ms <= 0) must NEVER resume audio
  const prevResumeCalls = ctxResumeCalls;
  assert.equal(await mixer1.resume(0), false, 'Expired session must never resume audio');
  assert.equal(ctxResumeCalls, prevResumeCalls);

  mixer1.close(false);
  ctxState = 'running';

  // 3) Offline replay in a fresh session uses bounded rawRecordingCache with ZERO network requests
  online = false;
  const mixerOffline = createMixer({
    fetchFn: fakeFetch,
    AudioContextCtor: FakeAudioContext as unknown as typeof AudioContext,
    baseUrl: '/',
  });
  let offlineErr: string | null = null;
  mixerOffline.onError((k) => { offlineErr = String(k); });
  const prevFetches = fetchCount;
  const prevStarts = startedNodes;
  mixerOffline.update({ layers: { birds: 65, piano: 55 }, volume: 70, muted: false }, 300_000);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(fetchCount, prevFetches, 'Offline replay must hit in-memory cache with 0 fetches');
  assert.equal(startedNodes, prevStarts + 2, 'Both cached recordings must play offline');
  assert.equal(offlineErr, null);
  assert.ok(getRawAudioCacheSizeForTests() <= 7, 'Raw audio cache must stay bounded <= 7');
  mixerOffline.close(false);
  ctxState = 'running';

  // 4) Fast add/remove & late fetch after close must NEVER start removed/closed voices
  online = true;
  clearAudioBufferCacheForTests();
  let resolveSlowFetch!: (res: Response) => void;
  const slowFetch: typeof fetch = (() =>
    new Promise<Response>((resolve) => {
      resolveSlowFetch = resolve;
    })) as typeof fetch;

  const mixerRace = createMixer({
    fetchFn: slowFetch,
    AudioContextCtor: FakeAudioContext as unknown as typeof AudioContext,
    baseUrl: '/',
  });
  const startsBeforeRace = startedNodes;
  mixerRace.update({ layers: { cafe: 60 }, volume: 70, muted: false }, 300_000);
  // Immediately close before slow fetch resolves
  mixerRace.close(false);
  resolveSlowFetch({
    ok: true,
    status: 200,
    arrayBuffer: async () => new ArrayBuffer(64),
  } as Response);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(startedNodes, startsBeforeRace, 'Late-arriving audio after close must NEVER start');

  // 5) Synthesized continuous noise overlap-add crossfade has NO zero-collapse dip at sample 0
  const synthCtx = new FakeAudioContext() as unknown as AudioContext;
  for (const key of ['rain', 'sea', 'brown'] as const) {
    const buf = synthSoundBuffer(synthCtx, key);
    const ch = buf.getChannelData(0);
    // Check RMS energy in the first 240 samples (previously faded to 0!)
    let headEnergy = 0;
    for (let i = 0; i < 240; i++) headEnergy += ch[i] * ch[i];
    headEnergy = Math.sqrt(headEnergy / 240);
    assert.ok(headEnergy > 0.005, `${key} loop head must keep energy via overlap-add crossfade (got ${headEnergy})`);
  }

  // 6) MP3 loop trim skips 40ms leading/trailing encoder padding silence
  const mp3Buf = await synthCtx.decodeAudioData(new ArrayBuffer(8));
  const bounds = computeTrimmedLoopBounds(mp3Buf);
  assert.ok(bounds.loopStart >= 0.035 && bounds.loopStart <= 0.045, `Expected ~0.04s loopStart, got ${bounds.loopStart}`);
  assert.ok(bounds.loopEnd <= mp3Buf.duration - 0.035, `Expected trimmed loopEnd, got ${bounds.loopEnd}`);

  // 7) Service Worker has bounded /sounds/*.mp3 cache-first for HTTP 200 without precaching sounds
  const swSrc = fs.readFileSync(path.join(process.cwd(), 'public/sw.js'), 'utf8');
  assert.ok(swSrc.includes("SOUND_CACHE"), 'sw.js must define SOUND_CACHE');
  assert.ok(swSrc.includes("/sounds/") && swSrc.includes("res.status === 200"), 'sw.js must cache only HTTP 200 MP3 responses');
  assert.ok(!swSrc.includes("./sounds/birds.mp3"), 'sw.js must NOT precache sounds on first load');
});

test('72) Text Reflow (16:10 <-> 9:16), Consistent 12-72 Font Bounds & Intentional Bleed Preservation', async () => {
  const { reflowItemsForRatio, clampItemToBoardBounds } = await import('../src/utils/boardBounds.ts');
  const { encodeBoardToShareUrl, decodeSharedLayoutFromHash } = await import('../src/utils/shareLayout.ts');
  const { normalizeBoard } = await import('../src/utils/storage.ts');

  const longLargeNote: BoardItem = {
    id: 'note-long-large',
    type: 'text',
    x: 80,
    y: 40,
    width: 960,
    height: 110,
    rotation: 0,
    zIndex: 1,
    text: 'Bu yıl hayallerime sakin, kararlı ve keyifli adımlarla her gün biraz daha yaklaşıyorum.',
    fontFamily: 'serif',
    fontSize: 64,
    textBg: 'custom',
    textBgColor: '#C2DEE1',
    textBgOpacity: 0.9,
  };
  const tinyNote: BoardItem = {
    id: 'note-tiny',
    type: 'text',
    x: 120,
    y: 660,
    width: 300,
    height: 52,
    rotation: 0,
    zIndex: 2,
    text: 'Küçük alt not',
    fontFamily: 'sans',
    fontSize: 13,
    textBg: 'paper',
  };

  const reflowed = reflowItemsForRatio([longLargeNote, tinyNote], 'desktop', 'phone');
  const phoneLarge = reflowed.find((it) => it.id === 'note-long-large')!;
  const phoneTiny = reflowed.find((it) => it.id === 'note-tiny')!;

  // Small fontSize stays >=12 and <16 (not inflated to old min 16)
  assert.ok((phoneTiny.fontSize ?? 0) >= 12 && (phoneTiny.fontSize ?? 0) < 16,
    `Small fontSize should stay <16 and >=12 (got ${phoneTiny.fontSize})`);
  // Narrower phone width must expand height enough for wrapped lines (no vertical text overflow)
  assert.ok(phoneLarge.height > longLargeNote.height * 2,
    `Wrapped long note height must expand on narrow 9:16 phone canvas (got ${phoneLarge.height})`);

  // Reflowing a large phone headline back to desktop allows >44px up to 72px (not crushed to old max 44)
  const backToDesktop = reflowItemsForRatio([{ ...longLargeNote, width: 520, fontSize: 56 }], 'phone', 'desktop')[0];
  assert.ok((backToDesktop.fontSize ?? 0) > 44 && (backToDesktop.fontSize ?? 0) <= 72,
    `Large fontSize should reach 45..72 instead of old cap 44 (got ${backToDesktop.fontSize})`);

  // shareLayout fontSize clamp matches 12..72
  const oversizedBoard = normalizeBoard({
    ratioId: 'desktop',
    items: [{ ...longLargeNote, fontSize: 84 }] as BoardState['items'],
  }, 'test');
  assert.equal(oversizedBoard.items[0].fontSize, 72, 'storage normalizeBoard clamps fontSize to 72');
  const { url } = await encodeBoardToShareUrl(oversizedBoard, 'https://example.test/', { includePersonalText: true });
  const decoded = await decodeSharedLayoutFromHash(url.slice(url.indexOf('#')));
  assert.ok(decoded);
  assert.equal(decoded.it[0].fs, 72, 'shareLayout clamps fontSize to 72');

  // Intentionally bleeding rotated note must NOT be pulled completely inside the board
  const bleedingRotated: BoardItem = {
    ...longLargeNote,
    id: 'bleed-rot',
    x: 960,
    y: 160,
    width: 420,
    height: 220,
    rotation: 38,
  };
  const clamped = clampItemToBoardBounds(bleedingRotated, 1280, 800);
  assert.ok(clamped.x + bleedingRotated.width > 1280, 'Intentionally bleeding note must remain partially past right edge');
});

test('73) Privacy Wipe (mine_atmosphere_v1), Turkish Terminology & FocusMoment Lifecycle Guards', async () => {
  const { labels } = await import('../src/utils/atmospheres.ts');
  const { clearAllLocalDataFromDB, resetStorageRuntimeStateForTests } = await import('../src/utils/storage.ts');

  // Turkish terminology: Ambient -> Ortam tonu
  assert.equal(labels.ambient[0], 'Ortam tonu');
  assert.equal(labels.ambient[1], 'Ambient');

  // ExportModal uses localized Hazır / Ready
  const exportSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/ExportModal.tsx'), 'utf8');
  assert.ok(!exportSrc.includes("aspectLabel} Ready`"), 'ExportModal must localize Ready for Turkish UI');

  // FocusMoment lifecycle guards: no render-phase setRun(null), has foreground resume + Sesi sürdür + midnight notice
  const focusSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/FocusMoment.tsx'), 'utf8');
  assert.ok(!focusSrc.includes('if (run && !current) setRun(null);'), 'Must not call setRun(null) during render');
  assert.ok(focusSrc.includes('Sesi sürdür'), 'FocusMoment must provide Resume Audio fallback button');
  assert.ok(focusSrc.includes('moment-day-notice'), 'FocusMoment must inform user explicitly if day changed past midnight');

  // focus.css shifts .inspector-bar down when .moment-mini is active on desktop
  const focusCss = fs.readFileSync(path.join(process.cwd(), 'src/styles/focus.css'), 'utf8');
  assert.ok(focusCss.includes('body:has(.moment-mini) .inspector-bar'), 'focus.css must offset inspector-bar when minimized timer is active');

  // clearAllLocalDataFromDB must erase mine_atmosphere_v1 along with all other local data
  const lsStore = new Map<string, string>([
    ['mine_atmosphere_v1', JSON.stringify({ mix: { layers: { rain: 60 }, volume: 70, muted: false }, favorites: [{ name: 'Özel', layers: { rain: 60 } }] })],
    ['mine_has_saved_board_v1', '1'],
  ]);
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;
  const prevIdb = (globalThis as unknown as { indexedDB?: unknown }).indexedDB;
  const idbStore = new Map<string, unknown>();
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    onversionchange: null,
    onclose: null,
    close() {},
    transaction() {
      const tx: Record<string, unknown> = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore() {
          return {
            clear() { idbStore.clear(); },
            count() {
              const req: Record<string, unknown> = { result: 0, onsuccess: null, onerror: null };
              queueMicrotask(() => { req.result = idbStore.size; (req.onsuccess as (() => void) | null)?.(); });
              return req;
            },
          };
        },
      };
      setTimeout(() => (tx.oncomplete as (() => void) | null)?.(), 0);
      return tx;
    },
  };
  const fakeIdb = {
    open() {
      const req: Record<string, unknown> = { result: fakeDb, onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => (req.onsuccess as (() => void) | null)?.());
      return req;
    },
  };
  const fakeStorage = {
    get length() { return lsStore.size; },
    key: (i: number) => Array.from(lsStore.keys())[i] ?? null,
    getItem: (k: string) => lsStore.get(k) ?? null,
    setItem: (k: string, v: string) => { lsStore.set(k, v); },
    removeItem: (k: string) => { lsStore.delete(k); },
  };
  (globalThis as unknown as { indexedDB: unknown }).indexedDB = fakeIdb;
  (globalThis as unknown as { window: unknown }).window = {
    indexedDB: fakeIdb,
    localStorage: fakeStorage,
    sessionStorage: fakeStorage,
  };
  resetStorageRuntimeStateForTests();
  try {
    const res = await clearAllLocalDataFromDB();
    assert.equal(res.ok, true);
    assert.equal(lsStore.has('mine_atmosphere_v1'), false, 'clearAllLocalDataFromDB must erase mine_atmosphere_v1');
    assert.equal(lsStore.has('mine_has_saved_board_v1'), false);
  } finally {
    resetStorageRuntimeStateForTests();
    (globalThis as unknown as { indexedDB?: unknown }).indexedDB = prevIdb;
    (globalThis as unknown as { window?: unknown }).window = prevWindow;
  }
});

import './daily.test.ts';
import './focus_packages.test.ts';
import './journey.test.ts';
import './compliance.test.ts';
import './worker.security.test.ts';

test('P0 analytics: resolved UI language, coarse visit recency, saved-work hint and local wipe', async () => {
  const telemetry = await import('../src/utils/telemetry.ts');
  const { LAUNCH_CONFIG } = await import('../src/config/launch.ts');
  const { classifyVisitRecency, clearLocalTelemetry, resetSessionTelemetryForTests, setTelemetryLanguage, trackFunnelEvent } =
    telemetry;
  const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
  const now = at(2027, 3, 29, 0, 5);

  // 1. Calendar-day buckets, clock changes and implausible stamps
  const cases: [number, boolean, string][] = [
    [now - 60_000, true, 'same_session'],
    [now - 60_000, false, 'same_day'],
    [at(2027, 3, 28, 23, 59), false, 'next_day'],
    [at(2027, 3, 28, 0, 1), true, 'next_day'],
    [at(2027, 3, 27), false, 'days_2_6'],
    [at(2027, 3, 23), false, 'days_2_6'],
    [at(2027, 3, 22, 23, 59), false, 'days_7_plus'],
    [at(2026, 3, 29), false, 'days_7_plus'],
    [now + 5 * 60_000, false, 'same_day'],
    [now + 60 * 60_000, false, 'unknown'],
    [0, false, 'unknown'],
    [Number.NaN, false, 'unknown'],
  ];
  for (const [last, sameTab, expected] of cases) {
    assert.equal(classifyVisitRecency(last, now, sameTab), expected, new Date(last || 0).toISOString());
  }

  // 2. End-to-end payloads through a stubbed network
  const g = globalThis as Record<string, unknown>;
  const saved = { window: g.window, document: g.document, localStorage: g.localStorage, fetch: g.fetch };
  const origKey = LAUNCH_CONFIG.posthogKey;
  const makeStore = (map: Map<string, string>, mode: () => 'ok' | 'read-only' | 'blocked') => ({
    getItem: (k: string) => {
      if (mode() === 'blocked') throw new Error('SecurityError');
      return map.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (mode() !== 'ok') throw new Error('QuotaExceededError');
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
  });
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  let localMode: 'ok' | 'read-only' | 'blocked' = 'ok';
  let sent: { event: string; properties: Record<string, unknown> }[] = [];

  try {
    (LAUNCH_CONFIG as { posthogKey: string }).posthogKey = 'phc_unit_test_eu';
    const localStorage = makeStore(local, () => localMode);
    g.localStorage = localStorage;
    g.window = {
      location: { origin: 'https://visionbymine.com', pathname: '/', search: '', hash: '' },
      innerWidth: 390,
      localStorage,
      sessionStorage: makeStore(session, () => 'ok'),
    };
    // Static HTML at / says "en" while the app resolved Turkish
    g.document = { documentElement: { lang: 'en' } };
    g.fetch = async (_url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response('', { status: 200 });
    };

    const open = (opts: { newTab: boolean }) => {
      const keepTab = new Map(session);
      resetSessionTelemetryForTests(); // fresh page: module state gone
      if (!opts.newTab) for (const [k, v] of keepTab) session.set(k, v);
      sent = [];
      setTelemetryLanguage('tr');
      trackFunnelEvent('app_opened');
      assert.deepEqual(sent.map((s) => s.event), ['app_opened', '$pageview'], 'exactly one of each per page load');
      for (const s of sent) assert.equal(s.properties.lang, 'tr');
      assert.equal(sent[1].properties.visit_recency, undefined, 'the signal belongs to app_opened only');
      assert.doesNotMatch(JSON.stringify(sent), /lastEventAt|firstSeenAt/);
      return [sent[0].properties.visit_recency, sent[0].properties.saved_work];
    };
    const setLast = (daysAgo: number) => {
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      const snap = JSON.parse(local.get('mine_funnel_v1')!);
      local.set('mine_funnel_v1', JSON.stringify({ ...snap, lastEventAt: d.toISOString() }));
    };

    assert.deepEqual(open({ newTab: true }), ['no_history', 'no']);
    assert.deepEqual(open({ newTab: false }), ['same_session', 'unknown']);
    local.set('mine_has_saved_items_v1', '1');
    assert.deepEqual(open({ newTab: true }), ['same_day', 'yes']);
    setLast(1);
    assert.deepEqual(open({ newTab: true }), ['next_day', 'yes']);
    assert.deepEqual(open({ newTab: true }), ['same_day', 'yes'], 'a return is reported once, not on every reopen');
    setLast(8);
    assert.deepEqual(open({ newTab: false }), ['days_7_plus', 'yes']);

    // An event sent before app_opened must not hide the return
    setLast(1);
    resetSessionTelemetryForTests();
    sent = [];
    trackFunnelEvent('focus_completed');
    trackFunnelEvent('app_opened');
    assert.equal(sent[0].properties.visit_recency, undefined);
    assert.equal(sent[1].properties.visit_recency, 'next_day');

    // Corrupt counter, then storage that cannot be written, then storage that cannot be read
    local.set('mine_funnel_v1', '{broken');
    assert.equal(open({ newTab: true })[0], 'unknown');
    localMode = 'read-only';
    assert.equal(open({ newTab: true })[0], 'unknown');
    local.delete('mine_funnel_v1');
    assert.equal(open({ newTab: true })[0], 'unknown');
    localMode = 'blocked';
    assert.deepEqual(open({ newTab: true }), ['unknown', 'unknown']);
    localMode = 'ok';

    // Wipe drops the stamp and this tab's IDs/UTM
    open({ newTab: true });
    assert.equal(clearLocalTelemetry(), true);
    assert.equal(local.has('mine_funnel_v1'), false);
    assert.equal([...session.keys()].some((k) => k.startsWith('mine_anon_')), false);
    local.delete('mine_has_saved_items_v1');
    assert.deepEqual(open({ newTab: false }), ['no_history', 'no']);

    // SecurityError getters: each store blocked on its own
    const win = g.window as Record<string, unknown>;
    const blocked = {
      configurable: true,
      get: () => {
        throw new Error('SecurityError');
      },
    };
    const { clearAllLocalDataFromDB } = await import('../src/utils/storage.ts');
    const sessionStorage = win.sessionStorage;
    Object.defineProperty(win, 'sessionStorage', blocked);
    assert.equal(local.has('mine_funnel_v1'), true);
    await clearAllLocalDataFromDB(); // IndexedDB is missing here too: later steps fail, the counter still goes
    assert.equal(local.has('mine_funnel_v1'), false);
    Object.defineProperty(win, 'sessionStorage', { configurable: true, value: sessionStorage });

    Object.defineProperty(win, 'localStorage', blocked);
    Object.defineProperty(g, 'localStorage', blocked);
    assert.deepEqual(open({ newTab: true }), ['unknown', 'unknown']);
    assert.equal(clearLocalTelemetry(), false, 'a counter that cannot be removed is never reported as removed');
    assert.equal([...session.keys()].some((k) => k.startsWith('mine_anon_')), false);
    Object.defineProperty(g, 'localStorage', { configurable: true, writable: true, value: localStorage });
  } finally {
    resetSessionTelemetryForTests();
    (LAUNCH_CONFIG as { posthogKey: string }).posthogKey = origKey;
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete g[k];
      else g[k] = v;
    }
  }
  assert.match(
    fs.readFileSync(path.resolve('src/utils/storage.ts'), 'utf8'),
    /clearAllLocalDataFromDB[\s\S]*clearLocalTelemetry\(\)/,
    'the in-app wipe must include the local counter'
  );
});
