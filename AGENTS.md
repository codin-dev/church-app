# Agent instructions

These rules bind every coding agent (Claude Code, Codex, others) and every human contributor.

## Language

- **Everything technical is in English**: code, identifiers, file names, routes and URL params, DB columns,
  code comments, commit messages, test titles, and all documentation (README, `docs/`, guides, the AI
  reference, `CHANGELOG.md`, `deploy/*.md`).
- **Only text shown to the app's end users is in Romanian**: UI labels, messages, errors, emails, and the
  messages the deploy scripts print to the person installing. Documentation that quotes such a message
  quotes it in Romanian, byte for byte, and explains it in English.

## No leaks

- The product is sold to many churches. Nothing in the repo may name the church it started from, its
  people, its town or its domain. Use example names only (`exemplu.ro`, `example.com`, invented people).
- Before every commit: `node scripts/release/scan-terms.mjs .` must report 0 matches. The private list
  lives outside the repo (`~/.config/chapp/forbidden-terms.txt`; in CI the `FORBIDDEN_TERMS` secret).
  Never copy, print or quote its contents.
- No real member data, anywhere: not in seeds, tests, fixtures, screenshots or docs.
- No secrets in the repo or in documented commands.

## Code

- Keep files under roughly 300-400 lines; extract components and utilities instead.
- Backend: Express/TypeScript, PostgreSQL with raw SQL (`pg`), Repository → Service → Controller.
  Frontend: Next.js App Router, Tailwind CSS.
- Migrations live in `backend/migrations/`, numbered sequentially. A new table needs a seeder in
  `backend/seeds/` or an `INTENTIONALLY_EMPTY` reason.
- Tests: `cd backend && REQUIRE_PG=1 npm test`, `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`,
  `npx tsc --noEmit` in `backend/` and `frontend/`.

## Branches and releases

- `main` holds released code; `dev` is the integration branch. Both are permanent: never delete them,
  never force-push them, never commit or push to them directly. (The repo is private on GitHub Free, so
  GitHub cannot enforce this: it is on every contributor and agent.)
- All work happens on a feature branch cut from `dev` (`feat/…`, `fix/…`, `chore/…`, `docs/…`), with a PR into
  `dev`, merged with **squash**. The feature branch is deleted after the merge.
- A release goes from `dev` to `main` with a PR merged with a **merge commit** (never squash: a squash makes
  `dev` and `main` drift apart and every later release PR conflicts).
- Dependabot opens its PRs against `dev`.
- Releases are published only from `main`: normally with the **Release** workflow in GitHub Actions (one button);
  as a fallback, locally with `scripts/release/release.sh` and then `scripts/release/github-release.sh`
  (see `docs/RELEASING.md`).
- Actions minutes are limited (private repo on GitHub Free: 2000 min/month). Do not add triggers that run the
  same checks twice for one change, and do not schedule anything more often than weekly.
- CI must be green before a merge. A failing check is a real problem to fix, not to re-run.
