# Dezvoltare locală

Ghid pentru a porni aplicația local cu o bază de date plină de date **fictive** (fără date reale ale membrilor).

## Pornire

```bash
# din rădăcina repo-ului
docker compose up -d --build            # postgres, backend, frontend
docker compose --profile seed run --rm --build seed   # resetează baza și o populează
```

Dacă porturile implicite sunt ocupate pe mașina ta, exportă înainte de comenzi:

```bash
export POSTGRES_HOST_PORT=5433 BACKEND_HOST_PORT=3010 FRONTEND_HOST_PORT=3001
```

| Serviciu | Port implicit pe host | Variabilă |
|---|---|---|
| PostgreSQL | 5432 | `POSTGRES_HOST_PORT` |
| Backend (API `/api/v1`) | 3000 | `BACKEND_HOST_PORT` |
| Frontend | 3001 | `FRONTEND_HOST_PORT` |
| smtp4dev (interfață web) | 5050 | |

## Resetarea bazei (`db:reset`)

```bash
cd backend
NODE_ENV=development ALLOW_DB_RESET=local npm run db:reset   # pe host (citește conexiunea din backend/.env)
docker compose --profile seed run --rm --build seed       # sau în Docker, din rădăcina repo-ului
```

Pe host, `NODE_ENV=development` și `ALLOW_DB_RESET=local` trebuie date explicit în shell: scriptul npm nu le setează, ca protecția să nu treacă de la sine. Serviciul Docker `seed` le setează deja.

`--build` preia modificările de dependențe, iar montările din `docker-compose.yml` (doar citire) preiau modificările de cod din `seeds/`, `migrations/`, `scripts/` și `src/`.

Comanda golește schema `public`, rulează migrațiile și apoi seed-ul, într-o singură tranzacție. Rezultatul e identic la fiecare rulare (generator cu seed fix); datele calendaristice sunt relative la ziua rulării. Protecțiile (se refuză pe o bază cu date reale) sunt descrise în `backend/seeds/README.md`.

`npm run seed:coverage` listează tabelele rămase goale fără motiv.

## Conturi de test

Toate conturile folosesc aceeași parolă locală: `Local-Dev-2026!`

| Cont | Rol | Fișă de membru |
|---|---|---|
| `admin@local.test` | admin | da |
| `secretar@local.test` | secretary | da |
| `pastor@local.test` | pastor | da (slujitor, `church_position = Pastor`) |
| `membru@local.test` | member | da |
| `nelegat@local.test` | member | nu (`member_id` NULL), cazul „cont fără fișă” |
| `cantaret@local.test` | member + cantaret_view | da (permisiunile de cântări existente) |

Parola e definită în `backend/seeds/accounts.ts` și e valabilă doar pe baza locală.

## Ce date există

Toate datele sunt fictive și identice la fiecare rulare (datele calendaristice se mută odată cu ziua rulării).

| Domeniu | Conținut |
|---|---|
| Membri și familii | ~150 de membri (10 foști), ≈ 45 de familii cu relații |
| Viața bisericii | roluri în slujire și slujitori, 3 comitete cu istoric, 25 de evenimente (trecute și viitoare), 6 procese-verbale cu participanți și subiecte |
| Cântări | 8 categorii, 59 de cântări cu titluri fictive (una ștearsă), 7 liste de serviciu (una activă) |
| Programări | 2 programări de slujire (una publicată, pe 8 săptămâni în jurul zilei de azi, și o ciornă), indisponibilități, 3 trupe de cântare cu membri și programare pe 8 săptămâni, înlocuiri și voci suplimentare |
| Cereri | 7 de înscriere, 6 de botez, 8 de adeverință, în stările în așteptare, aprobată și respinsă (fără adeverințe emise: cer PDF-uri pe disc) |
| Inventar | 32 de obiecte cu istoric de stare și jurnal de modificări |
| Proiecte | „Clădirea nouă a bisericii” (public, slug `cladirea-noua`: Fundația, Structura și Acoperișul finalizate, „Grupurile sanitare” 38.450 din 60.000 lei, „Încălzirea” cu praguri, „Finisajele” automată), „Tabăra de vară” (doar membri, etapă cu cărămizi) și o ciornă; ~185 de contribuții pe 12 luni (individuale, anonime, colecte, una ștearsă logic); `membru@local.test` are contribuții proprii |
| Comunicare | 5 mesaje trimise (email și SMS) în istoric |
| Notificări și setări | câteva notificări; setările bisericii completate, fără chei de email/SMS |

Tabelele lăsate goale intenționat (tokenuri, jurnale, fișiere pe disc, chei externe) sunt în `INTENTIONALLY_EMPTY` din `backend/seeds/coverage.ts`.

## Cum adaugi un seeder

1. Creează `backend/seeds/modules/<domeniu>.ts` care exportă un `SeedModule` (`name`, `run(ctx)`), cu cel mult 300–400 de linii.
2. Folosește `ctx.client` (tranzacția comună), `ctx.rng` (determinism) și `ctx.today` (date relative); nu folosi `Math.random()` sau `new Date()`.
3. Id-urile create le publici în `ctx.ids` (de ex. `ctx.ids.members`, `ctx.ids.users`, `ctx.ids.committees`) pentru modulele care urmează.
4. Înregistrează modulul în `backend/seeds/index.ts`, în ordinea dependențelor.
5. Rulează `NODE_ENV=development ALLOW_DB_RESET=local npm run db:reset` de două ori (aceleași numărători) și `npm run seed:coverage`.
6. Un tabel lăsat gol intenționat intră în `INTENTIONALLY_EMPTY` din `backend/seeds/coverage.ts`, cu motivul.

Doar date fictive: emailuri pe `@local.test`, nume din `backend/seeds/names.ts`, niciodată din exporturi reale.
