const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const admin = createClient('http://127.0.0.1:54321', process.env.SR, { auth: { persistSession: false } });
const mode = process.argv[2] || 'normal'; // normal | lost
const counts = async (uid) => ({
  files: (await admin.storage.from('user-media').list(uid, { limit: 1000 })).data?.length ?? -1,
  ws: (await admin.from('user_workspaces').select('user_id').eq('user_id', uid)).data?.length ?? -1,
  prof: (await admin.from('profiles').select('id').eq('id', uid)).data?.length ?? -1,
  auth: (await admin.auth.admin.getUserById(uid)).data?.user ? 1 : 0,
});
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.addInitScript(() => localStorage.setItem('mine_journey_intro_seen_v1', JSON.stringify(['newyear-2027-7'])));
  await p.route('**/functions/v1/delete-account', async (route) => {
    const req = route.request();
    if (mode === 'down') return route.abort('connectionrefused');
    const resp = await fetch('http://127.0.0.1:8787/', { method: req.method(), headers: req.headers() });
    const body = await resp.text();
    if (mode === 'lost') return route.abort('connectionreset'); // server finished, response lost
    return route.fulfill({ status: resp.status, body, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
  });
  await p.goto('http://localhost:4174/?cloud=1#studio'); await p.waitForTimeout(1500);
  await p.click('#lang-tr').catch(() => {});
  await p.click('#empty-sample-btn'); await p.waitForTimeout(1500);
  // add one real photo so media is uploaded to user-media
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAS0lEQVR42u3PMQ0AAAgDIN8/tFTxMhDgCnZqx0JCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCwt8F2ALBcjDtAAAAAElFTkSuQmCC', 'base64');
  const input = await p.$('input[type=file]');
  const inputs = await p.$$('input[type=file]');
  const fileInputInfo = await p.$$eval('input[type=file]', (els) => els.map((e) => e.id || e.className || e.accept));
  if (inputs[0]) { await inputs[0].setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: png }); await p.waitForTimeout(3000); await p.keyboard.press('Escape'); await p.waitForTimeout(500); }
  console.log('file inputs', JSON.stringify(fileInputInfo));
  const localBefore = await p.evaluate(() => document.querySelectorAll('.board-item').length);
  await p.click('#btn-topbar-account'); await p.waitForTimeout(800);
  await p.click('#btn-account-tab-signup').catch(() => {});
  const email = `synthetic-e2e-${mode}-${Date.now()}@example.test`;
  await p.fill('#input-account-username', `syne2e${Date.now() % 100000}`).catch(() => {});
  await p.fill('#input-account-email', email);
  await p.fill('#input-account-password', 'Synthetic-Test-Pass-1!');
  const legal = await p.$eval('#account-legal-foot', (e) => e.innerText).catch(() => '');
  await p.click('#btn-account-submit');
  await p.waitForTimeout(9000); // sign up + initial sync (debounced)
  const { data: list } = await admin.auth.admin.listUsers();
  const u = list.users.find((x) => x.email === email);
  const synced = u ? await counts(u.id) : null;
  await p.screenshot({ path: `/tmp/e2e-${mode}-synced.png` });
  if (!(await p.$('#account-modal-card'))) { await p.click('#btn-topbar-account'); await p.waitForTimeout(800); }
  const syncBtn = await p.$('#btn-account-sync-now'); if (syncBtn) { await syncBtn.click(); await p.waitForTimeout(4000); }
  const synced2 = u ? await counts(u.id) : null;
  await p.click('#btn-account-delete-request'); await p.waitForTimeout(500);
  await p.click('#btn-account-delete-confirm');
  await p.waitForTimeout(6000);
  const msg = await p.evaluate(() => document.querySelector('#account-modal-card')?.innerText || '');
  await p.screenshot({ path: `/tmp/e2e-${mode}-deleted.png` });
  const after = u ? await counts(u.id) : null;
  // Same tab: a new account must be able to sync after a deletion (deletion lock released).
  let resignup = null;
  if (mode === 'normal') {
    const email2 = `synthetic-e2e-relogin-${Date.now()}@example.test`;
    await p.click('#btn-account-tab-signup').catch(() => {});
    await p.fill('#input-account-username', `syner${Date.now() % 100000}`).catch(() => {});
    await p.fill('#input-account-email', email2);
    await p.fill('#input-account-password', 'Synthetic-Test-Pass-1!');
    await p.click('#btn-account-submit');
    await p.waitForTimeout(9000);
    const u2 = (await admin.auth.admin.listUsers()).data.users.find((x) => x.email === email2);
    resignup = u2 ? await counts(u2.id) : 'signup failed';
  }
  await p.reload(); await p.waitForTimeout(3000);
  const localAfter = await p.evaluate(() => document.querySelectorAll('.board-item').length);
  console.log(JSON.stringify({ mode, legalFooter: legal.slice(0, 160), signedUp: !!u, syncedAfterSignup: synced, syncedAfterManual: synced2, deletionMessage: msg.split('\n').filter((l) => /silin|doğrula|Silme/.test(l)).slice(0, 3), serverAfterDelete: after, newAccountSameTabSynced: resignup, localBoardItemsBefore: localBefore, localBoardItemsAfterReload: localAfter }, null, 1));
  await b.close();
})();
