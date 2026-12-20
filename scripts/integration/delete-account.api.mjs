import { createClient } from '@supabase/supabase-js';
const URL = 'http://127.0.0.1:54321';
const ANON = process.env.ANON, SR = process.env.SR, FN = 'http://127.0.0.1:8787/';
const admin = createClient(URL, SR, { auth: { persistSession: false } });
const results = [];
const check = (name, cond, extra = '') => { results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364f8ffbf1e0005fe02fea7d6a4c30000000049454e44ae426082', 'hex');

async function makeUser(tag) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const email = `synthetic-${tag}-${Date.now()}@example.test`;
  const { data, error } = await c.auth.signUp({ email, password: 'Synthetic-Test-Pass-1!' });
  if (error) throw error;
  const uid = data.user.id;
  // profile + workspace through RLS, like the app
  const p = await c.from('profiles').upsert({ id: uid, username: `syn_${tag}_${Date.now() % 100000}` });
  const w = await c.from('user_workspaces').upsert({ user_id: uid, workspace_json: { boards: [{ id: 'b1', items: [] }] } }, { onConflict: 'user_id' });
  for (let i = 0; i < 3; i++) {
    const u = await c.storage.from('user-media').upload(`${uid}/${'a'.repeat(60)}${tag}${i}.png`, png, { contentType: 'image/png' });
    if (u.error) throw new Error('upload ' + u.error.message);
  }
  return { c, uid, email, token: data.session.access_token, profErr: p.error?.message, wsErr: w.error?.message };
}
const callFn = async (token) => { const r = await fetch(FN, { method: 'POST', headers: { Authorization: `Bearer ${token}`, Origin: 'http://localhost:4173' } }); return { status: r.status, body: await r.json() }; };
const counts = async (uid) => ({
  files: (await admin.storage.from('user-media').list(uid, { limit: 1000 })).data?.length ?? -1,
  ws: (await admin.from('user_workspaces').select('user_id').eq('user_id', uid)).data?.length ?? -1,
  prof: (await admin.from('profiles').select('id').eq('id', uid)).data?.length ?? -1,
  auth: (await admin.auth.admin.getUserById(uid)).data?.user ? 1 : 0,
});

const A = await makeUser('a'); const B = await makeUser('b');
check('setup: profile/workspace written via RLS', !A.profErr && !A.wsErr && !B.profErr && !B.wsErr, [A.profErr, A.wsErr].filter(Boolean).join(';'));
check('setup: synthetic data present for A and B', JSON.stringify(await counts(A.uid)) === JSON.stringify({ files: 3, ws: 1, prof: 1, auth: 1 }), JSON.stringify(await counts(A.uid)));

// Isolation: B tries to touch A's data directly
const bWs = await B.c.from('user_workspaces').delete().eq('user_id', A.uid).select();
const bProf = await B.c.from('profiles').delete().eq('id', A.uid).select();
const bRm = await B.c.storage.from('user-media').remove([`${A.uid}/${'a'.repeat(60)}a0.png`]);
const bRead = await B.c.from('user_workspaces').select('user_id').eq('user_id', A.uid);
const bUp = await B.c.storage.from('user-media').upload(`${A.uid}/intruder.png`, png, { contentType: 'image/png' });
check('isolation: B cannot read/delete A rows or files, nor write into A folder',
  (bWs.data?.length ?? 0) === 0 && (bProf.data?.length ?? 0) === 0 && (bRead.data?.length ?? 0) === 0 && !!bUp.error && (await counts(A.uid)).files === 3,
  JSON.stringify({ ws: bWs.data?.length, prof: bProf.data?.length, rm: bRm.data?.length, up: bUp.error?.message }));

// Invalid JWT
const bad = await callFn('not-a-jwt');
check('invalid JWT -> 401, nothing deleted', bad.status === 401 && (await counts(A.uid)).auth === 1, JSON.stringify(bad));

// Delete A with A's own token; B unaffected
const del = await callFn(A.token);
const ca = await counts(A.uid); const cb = await counts(B.uid);
check('delete A -> 200 {ok,deleted}', del.status === 200 && del.body.ok === true && del.body.deleted === true && del.body.storageResidual === false, JSON.stringify(del));
check('A: storage, workspace, profile and auth user removed', JSON.stringify(ca) === JSON.stringify({ files: 0, ws: 0, prof: 0, auth: 0 }), JSON.stringify(ca));
check('B untouched by A deletion', JSON.stringify(cb) === JSON.stringify({ files: 3, ws: 1, prof: 1, auth: 1 }), JSON.stringify(cb));

// Lost response / retry with the old token
const retry = await callFn(A.token);
const probe = await A.c.auth.getUser(A.token);
check('retry after deletion -> 401 (no false success, no crash)', retry.status === 401, JSON.stringify(retry));
check('getUser probe proves deletion (user_not_found)', !!probe.error && (probe.error.code === 'user_not_found' || /does not exist|not found/i.test(probe.error.message)), JSON.stringify({ status: probe.error?.status, code: probe.error?.code, msg: probe.error?.message }));

// Late writes with A's still-valid JWT after deletion (other tab/device)
const lateWs = await A.c.from('user_workspaces').upsert({ user_id: A.uid, workspace_json: {} }, { onConflict: 'user_id' });
const lateUp = await A.c.storage.from('user-media').upload(`${A.uid}/late.png`, png, { contentType: 'image/png' });
check('late workspace write after deletion is rejected (FK)', !!lateWs.error, lateWs.error?.message || 'accepted!');
results.push(`INFO  late storage upload with stale JWT: ${lateUp.error ? 'rejected (' + lateUp.error.message + ')' : 'ACCEPTED -> orphan file possible until JWT expiry'}`);
if (!lateUp.error) await admin.storage.from('user-media').remove([`${A.uid}/late.png`]);

// Partial: make storage removal fail for B by locking the object table? Simulate via revoking: skip; instead check guard semantics in unit tests.
// Cleanup B
const delB = await callFn(B.token);
check('delete B -> 200 and fully removed', delB.status === 200 && JSON.stringify(await counts(B.uid)) === JSON.stringify({ files: 0, ws: 0, prof: 0, auth: 0 }), JSON.stringify(delB));
console.log(results.join('\n'));
