# Publicarea unei versiuni

Ghid pentru cine publică versiuni noi ale aplicației (nu pentru cine o instalează; acelora li se adresează [ghidul](guide/README.md)). Singura cale de a publica este `scripts/release/release.sh`.

## Înainte de publicare

1. Treceți în `CHANGELOG.md` o secțiune `## [X.Y.Z] - data`, cu cel puțin o linie de text sub titlu (nu doar titluri). Fără ea scriptul refuză versiunea.
2. Comiteți totul. Arborele git trebuie să fie curat, fără fișiere noi necomise.
3. Porniți o bază de date locală de test: testele backend rulează cu `REQUIRE_PG=1`.
4. Conectați-vă la registry cu `docker login`. Scriptul nu se autentifică singur.
5. Aveți pe calculator lista privată de termeni interziși, în `~/.config/chapp/forbidden-terms.txt`. Fără ea scriptul nu publică nimic. Lista nu intră niciodată în depozit.

## Comanda

```bash
REGISTRY=ghcr.io/exemplu scripts/release/release.sh 1.2.3
```

`REGISTRY` este obligatoriu, cu forma `<gazdă>/<organizație>`, cu litere mici (`ghcr.io/exemplu` este un exemplu; folosiți organizația dumneavoastră). Versiunea trebuie să fie semver `X.Y.Z`. Imaginile se numesc `<REGISTRY>/church-app-backend:X.Y.Z` și `<REGISTRY>/church-app-frontend:X.Y.Z`.

Opțiunea `--first-publish` se folosește doar la prima publicare a unui pachet. Atunci registry-ul răspunde „denied” sau „unauthorized” la verificarea că versiunea nu există încă, fiindcă pachetul nu există; opțiunea trece peste acel răspuns. Dacă pachetele există, nu o folosiți: un „denied” înseamnă atunci o autentificare greșită.

## Ce face scriptul, în ordine

1. Verifică versiunea, numele registry-ului (și numele acesta trece prin scanare), arborele curat, că eticheta `vX.Y.Z` nu există nici local, nici pe `origin`, și secțiunea din `CHANGELOG.md`.
2. Scanează arborele de fișiere după termenii interziși.
3. Verifică în registry că versiunea nu este deja publicată. O versiune publicată nu se suprascrie niciodată.
4. Rulează testele backend (`REQUIRE_PG=1`), apoi testele frontend și ale scripturilor.
5. Construiește ambele imagini pentru linux/amd64, dintr-o arhivă a commit-ului curent, și verifică arhitectura.
6. Scanează cele două imagini.
7. Construiește commit-ul etichetei și îl scanează.
8. Publică imaginile (întâi frontend, apoi backend) și creează eticheta `vX.Y.Z` local.

Nimic nu se publică înainte să treacă toate verificările și scanările. O scanare care nu poate porni oprește publicarea. Nicio variabilă de mediu nu poate sări peste un pas.

## Eticheta

Pe ramură, `deploy/release.env` rămâne cu valori de umplutură (`REGISTRY=<registry>`, `APP_VERSION=<version>`). Numai commit-ul etichetei are valorile reale. Ramura nu se mută.

Eticheta se creează doar local. **Publicați-o singuri**: `git push origin vX.Y.Z`. Clienții își iau fișierele de instalare din această etichetă, deci fără ea o actualizare ar folosi fișierele versiunii vechi.

## Dacă publicarea se oprește la jumătate

Dacă imaginea frontend s-a publicat, dar cea backend nu, mesajul scriptului spune ce să faceți: ștergeți versiunea din pachetul frontend (în pagina pachetului, la „Versions”), verificați că nici backend nu o are, apoi rulați din nou; sau publicați următoarea versiune patch. Dacă imaginile s-au publicat, dar eticheta nu s-a creat, scriptul vă dă comanda `git tag` potrivită.

## Reguli pentru cine pregătește o versiune

- **`deploy/Caddyfile`.** Caddy pornește cu `--resume`, deci păstrează configurația salvată la prima pornire. O schimbare în `Caddyfile` (rute, antete, filtrul de jurnal) nu ajunge pe serverele deja instalate, iar `update` nu o aplică. Regula: nicio schimbare în `Caddyfile` fără un pas care o aplică la actualizare. Până se rezolvă, această problemă rămâne deschisă.
- **Fișierele clientului.** O actualizare din registry folosește fișierele Compose din folderul descărcat, nu pe cele ale versiunii noi. Spuneți clienților să descarce întâi eticheta noii versiuni, apoi să ruleze `update`. Dacă versiunea cerută diferă de cea din `deploy/release.env`, `update` afișează un avertisment și continuă.
- **Arhitectură.** Imaginile sunt doar linux/amd64. Serverele arm64 folosesc instalarea din surse.
- **Migrările lungi.** După o actualizare, aplicația are 180 de secunde ca să fie sănătoasă, altfel se revine automat. O migrare lungă poate depăși timpul; clientul poate mări `UPDATE_HEALTH_SECONDS`.
- **Nume de biserică gol.** Vezi nota din `CHANGELOG.md`: o instalare veche cu numele bisericii gol nu mai emite documente.

## Chei de acces pentru clienți

Imaginile stau într-un registry privat, deci fiecare client primește propria cheie de citire, nu una comună:

- un utilizator de registry pentru fiecare client, cu nume neutru (de exemplu `client-exemplu`, nu numele bisericii), cu drept doar de citire a celor două pachete;
- cheia se dă clientului pe un canal separat de ghid și se scrie o singură dată, la instalare, de către client, în terminalul lui;
- cheia unui client se revocă fără să afecteze ceilalți clienți;
- evidența cheilor (cine are ce cheie, când a fost dată) se ține într-un loc privat, în afara depozitului. În depozit nu intră nicio cheie și niciun nume real de client.

Instalarea folosește utilizatorul `church-client` dacă nu se dă altul prin `REGISTRY_USER`.
