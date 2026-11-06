# Aplicația pe Coolify

Pentru cine are deja un server cu [Coolify](https://coolify.io). Coolify face HTTPS și rutarea; aplicația vine ca un singur fișier Compose, `deploy/compose.coolify.yml`. **Nu folosiți** `install.sh`, `manage.sh`, `update.sh` sau `restore.sh` pe Coolify: ele pornesc propriul proxy (Caddy) și lucrează cu un folder de pe server.

Cum să citiți textul: ce scrie despre fișierul Compose și despre aplicație a fost încercat cu o copie locală a proxy-ului Traefik (vezi „Ce a fost verificat"). Ce scrie despre comportamentul lui Coolify (modul Raw, etichetele, `env_file`) a fost citit în codul sursă Coolify v4 (`ApplicationDeploymentJob.php`, `parsers.php`). Ce scrie despre ecranele și opțiunile din Coolify este marcat **[neverificat]**: nu a rulat un Coolify real la scrierea lui, deci numele opțiunilor se pot schimba în versiunea voastră.

**Obligatoriu: modul Raw** (opțiunea „deploy file as-is" a unei aplicații Docker Compose, vezi pasul 1) **[neverificat: numele opțiunii]**. În modul obișnuit Coolify rescrie fișierul: dublează semnul `$` din etichete (nicio regulă nu se potrivește, site-ul dă 404) și adaugă un `env_file` cu toate variabilele la toate serviciile (frontend-ul ar primi cheile secrete). În modul Raw nu face nici una, iar Compose completează `${...}` din variabilele puse de voi. Proxy-ul Coolify trebuie să fie Traefik (nu Caddy).

Doar procesoare amd64 (x86-64) sunt acceptate pentru imaginile publicate.

## 1. Resursa

1. În Coolify: proiect nou, resursă nouă de tip **Application dintr-un depozit Git**, cu „build pack" **Docker Compose** și locația fișierului Compose `deploy/compose.coolify.yml` **[neverificat: numele din ecrane]**. Apoi porniți opțiunea Raw („deploy file as-is" în ecranul „Compose deployment") **[neverificat]**. Nu lipiți fișierul într-un „Service" Coolify: acela nu are modul Raw, își adaugă `env_file` și poate dubla `$` în etichete, deci frontend-ul ar primi cheile secrete și rutele nu s-ar potrivi. Modul Raw cere un depozit Git la care Coolify are acces (copia depozitului cu `deploy/compose.coolify.yml`).
2. Imaginile sunt `${REGISTRY}/church-app-backend:${APP_VERSION}` și `${REGISTRY}/church-app-frontend:${APP_VERSION}`. `REGISTRY` și `APP_VERSION` vi le dă cel care v-a livrat aplicația (același `release.env` ca la `install.sh`). Pentru a construi din sursă, înlocuiți fiecare `image:` cu un `build:` spre folderele `backend/` și `frontend/`.
3. **Câmpul „Domains" al serviciilor lăsați-l gol** **[neverificat]**. Rutarea o fac etichetele Traefik din fișier; un domeniu pus și în Coolify ar crea un al doilea set de reguli.
   Fișierul leagă `backend` și `frontend` de rețeaua externă `coolify` (unde vede proxy-ul containerele; `traefik.docker.network=coolify`) și de o rețea privată `app`; baza de date este numai pe `app`. Serviciile se găsesc între ele prin nume care există doar pe rețeaua privată (`<ROUTER_NAME>-api`, `<ROUTER_NAME>-db`), ca să nu fie confundate cu ale altor resurse de pe rețeaua comună.
4. Adăugați în DNS o înregistrare A de la adresa aleasă spre serverul Coolify, înainte de prima pornire (certificatul se cere la primul acces).

## 2. Variabile

În modul Raw Coolify nu descoperă singur variabilele: **adăugați-le voi, pe toate, la variabilele de mediu ale resursei** **[neverificat]**. Cele scrise `${NUME:?}` în fișier sunt obligatorii: fără ele pornirea este refuzată, cu numele lipsei. Lista de adăugat: `REGISTRY`, `APP_VERSION`, `APP_DOMAIN`, `DB_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `EMAIL_SETTINGS_ENCRYPTION_KEY`, `PUBLIC_CERTIFICATE_VERIFICATION_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, plus `ROUTER_NAME` dacă vreți altă valoare decât `church`.

| Variabilă | Ce este |
| --- | --- |
| `REGISTRY`, `APP_VERSION` | de unde se iau imaginile și ce versiune |
| `APP_DOMAIN` | adresa fără `https://` și fără port, de exemplu `biserica.exemplu.ro`. Din ea se fac regulile proxy-ului și `PUBLIC_URL` |
| `DB_PASSWORD` | parola bazei de date |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | cheile conexiunilor |
| `EMAIL_SETTINGS_ENCRYPTION_KEY` | cheia cu care se păstrează criptate parolele de email |
| `PUBLIC_CERTIFICATE_VERIFICATION_SECRET` | cheia verificării publice a adeverințelor |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | cheile notificărilor pe telefon (perechea se face o dată și nu se mai schimbă: altfel telefoanele trebuie să se aboneze din nou) |

Opționale, cu valoare implicită: `ROUTER_NAME` (implicit `church`; schimbați-l dacă mai aveți pe același Coolify o a doua instalare, numele trebuie să fie unic și fără puncte), `DB_USER`, `DB_NAME`, `DB_HOST` (implicit `<ROUTER_NAME>-db`, baza de date din același fișier), `BACKUP_KEEP` (câte copii se păstrează, implicit 7), `NOTIFICATION_PROVIDER` și limitele de cereri.

**Generarea secretelor.** Fiecare cheie (în afară de VAPID) este un text la întâmplare de 64 de caractere. Folosiți generatorul managerului vostru de parole, sau pe calculatorul vostru `openssl rand -hex 32` (o dată pentru fiecare cheie; `openssl rand -hex 24` pentru parola bazei de date). Copiați valoarea direct în câmpul din Coolify; nu o scrieți într-o comandă, într-un mesaj sau într-un fișier din depozit. Perechea VAPID se face cu imaginea aplicației (vă arată cele două chei pe ecran, o dată):

```
docker run --rm --entrypoint node REGISTRY/church-app-backend:VERSIUNE -e "const k=require('web-push').generateVAPIDKeys();console.log(k.publicKey);console.log(k.privateKey)"
```

Păstrați toate aceste valori într-un loc sigur (managerul de parole). Fără `EMAIL_SETTINGS_ENCRYPTION_KEY` o restaurare nu poate citi parolele de email salvate.

## 3. Cum este rutată adresa

O singură adresă: `/api/v1/...` și `/health` merg la serviciul `backend`, tot restul la `frontend`. Etichetele din fișier fac asta cu **reguli explicite, fără ștergerea prefixului**: aplicația cere ca drumul să rămână `/api/v1/...`. Varianta „domeniu cu cale pe serviciul backend" din Coolify poate șterge prefixul (opțiunea de ștergere a prefixurilor, **[neverificat]** dacă este pornită implicit); cu ștergere, backend-ul primește `/setup/status` în loc de `/api/v1/setup/status` și răspunde 404. De aceea a fost aleasă varianta cu etichete.

Numele `http`, `https` și `letsencrypt` (punctele de intrare și rezolvatorul de certificate ale proxy-ului Coolify) și faptul că proxy-ul are `exposedbydefault=false` sunt luate din codul sursă Coolify (`proxy.php`), nerulate încă pe un Coolify real. Pe `http` fișierul pune o redirecționare spre `https`. Dacă folosiți o „destinație" Coolify a cărei rețea nu se numește `coolify`, schimbați numele rețelei externe în fișier (`networks:` și eticheta `traefik.docker.network`).

## 4. Prima pornire

1. Porniți resursa. Backend-ul rulează singur migrările bazei de date la pornire.
2. În jurnalul serviciului `backend` apare o dată linia „Cod de configurare (o singură afișare)". Deschideți `https://<adresa>/setup` și **scrieți codul în pagină**; nu deschideți adrese de forma `...?code=...`: jurnalul de acces al lui Traefik (dacă este pornit) păstrează adresa întreagă, cu tot cu cod.
3. Asistentul nu are pasul „Adresa": adresa este `APP_DOMAIN` (prin `PUBLIC_URL`). Fără proxy propriu, aplicația nu salvează niciun domeniu din asistent și ignoră unul salvat mai înainte: adresa rămâne cea din `APP_DOMAIN`. `APP_DOMAIN` este doar numele gazdei, fără `https://`, fără cale și fără port, cu punct (de exemplu `biserica.exemplu.ro`); o valoare cu cale sau cu schemă oprește pornirea backend-ului, cu un mesaj. La fel o valoare cu port (de exemplu `biserica.exemplu.ro:8443`), pentru că regula `Host()` a lui Traefik nu se potrivește cu un port: backend-ul se oprește cu „APP_DOMAIN must be a bare host name, without a port” și cu explicația în română. Această verificare o pornește `DEPLOY_PLATFORM: coolify`, scris deja în `compose.coolify.yml`; nu îl adăugați și nu îl scoateți. Restul pașilor sunt ca la orice instalare. Pasul „Copii de siguranță" face o copie de probă.

## 5. Copii de siguranță

Copia se face în aplicație, cu o comandă care nu are nevoie de terminal:

```
su-exec appuser node dist/scripts/backup-run.js
```

Se rulează în containerul `backend`, din folderul `/app`. Scrie ultima linie cu numele arhivei, iar pe mesajele de stare locul întreg (`/app/backups/install/chapp-backup-....tar.gz`). Două rulări deodată nu se calcă (încuietoare în baza de date), iar după fiecare copie se șterg cele mai vechi peste `BACKUP_KEEP`.

- **Copie programată**: în Coolify, „Scheduled Tasks" ale resursei, comanda de mai sus, de exemplu o dată pe noapte, cu numele **întreg** al containerului backend, așa cum îl arată `docker ps` (probabil de forma `<uuid>-backend-1`, dedus din regulile Compose, **neverificat pe un Coolify real**) **[neverificat]**.
- **Unde ajunge**: în volumul `backups` al resursei, deci pe același server. Trimiterea spre un spațiu S3 din `backup.sh` este făcută pentru serverul de la `install.sh` și **nu este disponibilă aici**. Mutați arhivele în afara serverului cu ce folosiți deja pentru volume Docker (de exemplu copiați din `/var/lib/docker/volumes/<resursa>_backups/_data/install`), sau cu funcțiile Coolify de copie și de spațiu S3 **[neverificat: nu am verificat dacă acoperă un Postgres definit într-un fișier Compose]**. Arhiva conține parole și chei: păstrați-o într-un loc sigur.
- **Înainte de o actualizare**: `su-exec appuser node dist/scripts/backup-run.js --pre-update` face o copie cu nume propriu (`chapp-preupdate-...`) pe care curățarea automată nu o șterge niciodată. După o actualizare reușită o puteți șterge manual din volum.

## 6. Actualizare

1. Faceți copia dinaintea actualizării (mai sus) și notați numele ei și versiunea curentă.
2. Schimbați `APP_VERSION` în variabilele resursei și apăsați „Redeploy" **[neverificat]**. Migrările rulează la pornirea backend-ului. Verificați `https://<adresa>/health` și faceți o conectare.

## 7. Revenirea la versiunea veche

1. Puneți înapoi vechiul `APP_VERSION` și redeploy. Dacă noua versiune nu a apucat să schimbe baza de date, atât este de făcut.
2. Dacă migrările noii versiuni au rulat (au apărut tabele sau coloane noi), versiunea veche poate să nu le înțeleagă: restaurați și datele din copia `chapp-preupdate-...` (secțiunea următoare). Datele scrise după actualizare se pierd.

## 8. Restaurarea datelor (manual)

Pașii se fac pe serverul Docker (SSH), cu numele containerelor din `docker ps` (în Coolify au un sufix cu identificatorul resursei). Au fost rulați așa cum sunt scriși, pe o copie locală a resursei. `PG` este containerul `postgres`, `API` containerul `backend`, `WEB` containerul `frontend`, `VOLUM` volumul `uploads` (vezi `docker volume ls`), `FISIER` numele arhivei.

```
docker stop WEB API
mkdir -p restaurare && cd restaurare
docker cp API:/app/backups/install/FISIER .      # sau puneți arhiva aici cu orice altă cale
tar -xzf FISIER                                  # database.dump, manifest.json, secrets.env, uploads/
docker exec -i PG pg_restore --list < database.dump > /dev/null   # trebuie să nu dea eroare; altfel opriți-vă

# baza de date: schema este refăcută într-o singură tranzacție; la o eroare datele vechi rămân
docker exec -i -e PGOPTIONS="-c client_min_messages=warning" PG sh -c 'set -e
sql="$({ printf "%s\n" "DROP SCHEMA IF EXISTS public CASCADE;" "CREATE SCHEMA public AUTHORIZATION pg_database_owner;" "GRANT USAGE ON SCHEMA public TO PUBLIC;"; pg_restore --clean --if-exists --no-owner -f -; })"
printf "%s\n" "$sql" | psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q -v ON_ERROR_STOP=1 --single-transaction > /dev/null' < database.dump

# fișierele încărcate: cele de acum se mută într-un folder .before-restore-<număr> (nu se șterge nimic; la o a doua restaurare se face unul nou), apoi se pun cele din copie
docker run --rm -v VOLUM:/uploads -v "$PWD/uploads":/from:ro alpine sh -c 'set -e; d=/uploads/.before-restore-$(date +%s); mkdir "$d"
for e in /uploads/* /uploads/.[!.]*; do [ -e "$e" ] || continue; case "$e" in /uploads/.before-restore*) continue ;; esac; mv "$e" "$d"/; done
cp -a /from/. /uploads/; chown -R 1001:1001 /uploads'

docker start API WEB
```

Dacă restaurați pe o resursă nouă, înainte de pornire puneți în variabilele Coolify aceleași valori ca în `secrets.env` din arhivă (`EMAIL_SETTINGS_ENCRYPTION_KEY`, `PUBLIC_CERTIFICATE_VERIFICATION_SECRET`, `JWT_*`, `VAPID_*`; `DB_PASSWORD` rămâne cea nouă); altfel parolele de email salvate nu se mai pot citi și conexiunile existente se închid. Copiați valorile direct din fișier în câmpurile Coolify. Dacă arhiva este dintr-o versiune mai nouă decât aplicația, puneți mai întâi versiunea nouă. După pornire verificați `https://<adresa>/health` și conectarea. Domeniul nu face parte din copie: este `APP_DOMAIN` (un domeniu salvat în baza de date de o instalare cu Caddy este ignorat aici).

## Ce a fost verificat

Pe un calculator, fără Coolify: fișierul Compose cu `docker compose config` (variabile lipsă, fără porturi, rețeaua externă `coolify` plus una privată, baza de date numai pe cea privată); apoi aplicația pornită cu fișierul acesta, un Traefik v3 cu furnizorul Docker (cu aceleași etichete, pe rețeaua `coolify`), backend-ul real, o bază PostgreSQL reală și un frontend înlocuit de un mic releu spre serverul de dezvoltare al interfeței. S-au văzut: `/api/v1/...` și `/health` ajung la backend cu drumul intact, restul la interfață, `http` trimite la `https`, frontend-ul nu primește secretele, încărcarea unui fișier prin proxy, copia programată, copia dinainte de actualizare și restaurarea din secțiunea 8 (de două ori la rând). Comportamentul modului Raw al lui Coolify a fost verificat doar citind codul lui sursă. Nu s-a verificat: nimic din interfața Coolify, certificatele reale (Let's Encrypt), imaginile construite complet, actualizarea prin schimbarea versiunii.
