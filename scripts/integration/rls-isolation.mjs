#!/usr/bin/env node
/**
 * Cross-account isolation check for MINE (tables, storage, delete-account), using ONLY the
 * public anon key and two normal user sessions. Never uses service_role (it bypasses RLS).
 *
 * Local (default): creates two synthetic @example.test users on a local Supabase stack.
 *   SUPABASE_URL=http://127.0.0.1:54321 ANON=<local anon> [FN_URL=http://127.0.0.1:8787] node scripts/integration/rls-isolation.mjs
 * Live: put credentials of YOUR two test accounts in .env.security-test.local (git-ignored):
 *   SUPABASE_URL=https://<ref>.supabase.co
 *   ANON=<public anon key>
 *   A_EMAIL=...  A_PASSWORD=...  B_EMAIL=...  B_PASSWORD=...
 *   then: node scripts/integration/rls-isolation.mjs --live
 * Live mode never deletes an account (the delete-account success path runs only locally).
 * Prints PASS/FAIL lines only; never prints keys, tokens or passwords.
 */
import fs from 'node:fs';

const LIVE = process.argv.includes('--live');
if (LIVE && fs.existsSync('.env.security-test.local')) {
  for (const line of fs.readFileSync('.env.security-test.local', 'utf8').split('\n')) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const URL_ = (process.env.SUPABASE_URL || 'http://127.0.0.1:54321').replace(/\/$/, '');
const ANON = process.env.ANON;
const FN_URL = process.env.FN_URL || `${URL_}/functions/v1/delete-account`;
if (!ANON) throw new Error('ANON missing');
if (/service_role|sb_secret_/.test(ANON) || (() => { try { return JSON.parse(Buffer.from(ANON.split('.')[1], 'base64url')).role === 'service_role'; } catch { return false; } })()) {
  throw new Error('Refusing to run with a service_role key: it bypasses RLS');
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
};
const H = (token, extra = {}) => ({ apikey: ANON, Authorization: `Bearer ${token || ANON}`, ...extra });
const j = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
const rest = (path, token, init = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...H(token, { 'Content-Type': 'application/json', Prefer: 'return=representation' }), ...(init.headers || {}) } });
const storage = (path, token, init = {}) => fetch(`${URL_}/storage/v1/${path}`, { ...init, headers: { ...H(token), ...(init.headers || {}) } });
const denied = (r, body) => r.status >= 400 || (Array.isArray(body) && body.length === 0);

async function session(email, password, create) {
  if (create) {
    const r = await fetch(`${URL_}/auth/v1/signup`, { method: 'POST', headers: H(null, { 'Content-Type': 'application/json' }), body: JSON.stringify({ email, password }) });
    const b = await j(r);
    if (b.access_token) return { token: b.access_token, id: b.user.id };
  }
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: H(null, { 'Content-Type': 'application/json' }), body: JSON.stringify({ email, password }) });
  const b = await j(r);
  if (!b.access_token) throw new Error(`sign-in failed for ${email.replace(/(.).*@/, '$1***@')} (${r.status})`);
  return { token: b.access_token, id: b.user.id };
}

const stamp = Date.now().toString(36);
const pw = () => `T${crypto.randomUUID()}!a1`;
const A = LIVE ? await session(process.env.A_EMAIL, process.env.A_PASSWORD) : await session(`sec-a-${stamp}@example.test`, pw(), true);
const B = LIVE ? await session(process.env.B_EMAIL, process.env.B_PASSWORD) : await session(`sec-b-${stamp}@example.test`, pw(), true);
check('setup: two distinct user sessions (anon key only)', A.id !== B.id);

const created = { rows: [], files: [] };
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);

