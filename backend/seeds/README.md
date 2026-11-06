# Local seed

**Fictitious** data for local development. Never read real member exports.

## Commands

| Command | Where | What it does |
|---|---|---|
| `NODE_ENV=development ALLOW_DB_RESET=local npm run db:reset` | `backend/`, on the host | Checks the protections, empties the `public` schema, runs the migrations and the seed. The variables come from the shell, the npm script does not set them. |
| `docker compose --profile seed run --rm --build seed` | repo root | The same, inside the Docker network. |
| `npm run seed:coverage` | `backend/` | Lists the tables left empty without a reason. Exits with 1 if there are any. |

`--build` picks up dependency changes, and the mounts in `docker-compose.yml` pick up code changes.

If port 5432 on the host is taken, export `POSTGRES_HOST_PORT` (and, if needed, `BACKEND_HOST_PORT`, `FRONTEND_HOST_PORT`) before `docker compose up` and `db:reset`.

## Protections

`db:reset` refuses (code 1, with the reason shown) unless all of these are true:

1. `NODE_ENV === 'development'`;
2. `ALLOW_DB_RESET === 'local'` (set only by the Docker `seed` service or explicitly in the shell; the npm script sets neither `ALLOW_DB_RESET` nor `NODE_ENV`);
3. the database has the `local_dev_marker` table (created by the seed) or has no data (`users` and `members` are missing or empty).

## Determinism

The generator is `Rng(20261016)` (mulberry32). The same names, families and accounts on every run. Calendar dates are relative to the day of the run, with deterministic offsets. Test emails are only on `@local.test`.

## Convention for new modules

1. Create `seeds/modules/<area>.ts` exporting a `SeedModule` (`name`, `run(ctx)`), with at most 300-400 lines.
2. Register it in `seeds/index.ts`, in dependency order (the ids created are passed through `ctx.ids`).
3. Run `npm run seed:coverage`.
4. A new table left empty on purpose goes into `INTENTIONALLY_EMPTY` in `seeds/coverage.ts`, with the reason.

The seed does not go into the production build (`seeds` is excluded in `tsconfig.json`).
