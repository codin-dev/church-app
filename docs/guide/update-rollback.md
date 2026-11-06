# Actualizare și revenire

Ghid pentru dezvoltatorul care administrează serverul. Presupune o instalare făcută după [Instalare pe un server Hetzner](install-hetzner.md) sau [Instalare pe orice alt server](install-any-server.md): codul în `/opt/church-app`, comenzile `manage.sh` rulate din `/opt/church-app/deploy`. Mesajele citate sunt cele pe care le afișează scripturile.

Ghidul presupune **o singură instalare pe server**, varianta acceptată. Numele proiectului Compose este `church-app` (variabila `CHURCH_PROJECT` îl poate schimba, dar nu o folosiți pentru a ține două instalări pe același server). Comenzile de mai jos folosesc `-p church-app`; doar volumele și rețelele Docker poartă numele proiectului (de exemplu `church-app_backups`), imaginile nu.

## Ce face `update`

`manage.sh update` ține o singură operație pe server odată (un fișier de blocare) și, în ordine:

1. Verifică: nu a rămas o actualizare neterminată, versiunea cerută diferă de cea instalată, nu e mai veche (vezi `--allow-downgrade`), discul are cel puțin 3 GB liberi.
2. Descarcă imaginile versiunii noi (sau le construiește din cod, la o instalare `--from-source`). Dacă ceva eșuează aici, aplicația rulează mai departe, neschimbată.
3. Intră în mentenanță: oprește `frontend` și `backend`; Caddy răspunde cu 503 cât timp durează. De aici aplicația este oprită.
4. Face o copie de siguranță a datelor de acum (`chapp-preupdate-*`, baza de date, fișierele încărcate și secretele) și verifică dacă pe disc este loc pentru o eventuală revenire.
5. Scrie noua `APP_VERSION` în `.env` și pornește `backend` și `frontend` cu imaginile noi. Backend-ul rulează migrările bazei de date la pornire.
6. Așteaptă ca ambele servicii să fie sănătoase (cel mult 180 de secunde fiecare).
7. Dacă nu au devenit sănătoase: revine singur la versiunea veche, cu datele din copie (ieșire 2).
8. Dacă a reușit: șterge copiile `chapp-preupdate-*` mai vechi și o păstrează pe a acestei actualizări. Revenirea la o versiune de dinaintea actualizării precedente nu mai este posibilă.

