# Instalare pe un server Hetzner

Ghid pentru dezvoltatorul care instalează aplicația bisericii pe un server nou la Hetzner, de la zero. Dacă aveți deja un server cu Linux, mergeți la [Instalare pe orice alt server](install-any-server.md). Exemplele folosesc `app.exemplu.ro`, adresa `203.0.113.10` și „Biserica Exemplu”: înlocuiți-le cu ale dumneavoastră.

## Ce aveți nevoie înainte

- Un cont Hetzner. Dacă aveți deja un cont fără servere, îl puteți folosi. Aveți nevoie și de un mijloc de plată acceptat de ei.
- Un domeniu pe care îl controlați (de exemplu `exemplu.ro`), ca să puteți adăuga o înregistrare DNS.
- De la furnizorul aplicației: **adresa depozitului** cu codul sursă, **eticheta versiunii** (release tag, de forma `vX.Y.Z`), un **utilizator** și o **cheie de acces la imagini**. Dacă depozitul este privat, furnizorul vă spune și cum vă autentificați la el. Cheia de acces o scrieți doar în terminal, când vi se cere; nu o puneți în mesaje și nu o păstrați în fișiere.
- Un calculator cu `ssh` și o cheie SSH (dacă nu aveți una: `ssh-keygen -t ed25519`).

## 1. Proiectul și serverul

1. În Hetzner Cloud Console creați un proiect nou (sau intrați într-unul existent).
2. Adăugați cheia SSH publică la **Security → SSH Keys** (conținutul fișierului `~/.ssh/id_ed25519.pub`; fișierul cu extensia `.pub`, niciodată cel privat).
3. Creați un server: imagine **Ubuntu 24.04**, tipul cel mai mic cu **2 vCPU și 4 GB RAM** (Hetzner schimbă numele tipurilor, deci căutați după resurse), pe **arhitectura x86 (Intel/AMD), nu Arm64**, locația cea mai apropiată de biserică, adresă IPv4 publică, cheia SSH de mai sus.
4. Nu instalați nimic altceva pe server: aplicația are nevoie ca porturile 80 și 443 să fie libere. Pe un server se instalează o singură aplicație (o singură instalare).

Imaginile publicate sunt numai pentru x86. Pe un server Arm64 descărcarea lor eșuează cu mesajul „Nu pot descărca imaginea backend. Verificați conexiunea și cheia.”, care nu spune adevărata cauză. Pe Arm64 aplicația se poate instala doar din cod, cu `--from-source` (vezi [Instalare pe orice alt server](install-any-server.md)).

Instalarea refuză să pornească pe un server cu mai puțin de 2 GB de memorie sau cu mai puțin de 10 GB de spațiu liber. Tipul de mai sus le depășește.

**Ce vedeți când a mers:** serverul apare în listă, pornit, cu o adresă IPv4 (în exemple `203.0.113.10`).
**Dacă nu:** dacă lipsește adresa IPv4, adăugați una ca „Primary IP” din Cloud Console (serverul trebuie oprit pentru asta) sau creați serverul din nou, cu IPv4 bifat.

## 2. Firewall-ul Hetzner

Firewall-ul se află în Cloud Console → **Firewalls**. Creați unul și atașați-l serverului, cu aceste reguli de intrare (inbound):

| Port | Protocol | De la |
| --- | --- | --- |
| 22 | TCP | doar adresa dumneavoastră IP (nu „oricine”) |
| 80 | TCP | oricine (`0.0.0.0/0` și `::/0`) |
| 443 | TCP | oricine (`0.0.0.0/0` și `::/0`) |

Porturile 80 și 443 trebuie deschise **de la început**: fără ele certificatul HTTPS nu se poate obține mai târziu, iar membrii nu pot deschide aplicația. Portul 22 deschis pentru toată lumea invită la încercări de conectare în masă. Dacă vă schimbă adresa IP (o conexiune de acasă), actualizați regula din firewall.

**Ce vedeți când a mers:** firewall-ul apare aplicat pe server.
**Dacă nu:** dacă nu vă mai puteți conecta prin SSH, adresa dumneavoastră IP s-a schimbat; actualizați regula pentru portul 22.

## 3. Primul login și actualizarea pachetelor

De pe calculatorul dumneavoastră:

```
ssh root@203.0.113.10
```

