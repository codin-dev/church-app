# The church app on Coolify

This is the main way to install the church app. [Coolify](https://coolify.io) is a free control panel for your server: from a web page you see the app's logs, restart it, update it and schedule its backups. You paste **one command** on the server; everything after it happens in web pages.

Moving an install made with the previous version of the app: read [docs/guide/migrate-existing.md](../docs/guide/migrate-existing.md) instead. An AI assistant helping you reads [docs/guide/ai/OPERATOR.md](../docs/guide/ai/OPERATOR.md).

The names below are examples: `biserica.example.test` stands for your domain and `203.0.113.10` for your server's address.

## What you need

- An **empty server** with Ubuntu 22.04 (or newer) or Debian 12 (or newer). Intel/AMD or Arm, at least 2 GB of memory (4 GB is better) and 20 GB of free disk. Most providers have a **web console** on the server's page where you can paste a command: you do not need to know SSH.
- A **domain** (for example `biserica.example.test`) and access to the page where its DNS records are set.
- From whoever delivered the app: the **access key** and the **archive address** (it ends in `/releases/assets/<number>`).
- About one hour.

## 1. Put the app's files on the server

Open the server's console and paste these lines. The first one asks for the access key; what you type does not appear on the screen.

```
read -rsp 'Access key: ' KEY && echo
sudo mkdir -p /opt/church-app
curl -fL -H "Authorization: Bearer $KEY" -H "Accept: application/octet-stream" <archive-address> | sudo tar -xz -C /opt/church-app
unset KEY
```

Replace `<archive-address>` (with the angle brackets) by the address you received.

**When it worked:** the command ends without an error, and `ls /opt/church-app/deploy/coolify-bootstrap.sh` prints the file name.
**When it did not:** `error: 404` or `401` means the key or the address is wrong or expired: check both with whoever gave them to you. `not in gzip format` means the address is not the archive's download address.

## 2. Prepare the server (one command)

```
sudo bash /opt/church-app/deploy/coolify-bootstrap.sh
```

It checks the server, installs Coolify and asks you, in Romanian, in this order:

1. your name, without Romanian letters (for example `Stefan Popescu`), your e-mail and a password, twice. This is your **Coolify account**. Coolify refuses passwords that appear in lists of stolen passwords: pick one you use nowhere else, with a capital letter, a small letter, a digit and a sign such as `!`. Keep it in your password manager.
2. the **access key** again (it lets the server download the app; it is not shown).

The installation takes a few minutes. Then the script opens the ports Coolify needs (22, 80, 443, 8000, 6001, 6002), prints the file you will paste into Coolify between two lines `-----`, and prints the next steps in Romanian. They are the same as the steps below.

**When it worked:** you see „Contul de administrator Coolify există.”, „Serverul are acces la imaginile aplicației (…).” and „Pașii următori, în ordine:”.
**When it did not:**
- „Memorie insuficientă: …” or „Spațiu liber insuficient: …”: the server is too small. Choose a bigger one.
- „Cheia de acces a fost refuzată. …”: the key is wrong. Check it and run the command again (Coolify stays installed).
- „ATENȚIE: Coolify nu are încă un cont de administrator, …”: Coolify refused the account (usually the password is in a list of stolen passwords). Open at once the address the message shows (`http://203.0.113.10:8000`), create the account there with another password, then run the command again.
- The page on port 8000 does not open: your provider may have its own firewall on the server's page. Open there the ports 22, 80, 443, 8000, 6001 and 6002.

You can print the file to paste again at any time (no `sudo` needed):

```
bash /opt/church-app/deploy/coolify-bootstrap.sh --print-compose
```

## 3. DNS first

Before you open your domain in a browser, at the company where you bought the domain add **two A records**, both with the server's address (the script printed it):

- `biserica.example.test` → `203.0.113.10`
- `coolify.biserica.example.test` → `203.0.113.10`

Wait a few minutes. Do not open the domain before the records exist: a computer that looked for it too early remembers "it does not exist" for up to an hour.

If you ever wrote this domain in a computer's `hosts` file (`/etc/hosts` on Mac and Linux), remove that line: it wins over DNS, and that computer keeps going to the old address.

## 4. Open Coolify

1. Open `http://203.0.113.10:8000` and sign in with the Coolify account from step 2.
2. In **Settings**, at **Instance's Domain**, write `https://coolify.biserica.example.test` and save. From now on open Coolify at that address.

## 5. Paste the file

1. In Coolify: **Projects**, a project (or a new one), **New Resource**, then, among the applications based on Docker, **Docker Compose** (older Coolify versions call it **Docker Compose Empty**).
2. Paste the whole file the script printed (everything between the two `-----` lines, without them). Save.

Coolify reads the file and makes every secret key the app needs by itself (you will see them under **Environment Variables**). Do not type or change any of them on a new install.

## 6. The two domains and "Keep prefixes"

The resource has three parts: `postgres`, `backend` and `frontend`.

Coolify has already given both parts an address of its own, ending in `sslip.io`. Replace them:

1. Open **Manage Domains**; on each line the **…** menu has **Edit**. The editor has separate fields: **Protocol**, **Domain**, **Port** and **Path**.
2. **Frontend:** Protocol `https`, Domain `biserica.example.test`, Port as filled in (`3001`), Path empty.
3. **Backend:** Protocol `https`, the same Domain, Port as filled in (`3000`), Path `/api/v1` (already filled in).
4. Open the Backend's settings and set **Path prefixes** to **Keep prefixes**.
5. Save.

The backend also acts as an OpenID Connect provider for the songs hub (inactive until an administrator connects a hub) and trusts the proxy's forwarded headers to build its addresses. The reverse proxy must overwrite `X-Forwarded-Host`, never pass on the client's value; Coolify's proxy (Traefik) does.

If you forget "Keep prefixes", the app still works, but the Backend log shows „Coolify a tăiat prefixul /api/v1. În Coolify, la Backend, alegeți „Path prefixes: Keep prefixes”.” Set it when you see that line.

## 7. Deploy

Press **Deploy** and wait until it ends (a few minutes the first time). All three parts must show as running.

**When it did not work:**
- The deploy log says the image cannot be downloaded (`unauthorized`, `denied`): the server's access to the images is missing. See [the access key was replaced](#12-the-access-key-was-replaced).
- The Backend stops and its log shows „Coolify nu a dat adresa site-ului: serviciul Frontend nu are domeniu. …”, „Adresa site-ului primită de la Coolify are port: …” or „Adresa site-ului primită de la Coolify nu este validă: …”: fix the domains as in step 6 (no port, no extra path on the Frontend), then press **Restart**.
- The site does not open or the browser warns about the certificate: the DNS records are missing or wrong (step 3). Fix them, wait, and try again later.

## 8. The setup code and the setup wizard

1. Open the **Logs** of the **Backend**. Find the line „Cod de configurare (valabil până la următoarea pornire): …”. The code is what follows the colon.
2. Open `https://biserica.example.test/setup` and **type the code** into the page.
3. Follow the steps: „Contul tău” (your administrator account), „Biserica”, „Aspect”, „Slujitori”, „Email”, „Copii de siguranță”, „Documente”. You can skip most of them and come back later from Settings. On Coolify there is no „Adresa” step: the address is the Frontend's domain.

**Lost the code?** Press **Restart** in Coolify and read the Backend log again: every start prints a new code (the old one stops working) until the administrator account exists.

## 9. The recovery kit

The last page of the wizard offers **Descarcă kitul de recuperare**. You can also download it at any time from **Setări** (Settings), after typing your password again. Settings also shows the app's version, in the card „Despre aplicație” („Versiunea instalată: …”).

The kit is a small text file with the app's secret keys. **Without it, your backups cannot be used on a new server.** Keep it in a password manager and printed on paper, never on the server, never by e-mail or chat. Download it again whenever the app reminds you („Descărcați kitul de recuperare și păstrați-l în afara serverului.”). Write your S3 details (step 10) in its last section, by hand.

## 10. Backups to S3

Coolify copies the database and the uploaded files every day to an S3 storage, a cheap online file storage outside your server. Any S3-compatible provider works; the example is **Backblaze B2**.

### 10a. A bucket at Backblaze B2

1. Make an account at Backblaze and open **B2 Cloud Storage**, then **Buckets**, then **Create a Bucket**. Give it a unique name (for example `biserica-copii`), keep it **Private**, and create it.
2. On the bucket's card note the **Endpoint** (it looks like `s3.eu-central-003.backblazeb2.com`). The part between `s3.` and `.backblazeb2.com` is the **region** (`eu-central-003`).
3. In the bucket's **Lifecycle Settings** choose "Keep only the last version of the file", so the copies Coolify deletes are really deleted.
4. Open **Application Keys**, then **Add a New Application Key**: access to this bucket only, "Read and Write". Copy the **keyID** and the **applicationKey** into your password manager now: the second one is shown only once.

### 10b. The storage in Coolify

In Coolify open **S3 Storages**, add a new one, and fill in: the endpoint with `https://` in front (`https://s3.eu-central-003.backblazeb2.com`), the bucket name, the region, the keyID as **Access Key** and the applicationKey as **Secret Key**. Save; Coolify checks the connection.

### 10c. Database backup

1. In the resource, open **Backups**, then **Add Backup**, then **Database backup**. Database `postgres`, Frequency `daily`, then **Add Schedule**.
2. In the window that opens: **Enable S3** (your storage is chosen in **S3 storages**). Under **Retention**, at **S3 backups**, set **Backups to keep**, for example 14 (`0` keeps every copy).
3. Press **Back Up Now** once (later you find the button again by clicking the backup's row under **Schedules**, which opens the same window). **When it worked:** under **Executions** the copy shows **Success** with its size, and in the bucket a new file appears in a folder named after the resource (it ends in `-postgres-<id>`). Each resource has its own folder, so one bucket can hold the copies of several installs.

### 10d. Storage backup of the uploaded files

The photos, logos and documents people upload live in the volume Coolify lists as `Backend: uploads`. In **Backups**, **Add Backup**, then **Storage backup**: Backup target `Backend: uploads` (not `Backend: backups`), Frequency `daily`, then **Create Schedule**. In the window that opens, **Enable S3** and press **Back Up Now** once, as for the database.

Coolify warns „File-level consistency”: keep **Keep containers running**. Files are only added, rarely changed, so the app does not need to stop for the copy.

### 10e. Restoring from Coolify

On the same server, when data was deleted or damaged by mistake:

1. In the resource's **Backups**, choose the database copy from before the problem and restore it. Everything saved after that copy is lost.
2. For the files, restore the chosen copy of `Backend: uploads` the same way.
3. Press **Restart** and check that you can sign in and that your records and files are there.

On a **new server** (the old one is lost), start from the kit:

1. Steps 1 to 6 on the new server (the same domain; change the DNS records to the new address).
2. **Before you press Deploy**, open **Environment Variables** and replace the values with the ones from the kit. In the kit, a line `# În Coolify: …` above a value names the Coolify variable it goes into; a value without such a line keeps its own name:

   | Name in the kit | Name in Coolify |
   | --- | --- |
   | `DB_PASSWORD` | `SERVICE_PASSWORD_64_DBPASSWORD` |
   | `JWT_SECRET` | `SERVICE_HEX_64_JWTSECRET` |
   | `JWT_REFRESH_SECRET` | `SERVICE_HEX_64_JWTREFRESH` |
   | `EMAIL_SETTINGS_ENCRYPTION_KEY` | `SERVICE_HEX_64_EMAILKEY` |
   | `PUBLIC_CERTIFICATE_VERIFICATION_SECRET` | `SERVICE_HEX_64_CERTSECRET` |
   | `VAPID_PUBLIC_KEY` | `VAPID_PUBLIC_KEY` |
   | `VAPID_PRIVATE_KEY` | `VAPID_PRIVATE_KEY` |
   | `APP_VERSION` | `APP_VERSION` |

   Copy each value exactly. If a value in the kit is between single quotes (`'like this'`), paste only what is **between** the quotes, without them. The values Coolify makes itself are letters and digits only and have no quotes. If the kit has a line `WEBAUTHN_RP_ID=` (it is there only when you set it when you moved an old install), add the variable `WEBAUTHN_RP_ID` with that value too.
3. Press **Deploy**. The database is still empty, so the Backend log shows a setup code: do not use it. Then put the database and the files from S3 back as described in [Putting a copy back by hand](../docs/guide/coolify-restore-by-hand.md) (a new Coolify does not list the old server's copies).
4. Add the S3 storage and the two scheduled backups again (10b to 10d), and download a new kit.

Try a restore once, on a spare server, before you need it: a backup you never tried is not a safety net.

## 11. Update and rollback

**Update:**

1. In **Backups**, under **Schedules**, click the `postgres` row: a window opens with **Back Up Now**. Press it and wait for **Success** under **Executions**. Do the same for the `Backend: uploads` row. Note the version Settings shows („Despre aplicație”).
2. In **Environment Variables**, type `APP_VERSION` in the search box and click the row. In the window that opens, change **Value** to the new version (for example `1.4.0`) and press **Update Variable**. The page then says it has changes that are not saved yet; that is expected, do not press **Reset**.
3. Open the menu next to **Restart** (top right) and press **Pull latest and restart**. It downloads the new version and starts it; the Backend brings the database up to the new version by itself. **Restart current version** would only restart the version already downloaded.
4. Sign in and check that Settings shows the new version.

Do not paste a newer file over the old one to update: Coolify keeps `APP_VERSION` from the first paste, so only the variable changes the version.

**New-version notice (optional):** the Backend checks a public file on GitHub twice a day and tells administrators and secretaries when a new version is available, and what changed after an update. In **Setări**, the card „Despre aplicație” has the button „Verifică dacă există o versiune nouă”, which checks right away (at most once a minute) instead of waiting. The address is the variable `UPDATE_FEED_URL`; it is already set inside the image, so you do not need to add it. The Coolify file does not pass this variable to the Backend, so on Coolify the check cannot be turned off with a variable (on a server installed with `install.sh`, an empty `UPDATE_FEED_URL=` line in `.env` turns it off). The server needs outbound HTTPS to `gist.githubusercontent.com`; if it cannot reach it, the notice simply does not appear and nothing else is affected.

**Rollback** (the new version does not work): put the old version back in `APP_VERSION` and press **Pull latest and restart**. If the app still does not work, the new version had already changed the database: restore the database copy you made in step 1 (10e). Everything saved since then is lost.

## 12. The access key was replaced

When whoever delivered the app gives you a new key (the old one stops working), the server must log in again, or updates fail with "unauthorized". In the server's console:

```
grep '^REGISTRY=' /opt/church-app/deploy/release.env
read -rsp 'Cheia nouă: ' KEY && echo
printf '%s' "$KEY" | sudo docker login <registry-host> -u church-client --password-stdin
unset KEY
```

`<registry-host>` is the part of `REGISTRY` before the first `/` (for example `ghcr.io`). **When it worked:** `Login Succeeded`. Running `sudo bash /opt/church-app/deploy/coolify-bootstrap.sh` again does the same: it sees that Coolify is installed, asks only the key and logs in.

## Checked on a real Coolify

Checked on a real Coolify 4 server (Intel/AMD) with version 0.2.0: steps 5 to 9, 10c and 10d. The names in this guide are the ones Coolify shows. The images of a version are published for Intel/AMD and Arm.

Not checked yet:

- steps 1 to 4 on an empty server (installing Coolify, the account, a password with the allowed symbols `! @ % + = , . _ -`, Coolify starting again after the bootstrap blanks `ROOT_USER_PASSWORD=`);
- adding a new S3 storage (10b) and both restores (10e);
- an update and a rollback with `APP_VERSION` (11);
- the app on an Arm server.
