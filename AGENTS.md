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
  CI runs this scan once, on the PR into `dev`; releases do not scan again.
  Never copy, print or quote its contents.
- No real member data, anywhere: not in seeds, tests, fixtures, screenshots or docs.
- No secrets in the repo or in documented commands.

## Code

- Keep files under roughly 300-400 lines; extract components and utilities instead.
- Backend: Express/TypeScript, PostgreSQL with raw SQL (`pg`), Repository → Service → Controller.
  Frontend: Next.js App Router, Tailwind CSS.
- Migrations live in `backend/migrations/`, numbered sequentially. A new table needs a seeder in
  `backend/seeds/` or an `INTENTIONALLY_EMPTY` reason.
- Tests: `cd backend && REQUIRE_PG=1 npm test`, `cd frontend && npm test`,
  `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`, `npx tsc --noEmit` in `backend/` and `frontend/`.

## Branches and releases

- `main` holds released code; `dev` is the integration branch. Both are permanent: never delete them,
  never force-push them, never commit or push to them directly. GitHub rulesets enforce this: both accept
  changes only through PRs whose required checks pass, `dev` only squash merges and `main` only merge commits.
  The repository administrator may bypass the rules only when merging a PR, never for a direct push.
- All work happens on a feature branch cut from `dev` (`feat/…`, `fix/…`, `chore/…`, `docs/…`), with a PR into
  `dev`, merged with **squash**. The feature branch is deleted after the merge.
- A release goes from `dev` to `main` with a PR merged with a **merge commit** (never squash: a squash makes
  `dev` and `main` drift apart and every later release PR conflicts).
- Dependabot opens its PRs against `dev`.
- Every PR to `dev` that changes `backend/`, `frontend/` or `deploy/` (tests aside) adds one line for the
  people who install the app under `## [Unreleased]` in `CHANGELOG.md`; the **Changelog check (PRs, automatic)**
  workflow fails without it. A PR with nothing for them gets the `no-changelog` label. Never write a versioned
  section by hand.
- A release, in GitHub Actions (see `docs/RELEASING.md`): **Release 1: prepare (dev)** on `dev` turns Unreleased
  into the version on a `release/X.Y.Z` branch and opens its PR into `dev`; merge it (squash, with the
  administrator's bypass, since checks do not start on a PR opened by a workflow); the merge opens the `dev` → `main`
  PR; merge that with a merge commit; then **Release 2: Intel/AMD (amd64)**
  on `main`, then **Release 3: ARM (arm64)**. Releases are published only from `main`. As a fallback, locally with
  `scripts/release/release.sh` and then `scripts/release/github-release.sh`.
- The repository is public. Do not add triggers that run the same checks twice for one change, and do not schedule
  anything more often than weekly. A PR from a fork does not get the `FORBIDDEN_TERMS` secret, so its forbidden-terms
  scan fails: run the scan locally on that branch before merging it with the administrator's bypass.
- CI must be green before a merge. A failing check is a real problem to fix, not to re-run.
- Before opening a PR, review the branch's changes for security (in Claude Code: `/security-review`): authorization on
  every new or changed route, SQL built from strings, shell commands, file paths, uploads, secrets, and data that
  public pages or logs could expose. Fix what it confirms, or say in the PR why a finding does not apply.
