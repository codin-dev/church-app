# Instalare pe orice alt server

Pentru dezvoltatorul care are deja un server cu Linux (la Hetzner sau în altă parte, o mașină virtuală, un server din biserică). Pașii sunt aceiași ca la [Instalare pe un server Hetzner](install-hetzner.md); aici sunt cerințele serverului și diferențele. Exemplele folosesc `app.exemplu.ro`, `203.0.113.10` și „Biserica Exemplu”.

## Ce cere serverul

`install.sh` verifică aceste lucruri la început și se oprește, fără să schimbe nimic, dacă una nu se potrivește:

| Cerință | Valoare |
| --- | --- |
| Sistem | Ubuntu 22.04 sau mai nou, ori Debian 12 sau mai nou. Recomandat: Ubuntu 24.04 |
| Memorie | cel puțin 2 GB (recomandat 2 vCPU și 4 GB RAM) |
| Spațiu liber | cel puțin 10 GB, la prima instalare |
| Porturi | 80 și 443 libere pe server (niciun alt server web sau proxy) |
| Instalări | o singură instalare a aplicației pe server (varianta acceptată; ghidurile de actualizare și curățare a imaginilor o presupun) |
| Drepturi | `sudo` (instalarea cere administrator) |
| Arhitectură | x86 (Intel/AMD, amd64) pentru imaginile publicate; pe Arm64 descărcarea lor eșuează cu mesajul înșelător „Nu pot descărca imaginea backend. Verificați conexiunea și cheia.” și se folosește `--from-source` |
| Cron | pachetul `cron`, pentru copiile programate (`sudo apt install -y cron` dacă lipsește; pe un Debian minimal lipsește adesea) |
| Internet | ieșire spre registry-ul imaginilor, spre depozitul de cod, spre Docker Hub (imaginile `postgres` și `caddy`), spre `get.docker.com` (dacă Docker lipsește) și spre `api.ipify.org` (adresa publică); cu `--from-source` și spre depozitele de pachete ale construirii |

Scriptul instalează singur `curl`, `openssl` și, dacă lipsește, Docker (cu scriptul oficial de la `get.docker.com`). Dacă Docker există deja, trebuie să aibă pluginul `docker compose` și să răspundă la `docker info`; altfel scriptul spune ce lipsește. Comanda `flock` (pachetul `util-linux`) vine cu Ubuntu și Debian.

Porturile 80 și 443 trebuie să fie accesibile din internet: portul 80 și portul 443 sunt cele prin care se obține și se folosește certificatul HTTPS. Porturile publicate de Docker nu sunt filtrate de `ufw`: contează firewall-ul furnizorului. Deschideți-le acolo înainte de a pune domeniul. Pentru portul 22 (SSH) restrângeți accesul la adresa dumneavoastră.

## Pașii

1. Conectați-vă la server și actualizați pachetele: `sudo apt update && sudo apt upgrade -y`.
2. Descărcați eticheta de versiune a codului sursă (release tag) de la adresa depozitului pe care v-o dă furnizorul. Adresa și eticheta sunt între paranteze unghiulare, înlocuiți-le:

```
sudo apt install -y git
sudo git clone --branch <eticheta-versiunii> --depth 1 <adresa-depozitului> /opt/church-app
cd /opt/church-app
```

3. Instalați (cheia de acces la imagini se cere în terminal, nu se scrie în comandă):

```
sudo ./deploy/install.sh
```

