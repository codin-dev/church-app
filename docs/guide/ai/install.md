# Install, setup wizard, domain

Part of the [operator reference](OPERATOR.md). Read its safety rules first. People guides: [deploy/COOLIFY.md](../../../deploy/COOLIFY.md) (Coolify, the main path), [install-hetzner.md](../install-hetzner.md), [install-any-server.md](../install-any-server.md).

## Coolify install

The main install path. People guide: [deploy/COOLIFY.md](../../../deploy/COOLIFY.md). On Coolify **none of `install.sh`, `manage.sh`, `update.sh`, `restore.sh`, `backup.sh` is used**: they start their own Caddy and work on `deploy/.env`. The app is one Coolify resource of type „Docker Compose” („Docker Compose Empty” in older Coolify versions) made from the pasted `deploy/compose.coolify.yml`; its variables are in [environment.md](environment.md#coolify-variables). Moving an install of the previous layout: [migrate-existing.md](migrate-existing.md).

Everything in this section that happens in Coolify's own screens is written as designed and **not checked on a real Coolify yet** (see [Not proven yet](OPERATOR.md#not-proven-yet)). Follow it with the human, step by step; when a screen does not match, describe what the human sees and ask.

### Coolify: preconditions

An empty server: Ubuntu 22.04+ or Debian 12+, `x86_64`/`amd64` or `aarch64`/`arm64`, at least 1900000 KB of memory (below 3800000 KB a warning only), at least 20 GB free on `/`, `curl` present, nothing else on 80 and 443. On Arm the version's images must have an arm64 variant (the ARM release workflow ran for that version); ask the vendor when unsure. The human needs: the access key, the archive address, a domain whose DNS they can edit.

Getting the release archive is the same command as for `install.sh` ([Install](#install), "Getting the release"): the human types the key. Check: `ls /opt/church-app/deploy/coolify-bootstrap.sh /opt/church-app/deploy/compose.coolify.yml /opt/church-app/deploy/coolify-compose.sh`.

### Coolify: the bootstrap command

```
sudo bash /opt/church-app/deploy/coolify-bootstrap.sh
bash /opt/church-app/deploy/coolify-bootstrap.sh --print-compose
```

- Plain run: needs root and a terminal. It reads every answer from `/dev/tty`; an assistant's shell has none and gets „Nu găsesc un terminal pentru întrebări. Rulați comanda direct în fereastra conexiunii la server.” **The human runs it** in the server's console (SSH or the provider's web console); never type their password or key yourself.
- `--print-compose`: prints the filled compose file again (runs `deploy/coolify-compose.sh`), no root needed. `-h`/`--help`: usage. Anything else: „Opțiune necunoscută: …”, exit 1.

What it does, in order: checks root, OS, architecture, memory, disk, `curl`; renders the compose file from `release.env` (a broken release folder stops here, before anything is changed); opens the terminal; when the container `coolify` is running says „Coolify este deja instalat pe acest server; nu îl instalez din nou și nu creez alt cont.” and skips to the account check; otherwise (with „O instalare Coolify anterioară nu s-a terminat; o reiau.” when `/data/coolify/source/.env` exists but Coolify does not run) asks the Coolify account: a name of 3 to 255 characters from `A-Z a-z 0-9 _ - space` (no diacritics), an e-mail, a password of at least 8 characters with a lower case and an upper case letter, a digit and a symbol from `! @ % + = , . _ -` (other symbols and spaces are refused, so the value reaches Coolify's `.env` unchanged), typed twice (three attempts), and runs Coolify's own installer with `ROOT_USERNAME`, `ROOT_USER_EMAIL`, `ROOT_USER_PASSWORD` in its environment only. Then it waits up to 180 s for a row in `users` of Coolify's database (container `coolify-db`); once the account exists it blanks the value of `ROOT_USER_PASSWORD=` in `/data/coolify/source/.env` (the key stays) and says „Am șters parola contului Coolify din …”; asks the registry key (hidden) and runs `docker login <registry host> -u church-client --password-stdin` (`REGISTRY_USER` overrides the user); opens 22, 80, 443, 8000, 6001, 6002 in `ufw` when `ufw` is active; prints the compose file between two lines `-----` and the Romanian next steps („Pașii următori, în ordine:”).

#### Exit codes of coolify-bootstrap.sh

- `0`: done (next steps printed), or `--print-compose`/`--help`.
- `1`: refused or failed, with one of the messages below. Coolify stays installed when it got that far; running the command again is safe.

#### Messages of coolify-bootstrap.sh and next step

| Message (start) | Next step |
| --- | --- |
| „Pregătirea serverului cere drepturi de administrator. Rulați: sudo bash …” | Run with `sudo` |
| „Sistem neacceptat: …” / „Versiune prea veche: …” / „Sistem necunoscut: …” / „Tip de procesor neacceptat: …” | Unsupported server. Tell the human |
| „Memorie insuficientă: … MB. Sunt necesari cel puțin 2 GB.” / „Spațiu liber insuficient: … GB. Sunt necesari cel puțin 20 GB.” | A bigger server |
| „Lipsește comanda curl. …” | `sudo apt-get install -y curl ca-certificates`, then again |
| „Eroare: … are valori de completat …” / „Eroare: REGISTRY din … lipsește …” / „Eroare: APP_VERSION din … lipsește …” | Not a release archive (a source checkout). The human downloads the release archive |
| „Instalarea Coolify a eșuat. …” | Network; run again |
| „ATENȚIE: Coolify nu are încă un cont de administrator, …” | Coolify refused the account (password in a breach list, or an e-mail domain that does not exist). Coolify's sign-up page on `:8000` is open to anyone: the human opens `http://<ip>:8000` **at once**, creates the account with another password, then runs the command again |
| „Cheia de acces a fost refuzată. …” | Wrong or revoked key; the human checks with the vendor and runs again |
| „Nu pot contacta registrul de imagini …” | Network or DNS of the server |
| „Nu am putut deschide portul … în firewall (ufw).” | Look at `sudo ufw status`; ask the human |
| „Nu am primit o parolă potrivită. …” / „Nu am primit niciun răspuns.” / „Cheia de acces este goală.” | The human runs it again and answers |

„Firewall-ul serverului (ufw) nu este pornit; nu am schimbat nimic. …” is information: when the provider has its own firewall, the human opens the same six ports there.

### Coolify: in the panel

The next steps the script prints, with the exact names:

1. DNS: two A records to the server's IPv4, `<domain>` and `coolify.<domain>`, **before** anyone opens the domain (a resolver that saw "no such name" keeps it up to an hour). Check with `dig +short <domain>` and `dig +short coolify.<domain>`.
2. `http://<ip>:8000`, sign in with the account from the bootstrap. Settings, „Instance's Domain”: `https://coolify.<domain>`.
3. Projects, New Resource, „Docker Compose” (among the Docker-based applications); paste the file printed by the bootstrap (or by `--print-compose`). Save. Coolify fills the magic variables (`SERVICE_PASSWORD_64_DBPASSWORD`, `SERVICE_HEX_64_*`); nobody types a secret on a new install.
4. Coolify pre-fills an `sslip.io` address on both services; replace them. „Manage Domains”, each line's „…” menu, „Edit”: separate fields Protocol, Domain, Port, Path. Frontend: `https`, `<domain>`, Port as pre-filled (`3001`), no Path. Backend: `https`, the same `<domain>`, Port as pre-filled (`3000`), Path `/api/v1` (pre-filled). Then the Backend's settings, „Path prefixes”: „Keep prefixes”. Same host on both; no other path.
5. Deploy. The three services `postgres`, `backend`, `frontend` must run; `backend` has a health check on `/health` inside the container.

After the deploy, from outside: `curl -s https://<domain>/api/v1/setup/status` answers JSON with `"required":true` and `"adminExists":false` on a new install. `/health` is not routed from outside on Coolify (only `/api/v1` goes to the backend). The backend log of a good start has „Database connected successfully”, „Web push keys ready (source: database)” (the backend made and stored its own pair; `source: env` when `VAPID_*` are set) and „Server running on port 3000”.

### Coolify: setup code and wizard

The backend log (Coolify, Backend, Logs) shows „Cod de configurare (valabil până la următoarea pornire): <code>”. Every start (Restart, Pull latest and restart) issues a new code and the old one stops working, until an administrator exists; then no code is printed. Lost code: the human presses Restart and reads the log again. The human opens `https://<domain>/setup` and **types** the code; never build a `?code=` link, never repeat the code in the chat. The wizard has no „Adresa” step on Coolify (no bundled proxy): „Contul tău”, „Biserica”, „Aspect”, „Slujitori”, „Email”, „Copii de siguranță”, „Documente”. „Copii de siguranță” makes a test copy in the `backups` volume, on the same server; the real copies are Coolify's ([backup-restore.md](backup-restore.md#coolify-backups-and-restore)).

The last page offers „Descarcă kitul de recuperare” (it asks the password again). The same button is in Setări, card „Kit de recuperare”, for administrators; Setări also shows the card „Despre aplicație” with „Versiunea instalată: X.Y.Z”. Until a kit was downloaded, and again after a secret changed, administrators see „Descărcați kitul de recuperare și păstrați-l în afara serverului.” The kit (`kit-recuperare-<date>.txt`) holds every secret; you never see it. Tell the human to keep it in a password manager and on paper, never on the server.

### Coolify: failure signs at the first deploy

| Sign | Cause and next step |
| --- | --- |
| Deploy log: `unauthorized`, `denied`, `pull access denied` | The server's `docker login` is missing or the key was replaced: [update-rollback.md](update-rollback.md#coolify-update-and-rollback), "Key replaced" |
| Backend stops: „Coolify nu a dat adresa site-ului: serviciul Frontend nu are domeniu. …” | Frontend has no domain. Set it, Restart |
| Backend stops: „Adresa site-ului primită de la Coolify are port: …” / „… nu este validă: …” | Frontend domain with a port or a path. Fix to `https://<domain>`, Restart |
| Backend stops: „EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.” | `SERVICE_HEX_64_EMAILKEY` was edited (spaces, quotes, wrong value). Put the right 64-hex value back, Restart |
| Backend log: „Coolify a tăiat prefixul /api/v1. În Coolify, la Backend, alegeți „Path prefixes: Keep prefixes”.” | The app still answers; set „Keep prefixes” and Restart when convenient |
| Certificate warning or no answer on the domain | DNS missing or wrong, or opened too early. Fix DNS, wait; do not restart in a loop (certificate authorities limit attempts) |

## Install

`deploy/install.sh` installs one stack on one server. It is safe to run again: an existing complete `.env` keeps every secret, and running services are not touched.

### Preconditions

Check these first; `install.sh` checks most of them itself and stops without changing anything, but a refusal after Docker was installed costs time.

```
uname -m
grep -E '^(ID|VERSION_ID)=' /etc/os-release
free -m
df -h /opt
sudo ss -ltnp '( sport = :80 or sport = :443 )'
command -v docker && sudo docker volume ls --format '{{.Name}}' | grep -E '^church-app_' || true
sudo test -f /opt/church-app/deploy/.env && echo ".env present" || echo "no .env"
grep -E '^(REGISTRY|APP_VERSION)=' /opt/church-app/deploy/release.env
dig +short app.exemplu.ro
```

`dig` is in the `dnsutils` package (`sudo apt install -y dnsutils` on a minimal Debian). Expected: `x86_64`; Ubuntu 22.04+ or Debian 12+; at least 2 GB of memory (the script accepts from 1900000 KB) and 10 GB free (first install only); nothing listening on 80 or 443; no `church-app_postgres_data` volume unless `.env` is present; `release.env` with real values, not `<registry>` / `<version>` (a source checkout; then only `--from-source` works). The cloud provider's firewall must allow 80 and 443 from anywhere and 22 only from the human's address; Docker's published ports are not filtered by `ufw`. Arm64: registry images fail with the misleading „Nu pot descărca imaginea backend. Verificați conexiunea și cheia.”; only `--from-source` works there.

Getting the release (registry install): the human gives the address of the release archive, `church-app-deploy-X.Y.Z.tar.gz`, an asset of the GitHub Release of that version (`https://api.github.com/repos/<owner>/<repo>/releases/assets/<id>`). It holds only `deploy/`, with a real `release.env`. The same access key downloads the archive and the images. The human types the key at the prompt; never you, never in the command:

```
read -rsp 'Access key: ' KEY && echo
sudo mkdir -p /opt/church-app
curl -fL -H "Authorization: Bearer $KEY" -H "Accept: application/octet-stream" <archive-address> | sudo tar -xz -C /opt/church-app
unset KEY
```

`curl` 401 or 404: wrong or expired key, no read access to the repository, or a wrong address. „not in gzip format”: the address is not the asset's API address. Source install (`--from-source`, also the only way on Arm64): the full source of the tag is needed instead, `sudo git clone --branch <release-tag> --depth 1 <repository-url> /opt/church-app`.

### Command

From `/opt/church-app`:

```
sudo ./deploy/install.sh
sudo ./deploy/install.sh --ip 203.0.113.10
sudo ./deploy/install.sh --from-source
sudo ./deploy/install.sh --new-code
```

- `--ip <ipv4>`: the server's public address when the lookup at `api.ipify.org` fails. Without a terminal and without `--ip`, a failed lookup ends with „Adresa serverului lipsește. Rulați din nou cu: --ip <adresa IPv4>”.
- `--from-source`: builds the images from the checkout, no registry key. Remembered in `.env` (`COMPOSE_FILE=compose.yml:compose.source.yml`); a later plain run stays in source mode. Version `source-<short git hash>`.
- `--new-code`: issues a new setup code when the first one was shown and lost, before the admin account exists.
- `--help`: usage, exit 0. Unknown option: usage and „Opțiune necunoscută: …”, exit 1.

**The registry key.** Needed only when the images are not on the server yet and the install is not `--from-source`. The script asks „Cheia de acces la imagini:” on `/dev/tty`, hidden. An assistant's shell normally has no terminal, so the script stops with „Cheia de acces lipsește. Setați REGISTRY_KEY sau rulați într-un terminal.” Do not pass the key yourself. Ask the human to run `sudo ./deploy/install.sh` in their own SSH terminal and type the key; a `docker login` beforehand does not help, `install.sh` still asks. The registry user defaults to `church-client`; another one is given as `sudo REGISTRY_USER=<user> ./deploy/install.sh`.

### What it does, in order

Parses options; checks root; takes the lock; refuses when `.update-state` says `STATE=running`; checks the OS; on a first install (no `.env`) checks memory and disk; checks ports 80 and 443 (skipped when its own Caddy already runs); installs `curl`, `openssl`, `ca-certificates` when missing; reads the release (`release.env`, or `APP_VERSION` already in `.env`); asks the key; installs Docker with the official `get.docker.com` script when missing; on a first install refuses an orphan database volume; finds the IP (kept from `SERVER_PUBLIC_IP` in `.env` on a re-run); pulls or builds the images; writes `.env` when a generated value is missing (secrets with `openssl rand`, the VAPID pair with the backend image; existing values are kept); starts the stack when fewer than 4 services run; waits up to 180 s for `backend` to be healthy; reports.

### Expected output

A first install ends with:

```
Instalarea s-a încheiat.
Deschideți: http://203.0.113.10/setup?code=COD
```

The code is shown once (it is the one valid code; the line „Cod de configurare (valabil până la următoarea pornire): …” that the backend logs at every start is replaced by it; a later backend restart issues yet another code, until the admin exists). Give the link to the human only; do not repeat the code anywhere else. Re-runs report one of:

- „Codul a fost deja afișat. Pentru un cod nou: sudo ./deploy/install.sh --new-code” and „Deschideți: …/setup”
- „Instalarea este pornită, contul de administrator există deja.” and „Continuați configurarea: …/setup” (also after `--new-code` once the admin exists)
- „Aplicația este deja instalată și configurată.” and „Deschideți: …”

„Nu am putut afla adresa curentă de la aplicație; arăt adresa din .env, care poate fi veche dacă ați configurat un domeniu.” is a warning only.

### After

```
cd /opt/church-app/deploy
sudo docker compose -p church-app ps
sudo grep -E '^(APP_VERSION|PUBLIC_URL|SERVER_PUBLIC_IP)=' .env
sudo stat -c '%a %U' .env
```

Four services up, `backend` and `frontend` `healthy`; `.env` mode `600` owned by root. From outside: `curl -I http://203.0.113.10` answers.

### Exit codes of install.sh

- `0`: installed, or a re-run reported the state above.
- `1`: refused or failed, with one of the messages below. Nothing that was running was stopped.

### Messages and next step

| Message (start) | Next step |
| --- | --- |
| „Instalarea cere drepturi de administrator. Rulați: sudo ./deploy/install.sh” | Run with `sudo` |
| „Sistem neacceptat: …” / „Versiune prea veche: …” / „Sistem necunoscut: nu pot citi …” | Unsupported OS. Tell the human |
| „Memorie insuficientă: … MB. Sunt necesari cel puțin 2 GB.” / „Spațiu liber insuficient: … GB. Sunt necesari cel puțin 10 GB.” | A bigger server, or free space. Ask the human |
| „Portul 80 este ocupat de alt program. Opriți-l (de exemplu un alt server web) și rulați din nou.” (or 443) | Find it with `sudo ss -ltnp`; ask the human before stopping another program |
| „Lipsește versiunea de instalat (deploy/release.env are valori de umplutură sau lipsește). …” | A release tag is needed, or `--from-source` |
| „Cheia de acces lipsește. Setați REGISTRY_KEY sau rulați într-un terminal.” | The human runs the install in their terminal |
| „Cheia de acces a fost refuzată. Nu s-a pornit nimic. …” | Wrong key or user; the human checks with the vendor |
| „Nu pot contacta registry-ul …” | Network or DNS of the server |
| „Nu pot descărca imaginea backend. Verificați conexiunea și cheia.” (or frontend) | Network, key, wrong tag, or an Arm64 server (`uname -m`) |
| „Construirea imaginii … a eșuat.” | Source build; the last 15 lines of the build are shown above it |
| „Docker Compose lipsește. …” / „Docker nu răspunde. …” / „Instalarea Docker a eșuat.” | Fix Docker as the message says |
| „Lipsește comanda flock (pachetul util-linux).” | `sudo apt install -y util-linux` |
| „Există deja o bază de date a unei instalări anterioare (volumul church-app_postgres_data), dar fișierul .env lipsește din …” | **Stop and ask.** The old `.env` must be put back (mode 600), or the human decides. Never run the `docker volume rm` it lists; see [troubleshooting.md](troubleshooting.md) |
| „O actualizare nu s-a terminat (vezi …/.update-state), iar datele pot fi într-o stare mixtă. Nu pornesc aplicația. Rulați mai întâi: manage.sh rollback” | See the `running` row in [State files](OPERATOR.md#state-files); never rollback after a restore |
| „Serviciile nu au pornit. Detalii: docker compose -p church-app logs” | Read the logs |
| „Aplicația nu a devenit sănătoasă în timp util. Detalii: docker compose -p church-app logs backend” | `sudo docker compose -p church-app logs backend --tail 100`; see [troubleshooting.md](troubleshooting.md) |
| „Aplicația rulează, dar nu am putut genera codul de configurare. Încercați din nou peste un minut.” | Wait a minute, run `install.sh` again |
| „Altă operație rulează deja pe acest server. …” | Wait, then repeat |

## Setup wizard

At `http://<ip>/setup?code=<code>` the human goes through the steps „Contul tău”, „Biserica”, „Aspect”, „Slujitori”, „Adresa”, „Email”, „Copii de siguranță”, „Documente”. You do not fill the wizard; the human does, in their browser.

- **The first admin password crosses http once.** The account is created at the first step, while the app answers only on `http://`. The setup code and that password cross the network unencrypted once. Tell the human to pick a temporary password used nowhere else and to change it once HTTPS works (`https://app.exemplu.ro/dashboard/profile`, button „Schimbă Parola”). Never ask for the password.
- Do the DNS record before the wizard so the domain can be set at „Adresa”. That step may be skipped and the domain set later with `manage.sh domain set`.
- „Copii de siguranță” makes a test backup.
- Lost code before the admin exists: `sudo ./deploy/install.sh --new-code` (from `/opt/church-app`).
- The wizard is finished when a re-run of `install.sh` says „Aplicația este deja instalată și configurată.”

**Lost admin password during setup** (email reset answers 503: no email is configured yet). Recovery creates a **new** admin with an email that has no account yet; for an existing email it only adds the admin role and the password stays the old one („Admin user already exists”). The human runs it, because the password must be typed at a hidden prompt:

```
cd /opt/church-app/deploy
read -rsp 'Parola nouă: ' ADMIN_PASSWORD && echo && export ADMIN_PASSWORD
sudo --preserve-env=ADMIN_PASSWORD docker compose -p church-app exec -e ADMIN_EMAIL=admin2@exemplu.ro -e ADMIN_PASSWORD backend node dist/scripts/create-admin.js
unset ADMIN_PASSWORD
```

Expected: „Admin user created with ID: …” and „Admin role assigned”. It also prints the email and the password masked (first and last character). Errors: „Environment variable ADMIN_EMAIL is not set. Aborting.”, „Environment variable ADMIN_PASSWORD is not set. Aborting.”, „Admin role not found. Run migrations first!”. Not proven yet on a real server.

## Domain and HTTPS

`manage.sh domain` changes the domain of a finished install; the backend tool `dist/scripts/domain.js` does the same name, DNS and address checks as the wizard step. `manage.sh` is not used on Coolify ([COOLIFY.md](../../../deploy/COOLIFY.md)): there the domain is the Frontend's domain, set in Coolify. Without `deploy/.env` every subcommand stops first with „Lipsește fișierul .env. Rulați mai întâi install.sh.” On a stack without the bundled Caddy that does have a `.env`, the backend tool behind `domain set`, `domain clear` and `domain show` answers „Acest server nu folosește serverul web inclus (Caddy), deci domeniul se gestionează în Coolify (sau în proxy-ul pe care îl folosiți), nu cu această comandă.”; `domain restart` does not call it.

### Preconditions for set

```
cd /opt/church-app/deploy
sudo grep '^SERVER_PUBLIC_IP=' .env
dig +short app.exemplu.ro
dig +short AAAA app.exemplu.ro
sudo grep '^STATE=' .update-state 2>/dev/null || echo "no .update-state"
sudo ./manage.sh domain show
```

`dig +short` must end with the `SERVER_PUBLIC_IP` value: one line for an A record, or the CNAME target first and the address on the last line (a CNAME is fine when it resolves to this server; if unsure, show the output to the human); an `AAAA` record must be absent or point at this server. Ports 80 and 443 must be open from the internet (`curl -I http://203.0.113.10` from outside). The wizard must be finished, `backend` running, no `STATE=running`. Tell the human that passkeys made under the old address stop working (users sign in with their password and make new ones), and that the app restarts briefly. Then ask.

### Commands

```
sudo ./manage.sh domain show
sudo ./manage.sh domain set app.exemplu.ro --yes
sudo ./manage.sh domain clear --yes
sudo ./manage.sh domain restart
```

- `domain set <name>`: refuses first, without a question, when `STATE=running`, when the backend does not run, when there is no Caddy, or when the wizard is open; then the confirmation (`da`, or `--yes`); then the lock; then the change in the backend; then a backend restart and a wait for health (`DOMAIN_HEALTH_WAIT`, default 120 s). Expected: „Domeniul a fost setat. Aplicația răspunde acum la https://app.exemplu.ro”, „Repornesc aplicația ca noua adresă să fie folosită peste tot.”, „Gata. Verificați cu: manage.sh domain show”.
- `domain clear`: back to the IP, without HTTPS. Same order (the wizard check is not needed). Expected: „Domeniul a fost scos. Aplicația răspunde din nou la adresa IP a serverului, fără HTTPS.”
- `domain show`: read-only, no lock. Lines: „Domeniu salvat: …” or „Niciun domeniu salvat: aplicația răspunde la adresa IP a serverului.”, „Adresa din setări: …”, „Adresa folosită acum de aplicație: …”, and „Serverul web răspunde pe acest domeniu.” when Caddy matches. Warnings: „Atenție: aplicația folosește încă altă adresă decât cea din setări. …” (run `domain restart`, after asking); „Atenție: o schimbare de domeniu a fost întreruptă; …”; „Atenție: serverul web (Caddy) răspunde pe …, iar domeniul salvat este …” (run `domain set` or `domain clear` again, after asking).
- `domain restart`: takes the lock, refuses on `STATE=running`, restarts `backend`, waits. Expected: „Aplicația a fost repornită.”

After: `sudo ./manage.sh domain show`, then `curl -I https://app.exemplu.ro` from outside. A certificate that does not come shows in `sudo docker compose -p church-app logs caddy --tail 100`. Do not retry `domain set` in a loop: certificate authorities limit attempts.

### Exit codes of manage.sh domain

- `0`: done (`set`, `clear`, `restart`), or `show` printed the state.
- `1`: refused before the change by a pre-check, with only its own message (`STATE=running`, backend not running, the no-Caddy message, „Asistentul de configurare nu este terminat încă. …”, a cancelled confirmation, a busy lock); or the change itself failed, with its message and then „Domeniul nu a fost schimbat (vezi mesajul de mai sus). Aplicația a rămas cum era.”; or the domain changed but the restart failed („Domeniul a fost schimbat, dar aplicația nu a putut fi repornită. …” / „… nu a repornit în timp. …”: run `domain show`, then `domain restart` after asking).
- `2`: usage („Folosire: manage.sh domain set <nume> [--yes] | domain clear [--yes] | domain show | domain restart”).
- `3`: the change failed and the rollback of Caddy's config failed too: „Atenție: schimbarea nu s-a terminat, iar revenirea la starea anterioară a serverului web nu a reușit. …” The server may answer on the new domain or without HTTPS. Stop and ask; the next step is `domain set <name>` or `domain clear` again, then `domain show`.
- `130`: interrupted: „Operația a fost întreruptă. Schimbarea poate totuși să se termine în aplicație.” Run `domain show`.

Messages of the change itself (then exit 1): „Domeniul nu duce încă la acest server. Verificați înregistrarea DNS și încercați din nou peste câteva minute.”; „Domeniul duce la o adresă internă sau rezervată, nu la un server public. Verificați înregistrarea DNS.”; „Nu am putut verifica domeniul acum. Încercați din nou peste câteva minute.”; „Nu am putut porni conexiunea sigură (HTTPS). Setările anterioare au fost păstrate; încercați din nou mai târziu.”; „O configurare a domeniului este deja în curs. Așteptați să se termine și încercați din nou.”; „Nu am putut scoate domeniul. Domeniul și configurarea serverului web au rămas neschimbate; încercați din nou.”; „Asistentul de configurare nu este terminat încă. …”; „Aplicația (serverul backend) nu rulează, deci domeniul nu poate fi citit sau schimbat acum. Nu am schimbat nimic. …”.

`FRONTEND_URL`, `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGIN` override the address; see [environment.md](environment.md#environment-variables). A new install needs none of them.