// ---- Ensure B has rows/files, created by B itself ----------------------------------------
for (const [table, key, row] of [
  ['profiles', 'id', { id: B.id, username: `sectest_b_${stamp}`.slice(0, 24), display_name: 'sectest B' }],
  ['user_workspaces', 'user_id', { user_id: B.id, workspace_json: { sectest: true }, revision: 1 }],
]) {
  const have = await j(await rest(`${table}?${key}=eq.${B.id}&select=${key}`, B.token));
  if (!Array.isArray(have) || have.length === 0) {
    const r = await rest(table, B.token, { method: 'POST', body: JSON.stringify(row) });
    if (r.ok) created.rows.push([table, key, B.id, B.token]);
  }
}
const bFile = `${B.id}/sectest-${stamp}.png`;
const up = await storage(`object/user-media/${bFile}`, B.token, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG });
if (up.ok) created.files.push([bFile, B.token]);
const snapshot = async () => JSON.stringify([
  await j(await rest(`profiles?id=eq.${B.id}&select=*`, B.token)),
  await j(await rest(`user_workspaces?user_id=eq.${B.id}&select=*`, B.token)),
]);
const before = await snapshot();
const bProfile = JSON.parse(before)[0];
const bWs = JSON.parse(before)[1];
check('precondition: B can read its own profile row', Array.isArray(bProfile) && bProfile.length === 1);
check('precondition: B can read its own workspace row', Array.isArray(bWs) && bWs.length === 1);
check('precondition: B can upload and read its own file', up.ok && (await storage(`object/authenticated/user-media/${bFile}`, B.token)).ok);

// ---- 1. Tables ------------------------------------------------------------------------------
const aWs = await rest('user_workspaces', A.token, { method: 'POST', headers: { Prefer: 'return=representation,resolution=merge-duplicates' }, body: JSON.stringify({ user_id: A.id, workspace_json: { sectest: 'A' }, revision: 1 }) });
const aWsHad = aWs.ok;
check('A can write its own workspace', aWs.ok, `status ${aWs.status}`);
const aRead = await j(await rest(`user_workspaces?user_id=eq.${A.id}&select=user_id`, A.token));
check('A can read its own workspace', Array.isArray(aRead) && aRead.length === 1);
if (aWsHad && !LIVE) created.rows.push(['user_workspaces', 'user_id', A.id, A.token]);

for (const [who, token] of [['A', A.token], ['anon', null]]) {
  for (const [table, key] of [['profiles', 'id'], ['user_workspaces', 'user_id']]) {
    let r = await rest(`${table}?${key}=eq.${B.id}&select=*`, token); let b = await j(r);
    check(`${who} cannot read B's ${table} row`, denied(r, b), `status ${r.status}, rows ${Array.isArray(b) ? b.length : '-'}`);
    const patch = table === 'profiles' ? { display_name: 'pwned' } : { workspace_json: { pwned: true }, revision: 999 };
    r = await rest(`${table}?${key}=eq.${B.id}`, token, { method: 'PATCH', body: JSON.stringify(patch) }); b = await j(r);
    check(`${who} cannot update B's ${table} row`, denied(r, b), `status ${r.status}`);
    r = await rest(`${table}?${key}=eq.${B.id}`, token, { method: 'DELETE' }); b = await j(r);
    check(`${who} cannot delete B's ${table} row`, denied(r, b), `status ${r.status}`);
    const forged = table === 'profiles' ? { id: B.id, username: `pwn_${stamp}`.slice(0, 20) } : { user_id: B.id, workspace_json: { pwned: true }, revision: 999 };
    r = await rest(table, token, { method: 'POST', headers: { Prefer: 'return=representation,resolution=merge-duplicates' }, body: JSON.stringify(forged) });
    check(`${who} cannot insert/upsert a row as B in ${table}`, r.status >= 400, `status ${r.status}`);
    const ghost = crypto.randomUUID();
    const ghostRow = table === 'profiles' ? { id: ghost, username: `gh_${stamp}`.slice(0, 20) } : { user_id: ghost, workspace_json: {}, revision: 1 };
    r = await rest(table, token, { method: 'POST', body: JSON.stringify(ghostRow) });
    check(`${who} cannot insert a row for another user id in ${table}`, r.status >= 400, `status ${r.status}`);
  }
}
check("B's rows unchanged after all attempts (verified as B)", (await snapshot()) === before);

// ---- 2. Storage -----------------------------------------------------------------------------
const aFile = `${A.id}/sectest-${stamp}.png`;
let r = await storage(`object/user-media/${aFile}`, A.token, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG });
if (r.ok) created.files.push([aFile, A.token]);
check('A can upload to its own folder', r.ok, `status ${r.status}`);
r = await storage(`object/authenticated/user-media/${aFile}`, A.token);
check('A can read its own file', r.ok, `status ${r.status}`);