Imaginile vechi nu sunt șterse niciodată de `update` (vezi [Imagini vechi](#imagini-vechi)).

## Cum actualizați

Întâi descărcați eticheta versiunii noi (release tag), apoi rulați `update`. Ordinea contează: fișierele Compose (`compose.yml`, `.env.example`, `Caddyfile`) vin din folderul descărcat, nu din imaginile versiunii țintă. Dacă rulați `update 0.0.3` pe un folder de 0.0.2, imaginile noi pornesc cu fișierele vechi. Când folderul are `release.env`, scriptul avertizează (vezi mai jos); fără `release.env`, nepotrivirea nu se vede decât dacă versiunea nouă nu pornește (ieșire 2).

Pentru o instalare din registry, `release.env` din folderul descărcat dă versiunea și adresa registry-ului (o valoare `REGISTRY=` din `.env` are prioritate față de ea):

```
cd /opt/church-app
sudo git fetch --depth 1 origin tag <eticheta-versiunii>
sudo git checkout <eticheta-versiunii>
cd deploy
sudo ./manage.sh update
```

`<eticheta-versiunii>` este eticheta primită de la furnizor (de exemplu `v0.0.3`; între paranteze unghiulare este un loc de completat). Fără argument, `update` citește `APP_VERSION` din `release.env`; puteți și să dați versiunea explicit:

```
sudo ./manage.sh update 0.0.3
```

Dacă dați o versiune explicită, ea trebuie să fie aceeași cu eticheta descărcată. Când `APP_VERSION` din `deploy/release.env` este alta decât versiunea dată, scriptul avertizează și continuă: „Atenție: release.env din … este al versiunii …, nu al versiunii cerute …: fișierele Compose din acest folder nu sunt ale versiunii ….” și „Pentru o actualizare sigură descărcați întâi eticheta versiunii … (release tag) de la furnizor în …, apoi rulați: manage.sh update” (folderul numit este `/opt/church-app`, cel al codului), apoi „Dacă această actualizare se termină cu ieșire 0, după ce descărcați eticheta nu mai rulați manage.sh update (versiunea este deja instalată), ci aplicați fișierele Compose noi cu: docker compose -p church-app up -d (în …)”. Dacă vedeți avertismentul, nu întrerupeți actualizarea (o întrerupere lasă `STATE=running`): lăsați-o să se termine sau să revină singură, apoi uitați-vă la codul de ieșire:

- **Ieșire 2** (a revenit singură la versiunea veche): descărcați eticheta versiunii cerute (comenzile de mai sus, fără `manage.sh update`), apoi rulați din nou `sudo ./manage.sh update`, fără versiune.
- **Ieșire 0** (versiunea nouă rulează, dar cu fișierele Compose vechi): o nouă rulare a lui `update` nu mai ajută, pentru că spune doar „Versiunea … este deja instalată. Nu e nimic de făcut.” și nu repornește nimic. Descărcați eticheta versiunii cerute (comenzile de mai sus, fără `manage.sh update`), apoi aplicați fișierele Compose noi:

  ```
  cd /opt/church-app/deploy
  sudo grep '^STATE=' .update-state
  sudo docker compose -p church-app up -d
  ```

  Rulați `up -d` doar dacă `grep` arată `STATE=done` și nicio altă comandă `manage.sh` nu rulează pe server. Compose citește `compose.yml` și `.env` din acest folder (cu `APP_VERSION` deja pe versiunea nouă) și recreează doar serviciile a căror configurare s-a schimbat. Apoi verificați cu `sudo docker compose -p church-app ps` că toate sunt `healthy`.

Cel mai simplu este să nu ajungeți aici: descărcați întâi eticheta, apoi rulați `update`. Fără `release.env` (sau cu cel dintr-un folder de cod, cu `<...>`) nu se poate verifica, deci nu apare niciun avertisment. Dacă folderul nu are `release.env` și nu dați versiunea, scriptul spune: „Nu știu la ce versiune să actualizez.”

Cheia de acces la imagini: dacă variabila `REGISTRY_KEY` este în mediu sau în `.env`, `update` se autentifică singur; ghidurile de instalare recomandă să nu păstrați cheia în fișiere, deci de obicei Docker folosește autentificarea făcută la instalare (`docker login`). Dacă descărcarea eșuează cu „Autentificarea … a eșuat” sau „Nu pot descărca imaginea”, autentificați-vă din nou sau dați cheia ca la instalare: `sudo REGISTRY_KEY=... ./manage.sh update` (nu o puneți în istoricul comenzilor; preferați `docker login`).

**Instalare din cod (`--from-source`).** `update` nu descarcă imagini, le construiește din folderul de cod. Descărcați întâi eticheta (`git fetch`, `git checkout`, ca mai sus), apoi rulați `sudo ./manage.sh update`. Versiunea se numește `source-<scurt hash>`. Arborele git trebuie să fie curat (fișierele urmărite nemodificate), altfel scriptul refuză: „Codul sursă are modificări nesalvate”. Construirea durează câteva minute.

Cât timp rulează, aplicația este oprită (mentenanță). Rulați comanda într-un terminal care nu se închide singur (`tmux` sau `screen`), ca o deconectare SSH să nu o întrerupă. O întrerupere (Ctrl+C, deconectare) lasă fișierul `deploy/.update-state` cu `STATE=running`; scriptul spune atunci: „Actualizarea a fost întreruptă.” și cere `manage.sh rollback`.

### Opțiuni

- `--allow-downgrade`: o versiune mai veche decât cea instalată este refuzată („Versiunea … este mai veche decât cea instalată”), pentru că datele noi pot să nu funcționeze cu ea. `sudo ./manage.sh update 0.0.1 --allow-downgrade` o permite; folosiți-o doar dacă înțelegeți riscul. Pentru a reveni după o actualizare reușită, `rollback` este calea corectă, nu aceasta.
- `UPDATE_HEALTH_SECONDS`: câte secunde așteaptă scriptul ca fiecare serviciu să fie sănătos (implicit 180). O migrare lungă pe o bază de date mare poate depăși timpul și transforma o actualizare bună într-o revenire automată (ieșire 2, sigură, dar fără rezultat). Pentru o bază mare dați o valoare mai mare: `sudo UPDATE_HEALTH_SECONDS=600 ./manage.sh update`. Variabila se dă după `sudo`, nu înaintea lui, ca să ajungă la script.
- `UPDATE_MIN_DISK_KB`: pragul de spațiu liber (implicit 3145728 KB, adică 3 GB). Nu îl coborâți; ar ascunde o problemă reală.

## Cod de ieșire al comenzii `update`

| Cod | Ce s-a întâmplat și ce faceți |
| --- | --- |
| 0 | Reușit (sau versiunea cerută era deja instalată: „Nu e nimic de făcut.”). Aplicația rulează pe versiunea nouă. |
| 1 | Eșuat, fără schimbări: o verificare sau descărcarea au eșuat înainte de mentenanță, ori mentenanța s-a oprit înainte de a atinge datele, iar aplicația a pornit din nou pe versiunea veche. Citiți mesajul, rezolvați cauza (disc, conexiune, cheie) și repetați. |
| 2 | Eșuat și revenit singur la versiunea veche, cu datele din copie: „Am revenit la versiunea …; datele sunt cele de dinainte de actualizare.” Aplicația rulează pe versiunea veche. Citiți jurnalul backend-ului (`docker compose -p church-app logs backend --tail 100`), căutați cauza (migrare eșuată, fișiere Compose vechi, timp de așteptare prea scurt pentru o bază mare) și repetați. |
| 3 | Eșuat, iar revenirea a eșuat și ea (mesajul începe cu „REVENIREA A EȘUAT”): aplicația poate fi oprită sau într-o stare mixtă. Copia `chapp-preupdate-*` este păstrată, nu o ștergeți. Rezolvați cauza din mesaje (de obicei spațiul de pe disc: `df -h`) și repetați revenirea cu `sudo ./manage.sh rollback --yes`. |
| 3 | Eșuat, iar nimic nu a fost schimbat (datele și versiunea sunt cele de dinainte): copia dinaintea actualizării a eșuat (de obicei din lipsă de spațiu; alte cauze: baza de date nu a pornit, aplicația nu a putut fi oprită, nu e loc pentru o eventuală revenire), iar versiunea de acum nu a mai pornit. Citiți mesajul de deasupra, care spune cauza. Nu este nimic de anulat. După ce eliberați spațiul, porniți aplicația cu `sudo docker compose -p church-app up -d` (în `deploy/`) sau repetați `sudo ./manage.sh update`. Nu rulați `manage.sh rollback`: refuză în acest caz, ca să nu pună peste date copia unei actualizări mai vechi. |

Cum deosebiți cele două cazuri de ieșire 3: citiți mesajul. Cel cu „REVENIREA A EȘUAT” cere `rollback`; cel care spune „Datele și versiunea nu au fost schimbate” cere pornirea aplicației sau repetarea actualizării.

## Revenire (`rollback`)

`manage.sh rollback` readuce versiunea de dinaintea ultimei actualizări reușite, **cu datele din copia făcută chiar înainte de ea**. Tot ce s-a salvat după actualizare (membri adăugați, fișiere încărcate, modificări) se pierde. Folosiți-l când noua versiune pornește, dar nu se comportă corect.

```
sudo ./manage.sh rollback
```

Comanda scrie ce va înlocui și cere să tastați `REVENIRE`; orice altceva anulează („Revenirea a fost anulată. Nu am schimbat nimic.”). `sudo ./manage.sh rollback --yes` sare peste întrebare (pentru repetarea după ieșirea 3).

Ce face: oprește aplicația, pune înapoi `APP_VERSION` veche în `.env`, restaurează baza de date și fișierele din copie, pornește aplicația și așteaptă starea bună. La final: „Am revenit la versiunea …. Aplicația rulează.” Copia rămâne pe server.

Același `rollback` termină și o actualizare întreruptă (fișierul `.update-state` cu `STATE=running`): până atunci `update` refuză („O actualizare anterioară … a fost întreruptă”) și `manage.sh domain` sau pornirea aplicației cer mai întâi `rollback`. Dacă `rollback` eșuează, se poate repeta.

Când `rollback` refuză:

- „Nu există nicio actualizare de anulat.”: nu există `.update-state`; ori nu s-a făcut nicio actualizare, ori revenirea a fost deja făcută.
- „… s-a oprit înainte să fi schimbat ceva … nu este nimic de anulat.”: ultima actualizare a eșuat înainte să atingă datele (starea `unchanged`). Vedeți ieșirea 3, cazul al doilea.
- „Copia … nu mai există pe server”: copia a fost ștearsă și `rollback` nu mai poate reveni singur. Vedeți ce copii aveți cu `sudo ./manage.sh backup list`, apoi, **în această ordine**:
  1. Puneți versiunea veche în `.env`: `sudo nano /opt/church-app/deploy/.env` și schimbați rândul `APP_VERSION=` în `APP_VERSION=<versiunea veche>` (versiunea din mesaj, după `APP_VERSION=`). Nu reporniți nimic încă.
  2. Restaurați o copie făcută pe versiunea veche sau pe una mai veche: `sudo ./manage.sh restore <copie>` ([Copii de siguranță și restaurare](backup-restore.md)). Restaurarea pornește versiunea scrisă în `.env` și rulează migrările ei, deci nu mai e nevoie de altă repornire. O copie făcută pe versiunea nouă este refuzată („Copia a fost făcută cu versiunea …”).

  Ordinea contează: dacă restaurați întâi, versiunea nouă pornește și aduce datele restaurate la schema ei, iar versiunea veche ar porni apoi peste o schemă mai nouă. Dacă restaurarea este anulată sau se oprește fără să schimbe datele, datele sunt tot cele ale versiunii noi: puneți la loc în `.env` versiunea nouă, apoi `sudo docker compose -p church-app up -d` (restaurarea oprită poate să fi pornit deja aplicația pe versiunea veche: „Datele de acum nu au fost schimbate și aplicația a fost pornită din nou. .env nu a fost schimbat.”), și cereți ajutor furnizorului.

De reținut: după o actualizare reușită se poate reveni doar o dată, la versiunea imediat anterioară. O a doua actualizare șterge copia primei, iar scriptul spune: „Revenirea la versiunea de dinaintea actualizării precedente (…) nu mai este posibilă.”

## Imagini vechi

Fiecare versiune adaugă imaginile ei (`<registry>/church-app-backend:<versiune>` și `<registry>/church-app-frontend:<versiune>`; la instalare din cod registry-ul este `local`), iar `update` nu le șterge. În timp ocupă mult loc, iar `update` poate refuza pentru spațiu („Nu este destul spațiu pe disc pentru actualizare”). Păstrați versiunea instalată acum și pe cea anterioară (cea la care duce `rollback`). Numele imaginilor nu depind de numele proiectului, iar comenzile de mai jos presupun **o singură instalare pe server**: pe un server cu mai multe instalări ar șterge imaginea de revenire a celorlalte. Acolo nu rulați curățarea, sau păstrați și `APP_VERSION` și `FROM` ale fiecărei instalări.

Întâi vedeți ce ar fi șters. Comanda citește versiunea instalată din `APP_VERSION` și pe cea anterioară din `FROM` în `.update-state` (niciuna nu e secretă) și arată imaginile aplicației cu alte etichete:

```
cd /opt/church-app/deploy
NOW="$(sudo sed -n 's/^APP_VERSION=//p' .env | head -n 1)"
PREV="$(sudo sed -n 's/^FROM=//p' .update-state 2>/dev/null | head -n 1)"
echo "Se păstrează: ${NOW} ${PREV}"
sudo docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '/church-app-(backend|frontend):' | grep -v -e ":${NOW}\$" -e ":${PREV:-nimic-de-pastrat}\$"
```

Dacă lista arată numai imagini vechi pe care vreți să le ștergeți, aceeași comandă se încheie cu `xargs`. Dacă `PREV` e gol (nu există `.update-state`, de exemplu după un `rollback`), nu cunoaștem versiunea anterioară: ștergeți doar ce recunoașteți din listă, nu tot.

```
sudo docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '/church-app-(backend|frontend):' | grep -v -e ":${NOW}\$" -e ":${PREV:-nimic-de-pastrat}\$" | xargs -r sudo docker image rm
```

`docker image rm` refuză singur o imagine folosită de un container, deci nu strică ce rulează. Imaginile `postgres` și `caddy` nu intră în listă (nu au `church-app-` în nume) și rămân. Nu folosiți `docker system prune` sau `docker volume prune`: pot șterge volumele cu datele bisericii.

## Pe scurt

- Descărcați eticheta nouă, apoi `sudo ./manage.sh update`.
- Ieșire 0: gata. 1 sau 2: nimic stricat, citiți mesajul și repetați. 3: citiți mesajul, sunt două cazuri.
- După o actualizare cu probleme: `sudo ./manage.sh rollback`. Datele de după actualizare se pierd.
- Depanare: [Când ceva nu merge](troubleshooting.md).

## Ce nu a fost dovedit încă

- Actualizarea pe un server real din internet (cu imagini dintr-un registry real): nedovedit încă; scripturile au fost încercate cu un registry local și teste automate.
- Comenzile pentru imagini vechi de mai sus: scrise după numele imaginilor din `compose.yml` și `lib.sh`, nerulate pe un server cu mai multe versiuni: nedovedit încă.
