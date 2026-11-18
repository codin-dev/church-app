# Local development

A guide to start the app locally with a database full of **fictitious** data (no real member data).

## Starting

```bash
# from the repo root
docker compose up -d --build            # postgres, backend, frontend
docker compose --profile seed run --rm --build seed   # resets the database and fills it
```

If the default ports are taken on your machine, export these before the commands:

```bash
export POSTGRES_HOST_PORT=5433 BACKEND_HOST_PORT=3010 FRONTEND_HOST_PORT=3001
```

| Service | Default port on the host | Variable |
|---|---|---|
| PostgreSQL | 5432 | `POSTGRES_HOST_PORT` |
| Backend (API `/api/v1`) | 3000 | `BACKEND_HOST_PORT` |
| Frontend | 3001 | `FRONTEND_HOST_PORT` |
| smtp4dev (web interface) | 5050 | |

## Resetting the database (`db:reset`)

```bash
cd backend
NODE_ENV=development ALLOW_DB_RESET=local npm run db:reset   # on the host (reads the connection from backend/.env)
docker compose --profile seed run --rm --build seed       # or in Docker, from the repo root
```

On the host, `NODE_ENV=development` and `ALLOW_DB_RESET=local` must be given explicitly in the shell: the npm script does not set them, so that the protection does not pass by itself. The Docker `seed` service already sets them.

`--build` picks up dependency changes, and the mounts in `docker-compose.yml` (read-only) pick up code changes in `seeds/`, `migrations/`, `scripts/` and `src/`.

The command empties the `public` schema, runs the migrations and then the seed, in a single transaction. The result is identical on every run (a fixed-seed generator); calendar dates are relative to the day of the run. The protections (it refuses on a database with real data) are described in `backend/seeds/README.md`.

`npm run seed:coverage` lists the tables left empty without a reason.

## Songs library (songs hub)

Songs live in a separate application, the songs hub. The app only links to it: the "Cântări" menu item opens the hub in the same tab once an administrator has connected the church (Setări → "Bibliotecă de cântări"), and `GET /api/v1/songs-hub/link` tells the menu where to point. There is no flag to switch it on: the OpenID Connect routes under `/api/v1/oidc` answer 404 until a hub is connected. To try it locally, set these on the backend:

| Variable | Meaning |
|---|---|
| `SONGS_HUB_ALLOW_LOCAL=1` | Accepts an enrollment code for a hub on `localhost` or plain `http`. Ignored when `NODE_ENV=production`. |
| `OIDC_ISSUER` | Overrides the issuer (default `<PUBLIC_URL>/api/v1/oidc`), for when the browser and the hub reach the app on a different address. Development only. |

## Test accounts

All accounts use the same local password: `Local-Dev-2026!`

| Account | Role | Member record |
|---|---|---|
| `admin@local.test` | admin | yes |
| `secretar@local.test` | secretary | yes |
| `pastor@local.test` | pastor | yes (minister, `church_position = Pastor`) |
| `membru@local.test` | member | yes |
| `nelegat@local.test` | member | no (`member_id` NULL), the "account without a record" case |
| `cantaret@local.test` | member + cantaret_view | yes (the existing singing permissions) |

The password is defined in `backend/seeds/accounts.ts` and is valid only on the local database.

One more account, `40722000999@temp.invalid` (phone `0722 000 999`), was activated online and waits in
**Cereri de activare** (`/dashboard/account-claims`): log in as `secretar@local.test` to approve or reject it.

## What data exists

All the data is fictitious and identical on every run (calendar dates move with the day of the run). Names in quotes below are seed values and stay in Romanian.

| Area | Content |
|---|---|
| Members and families | ~150 members (10 former), ≈ 45 families with relationships |
| Church life | ministry roles and ministers, 3 committees with history, 25 events (past and future), 6 minutes with participants and topics |
| Schedules | 2 ministry schedules (one published, over 8 weeks around today, and one draft), unavailabilities, 3 singing groups with members and an 8-week schedule, substitutions and extra voices |
| Requests | 7 membership, 6 baptism, 8 certificate, in the pending, approved and rejected states (no issued certificates: they need PDFs on disk) |
| Inventory | 32 items with a status history and a change log |
| Projects | "Clădirea nouă a bisericii" (the new church building; public, slug `cladirea-noua`: Foundation, Structure and Roof completed, "Grupurile sanitare" (the bathrooms) 38,450 of 60,000 lei, "Încălzirea" (the heating) with thresholds, "Finisajele" (the finishes) automatic), "Tabăra de vară" (the summer camp; members only, stage with bricks) and a draft; ~185 contributions over 12 months (individual, anonymous, collections, one soft-deleted); `membru@local.test` has their own contributions |
| Communication | 5 sent messages (email and SMS) in the history |
| Notifications and settings | a few notifications; the church settings filled in, without email/SMS keys |

The tables intentionally left empty (tokens, logs, files on disk, external keys) are in `INTENTIONALLY_EMPTY` in `backend/seeds/coverage.ts`.

## How to add a seeder

1. Create `backend/seeds/modules/<area>.ts` exporting a `SeedModule` (`name`, `run(ctx)`), with at most 300-400 lines.
2. Use `ctx.client` (the shared transaction), `ctx.rng` (determinism) and `ctx.today` (relative dates); do not use `Math.random()` or `new Date()`.
3. Publish the ids you create in `ctx.ids` (e.g. `ctx.ids.members`, `ctx.ids.users`, `ctx.ids.committees`) for the modules that follow.
4. Register the module in `backend/seeds/index.ts`, in dependency order.
5. Run `NODE_ENV=development ALLOW_DB_RESET=local npm run db:reset` twice (same counts) and `npm run seed:coverage`.
6. A table left empty on purpose goes into `INTENTIONALLY_EMPTY` in `backend/seeds/coverage.ts`, with the reason.

Fictitious data only: emails on `@local.test`, names from `backend/seeds/names.ts`, never from real exports.