La prima conectare SSH vă întreabă dacă aveți încredere în server; răspundeți `yes` dacă adresa este cea a serverului dumneavoastră. Apoi, pe server:

```
DEBIAN_FRONTEND=noninteractive apt update && DEBIAN_FRONTEND=noninteractive apt upgrade -y
```

Dacă totuși apare o fereastră text (de exemplu despre servicii de repornit), apăsați Enter pentru varianta implicită. Dacă după actualizare există fișierul `/var/run/reboot-required`, reporniți serverul cu `reboot` și reconectați-vă după un minut. Aplicația nu este instalată încă, deci nu are ce se pierde.

**Dacă nu merge:** „Permission denied (publickey)” înseamnă că serverul a fost creat fără cheia SSH sau că folosiți altă cheie decât cea adăugată; verificați cu `ssh -i ~/.ssh/id_ed25519 root@203.0.113.10`.

## 4. DNS (faceți-l acum, propagarea ia timp)

La furnizorul domeniului adăugați o înregistrare **A**: numele `app` (adică `app.exemplu.ro`) spre `203.0.113.10`. Dacă domeniul are și o înregistrare IPv6 (`AAAA`) care nu duce la acest server, ștergeți-o: certificatul se cere pe adresa pe care o alege rețeaua.

Verificare (de pe calculatorul dumneavoastră, sau de pe server după `apt install -y dnsutils`):

```
dig +short app.exemplu.ro
```

**Ce vedeți când a mers:** exact `203.0.113.10`, o singură linie.
**Dacă nu:** nu apare nimic sau apare altă adresă: schimbarea nu s-a propagat încă (de la câteva minute la câteva ore) sau înregistrarea e greșită. Puteți continua cu pașii următori în timp ce așteptați, dar domeniul (pasul 8) nu merge până nu vedeți adresa corectă.

## 5. Descărcarea versiunii

Aplicația se instalează dintr-o **etichetă de versiune** (release tag) a codului sursă, nu din ramura curentă. Adresa depozitului și eticheta vi le dă furnizorul; mai jos sunt scrise între paranteze unghiulare, înlocuiți-le:

```
apt install -y git
git clone --branch <eticheta-versiunii> --depth 1 <adresa-depozitului> /opt/church-app
cd /opt/church-app
```

Dacă furnizorul vă dă o arhivă în loc de un depozit, dezarhivați-o în `/opt/church-app`. Folosiți o cale fără spații (programarea copiilor de siguranță refuză altfel).

**Ce vedeți când a mers:** `git clone` se termină fără eroare, iar `ls deploy/install.sh deploy/release.env` arată ambele fișiere. Fișierul `deploy/release.env` conține registry-ul și versiunea descărcată.
**Dacă nu:**
- „Remote branch … not found in upstream origin”: eticheta nu există. Verificați scrierea ei cu furnizorul.
- Git cere utilizator și parolă sau spune că depozitul nu a fost găsit: depozitul este privat. Cereți furnizorului datele de acces la depozit (diferite de cheia de acces la imagini).
- `deploy/release.env` conține valori între paranteze unghiulare: ați descărcat codul sursă obișnuit, nu o versiune. Instalarea s-ar opri cu mesajul „Lipsește versiunea de instalat”. Cereți furnizorului eticheta corectă.

## 6. Instalarea

Din folderul `/opt/church-app` (în el, scriptul se cheamă cu calea `deploy/`, exact cum îl arată propriile lui mesaje):

```
sudo ./deploy/install.sh
```

Ce face, în ordine: verifică sistemul (Ubuntu 22.04+ sau Debian 12+, memorie, spațiu, porturile 80 și 443 libere), instalează `curl` și `openssl` dacă lipsesc, instalează Docker cu scriptul oficial dacă nu există, află adresa publică a serverului, descarcă imaginile, generează toate cheile secrete într-un fișier `.env` (mod 600), pornește serviciile și așteaptă ca aplicația să fie sănătoasă (până la 180 de secunde).

**Cheia de acces la imagini.** La început scriptul întreabă `Cheia de acces la imagini:`. Lipiți cheia primită (nu se vede pe ecran) și apăsați Enter. Utilizatorul implicit este `church-client`; dacă furnizorul v-a dat altul, porniți așa:

```
sudo REGISTRY_USER=<utilizator> ./deploy/install.sh
```

Dacă scriptul nu poate afla singur adresa publică a serverului, dați-o explicit:

