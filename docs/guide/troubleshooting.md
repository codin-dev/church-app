# Când ceva nu merge

Ghid pentru dezvoltatorul care administrează serverul. Comenzile se rulează din `/opt/church-app/deploy`, cu `sudo`. Folosesc `-p church-app`, numele proiectului Compose; ghidul presupune o singură instalare pe server. Mesajele între ghilimele sunt cele pe care le afișează scripturile. Vedeți și [Actualizare și revenire](update-rollback.md) și [Copii de siguranță și restaurare](backup-restore.md).

## Întâi: ce rulează și ce spune jurnalul

```
cd /opt/church-app/deploy
sudo docker compose -p church-app ps
sudo docker compose -p church-app logs backend --tail 100
sudo docker compose -p church-app logs caddy --tail 100
sudo docker compose -p church-app logs frontend --tail 100
```

Serviciile sunt `postgres`, `backend`, `frontend` și `caddy`. Coloana de stare din `ps` arată `healthy` pentru cele sănătoase și `Restarting` pentru unul care pornește și cade. Jurnalele nu conțin parole, dar pot conține adrese și nume: nu le publicați fără să le citiți. Pentru o probă rapidă: `curl -I http://203.0.113.10` de pe calculatorul dumneavoastră.

## Tabel: ce vezi, de ce, ce faci

