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

- Work goes to `dev` (or a branch off `dev`); `main` receives releases. Squash merges only.
- Releases are published only with `scripts/release/release.sh` (see `docs/RELEASING.md`).
