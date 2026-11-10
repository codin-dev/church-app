# Install, setup wizard, domain

Part of the [operator reference](OPERATOR.md). Read its safety rules first. People guides: [install-hetzner.md](../install-hetzner.md), [install-any-server.md](../install-any-server.md).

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

`manage.sh domain` changes the domain of a finished install; the backend tool `dist/scripts/domain.js` does the same name, DNS and address checks as the wizard step. `manage.sh` is not used on Coolify ([COOLIFY.md](../../../deploy/COOLIFY.md)): there the domain is `APP_DOMAIN`, set in Coolify. Without `deploy/.env` every subcommand stops first with „Lipsește fișierul .env. Rulați mai întâi install.sh.” On a stack without the bundled Caddy that does have a `.env`, the backend tool behind `domain set`, `domain clear` and `domain show` answers „Acest server nu folosește serverul web inclus (Caddy), deci domeniul se gestionează în Coolify (sau în proxy-ul pe care îl folosiți), nu cu această comandă.”; `domain restart` does not call it.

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
