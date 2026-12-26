# MINE — notes for Claude

Only what the code does not make obvious. Keep this under 100 lines.

## Commands (all verified 2026-12-26, each runs in a few seconds)

- `npm ci` — install. Node 22 (same as CI).
- `npx tsc -b` — type check. `npm run lint` — oxlint; warnings are allowed, errors fail CI.
- `npm test` — `node --test tests/core.test.ts`. Every test file is imported from
  `tests/core.test.ts`; a new `tests/*.test.ts` file runs only after you add an import there.
- `npm run build` — `tsc -b && vite build`. The Vite plugin also writes `dist/tr/` and
  `dist/en/` SEO pages; check that both exist after a build.
- `npm run security:secrets` — scans `dist/` and the whole git history for secret keys.
  It needs full history (`git fetch --unshallow` in a shallow clone).
- `npm run legal:generate` — after any change to `src/data/legalContent.ts`. It rewrites
  `public/privacy.html` and `public/terms.html`; a test fails if they are stale.

## How a release happens

- A push to `main` is a production release. Three things run:
  - `.github/workflows/deploy.yml` builds and publishes visionbymine.com on GitHub Pages.
  - Cloudflare Pages `mine-preview-v2` builds a preview.
  - Cloudflare Workers Builds deploys `worker/` (`mine-edge`, api.visionbymine.com).
- PRs and other branches get a Cloudflare preview URL
  (`https://<hash>.mine-preview-v2.pages.dev`). It appears in the "Cloudflare Pages" check
  run's output summary.
- Release by fast-forward only: test the exact commit on a branch or PR, then
  `git merge-base --is-ancestor origin/main HEAD && git push origin HEAD:main`.
  Never force-push. Roll back with a revert commit.
- GitHub Pages sends no security headers (no X-Frame-Options or CSP header). Frame
  protection is the JS guard in `src/main.tsx` plus the meta CSP in `index.html`. Any
  new outside host the browser calls must be added to that CSP `connect-src` and to the
  processors list in `legalContent.ts`.
- Build-time `VITE_*` values come from GitHub repository variables (see deploy.yml).
  They are public by design: publishable or anon keys only.

## Supabase (project ref `lsxgxgguwvwdgdbassus`, eu-west-1 Ireland, Free plan)

- Migrations live in `supabase/migrations/`. Prod has 001, 003 and 004 applied.
  **002 is not applied** in prod. Apply only one reviewed file at a time; never re-run all.
- Edge Function `supabase/functions/delete-account` (verify_jwt on). It takes the user
  only from the session, never from the request body. Deploy it separately from the
  frontend, and deploy it first.
- Every table needs RLS with owner-only policies. `anon` has no table grants (004); do not
  add any back. Storage bucket `user-media` is private, with paths `<uid>/<file>`.
- Never put a service_role or secret key in the browser, the repo or a test. Security tests
  must use only the publishable key, because service_role skips RLS.
- Free plan limits: no downloadable backups, no leaked-password protection (the sign-up form checks
  HaveIBeenPwned itself once claude/pwned-password ships), and the built-in email sends about 2 mails per hour.
- Cloud Account is hidden behind `?cloud=1`. Keep it unlisted until the user says otherwise.

## Tests that touch Supabase

- `scripts/integration/` (README there) runs against a local Docker Supabase with
  synthetic users. Never point it at real users.
- `npm run security:isolation:sql` runs the rolled-back RLS check against any database.
  It writes nothing.

## Needs the user's explicit approval

- Merging or pushing to `main` (production release). Show the preview first; release only
  on "yayınla".
- Any live Supabase change: migration, Edge Function deploy, auth settings, deleting data.
- Repository settings, rulesets, secrets.
- Never touch real users' data. Never claim legal or KVKK/GDPR compliance.

## Pitfalls

- The repo is public. No secrets, user data, database dumps or backups in it, ever.
- Cloud sessions often cannot reach `*.supabase.co`, `*.pages.dev` or visionbymine.com
  directly. Check the live site through the user's browser, or through a tool, instead.
- Board year: everything targets 2027. `planningYear()` rolls to the next year from Nov 1.
- Stale docs:
  - `supabase/README.md` says Frankfurt; the real region is Ireland (eu-west-1).
  - `LAUNCH_KIT.md` and the README feature list are marketing notes, not the current state.

## Workflow

- New feature: questions first, then `SPEC.md` with a testable "done" list, then a plan
  the user approves. Then code and tests with evidence (test output, build, screenshot).
  Then a separate review of the diff against `SPEC.md`. Then release and one live check.
- Small fixes skip the SPEC, plan and review steps.
- Fixed the same bug twice? Add the rule here.
- Reply to the user in Turkish, briefly.
