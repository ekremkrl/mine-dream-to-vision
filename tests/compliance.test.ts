import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  deleteAccountErrorMessage,
  interpretDeleteAccountResponse,
  isDeletedUserProbeError,
  isAccountDeletionInProgress,
  waitForSyncOpsToSettle,
  __trackSyncOpForTest,
  type DeleteAccountErrorCode,
} from '../src/utils/cloudSync.ts';
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from '../src/data/legalContent.ts';
import { renderLegalPage } from '../src/utils/legalPages.ts';

const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf8');

test('account deletion: success only when the server confirms deleted:true', () => {
  assert.deepEqual(interpretDeleteAccountResponse({ ok: true, deleted: true }, null), { ok: true });
  for (const body of [{ ok: true }, { ok: true, deleted: false }, { deleted: true }, null, undefined, 'ok', {}]) {
    const r = interpretDeleteAccountResponse(body, null);
    assert.equal(r.ok, false, `body ${JSON.stringify(body)} must not count as deleted`);
    if (!r.ok) assert.equal(r.error, 'UNCONFIRMED');
  }
});

test('account deletion: HTTP and transport failures map to retry-aware errors', () => {
  const cases: [Parameters<typeof interpretDeleteAccountResponse>[1], DeleteAccountErrorCode, boolean][] = [
    [{ name: 'FunctionsHttpError', context: { status: 401 } }, 'SESSION_EXPIRED', false],
    [{ name: 'FunctionsHttpError', context: { status: 403 } }, 'SESSION_EXPIRED', false],
    [{ name: 'FunctionsHttpError', context: { status: 409 } }, 'PARTIAL_DELETE', true],
    [{ name: 'FunctionsHttpError', context: { status: 404 } }, 'SERVICE_UNAVAILABLE', true],
    [{ name: 'FunctionsFetchError' }, 'SERVICE_UNAVAILABLE', true],
    [{ name: 'FunctionsRelayError' }, 'SERVICE_UNAVAILABLE', true],
    [{ name: 'FunctionsHttpError', context: { status: 500 } }, 'DELETE_FAILED', true],
  ];
  for (const [err, code, retryable] of cases) {
    // A success-looking body must never win over an error.
    const r = interpretDeleteAccountResponse({ ok: true, deleted: true }, err);
    assert.deepEqual(r, { ok: false, error: code, retryable }, JSON.stringify(err));
  }
});

test('account deletion: failure copy never claims success, in TR and EN', () => {
  const codes: DeleteAccountErrorCode[] = [
    'CLOUD_NOT_CONFIGURED', 'NOT_SIGNED_IN', 'SESSION_EXPIRED', 'SERVICE_UNAVAILABLE',
    'PARTIAL_DELETE', 'DELETE_FAILED', 'UNCONFIRMED',
  ];
  for (const code of codes) {
    const tr = deleteAccountErrorMessage(code, true);
    const en = deleteAccountErrorMessage(code, false);
    assert.ok(tr && en);
    assert.doesNotMatch(tr, /hesabın silindi|başarıyla/i, `TR ${code}`);
    assert.doesNotMatch(en, /successfully|account (has been|was) deleted\b(?! yet)/i, `EN ${code}`);
  }
});