```
sudo ./deploy/install.sh --ip 203.0.113.10
```

**Ce vedeți când a mers:** la sfârșit scriptul scrie două linii, asemănătoare cu:

```
Instalarea s-a încheiat.
Deschideți: http://203.0.113.10/setup?code=COD
```

Codul de configurare apare **o singură dată**. Dacă l-ați pierdut, vedeți pasul 7.

**Dacă nu a mers**, mesajele scriptului spun ce să faceți. Cele mai frecvente:

- „Cheia de acces a fost refuzată. Nu s-a pornit nimic.”: cheia sau utilizatorul sunt greșite; verificați cu furnizorul și rulați din nou.
- „Portul 80 este ocupat de alt program.”: opriți programul (de exemplu `apache2` sau `nginx`) și rulați din nou.
- „Aplicația nu a devenit sănătoasă în timp util.”: citiți jurnalul cu `docker compose -p church-app logs backend` (din `/opt/church-app/deploy`) și vedeți [Când ceva nu merge](troubleshooting.md).

Scriptul se poate rula din nou fără risc: un `.env` existent își păstrează toate cheile și serviciile deja pornite nu sunt atinse.

## 7. Codul de configurare și asistentul

Deschideți adresa afișată (`http://203.0.113.10/setup?code=COD`). Asistentul are pașii „Contul tău”, „Biserica”, „Aspect”, „Slujitori”, „Adresa”, „Email”, „Copii de siguranță” și „Documente”.

**Atenție la HTTP.** Domeniul se pune abia la pasul „Adresa”, iar contul de administrator se creează la primul pas. Până atunci aplicația răspunde numai pe `http://`, deci **codul de configurare și parola contului de administrator traversează rețeaua o dată, necriptate**. Faceți DNS-ul (pasul 4) înainte, ca domeniul să poată fi pus în asistent imediat ce ajungeți la pasul „Adresa”, dar nu vă bazați pe asta pentru protecția primei parole. Alegeți pentru primul cont o **parolă temporară**, folosită nicăieri altundeva, și schimbați-o după ce HTTPS merge: conectat pe adresa nouă, `https://app.exemplu.ro/dashboard/profile` (pagina de profil a contului, butonul „Schimbă Parola”).

- Codul se emite pentru primul cont. Dacă l-ați pierdut înainte de a crea contul de administrator, emiteți unul nou, din `/opt/church-app`: `sudo ./deploy/install.sh --new-code`. Dacă rulați `install.sh` din nou fără această opțiune, scriptul spune „Codul a fost deja afișat.” și vă arată doar adresa `/setup`. Dacă rulați `--new-code` după ce contul de administrator există, scriptul spune „Instalarea este pornită, contul de administrator există deja” și vă dă adresa `/setup` fără cod: continuați de unde ați rămas.
- La pasul „Adresa” puteți pune domeniul sau îl puteți sări și îl puneți mai târziu (pasul 8).

**Ce vedeți când a mers:** la sfârșitul asistentului aplicația este configurată; rulând din nou `sudo ./deploy/install.sh`, scriptul spune „Aplicația este deja instalată și configurată.” și arată adresa.
**Dacă nu:** dacă asistentul se oprește la un pas, mesajul din pagină spune ce lipsește. Dacă pagina nu se deschide, vedeți [Când ceva nu merge](troubleshooting.md).

### Parola pierdută în timpul configurării

Resetarea parolei prin email nu merge încă (nu este configurat niciun email), deci parola nu se recuperează de acolo. Din `/opt/church-app/deploy`, creați un cont de administrator **nou**, cu o adresă de email care nu există încă (comanda nu schimbă parola unui cont care există deja):

```
read -rsp 'Parola nouă: ' ADMIN_PASSWORD && echo && export ADMIN_PASSWORD
sudo --preserve-env=ADMIN_PASSWORD docker compose -p church-app exec -e ADMIN_EMAIL=admin2@exemplu.ro -e ADMIN_PASSWORD backend node dist/scripts/create-admin.js
unset ADMIN_PASSWORD
```

