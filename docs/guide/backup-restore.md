# Copii de siguranță și restaurare

Ghid pentru dezvoltatorul care administrează serverul. Comenzile `manage.sh` se rulează din `/opt/church-app/deploy`, cu `sudo`, ca în [Instalare pe un server Hetzner](install-hetzner.md). Comenzile folosesc `-p church-app`, numele implicit al proiectului Compose. Ghidul presupune o singură instalare pe server.

## Ce conține o copie

O arhivă `chapp-backup-<dată>T<oră>Z-<cod>.tar.gz` conține baza de date, fișierele încărcate (`uploads`), un manifest cu versiunea aplicației și secretele (`secrets.env`: cheile care semnează sesiunile și criptează parolele salvate, cheile de notificări). Arhiva este făcută în containerul `backend` și stă în volumul Docker `backups` al serverului (în `church-app_backups`, dacă proiectul se numește `church-app`).

**Arhiva conține secrete în clar.** Tratați-o ca pe o parolă: nu o trimiteți pe email sau în chat, nu o puneți într-un loc public, păstrați-o într-un loc cu acces limitat (vezi [mai jos](#copierea-în-afara-serverului)).

## Comenzile `backup`

```
sudo ./manage.sh backup run
sudo ./manage.sh backup list
sudo ./manage.sh backup schedule 03:00
sudo ./manage.sh backup unschedule
```

- `backup run` (sau doar `backup`): face o copie acum. Cere ca `backend` să ruleze („Serverul aplicației nu rulează. Porniți-l și încercați din nou.”). La final: „Copia … a fost creată pe acest server.”, iar fără S3 și avertismentul „copia este doar pe acest server”.
- `backup list`: arată copiile de pe server (cele mai noi primele) și, dacă S3 e configurat, pe cele din bucket. Merge și cu aplicația oprită. Dacă bucket-ul nu poate fi citit: „Atenție: lista din S3 nu a putut fi citită. Verificați BACKUP_S3_* din .env și conexiunea la internet.”, apoi motivul dat de rclone, cu cheile înlocuite de `***`.
- `backup schedule [HH:MM]`: programează o copie zilnică la ora dată (implicit 03:00, ora serverului). Scrie `/etc/cron.d/church-app-backup`; are nevoie de `cron` (pe un Debian minimal: `sudo apt install -y cron`) și de `sudo`. Jurnalul este `/var/log/church-app-backup.log`, fiecare rând cu data și ora. Rulată din nou cu altă oră, înlocuiește programarea. <!-- LIMITA-PROGRAMARE --> Fiecare proiect Compose are programarea lui: linia din cron poartă `CHURCH_PROJECT`, iar un proiect cu alt nume decât `church-app` are fișierul `/etc/cron.d/church-app-backup-<nume>` și jurnalul `/var/log/church-app-backup-<nume>.log`, așa că două instalări nu își înlocuiesc programarea, iar `backup unschedule` o șterge doar pe a proiectului său. <!-- /LIMITA-PROGRAMARE --> Ora trebuie scrisă `HH:MM`, altfel: „Ora trebuie scrisă HH:MM, de exemplu 03:00.”
- `backup unschedule`: șterge programarea. Copiile existente rămân.

O copie nu pornește dacă alta rulează deja, iar mesajul spune de ce:

- altă comandă `manage.sh` rulează (de exemplu copia programată sau un `update`): „Altă operație rulează deja pe acest server. Așteptați să se termine și încercați din nou.”
- o copie pornită din aplicație (de exemplu pasul „Copii de siguranță” din asistent) ține încă baza de date: „O altă copie de siguranță rulează chiar acum (din asistent sau din aplicație). Nu am făcut o copie nouă. Așteptați câteva minute și încercați din nou.”

În ambele cazuri nu se face nicio copie: așteptați și repetați. Dacă o copie eșuează din alt motiv, mesajul este „Copia de siguranță a eșuat. Verificați jurnalele serverului: docker compose -p church-app logs backend (în /opt/church-app/deploy)”, cu rândurile primite de la server deasupra. Ultimele rânduri ale jurnalului, din `/opt/church-app/deploy`: `sudo docker compose -p church-app logs backend --tail 100`.

### Câte copii se păstrează

`BACKUP_KEEP` din `.env` (implicit 7) este numărul de arhive păstrate, atât pe server, cât și în bucket: după fiecare copie, cele mai vechi peste număr se șterg. Un număr întreg de la 1 în sus; orice altceva înseamnă 7. Comenzile `manage.sh` citesc `.env` la fiecare rulare; după o editare a lui, repornirea aplicației (`sudo docker compose -p church-app up -d`) face ca și serverul să folosească valorile noi.

Copiile `chapp-preupdate-*` (făcute de `update`, înainte de actualizare) **nu se șterg** de curățarea automată: le șterge doar o actualizare reușită, care o păstrează pe a ei. Dacă o actualizare eșuează sau este anulată cu `rollback`, copia rămâne pe server și ocupă loc; după ce ați verificat că aplicația merge, o puteți păstra ca arhivă. Nu ștergeți niciodată copia numită în `BACKUP=` din `deploy/.update-state` (verificați cu `sudo grep '^BACKUP=' /opt/church-app/deploy/.update-state`): `rollback` are nevoie de ea.

## Copie în afara serverului (S3)

Fără S3, copiile se pierd odată cu serverul. Orice stocare compatibilă S3 merge (un bucket la un furnizor de obiecte, MinIO). În `.env` completați **toate patru** variabilele, sau pe niciuna:

| Variabilă | Ce este |
| --- | --- |
| `BACKUP_S3_ENDPOINT` | adresa serviciului S3 al furnizorului |
| `BACKUP_S3_BUCKET` | numele bucket-ului, creat în prealabil |
| `BACKUP_S3_ACCESS_KEY` | cheia de acces |
| `BACKUP_S3_SECRET_KEY` | cheia secretă |
| `BACKUP_S3_REGION` | opțional; doar unii furnizori o cer (de exemplu `eu-central-1`) |

Dacă lipsește una dintre primele patru, `backup run` se oprește: „Setarea … lipsește din .env. Completați toate cele patru setări BACKUP_S3_* sau ștergeți-le pe toate.” Editați `.env` cu `sudo` (fișierul este mod 600, al administratorului) și nu puneți cheile în comenzi sau în istoric.

Încărcarea folosește o imagine `rclone` fixată (`rclone/rclone:1.68.2`) într-un container temporar, care citește arhiva direct din volum (fără copie pe disc) și primește cheile prin mediu, nu prin argumente. Copiile ajung în `church-app-backups/` din bucket. Cheia ar trebui să poată doar scrie, lista și șterge obiecte în acel bucket. Dacă încărcarea eșuează, comanda iese cu eroare, copia rămâne pe server, iar rclone arată motivul (cheile sunt înlocuite cu `***`). O problemă la curățarea copiilor vechi din bucket este doar un avertisment.

Încărcarea în S3 **nedovedit încă pe un S3 real**. A fost încercată doar cu teste automate și presupune că imaginea rclone rulează ca root (ca să poată citi arhiva, care e a utilizatorului 1001, mod 600). Dacă prima încărcare eșuează cu „Permission denied”, spuneți-i furnizorului aplicației.

Verificați după configurare: `sudo ./manage.sh backup run`, apoi `sudo ./manage.sh backup list` trebuie să arate arhiva și în secțiunea „În S3”. O copie în afara serverului nu e dovedită până nu ați făcut această verificare și o restaurare de probă.

## Copierea în afara serverului

Dacă nu folosiți S3, copiați periodic arhiva în altă parte. Fișierul din volum este al utilizatorului 1001, mod 600, deci un utilizator obișnuit nu îl poate citi. Un mod care nu cere să umblați în directoarele Docker: citiți fișierul printr-un container temporar și scrieți-l la un utilizator al dumneavoastră:

```
cd /opt/church-app/deploy
sudo ./manage.sh backup list
(umask 077 && sudo docker compose -p church-app run --rm --no-deps -T --entrypoint cat backend /app/backups/install/<numele-copiei> > ~/<numele-copiei>)
ls -l ~/<numele-copiei>
tar -tzf ~/<numele-copiei> | head -n 5
```

`<numele-copiei>` este numele exact din listă (de exemplu `chapp-backup-20261106T030000Z-a1b2c3.tar.gz`). Un nume greșit lasă un fișier gol, care arată ca o reușită: `ls -l` trebuie să arate o mărime diferită de 0, iar `tar -tzf` trebuie să listeze `database.dump`; altfel ștergeți fișierul și repetați. `~` este folderul utilizatorului cu care sunteți conectat; pe un server unde lucrați ca `root` (ca în ghidul Hetzner) este `/root`. Apoi, de pe calculatorul dumneavoastră (`<utilizator>` este `root` în acel caz):

```
scp <utilizator>@203.0.113.10:<numele-copiei> .
```

După copiere ștergeți fișierul de pe server (`rm ~/<numele-copiei>`); originalul rămâne în volum.

Unde o păstrați: un loc privat, nu un depozit de cod, nu un disc partajat cu toată biserica. Pentru că arhiva conține cheile aplicației, cine o are poate citi parolele salvate (de exemplu a emailului) și poate restaura datele. Un disc extern criptat sau un manager de parole cu atașamente sunt potrivite; un folder sincronizat public nu. Păstrați și un `.env` salvat separat, în același fel: baza de date nu se deschide fără `DB_PASSWORD` din el (vezi [Când ceva nu merge](troubleshooting.md)).

## Restaurare pe același server

`manage.sh restore` **înlocuiește toate datele de acum** (baza de date și fișierele încărcate) cu cele din copie. Argumentul este numele unei copii de pe server (din `backup list`) sau calea unui fișier de pe server:

```
sudo ./manage.sh restore chapp-backup-20261106T030000Z-a1b2c3.tar.gz
```

Comanda citește și verifică arhiva (dacă e deteriorată sau nu e o copie validă, se oprește: „Nu am schimbat nimic.”), afișează data copiei și versiunea, apoi cere să tastați `RESTAURARE`. Cu `--yes` sare peste întrebare. Apoi:

1. Face o **copie de siguranță a datelor de acum** (un `chapp-backup-*` nou, „rămâne pe server”) și, dacă nu poate, se oprește fără să schimbe nimic. `--no-safety-copy` renunță la ea (nu o folosiți decât dacă baza de date de acum e stricată și știți ce faceți).
2. Oprește `backend` și `frontend`, pune baza de date și fișierele din copie, pune în `.env` secretele din copie (vechiul `.env` rămâne ca `.env.before-restore`), pornește aplicația și așteaptă starea bună. Final: „Restaurarea s-a terminat. Aplicația rulează.”

Reguli de reținut:

- Copia trebuie făcută cu aceeași versiune a aplicației sau una mai veche: dacă este mai nouă decât cea instalată, comanda refuză („Instalați mai întâi versiunea …”). O copie mai veche se restaurează, iar migrările rulează la pornire.
- Restaurarea nu schimbă versiunea aplicației (pentru asta este `rollback`, vezi [Actualizare și revenire](update-rollback.md)) și nici configurarea Caddy. Dacă domeniul din copie diferă de cel de acum, scriptul îl afișează și spune: „setați-l din nou cu: manage.sh domain set …”.
- Dacă baza de date a fost restaurată, dar fișierele nu, aplicația rămâne oprită (stare mixtă) și scriptul spune unde sunt fișierele de dinainte (`.restore-old` în volumul `uploads`) și cum reveniți: `manage.sh restore <copia de siguranță a datelor de acum>`. Se poate repeta în siguranță.
- Restaurarea **nu refuză** când a rămas o actualizare neterminată (`.update-state` cu `STATE=running`): avertizează și continuă. După ce a pus datele din copie, lasă singură deoparte actualizarea neterminată (vezi pasul de după restaurare de mai jos), pentru că `rollback` ar pune copia dinaintea actualizării peste datele tocmai restaurate. Deci: dacă vreți înapoi versiunea și datele de dinaintea actualizării, **terminați întâi actualizarea neterminată** cu `sudo ./manage.sh rollback`, abia apoi restaurați. După o restaurare, **nu rulați `rollback`**.
- Folderul de lucru este `deploy/.work`, pe disc (nu în `/tmp`), și se șterge după folosire. Spațiul nu este verificat dinainte. Dacă însă copia de siguranță a datelor de acum eșuează și pe disc sunt liberi mai puțin decât dublul mărimii arhivei plus 1 GB, scriptul se oprește fără să schimbe nimic și spune că spațiul este prea mic: eliberați spațiu (`df -h`) și repetați. Lăsați deci liber cel puțin atât înainte de o restaurare.

<!-- DUPA-RESTAURARE -->
**După o restaurare cu o actualizare neterminată.** Nu aveți nimic de mutat: imediat ce datele din copie au fost puse, restaurarea redenumește singură `.update-state` în `.update-state.after-restore` (fișierul rămâne, pentru verificări) și scrie: „Actualizarea neterminată a fost lăsată deoparte: .update-state a fost redenumit .update-state.after-restore. Comanda manage.sh rollback nu mai este oferită, pentru că ar pune peste datele restaurate copia de dinainte de actualizare.” Se întâmplă chiar dacă apoi aplicația nu ajunge în stare bună. De atunci `update` și `domain` nu mai cer `rollback`, iar `rollback` răspunde „Nu există nicio actualizare de anulat.” Verificați doar versiunea din `.env` (comanda arată numai acest rând, fără secrete):

```
sudo grep '^APP_VERSION=' /opt/church-app/deploy/.env
```

Dacă ea este încă versiunea veche, iar vreți versiunea nouă, repetați `sudo ./manage.sh update`. Dacă restaurarea a scris „Atenție: nu am putut redenumi …”, rulați comanda `sudo mv` din mesaj și nu rulați `rollback`. La fel faceți dacă restaurarea a fost făcută cu o versiune mai veche a scripturilor, care nu redenumea fișierul: `sudo mv /opt/church-app/deploy/.update-state /opt/church-app/deploy/.update-state.after-restore`.
<!-- /DUPA-RESTAURARE -->

## Restaurare pe un server nou

Pentru un server pierdut sau mutat:

1. Instalați aplicația pe serverul nou, ca la [Instalare pe un server Hetzner](install-hetzner.md) sau [Instalare pe orice alt server](install-any-server.md), **aceeași versiune** cu a copiei sau mai nouă. Instalarea creează `.env` cu chei noi și o bază de date goală.
2. Aduceți arhiva pe server, cu drept de citire pentru `sudo`: de exemplu `scp` de pe calculatorul dumneavoastră într-un folder al dumneavoastră. Dacă singura copie este în S3, vedeți [Arhiva din S3](#arhiva-din-s3) mai jos; `manage.sh` nu are o comandă de descărcare.
3. Restaurați din fișier, din `/opt/church-app/deploy`:

```
sudo ./manage.sh restore ~/chapp-backup-20261106T030000Z-a1b2c3.tar.gz
```

Restaurarea înlocuiește baza goală cu cea din copie și completează `.env` cu secretele din ea (cheia de criptare a parolelor salvate, secretul certificatelor, cheile de notificări), ca parolele salvate să se poată citi din nou.

4. Dacă serverul nou trebuie să răspundă la domeniul bisericii, setați-l: `sudo ./manage.sh domain set app.exemplu.ro` (după ce DNS-ul duce la serverul nou). Cheile de acces (passkey) sunt legate de adresă.
5. Puneți din nou ce nu se află în arhivă: setările `BACKUP_S3_*` în `/opt/church-app/deploy/.env` și programarea (`sudo ./manage.sh backup schedule 03:00`). Apoi `sudo ./manage.sh backup run` și `sudo ./manage.sh backup list` trebuie să arate copia nouă, și în secțiunea „În S3”.
6. După „Restaurarea s-a terminat. Aplicația rulează.” și după verificare, ștergeți copia locală a arhivei, care conține secrete în clar (originalul rămâne în S3 sau pe calculatorul dumneavoastră): de exemplu `sudo rm -f /root/restore-download/<numele-copiei>` și `sudo rmdir /root/restore-download`, sau fișierul copiat cu `scp` (de exemplu `rm -f ~/<numele-copiei>`).
7. Verificați: conectați-vă, deschideți câteva fișe și fișiere încărcate.

Restaurarea pe un server nou **nedovedit încă pe un server real** (a fost verificată cu teste automate și într-o repetiție locală).

### Arhiva din S3

Cel mai simplu: descărcați arhiva din consola web a furnizorului S3 pe calculatorul dumneavoastră și copiați-o pe server cu `scp`. Direct pe server, cu aceeași imagine rclone pe care o folosesc copiile (**nedovedit încă pe un S3 real**), cheile stau într-un fișier privat, mod 600, șters imediat după, nu în comenzi:

```
sudo install -m 600 /dev/null /root/rclone-s3.env
sudo nano /root/rclone-s3.env
```

În fișier scrieți, cu valorile `BACKUP_S3_*` ale serverului pierdut (`RCLONE_CONFIG_S3_REGION=<regiunea>` doar dacă furnizorul o cere):

```
RCLONE_CONFIG_S3_TYPE=s3
RCLONE_CONFIG_S3_PROVIDER=Other
RCLONE_CONFIG_S3_ENDPOINT=<adresa-serviciului>
RCLONE_CONFIG_S3_ACCESS_KEY_ID=<cheia-de-acces>
RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=<cheia-secretă>
RCLONE_CONFIG_S3_NO_CHECK_BUCKET=true
```

Apoi vedeți lista copiilor, descărcați-o pe cea aleasă într-un folder privat și ștergeți fișierul cu chei (`<bucket>` este numele bucket-ului):

```
sudo docker run --rm --env-file /root/rclone-s3.env rclone/rclone:1.68.2 lsf s3:<bucket>/church-app-backups
sudo install -d -m 700 /root/restore-download
sudo docker run --rm --env-file /root/rclone-s3.env -v /root/restore-download:/data rclone/rclone:1.68.2 copyto s3:<bucket>/church-app-backups/<numele-copiei> /data/<numele-copiei>
sudo rm -f /root/rclone-s3.env
sudo ls -l /root/restore-download
sudo tar -tzf /root/restore-download/<numele-copiei> | head -n 5
```

Mărimea trebuie să fie diferită de 0, iar `tar -tzf` trebuie să listeze `database.dump`. Ștergeți `/root/rclone-s3.env` și dacă un pas a eșuat. Restaurați apoi cu `sudo ./manage.sh restore /root/restore-download/<numele-copiei>` (pasul 3).

## Ce face `restore-secrets.sh`

`deploy/restore-secrets.sh` nu se rulează singur: este partea lui `restore.sh` care se ocupă de secrete. Citește `secrets.env` din arhivă ca date (nu îl execută), alege doar setările cunoscute (cheia de criptare a emailului, secretul certificatelor, `SMTP_*`, `SMSO_*`, `TWILIO_*`, `REDIS_URL`, `JWT_*`, `VAPID_*`; `DB_*` nu se înlocuiesc niciodată), le scrie în formă sigură și le **completează într-un `.env` existent**: salvează vechiul fișier ca `.env.before-restore` (mod 600), înlocuiește valorile cu același nume și lasă restul liniilor neschimbate. Nu creează un `.env`. Dacă o valoare nu poate fi scrisă fără risc, restaurarea se oprește înainte de orice schimbare, cu un mesaj. Dacă arhiva nu are secrete, `.env` rămâne neschimbat, iar parolele salvate se citesc doar dacă cheia de criptare e aceeași.

Un `.env` pierdut nu se reface cu `restore`: dacă baza de date există dar `.env` lipsește, `install.sh` refuză; vedeți [Când ceva nu merge](troubleshooting.md#volum-de-bază-de-date-fără-env).

## Ce nu a fost dovedit încă

- Încărcarea în S3 pe un S3 real, descărcarea unei arhive din S3 pe un server nou și presupunerea că imaginea rclone rulează ca root: nedovedit încă.
- Restaurarea pe un server nou, de la un capăt la altul, pe un server real: nedovedit încă.
- Programarea cu `cron` pe un server real, pe mai multe zile: nedovedit încă.