| Ce vezi | De ce | Ce faci |
| --- | --- | --- |
| Adresa serverului nu răspunde după instalare | Firewall-ul furnizorului nu are 80 și 443 deschise; sau instalarea nu s-a terminat; sau un serviciu cade | Vedeți `ps`. Verificați regulile firewall-ului (80 și 443 din oriunde) din panoul furnizorului, nu din `ufw`: porturile publicate de Docker nu sunt filtrate de `ufw`. Dacă instalarea a spus „Aplicația nu a devenit sănătoasă în timp util.”, citiți jurnalul `backend` (mai jos) |
| `domain set`: „Domeniul nu duce încă la acest server” | Înregistrarea DNS (A) nu arată adresa serverului sau nu s-a propagat | Verificați cu `dig +short app.exemplu.ro` că răspunde adresa serverului; așteptați propagarea (minute, uneori ore) și repetați |
| `domain set`: „Asistentul de configurare nu este terminat încă” | Domeniul se schimbă doar după finalizarea asistentului | Terminați asistentul în browser sau puneți domeniul la pasul „Adresa”, apoi repetați. Detalii în [ghidul de instalare](install-hetzner.md#8-domeniul-și-https) |
| `domain set` spune că aplicația nu rulează | `backend` este oprit sau cade | `ps`, jurnalul `backend`; dacă o actualizare nu s-a terminat, mai întâi `sudo ./manage.sh rollback` (nu dacă ați făcut `restore` de atunci: vedeți [Restaurare pe același server](backup-restore.md#restaurare-pe-același-server)) |
| Certificatul HTTPS nu vine (browserul arată avertisment sau conexiune refuzată pe `https://`) | Portul 80 sau 443 blocat (certificatul se obține prin ele); DNS greșit; prea multe încercări la autoritatea de certificare | Jurnalul `caddy`: erorile de obținere a certificatului apar acolo. Deschideți 80 și 443 în firewall-ul furnizorului, verificați DNS-ul și așteptați. Nu schimbați domeniul pe rând, de mai multe ori: autoritățile limitează încercările |
| `update`: „Nu este destul spațiu pe disc pentru actualizare” | Discul are sub 3 GB liberi; de obicei imaginile vechi se adună | `df -h`; ștergeți [imaginile vechi](update-rollback.md#imagini-vechi) (nu `docker system prune`); repetați `update`. Nu s-a schimbat nimic |
| `update` iese cu 2 | Versiunea nouă nu a devenit sănătoasă în timp (migrare lungă, fișiere Compose nepotrivite sau eroare în aplicație); scriptul a revenit singur | Aplicația rulează pe versiunea veche. Citiți jurnalul `backend`. Dacă ați dat `update` fără să descărcați întâi eticheta nouă, descărcați-o și repetați. Pentru o bază mare: `UPDATE_HEALTH_SECONDS` mai mare |
| `update` iese cu 3, mesaj „REVENIREA A EȘUAT” | Revenirea automată a eșuat (de obicei disc plin) | Rezolvați cauza din mesaje (`df -h`), apoi `sudo ./manage.sh rollback --yes`. Copia `chapp-preupdate-*` rămâne, nu o ștergeți |
| `update` iese cu 3, mesaj „Datele și versiunea nu au fost schimbate” | Copia dinaintea actualizării a eșuat (de obicei disc plin; citiți mesajul de deasupra pentru cauza exactă) și versiunea de acum nu a mai pornit | Nu este nimic de anulat. Eliberați spațiu, apoi `sudo docker compose -p church-app up -d` sau repetați `sudo ./manage.sh update`. Nu rulați `rollback` |
| `rollback`: „… nu este nimic de anulat” sau „Nu există nicio actualizare de anulat.” | Ultima actualizare s-a oprit înainte să atingă datele (`.update-state` cu `unchanged`) sau nu există actualizare de anulat | Nu faceți nimic cu `rollback`. Dacă aplicația nu rulează: `sudo docker compose -p church-app up -d`. Pentru o copie mai veche: `manage.sh restore` |
| `update`: „O actualizare anterioară … a fost întreruptă sau nu s-a încheiat”; ori `domain` sau pornirea: „O actualizare nu s-a terminat (vezi …/.update-state)” | Un `update` a fost întrerupt (fișierul `.update-state` cu `running`) | `sudo ./manage.sh rollback` (readuce versiunea și datele de dinaintea actualizării), **dar nu dacă ați făcut `restore` de atunci**. O restaurare reușită redenumește singură `.update-state`; dacă mesajul apare totuși după o restaurare (ea a scris „Atenție: nu am putut redenumi …” sau a fost făcută cu scripturi mai vechi), vedeți pasul de după restaurare din [Restaurare pe același server](backup-restore.md#restaurare-pe-același-server) și nu rulați `rollback` |
| `restore`: „Atenție: o actualizare nu s-a terminat (vezi …/.update-state)” | `restore` doar avertizează și continuă; nu refuză. Dacă reușește, redenumește singură `.update-state` în `.update-state.after-restore` și spune că `rollback` nu mai este oferit | Nu rulați `rollback` după restaurare. Verificați doar `APP_VERSION`, ca la pasul de după restaurare din [Restaurare pe același server](backup-restore.md#restaurare-pe-același-server) |
| `backend` repornește la nesfârșit (`Restarting` în `ps`) | `.env` incomplet sau cu o valoare greșită, de exemplu lipsește `PUBLIC_URL` (în producție backend-ul refuză să pornească fără el); baza de date nu răspunde; o migrare eșuează | Jurnalul `backend`: ultimele rânduri spun motivul. Dacă ați editat `.env`, corectați și `sudo docker compose -p church-app up -d`. Dacă a început chiar după o actualizare și acceptați să pierdeți ce s-a salvat de atunci, `rollback` (vezi mai jos „Când folosiți `rollback`”) |
| Asistentul de configurare apare din nou, iar jurnalul `backend` scrie „Atenție: baza de date este goală (asistentul de configurare nu are încă un administrator), dar folderul uploads conține deja fișiere. …” | Baza de date este nouă și goală (volumul ei s-a pierdut sau a fost înlocuit; sau, la o instalare mutată din vechea configurație, folderul `uploads` este un folder de pe server, nu un volum), dar fișierele încărcate sunt ale instalării de dinainte. Este doar un avertisment: aplicația pornește | Nu treceți prin asistent. Verificați volumele cu `sudo docker volume ls` (trebuie să existe `church-app_postgres_data`). Dacă datele s-au pierdut, restaurați ultima copie: [Restaurare pe același server](backup-restore.md#restaurare-pe-același-server) |
| Aplicația răspunde „503” | Caddy răspunde 503 când `backend` sau `frontend` nu răspund, din orice motiv: mentenanță în timpul unui `update`, dar și un serviciu căzut | Vedeți `ps` și jurnalul `backend`. `rollback` doar dacă `.update-state` spune `STATE=running` (vezi mai jos) |
| Un volum de bază de date a rămas, dar `.env` lipsește | O instalare anterioară și-a pierdut `.env` | Vezi mai jos |
| „Altă operație rulează deja pe acest server” | O altă comandă `manage.sh` ține blocarea (sau copia programată rulează) | Așteptați și repetați; blocarea se eliberează singură la sfârșit |
| `backup schedule`: „… are nevoie de cron” | Pachetul `cron` lipsește | `sudo apt install -y cron` |
| După o instalare veche, documentele (adeverințe, scrisori) nu se mai emit: „Completați numele bisericii în Setări înainte de a emite documente.” | Setarea numelui bisericii este goală | Vezi mai jos |

## Când folosiți `rollback`

Nu folosiți `rollback` ca remediu pentru orice defecțiune. Pune înapoi copia făcută chiar înainte de ultima actualizare și **pierde tot ce s-a salvat de la acea actualizare încoace**, uneori zile de date. Verificați întâi starea, fără să afișați secrete:

```
sudo grep -E '^(STATE|FROM|TO)=' /opt/church-app/deploy/.update-state
```

- `STATE=running`: o actualizare întreruptă sau al cărei rollback a eșuat; datele pot fi într-o stare mixtă. Rulați `sudo ./manage.sh rollback`. **Excepție:** dacă între timp ați făcut `restore`, nu rulați `rollback` (ar pune copia dinaintea actualizării peste datele restaurate); urmați pasul de după restaurare din [Restaurare pe același server](backup-restore.md#restaurare-pe-același-server).
- `STATE=done`: ultima actualizare reușită (poate fi una mai veche, dacă cea de acum a ieșit cu 2). `rollback` anulează actualizarea împreună cu datele de după ea; folosiți-l doar dacă problema a început chiar după actualizare și acceptați pierderea. Altfel citiți jurnalele și corectați cauza.
- `STATE=unchanged` sau fișierul lipsește: nu este nimic de anulat; `rollback` refuză.

## Volum de bază de date fără `.env`

`install.sh` refuză: „Există deja o bază de date a unei instalări anterioare (volumul church-app_postgres_data), dar fișierul .env lipsește”. Noile chei nu ar deschide baza de date existentă, deci scriptul nu generează nimic. Variante:

1. Puneți înapoi `.env`-ul vechi în `/opt/church-app/deploy` (dintr-un alt folder `deploy/` de pe server sau din locul unde l-ați păstrat), faceți-l privat (`sudo chmod 600 .env`) și rulați din nou instalarea: `cd /opt/church-app && sudo ./deploy/install.sh`.
2. Dacă nu îl mai aveți, dar aveți o copie de siguranță: `secrets.env` din arhivă conține cheile, inclusiv `DB_USER` și `DB_PASSWORD`, iar din ele se poate reface `.env`. `manage.sh restore` nu ajută aici, pentru că are nevoie de `.env` și nu înlocuiește niciodată `DB_*`.
3. Doar dacă datele nu mai sunt necesare: ștergeți întâi containerele instalării, după eticheta proiectului Compose, apoi volumul. **Aceasta șterge definitiv baza de date.**

   ```
   sudo docker ps -aq --filter label=com.docker.compose.project=church-app | xargs -r sudo docker rm -f
   sudo docker volume rm church-app_postgres_data
   ```

   Nu folosiți `docker compose -p church-app down` aici: fără `.env`, Compose se poate opri la variabilele obligatorii din `compose.yml`, iar containerele ar rămâne și ar ține volumul ocupat. Dacă nu există niciun container, prima comandă nu face nimic. Apoi rulați din nou instalarea (`cd /opt/church-app && sudo ./deploy/install.sh`). Nu folosiți `docker volume prune`. Comenzile nu au fost rulate pe un server real: nedovedit încă.

Păstrați de aceea o copie a `.env` în afara serverului, ca și arhivele ([Copierea în afara serverului](backup-restore.md#copierea-în-afara-serverului)); conține cheile bazei de date și ale aplicației.

## Directorul `./backups` cu mod 700

Instalarea standard folosește volumul Docker `backups` și nu are această problemă. Cazul apare la o instalare provenită din vechea configurație `docker-compose.prod.yml`, unde `./backups` de pe server este partajat cu alt serviciu: un folder cu mod 700 al altui utilizator blochează subfolderul `install` în care aplicația (utilizatorul 1001) scrie copiile, iar copia eșuează cu eroare de drepturi. Verificați cine mai scrie în `backups` înainte de a schimba ceva: `chown 1001 backups` poate strica scrierile celuilalt serviciu. Mai sigur: `sudo chown 1001 backups/install` (și `sudo chmod 700 backups/install`). Nedovedit încă pe un server real.

## Instalare veche cu numele bisericii gol

O instalare mai veche, cu setarea numelui bisericii goală, nu mai emite documente (adeverințe, scrisori) și răspunde: „Completați numele bisericii în Setări înainte de a emite documente.” Nu e o defecțiune: antetul unui document nu trebuie să iasă fără nume. Un administrator completează numele în **Setări**; după salvare documentele se emit din nou. Pe o instalare nouă, numele se cere în asistent.

## Alte lucruri de verificat

- **Parola pierdută în timpul configurării**: resetarea prin email nu merge încă; vezi [Parola pierdută în timpul configurării](install-hetzner.md#parola-pierdută-în-timpul-configurării).
- **După editarea `.env`** reporniți aplicația: `sudo docker compose -p church-app up -d`. Valorile din `.env` nu se aplică pe containerele deja pornite.
- **Cheile de acces (passkey)** nu mai merg după schimbarea domeniului; utilizatorii se conectează cu parola și le refac. Vezi [Domeniul și cheile de acces](install-any-server.md#domeniul-și-cheile-de-acces-passkey).
- **Spațiul**: `df -h`, apoi `sudo docker system df` arată cât ocupă Docker (numai citire).
- **Restaurare întreruptă**: aplicația rămâne oprită cu un mesaj care spune ce faceți; restaurarea se poate repeta în siguranță.

Dacă nimic din acestea nu ajută: strângeți ieșirea comenzii care a eșuat și jurnalul `backend` (fără `.env`) și trimiteți-le furnizorului aplicației.

## Ce nu a fost dovedit încă

- Obținerea unui certificat public real și refacerea lui după probleme de rețea: nedovedit încă.
- Repornirea serverului: serviciile pornesc singure (`restart: unless-stopped`), nedovedit încă pe un server real.
- Cazul `./backups` cu mod 700 a fost descris după note de lansare, nu reprodus pe un server.