Prima linie vă cere parola fără s-o arate și fără s-o scrie în istoricul comenzilor sau în argumentele unei comenzi. Comanda scrie „Admin user created with ID: …” și „Admin role assigned”. Dacă scrie „Admin user already exists”, adresa de email avea deja un cont: parola lui **a rămas cea veche**, dar contul a primit rolul de administrator. Folosiți o adresă de email care nu are încă un cont. Comanda afișează în terminal și prima și ultima literă a parolei (de exemplu `a****z`); nu o rulați când cineva se uită pe ecran. Conectați-vă cu noul cont. Dacă cel vechi era legat de un membru (de exemplu pastorul adăugat în asistent), legătura rămâne la contul vechi: dezactivați contul vechi din Utilizatori doar după ce un administrator a refăcut legătura membrului cu noul cont.

Această cale de recuperare a fost scrisă după codul scripturilor și nu a fost rulată pe un server: nedovedit încă.

## 8. Domeniul și HTTPS

Dacă ați folosit pasul „Adresa” din asistent, domeniul este deja pus. Dacă nu, puneți-l din `/opt/church-app/deploy`, după terminarea asistentului:

```
sudo ./manage.sh domain set app.exemplu.ro
```

Comanda verifică mai întâi că aplicația rulează și că asistentul este terminat; apoi vă avertizează că cheile de acces (passkey) create pe adresa veche nu vor mai merge și așteaptă să scrieți `da` (sau adăugați `--yes`). După aceea verifică numele și că DNS-ul duce la acest server, schimbă serverul web, repornește aplicația și așteaptă să fie sănătoasă. Verificare:

```
sudo ./manage.sh domain show
```

**Ce vedeți când a mers:** „Domeniu salvat: app.exemplu.ro” și „Serverul web răspunde pe acest domeniu.”; apoi `https://app.exemplu.ro` se deschide cu lacăt.
Certificatul public real (Let's Encrypt) obținut de pe un server din internet: **nedovedit încă**; până acum a fost încercat doar local.

**Dacă nu a mers:** „Domeniul nu duce încă la acest server”: DNS-ul nu e propagat; așteptați și repetați. „Asistentul de configurare nu este terminat încă”: terminați mai întâi asistentul (sau puneți domeniul la pasul „Adresa”). Dacă `domain show` spune „Atenție: aplicația folosește încă altă adresă”, rulați `sudo ./manage.sh domain restart`. Mai multe despre domeniu și chei de acces: [Instalare pe orice alt server](install-any-server.md#domeniul-și-cheile-de-acces-passkey).

## 9. Copia de siguranță

Din `/opt/church-app/deploy`, programați copia zilnică (implicit la 03:00, sau dați ora, de exemplu `04:30`):

```
sudo ./manage.sh backup schedule
```

Încercați imediat una, ca să știți că merge, și vedeți lista:

```
sudo ./manage.sh backup run
sudo ./manage.sh backup list
```

**Ce vedeți când a mers:** `backup schedule` scrie „Copia de siguranță este programată zilnic la 03:00. Jurnal: /var/log/church-app-backup.log” și, fără copie în afara serverului, „Atenție: copiile rămân doar pe acest server. Pentru o copie în afara serverului completați BACKUP_S3_* în .env.” `backup list` arată, sub „Pe acest server:”, arhiva făcută de `backup run`.
**Dacă nu:** „Programarea are nevoie de cron, care nu este instalat pe acest server.”: rulați `sudo apt install -y cron` și repetați. „Ora trebuie scrisă HH:MM, de exemplu 03:00.”: ora a fost scrisă greșit. Alte erori: [Când ceva nu merge](troubleshooting.md).

Fără alte setări, copiile rămân **pe același server** și se pierd odată cu el. Detalii, copie în afara serverului și restaurare: [Copii de siguranță și restaurare](backup-restore.md). O copie care n-a fost încercată niciodată nu e o siguranță.

## 10. Rolul Pastor (pentru administratorul bisericii)

Rolul **Pastor** nu se obține prin revendicarea online a contului: îl dă un administrator, din pagina **Utilizatori**. Dacă pastorul își revendică contul și nu are rolul, administratorul îl deschide acolo și îl adaugă.

## Ce nu a fost dovedit încă

- Obținerea certificatului public real pe un server din internet: nedovedit încă.
- Repornirea serverului (serviciile sunt configurate să pornească singure, dar nu s-a încercat pe un server real): nedovedit încă.
- Recuperarea cu `create-admin`: nedovedit încă.
- Pașii din interfața Hetzner (numele meniurilor și al ecranelor) pot diferi în timp față de descrierea de aici.
