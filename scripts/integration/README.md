# Account deletion integration checks (local, synthetic data only)

Never point these at the production project. They create and delete synthetic `@example.test` users.

1. Start an isolated local stack with the repo migrations: `supabase init` in a scratch folder, copy
   `supabase/migrations` there, then `supabase start`.
2. Export the local keys printed by `supabase status`: `ANON=<anon key> SR=<service_role key>`.
3. Run the real Edge Function code under Node (the local edge runtime needs network for esm.sh):
   `SR=$SR node scripts/integration/run-delete-fn.mjs` (listens on :8787).
4. From the repo root:
   - `node scripts/integration/delete-account.api.mjs` (create, sync, isolation, invalid JWT, delete, retry, probe)
   - `node scripts/integration/delete-account.edge-cases.mjs` (partial failure + retry, 1,205-file pagination;
     adds and drops a temporary trigger in the LOCAL database)
   - `node scripts/integration/storage-policy.mjs` (needs migration 003 applied locally: stale JWT, deletion
     window, re-created profile, concurrent uploads, orphan cleanup script)
   - Browser flow: build with `VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=$ANON`, serve on
     :4174, then `node scripts/integration/delete-account.e2e.cjs normal|lost|down`.
