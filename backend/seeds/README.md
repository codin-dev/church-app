# Seed local

Date **fictive** pentru dezvoltarea locală. Nu citi niciodată exporturi reale de membri.

## Comenzi

| Comandă | Unde | Ce face |
|---|---|---|
| `NODE_ENV=development ALLOW_DB_RESET=local npm run db:reset` | `backend/`, pe host | Verifică protecțiile, golește schema `public`, rulează migrațiile și seed-ul. Variabilele vin din shell, scriptul npm nu le setează. |
| `docker compose --profile seed run --rm --build seed` | rădăcina repo-ului | La fel, în rețeaua Docker. |
| `npm run seed:coverage` | `backend/` | Listează tabelele rămase goale fără motiv. Iese cu 1 dacă există. |

`--build` preia modificările de dependențe, iar montările din `docker-compose.yml` preiau modificările de cod.

Dacă portul 5432 de pe host e ocupat, exportă `POSTGRES_HOST_PORT` (și, la nevoie, `BACKEND_HOST_PORT`, `FRONTEND_HOST_PORT`) înainte de `docker compose up` și de `db:reset`.

## Protecții

`db:reset` refuză (cod 1, cu motivul afișat) dacă nu sunt adevărate toate:

1. `NODE_ENV === 'development'`;
2. `ALLOW_DB_RESET === 'local'` (setat doar de serviciul Docker `seed` sau explicit în shell; scriptul npm nu setează nici `ALLOW_DB_RESET`, nici `NODE_ENV`);
3. baza are tabelul `local_dev_marker` (creat de seed) sau nu are date (`users` și `members` lipsesc sau sunt goale).

## Determinism

Generatorul este `Rng(20261016)` (mulberry32). Aceleași nume, familii și conturi la fiecare rulare. Datele calendaristice sunt relative la ziua rulării, cu decalaje deterministe. Emailurile de test sunt doar pe `@local.test`.

## Convenția pentru module noi

1. Creează `seeds/modules/<domeniu>.ts` care exportă un `SeedModule` (`name`, `run(ctx)`), cu cel mult 300–400 de linii.
2. Înregistrează-l în `seeds/index.ts`, în ordinea dependențelor (id-urile create se pasează prin `ctx.ids`).
3. Rulează `npm run seed:coverage`.
4. Un tabel nou lăsat gol intenționat intră în `INTENTIONALLY_EMPTY` din `seeds/coverage.ts`, cu motivul.

Seed-ul nu intră în build-ul de producție (`seeds` este exclus în `tsconfig.json`).
