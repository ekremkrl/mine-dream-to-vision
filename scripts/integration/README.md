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

## Cross-account isolation (tables, storage, delete-account)

`scripts/integration/rls-isolation.mjs` uses only the public anon key and two normal user sessions
(never service_role, which bypasses RLS). It first proves B's rows and file exist (as B), runs every
A→B and anon→B attempt, then re-reads as B to prove nothing changed, and removes only what it created.

- Local: `SUPABASE_URL=http://127.0.0.1:54321 ANON=<local anon> FN_URL=http://127.0.0.1:8787 npm run security:isolation`
  (creates and deletes two synthetic users; also proves delete-account ignores user ids in the body).
- Live: put `SUPABASE_URL`, `ANON`, `A_EMAIL`, `A_PASSWORD`, `B_EMAIL`, `B_PASSWORD` for your own two test
  accounts in `.env.security-test.local` (git-ignored via `*.local`), then `npm run security:isolation:live`.
  Live mode never deletes an account.

Worker checks (Pinterest proxy SSRF, push subscription ownership, foreign Origin) run in `npm test`
(`tests/worker.security.test.ts`, network stubbed). Secret scan: `npm run build && npm run security:secrets`.

### Live RLS check without passwords (rolled back)

`scripts/integration/rls-live-rollback.sql` runs the same isolation attempts
inside the production database as the `authenticated` (user A) and `anon`
roles, with `request.jwt.claims` set the way the API sets it. B's rows and file
are created inside the transaction and the script ends with `RAISE`, so nothing
is kept. It needs only the e-mail addresses of two synthetic test accounts:

    DB_URL=... A_EMAIL=... B_EMAIL=... npm run security:isolation:sql

Each check prints `PASS|...` or `FAIL|...` in the error text. It proves the RLS
policies and grants; the HTTP API layer itself is covered by
`npm run security:isolation:live`.