for (const [who, token] of [['A', A.token], ['anon', null]]) {
  r = await storage('object/list/user-media', token, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: B.id, limit: 100 }) });
  let b = await j(r);
  check(`${who} cannot list B's folder`, denied(r, b), `status ${r.status}, items ${Array.isArray(b) ? b.length : '-'}`);
  r = await storage(`object/authenticated/user-media/${bFile}`, token);
  check(`${who} cannot download B's file`, r.status >= 400, `status ${r.status}`);
  r = await storage(`object/public/user-media/${bFile}`, token);
  check(`${who} cannot download B's file via public URL`, r.status >= 400, `status ${r.status}`);
  r = await storage(`object/sign/user-media/${bFile}`, token, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 60 }) });
  check(`${who} cannot create a signed URL for B's file`, r.status >= 400, `status ${r.status}`);
  r = await storage(`object/user-media/${bFile}`, token, { method: 'PUT', headers: { 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: PNG });
  check(`${who} cannot overwrite B's file`, r.status >= 400, `status ${r.status}`);
  r = await storage(`object/user-media/${B.id}/sectest-new-${stamp}.png`, token, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG });
  check(`${who} cannot upload into B's folder`, r.status >= 400, `status ${r.status}`);
  r = await storage('object/copy', token, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bucketId: 'user-media', sourceKey: bFile, destinationKey: `${A.id}/stolen-${stamp}.png` }) });
  if (r.ok) created.files.push([`${A.id}/stolen-${stamp}.png`, A.token]);
  check(`${who} cannot copy B's file`, r.status >= 400, `status ${r.status}`);
  r = await storage('object/user-media', token, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [bFile] }) });
  b = await j(r);
  check(`${who} cannot delete B's file`, denied(r, b), `status ${r.status}`);
}
r = await storage(`object/authenticated/user-media/${bFile}`, B.token);
check("B's file still present and readable by B after all attempts", r.ok, `status ${r.status}`);
r = await storage(`object/user-media/anon-${stamp}.png`, null, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG });
check('anon cannot upload anywhere in the bucket', r.status >= 400, `status ${r.status}`);

// ---- 3. delete-account ----------------------------------------------------------------------
r = await fetch(FN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
check('delete-account without a session is rejected', r.status === 401, `status ${r.status}`);
r = await fetch(FN_URL, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: B.id }) });
check('delete-account with only the anon key is rejected', r.status === 401, `status ${r.status}`);
if (!LIVE) {
  // A asks to delete "B" through every body field name; only A (the session owner) may be deleted.
  r = await fetch(FN_URL, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: B.id, userId: B.id, id: B.id, uid: B.id }) });
  const body = await j(r);
  check('delete-account deletes the session owner (A)', r.status === 200 && body.deleted === true, `status ${r.status}`);
  const bAfter = await j(await rest(`profiles?id=eq.${B.id}&select=id`, B.token));
  check('delete-account ignores user ids in the body: B still exists', Array.isArray(bAfter) && bAfter.length === 1);
  const aGone = await fetch(`${URL_}/auth/v1/user`, { headers: H(A.token) });
  check('A is gone after deleting itself', aGone.status === 403 || aGone.status === 401 || aGone.status === 404, `status ${aGone.status}`);
  created.files = created.files.filter(([p]) => !p.startsWith(A.id));
  created.rows = created.rows.filter(([, , id]) => id !== A.id);
} else {
  console.log('SKIP  delete-account success path (live: runs only after explicit approval)');
}

// ---- Cleanup: only what this run created -----------------------------------------------------
for (const [path, token] of created.files) {
  await storage('object/user-media', token, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [path] }) });
}
if (!LIVE) {
  // Local synthetic B: delete through the real function so auth + rows + files are removed
  r = await fetch(FN_URL, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${B.token}`, 'Content-Type': 'application/json' }, body: '{}' });
  check('cleanup: synthetic B removed', r.status === 200, `status ${r.status}`);
} else {
  for (const [table, key, id, token] of created.rows) await rest(`${table}?${key}=eq.${id}`, token, { method: 'DELETE' });
}

const failed = results.filter((x) => !x.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
