import { createClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
const URL = 'http://127.0.0.1:54321', ANON = process.env.ANON, SR = process.env.SR, FN = 'http://127.0.0.1:8787/';
const admin = createClient(URL, SR, { auth: { persistSession: false } });
const sql = (q) => execSync(`docker exec -i supabase_db_sbtest psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q`, { input: q }).toString();
const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const out = []; const check = (n, c, e = '') => out.push(`${c ? 'PASS' : 'FAIL'}  ${n}${e ? '  ' + e : ''}`);
const callFn = async (t) => { const r = await fetch(FN, { method: 'POST', headers: { Authorization: `Bearer ${t}` } }); return { status: r.status, body: await r.json() }; };
async function user(tag) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data } = await c.auth.signUp({ email: `synthetic-${tag}-${Date.now()}@example.test`, password: 'Synthetic-Test-Pass-1!' });
  const uid = data.user.id;
  await c.from('profiles').upsert({ id: uid, username: `syn_${tag}_${Date.now() % 100000}` });
  await c.from('user_workspaces').upsert({ user_id: uid, workspace_json: { boards: [] } }, { onConflict: 'user_id' });
  return { c, uid, token: data.session.access_token };
}
const counts = async (uid) => ({
  files: (await admin.storage.from('user-media').list(uid, { limit: 1000 })).data?.length ?? -1,
  ws: (await admin.from('user_workspaces').select('user_id').eq('user_id', uid)).data?.length ?? -1,
  prof: (await admin.from('profiles').select('id').eq('id', uid)).data?.length ?? -1,
  auth: (await admin.auth.admin.getUserById(uid)).data?.user ? 1 : 0,
});
const P = await user('p');
await P.c.storage.from('user-media').upload(`${P.uid}/f1.png`, png, { contentType: 'image/png' });
sql(`create or replace function public._t_block() returns trigger language plpgsql as $$ begin raise exception 'blocked for test'; end $$;
create trigger _t_block before delete on public.profiles for each row execute function public._t_block();`);
const r1 = await callFn(P.token); const c1 = await counts(P.uid);
check('partial failure -> 409 PARTIAL_DELETE, deleted:false', r1.status === 409 && r1.body.error === 'PARTIAL_DELETE' && r1.body.deleted === false, JSON.stringify(r1));
check('partial failure keeps auth user so the same session can retry', c1.auth === 1 && c1.prof === 1, JSON.stringify(c1));
sql(`drop trigger _t_block on public.profiles; drop function public._t_block();`);
const r2 = await callFn(P.token); const c2 = await counts(P.uid);
check('retry after partial failure -> 200 and everything removed', r2.status === 200 && r2.body.deleted === true && JSON.stringify(c2) === '{"files":0,"ws":0,"prof":0,"auth":0}', JSON.stringify([r2, c2]));
const G = await user('g');
const N = 1205;
for (let i = 0; i < N; i += 50) await Promise.all(Array.from({ length: Math.min(50, N - i) }, (_, k) => G.c.storage.from('user-media').upload(`${G.uid}/${String(i + k).padStart(5, '0')}.png`, png, { contentType: 'image/png' })));
const before = (await admin.storage.from('user-media').list(G.uid, { limit: 1000, offset: 1000 })).data.length + 1000;
const r3 = await callFn(G.token); const c3 = await counts(G.uid);
check(`pagination: ${before} files -> all removed, success only after empty listing`, before === N && r3.status === 200 && c3.files === 0 && c3.auth === 0, JSON.stringify([r3, c3]));
const R = await user('r');
sql(`drop policy if exists "user_media_insert_own" on storage.objects;
create policy "user_media_insert_own" on storage.objects for insert to authenticated
with check (bucket_id = 'user-media' and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid()));`);
const okUp = await R.c.storage.from('user-media').upload(`${R.uid}/ok.png`, png, { contentType: 'image/png' });
check('proposed policy (local only): normal upload with profile still works', !okUp.error, okUp.error?.message);
await callFn(R.token);
const late = await R.c.storage.from('user-media').upload(`${R.uid}/late.png`, png, { contentType: 'image/png' });
check('proposed policy (local only): late upload with stale JWT after deletion is rejected', !!late.error, late.error?.message || 'accepted');
console.log(out.join('\n'));