test('account deletion: client never deletes rows itself and never touches local boards', () => {
  const src = read('src/utils/cloudSync.ts');
  const fn = src.slice(src.indexOf('export async function deleteCloudAccount'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  assert.doesNotMatch(body, /\.from\(/, 'no direct table deletes');
  assert.doesNotMatch(body, /storage\.from|\.remove\(/, 'no direct storage deletes');
  assert.doesNotMatch(body, /clearAllLocalDataFromDB|indexedDB|localStorage\.clear/, 'local boards stay');
  const edge = read('supabase/functions/delete-account/index.ts');
  assert.match(edge, /PARTIAL_DELETE/);
  assert.match(edge, /deleted:\s*true/);
});

test('legal: TR and EN cover the same sections, and static pages match the shared source', () => {
  const privacy = read('public/privacy.html');
  const terms = read('public/terms.html');
  for (const [sections, html] of [[PRIVACY_SECTIONS, privacy], [TERMS_SECTIONS, terms]] as const) {
    for (const s of sections) {
      assert.equal(s.paragraphs.tr.length, s.paragraphs.en.length, `${s.id} paragraph parity`);
      assert.ok(s.title.tr && s.title.en);
      assert.ok(html.includes(s.title.en), `${s.id} EN title in static page`);
      assert.ok(html.includes(s.title.tr), `${s.id} TR title in static page`);
      for (const it of s.items ?? []) assert.ok(it.text.tr && it.text.en, `${s.id}/${it.label.en}`);
    }
  }
  // No certification-style compliance claims.
  for (const s of [...PRIVACY_SECTIONS, ...TERMS_SECTIONS]) {
    const all = [...s.paragraphs.tr, ...s.paragraphs.en].join(' ');
    assert.doesNotMatch(all, /(KVKK|GDPR)[- ]?(uyumlu|compliant)|fully compliant/i, s.id);
  }
});

test('privacy copy: no absolute "never leaves your device" claims for data that can sync', () => {
  const tr = read('src/i18n/translations.ts');
  assert.doesNotMatch(tr, /hiçbir sunucuya gönderilmez/);
  assert.doesNotMatch(tr, /never sent to any server/);
  assert.doesNotMatch(read('src/components/PushNotificationsPanel.tsx'), /never leaves your device/);
  assert.doesNotMatch(read('src/components/GuidedBoardModal.tsx'), /100% on-device|%100 cihaz içi/);
});

test('consumer: Pinterest independence note, no third-party sample boards, non-binding prices', () => {
  const insp = read('src/components/InspirationModal.tsx');
  assert.match(insp, /id="pinterest-rights-note"/);
  assert.match(insp, /not affiliated with or endorsed by Pinterest/);
  assert.match(insp, /Pinterest ile bağlantılı değildir/);
  const boards = insp.slice(insp.indexOf('PINTEREST_EXAMPLE_BOARDS = ['), insp.indexOf('] as const;'));
  for (const m of boards.matchAll(/url: '([^']+)'/g)) {
    assert.match(m[1], /^https:\/\/www\.pinterest\.com\/pinterest\//, `only Pinterest's own boards: ${m[1]}`);
  }
  const pro = read('src/components/ProWaitlistModal.tsx');
  assert.doesNotMatch(pro, /Planned Annual|Planned Lifetime|açık rıza/);
  assert.match(pro, /bağlayıcı değildir/);
  assert.match(pro, /not binding/);
  for (const l of ['tr', 'en']) {
    const m = JSON.parse(read(`extension/_locales/${l}/messages.json`));
    assert.ok(m.extDesc.message.length <= 132);
    assert.match(m.extDesc.message, /Pinterest ile bağlantılı değildir|Not affiliated with Pinterest/);
  }
});

test('localization: EN strings carry no Turkish, TR uses Turkish planet names and %-first percents', async () => {
  const { translations, formatPercent } = await import('../src/i18n/translations.ts');
  for (const [k, v] of Object.entries(translations.en)) {
    assert.doesNotMatch(String(v), /[ğşıĞŞİ]|\b(ve|için|panon|hayalin)\b/, `EN key ${k} contains Turkish: ${v}`);
  }
  for (const [k, v] of Object.entries(translations.tr)) {
    assert.doesNotMatch(String(v), /\b(Mercury|Venus|Jupiter|Saturn|Uranus|Neptune|Pluto)\b/, `TR key ${k}: ${v}`);
  }
  assert.equal(Object.keys(translations.tr).length, Object.keys(translations.en).length, 'TR/EN key parity');
  assert.equal(formatPercent(40, 'tr'), '%40');
  assert.equal(formatPercent(40, 'en'), '40%');
});

test('editorial: no engineering jargon, hard-coded years or Wrapped names in user-facing copy', () => {
  const app = read('src/App.tsx');
  assert.doesNotMatch(app, /'[^'\n]*(Monthly Plan V2|V2 panon|V2 board)[^'\n]*'/);
  assert.doesNotMatch(read('src/components/MonthlyPlanView.tsx'), /'Mevcut V2|'Keep V2/);
  assert.doesNotMatch(read('src/i18n/translations.ts'), /capsulePreset2028|Mine2028/);
  const exp = read('src/components/ExportModal.tsx');
  assert.doesNotMatch(exp, /Wrapped-Story\.png|\$\{periodLabel\} Wrapped/);
  assert.doesNotMatch(read('src/components/JourneyModal.tsx'), /Yılın cümlemi/);
  const push = read('worker/src/push.ts');
  assert.doesNotMatch(push, /keep your streak|serini koru|TODAY!|BUGÜN/);
  const credits = read('src/components/AtmosphereMixer.tsx');
  for (const s of ['kvgarlic', 'felix.blume', 'gluckose', 'stephan', 'ezwa', 'Lisa Redfern', 'Alexander Holm', 'CC BY 3.0', 'publicdomain/zero']) {
    assert.ok(credits.includes(s), `sound credit ${s}`);
  }
});

test('responsive: Advent card clears the Studio dock, plan actions wrap, topbar fits 320px', () => {
  const j = read('src/styles/journey.css');
  const entry = j.slice(j.indexOf('.journey-entry {'), j.indexOf('}', j.indexOf('.journey-entry {')));
  assert.match(entry, /bottom:\s*calc\(var\(--journey-entry-dock-clear\)\s*\+\s*env\(safe-area-inset-bottom/);
  assert.match(entry, /--journey-entry-dock-clear:\s*84px/, 'desktop: dock bottom 18px + 56px + gap');
  assert.match(j, /@media \(max-width: 768px\) \{\s*\.journey-entry \{\s*--journey-entry-dock-clear:\s*74px/);
  const studio = read('src/styles/studio.css');
  assert.match(studio, /\.floating-dock \{[^}]*bottom:\s*calc\(18px/, 'dock position the card relies on');
  const mv = read('src/styles/modals-views.css');
  assert.match(mv, /@media \(max-width: 480px\) \{\s*\.editorial-header-actions \{\s*width: 100%;/);
  const rp = read('src/styles/responsive-polish.css');
  assert.doesNotMatch(rp, /\.topbar-right \.pill-select \{\s*max-width: 126px;/, 'canvas format label was clipped at 126px');
  assert.match(rp, /@media \(max-width: 350px\) \{\s*\.topbar \.brand-title \{\s*display: none;/);
  const canvas = read('src/components/BoardCanvas.tsx');
  assert.match(canvas, /goalTitlePlaceholderShort/);
});

test('account deletion: lost response is resolved only by a server probe proving the user is gone', () => {
  assert.equal(isDeletedUserProbeError({ status: 403, code: 'user_not_found', message: 'User from sub claim in JWT does not exist' }), true);
  assert.equal(isDeletedUserProbeError({ status: 403, message: 'User from sub claim in JWT does not exist' }), true);
  assert.equal(isDeletedUserProbeError({ status: 401, code: 'bad_jwt', message: 'invalid JWT' }), false, 'invalid JWT is not proof');
  assert.equal(isDeletedUserProbeError({ status: 0, message: 'Failed to fetch' }), false);
  assert.equal(isDeletedUserProbeError(null), false);
  assert.deepEqual(interpretDeleteAccountResponse({ ok: true, deleted: true, storageResidual: true }, null), { ok: true, storageCleanupUnconfirmed: true });
  // Unconfirmed / transport failures must not claim "not deleted" either.
  for (const code of ['SERVICE_UNAVAILABLE', 'UNCONFIRMED', 'DELETE_FAILED', 'SESSION_EXPIRED'] as DeleteAccountErrorCode[]) {
    assert.doesNotMatch(deleteAccountErrorMessage(code, true), /silinmedi/);
    assert.doesNotMatch(deleteAccountErrorMessage(code, false), /not (been )?deleted/);
  }
  assert.match(deleteAccountErrorMessage('PARTIAL_DELETE', true), /henüz silinmedi/, 'server-confirmed partial state');
});

test('account deletion: sync is blocked during deletion; server never treats the iteration limit as success', () => {
  assert.equal(isAccountDeletionInProgress(), false);
  const src = read('src/utils/cloudSync.ts');
  assert.match(src, /export async function pushCloudWorkspace\([\s\S]*?if \(accountDeletionLock\) return DELETION_BLOCKED;/);
  assert.match(src, /export async function pullAndMergeCloudWorkspace\([\s\S]*?if \(accountDeletionLock\) return DELETION_BLOCKED;/);
  assert.match(src, /await waitForSyncOpsToSettle\(\)/);
  assert.match(src, /signOut\(\{ scope: 'local' \}\)/, 'local session cleared even if network sign-out fails');
  const edge = read('supabase/functions/delete-account/index.ts');
  assert.match(edge, /return 'incomplete';/);
  assert.match(edge, /if \(sweep !== 'empty'\) return partial/);
  assert.ok(edge.indexOf('deleteUser(uid)') < edge.lastIndexOf('sweepStorage()'), 'final sweep after auth deletion');
  assert.ok(edge.indexOf("admin.auth.getUser(jwt)") < edge.indexOf('sweepStorage()'), 'JWT verified before any deletion');
  assert.doesNotMatch(edge, /\.eq\('user_id', body|req\.json\(\)/, 'uid comes only from the verified JWT');
});

test('legal: static pages are exactly the generated output of legalContent.ts (run npm run legal:generate)', () => {
  for (const kind of ['privacy', 'terms'] as const) {
    const html = read(`public/${kind}.html`);
    assert.equal(renderLegalPage(html, kind), html, `${kind}.html is stale`);
  }
});

test('legal: data controller is named in-app and on both static pages; no unverified access or region claims', () => {
  const modal = read('src/components/LegalModal.tsx');
  assert.match(modal, /id="legal-controller"/);
  assert.match(modal, /Veri Sorumlusu:/);
  assert.match(modal, /Data Controller:/);
  for (const kind of ['privacy', 'terms']) {
    const html = read(`public/${kind}.html`);
    assert.match(html, /<strong>Data Controller:<\/strong> MINE — Dream to Vision \(Ekrem Korlu/);
    assert.match(html, /<strong>Veri Sorumlusu:<\/strong> MINE — Dream to Vision \(Ekrem Korlu/);
  }
  const all = JSON.stringify([PRIVACY_SECTIONS, TERMS_SECTIONS]);
  assert.doesNotMatch(all, /davet|invitation|invite/i, 'cloud preview is URL-flag gated, not invite controlled');
  assert.match(all, /İrlanda \(eu-west-1\)/, 'verified Supabase region (eu-west-1) named in TR');
  assert.match(all, /Ireland \(eu-west-1\)/, 'verified Supabase region (eu-west-1) named in EN');
  assert.doesNotMatch(all, /Frankfurt/, 'no other region claimed');
  assert.match(all, /365/);
});

test('account deletion: a still-running sync at the timeout stops deletion before the server is called', async () => {
  let release!: () => void;
  const op = __trackSyncOpForTest(() => new Promise<void>((r) => (release = r)));
  assert.equal(await waitForSyncOpsToSettle(150), false, 'timeout with an op in flight must report busy');
  release();
  await op;
  assert.equal(await waitForSyncOpsToSettle(150), true);
  const src = read('src/utils/cloudSync.ts');
  const fn = src.slice(src.indexOf('export async function deleteCloudAccount'));
  const busy = fn.indexOf("error: 'SYNC_BUSY'");
  assert.ok(busy > 0 && busy < fn.indexOf("functions.invoke('delete-account'"), 'SYNC_BUSY returns before invoking the server');
  assert.match(deleteAccountErrorMessage('SYNC_BUSY', true), /silme başlatılmadı/);
});

test('account deletion: lock is released after success; probe-confirmed deletion does not claim storage was cleaned', () => {
  const src = read('src/utils/cloudSync.ts');
  const fn = src.slice(src.indexOf('export async function deleteCloudAccount'), src.indexOf('export function deleteAccountErrorMessage'));
  assert.ok(fn.lastIndexOf('accountDeletionLock = false;') > fn.indexOf('await clearLocalCloudSession();'), 'lock released after the session is cleared');
  assert.match(fn, /isDeletedUserProbeError[\s\S]{0,200}result = \{ ok: true, storageCleanupUnconfirmed: true \}/);
  assert.equal(isAccountDeletionInProgress(), false);
  const modal = read('src/components/AccountModal.tsx');
  assert.match(modal, /res\.storageCleanupUnconfirmed/);
  assert.match(modal, /temizliği doğrulanamadı/);
  assert.match(read('scripts/cleanup-orphan-media.mjs'), /--apply/);
});

test('migration 003: storage INSERT and UPDATE refuse deleted or deletion-pending accounts; Edge Function marks and clears the flag', () => {
  const m = read('supabase/migrations/003_storage_block_deleted_accounts.sql');
  assert.match(m, /security definer/);
  assert.match(m, /set search_path = ''/);
  assert.match(m, /deletion_pending/);
  assert.match(m, /for insert[\s\S]*?with check \([\s\S]*?mine_storage_write_allowed\(\)/);
  assert.match(m, /for update[\s\S]*?using \([\s\S]*?mine_storage_write_allowed\(\)[\s\S]*?with check \([\s\S]*?mine_storage_write_allowed\(\)/);
  assert.doesNotMatch(m, /for (select|delete)/, 'read/delete policies unchanged');
  const edge = read('supabase/functions/delete-account/index.ts');
  assert.ok(edge.indexOf('setDeletionPending(true)') < edge.indexOf('await sweepStorage()'), 'flag set before any data is removed');
  assert.match(edge, /const partial = async[\s\S]*?setDeletionPending\(false\)/, 'partial failure clears the flag');
});

test('seo: per-language static pages, hreflang, crawlable H1 and frame guard', async () => {
  const { renderSeoPage, langFromPath } = await import('../src/utils/seoPages.ts');
  const tpl = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const root = renderSeoPage(tpl, 'root');
  const tr = renderSeoPage(tpl, 'tr');
  const en = renderSeoPage(tpl, 'en');
  assert.match(root, /<html lang="en"/);
  assert.match(tr, /<html lang="tr"/);
  assert.match(tr, /<h1>2027 vision board’unu oluştur<\/h1>/);
  assert.match(en, /<h1>Create your 2027 vision board<\/h1>/);
  for (const html of [root, tr, en]) {
    assert.match(html, /hreflang="tr" href="https:\/\/visionbymine\.com\/tr\/"/);
    assert.match(html, /hreflang="en" href="https:\/\/visionbymine\.com\/en\/"/);
    assert.match(html, /hreflang="x-default" href="https:\/\/visionbymine\.com\/"/);
    assert.equal((html.match(/<link rel="canonical"/g) || []).length, 1);
    assert.equal((html.match(/<title>/g) || []).length, 1);
  }
  assert.match(tr, /<link rel="canonical" href="https:\/\/visionbymine\.com\/tr\/"/);
  assert.match(tr, /<base href="\/" \/>/, 'sub-folder pages resolve relative app URLs from the root');
  assert.doesNotMatch(root, /<base /);
  assert.equal(langFromPath('/tr/'), 'tr');
  assert.equal(langFromPath('/en'), 'en');
  assert.equal(langFromPath('/'), null);
  assert.equal(langFromPath('/trips'), null);
  const sitemap = fs.readFileSync(path.resolve('public/sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/visionbymine\.com\/tr\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/visionbymine\.com\/en\/<\/loc>/);
  const main = fs.readFileSync(path.resolve('src/main.tsx'), 'utf8');
  assert.match(main, /window\.top !== window\.self/);
});