4. Deschideți adresa din mesajul final, parcurgeți asistentul, apoi domeniul și copia de siguranță, exact ca la [pașii 7-9 din ghidul Hetzner](install-hetzner.md#7-codul-de-configurare-și-asistentul).

Comenzile `manage.sh` de mai jos se rulează din folderul `deploy/` (`cd /opt/church-app/deploy`).

Opțiunile scriptului:

| Opțiune | Ce face |
| --- | --- |
| `--ip <adresa IPv4>` | adresa publică a serverului, dacă scriptul nu o poate afla singur |
| `--new-code` | emite un cod de configurare nou, dacă asistentul nu este încheiat și primul cod s-a pierdut |
| `--from-source` | construiește imaginile din cod, fără cheie de acces (vezi mai jos) |

Variabilele de mediu `REGISTRY_USER` (implicit `church-client`) și `REGISTRY_KEY` (cheia, ca alternativă la întrebarea din terminal; într-un terminal fără tastatură, de exemplu o automatizare, este singura cale) se dau în fața comenzii: `sudo REGISTRY_USER=<utilizator> ./deploy/install.sh`. Nu puneți cheia în istoricul comenzilor: preferați întrebarea din terminal.

## Diferențe față de Hetzner

- **Firewall-ul** este al furnizorului dumneavoastră, nu cel din Hetzner Cloud Console. Regulile sunt aceleași: 80 și 443 deschise, 22 doar pentru adresa dumneavoastră.
- **Alt utilizator decât `root`**: folosiți un utilizator cu drept de `sudo` și puneți `sudo` în fața fiecărei comenzi `docker` și a editării lui `.env` (fișierul este al administratorului, mod 600).
- **Serverul din spatele unui NAT** (un server din biserică): adresa afișată de scriptul de instalare este adresa publică a routerului, iar porturile 80 și 443 trebuie redirecționate spre server. Fără asta certificatul nu se poate obține. Din interiorul rețelei bisericii, adresa publică a routerului poate să nu se deschidă (depinde de router). Nedovedit încă pe o astfel de rețea.

## Instalarea din cod, fără cheie de registry

Dacă nu aveți cheie de acces la imagini, `--from-source` construiește imaginile din codul descărcat:

```
sudo ./deploy/install.sh --from-source
```

Construirea durează câteva minute și are nevoie de internet; construirea interfeței pe un server de 2 GB poate rămâne fără memorie (nedovedit încă). Aceasta este și calea pentru un server Arm64. În acest mod `deploy/release.env` nu mai este necesar. Instalarea ține minte modul (`COMPOSE_FILE=compose.yml:compose.source.yml` în `.env`), deci o rulare următoare fără opțiune rămâne în același mod. Versiunea se numește `source-<scurt hash>`.

## Coolify

Dacă serverul are deja [Coolify](https://coolify.io) și vreți să instalați din el, nu folosiți `install.sh`: citiți [deploy/COOLIFY.md](../../deploy/COOLIFY.md). Acolo domeniul, HTTPS și copiile de siguranță se gestionează altfel, iar `manage.sh` nu se folosește deloc: domeniul este variabila `APP_DOMAIN` din Coolify.

## Domeniul și cheile de acces (passkey)

- **Cheile de acces (passkey) sunt legate de adresă.** Cheile create sub adresa veche (de exemplu `http://203.0.113.10` sau un alt domeniu) nu mai merg după ce schimbați adresa. Utilizatorii se pot conecta în continuare cu parola și își refac cheile de acces. `manage.sh domain set` și `manage.sh domain clear` vă avertizează și cer să scrieți `da`. Alegeți domeniul definitiv înainte ca utilizatorii să-și facă chei.
- **`FRONTEND_URL` în `.env`.** O instalare nouă nu are nevoie de el: adresa vine din domeniul salvat (sau din `PUBLIC_URL`). Dacă îl puneți totuși, `FRONTEND_URL` schimbă doar adresele din linkuri; cheile de acces rămân legate de domeniul salvat până puneți și `WEBAUTHN_RP_ID` (numele domeniului, fără `https://`) și `WEBAUTHN_ORIGIN` (adresa întreagă, cu `https://`) la aceleași valori. Cu `FRONTEND_URL` diferit de domeniul salvat și fără aceste două, cheile de acces nu se potrivesc cu linkurile. După modificarea `.env` reporniți aplicația: `sudo docker compose -p church-app up -d` în folderul `deploy/`.
- **Scoaterea domeniului** (`sudo ./manage.sh domain clear`) întoarce aplicația la adresa IP, fără HTTPS.
- **Comenzile de domeniu**: `sudo ./manage.sh domain show` arată starea; `sudo ./manage.sh domain restart` repornește aplicația ca să folosească adresa salvată, dacă ea diferă.

Dacă `domain set` se oprește cu codul de ieșire 3, schimbarea nu s-a terminat, iar revenirea la starea anterioară a serverului web nu a reușit: serverul poate răspunde pe domeniul nou sau fără HTTPS. Mesajul spune să rulați din nou `manage.sh domain set <nume>` sau `manage.sh domain clear`, apoi `manage.sh domain show`.

## După instalare

- Copii de siguranță: [Copii de siguranță și restaurare](backup-restore.md).
- Versiuni noi: [Actualizare și revenire](update-rollback.md). Actualizați întâi fișierele (descărcați eticheta noii versiuni), apoi rulați `update`.
- Probleme: [Când ceva nu merge](troubleshooting.md).

Nedovedit încă: repornirea serverului, certificatul public real pe un server din internet, instalarea pe o rețea cu NAT.
