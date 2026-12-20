// Removes user-media/{uid}/ folders whose auth user no longer exists (left over when a deletion
// reported storageResidual or a lost response left cleanup unconfirmed).
// Dry run by default. Needs the project's service-role key; run only from a trusted machine.
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/cleanup-orphan-media.mjs [--uid <uuid>] [--apply]
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
const apply = process.argv.includes('--apply');
const uidArg = process.argv.includes('--uid') ? process.argv[process.argv.indexOf('--uid') + 1] : null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const admin = createClient(url, key, { auth: { persistSession: false } });
const bucket = admin.storage.from('user-media');

async function listAll(prefix) {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(prefix, { limit: 1000, offset });
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

const folders = uidArg ? [uidArg] : (await listAll('')).map((e) => e.name).filter((n) => UUID.test(n));
let total = 0;
for (const uid of folders) {
  if (!UUID.test(uid)) continue;
  const { data, error } = await admin.auth.admin.getUserById(uid);
  const gone = !data?.user && (error?.status === 404 || /not found/i.test(error?.message || ''));
  if (!gone) continue; // never touch folders of existing (or unverifiable) users
  const files = await listAll(uid);
  total += files.length;
  console.log(`${apply ? 'removing' : 'would remove'} ${files.length} file(s) for deleted user ${uid}`);
  if (apply) {
    for (let i = 0; i < files.length; i += 1000) {
      const { error: rmErr } = await bucket.remove(files.slice(i, i + 1000).map((f) => `${uid}/${f.name}`));
      if (rmErr) throw rmErr;
    }
    const left = await listAll(uid);
    console.log(left.length === 0 ? `  verified empty` : `  STILL ${left.length} file(s) left`);
  }
}
console.log(`${apply ? 'removed' : 'dry run:'} ${total} orphan file(s)`);
