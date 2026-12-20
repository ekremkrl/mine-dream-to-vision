// Migration 003 checks on a LOCAL stack with synthetic users only (see README).
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
const URL = 'http://127.0.0.1:54321', ANON = process.env.ANON, SR = process.env.SR, FN = 'http://127.0.0.1:8787/';
const admin = createClient(URL, SR, { auth: { persistSession: false } });
const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const out = []; const check = (n, c, e = '') => out.push(`${c ? 'PASS' : 'FAIL'}  ${n}${e ? '  ' + e : ''}`);
const callFn = async (t) => { const r = await fetch(FN, { method: 'POST', headers: { Authorization: `Bearer ${t}` } }); return { status: r.status, body: await r.json() }; };
const up = (c, path, upsert = false) => c.storage.from('user-media').upload(path, png, { contentType: 'image/png', upsert });
const files = async (uid) => (await admin.storage.from('user-media').list(uid, { limit: 1000 })).data?.length ?? -1;
async function signup(tag, withProfile = true) {
  const email = `synthetic-${tag}-${Date.now()}@example.test`;
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data } = await c.auth.signUp({ email, password: 'Synthetic-Test-Pass-1!' });
  if (withProfile) await c.from('profiles').upsert({ id: data.user.id, username: `syn_${tag}_${Date.now() % 100000}` });
  return { c, uid: data.user.id, token: data.session.access_token, email };
}
async function secondSession(email) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data } = await c.auth.signInWithPassword({ email, password: 'Synthetic-Test-Pass-1!' });
  return { c, token: data.session.access_token };
}

// Normal users keep working: insert, upsert, update; also before any profile row exists.
const N = await signup('n', false);
const i1 = await up(N.c, `${N.uid}/a.png`);
const i2 = await up(N.c, `${N.uid}/a.png`, true);
const i3 = await N.c.storage.from('user-media').update(`${N.uid}/a.png`, png, { contentType: 'image/png' });
check('normal user (no profile yet): insert, upsert and update allowed', !i1.error && !i2.error && !i3.error, [i1, i2, i3].map((r) => r.error?.message).join('|'));

// Deletion window: deletion_pending set -> every session is refused, even after re-creating the profile.
const W = await signup('w');
await up(W.c, `${W.uid}/keep.png`);
const W2 = await secondSession(W.email);
await admin.auth.admin.updateUserById(W.uid, { app_metadata: { deletion_pending: true } });
await W2.c.from('profiles').delete().eq('id', W.uid);
const reProfile = await W2.c.from('profiles').upsert({ id: W.uid, username: `syn_re_${Date.now() % 100000}` });
const w1 = await up(W2.c, `${W.uid}/new.png`);
const w2 = await up(W2.c, `${W.uid}/keep.png`, true);
const w3 = await W2.c.storage.from('user-media').update(`${W.uid}/keep.png`, png, { contentType: 'image/png' });
const w4 = await W.c.storage.from('user-media').remove([`${W.uid}/keep.png`]);
check('deletion window: profile can be re-created but upload/upsert/update are refused', !reProfile.error && !!w1.error && !!w2.error && !!w3.error,
  JSON.stringify({ profile: reProfile.error?.message || 'ok', up: w1.error?.message, upsert: w2.error?.message, update: w3.error?.message }));
check('deletion window: own files can still be read/removed (DELETE policy unchanged)', !w4.error && (w4.data?.length ?? 0) === 1, w4.error?.message);
await admin.auth.admin.updateUserById(W.uid, { app_metadata: { deletion_pending: false } });
const w5 = await up(W.c, `${W.uid}/after.png`);
check('partial-delete recovery: clearing the flag restores normal uploads', !w5.error, w5.error?.message);

// Real deletion with concurrent uploads from another session; stale JWT afterwards.
const D = await signup('d');
for (let i = 0; i < 20; i++) await up(D.c, `${D.uid}/pre${i}.png`);
const D2 = await secondSession(D.email);
let stop = false; let accepted = 0, refused = 0;
const spam = (async () => { for (let i = 0; !stop && i < 400; i++) { const r = await up(D2.c, `${D.uid}/race${i}.png`); r.error ? refused++ : accepted++; } })();
await new Promise((r) => setTimeout(r, 150));
const del = await callFn(D.token);
stop = true; await spam;
const left = await files(D.uid);
check('concurrent uploads during deletion: 200, no residual, folder empty', del.status === 200 && del.body.storageResidual === false && left === 0, JSON.stringify({ del, left, accepted, refused }));
const s1 = await up(D2.c, `${D.uid}/stale.png`);
const s2 = await up(D2.c, `${D.uid}/stale.png`, true);
const s3 = await D2.c.storage.from('user-media').update(`${D.uid}/pre0.png`, png, { contentType: 'image/png' });
check('stale JWT after deletion: upload, upsert and update refused', !!s1.error && !!s2.error && !!s3.error && (await files(D.uid)) === 0,
  JSON.stringify([s1.error?.message, s2.error?.message, s3.error?.message]));

// Orphan cleanup path: a leftover folder of a deleted user is found and removed; live users untouched.
const O = await signup('o');
const oUid = O.uid; await callFn(O.token);
await admin.storage.from('user-media').upload(`${oUid}/orphan.png`, png, { contentType: 'image/png' }); // service role simulates a leftover
const env = { ...process.env, SUPABASE_URL: URL, SUPABASE_SERVICE_ROLE_KEY: SR };
const dry = execFileSync('node', ['scripts/cleanup-orphan-media.mjs', '--uid', oUid], { env }).toString();
const dryLeft = await files(oUid);
const live = execFileSync('node', ['scripts/cleanup-orphan-media.mjs', '--uid', N.uid, '--apply'], { env }).toString();
const apply = execFileSync('node', ['scripts/cleanup-orphan-media.mjs', '--uid', oUid, '--apply'], { env }).toString();
check('orphan cleanup: dry run changes nothing; --apply empties the folder; live user untouched',
  dryLeft === 1 && (await files(oUid)) === 0 && /verified empty/.test(apply) && (await files(N.uid)) === 1 && /removed 0/.test(live),
  JSON.stringify({ dry: dry.trim().split('\n').pop(), apply: apply.trim().split('\n').slice(-2).join(' / '), live: live.trim() }));

for (const u of [N, W]) await callFn(u.token);
console.log(out.join('\n'));
