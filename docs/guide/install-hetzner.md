# Install on a Hetzner server

A guide for the developer who installs the church's app on a new Hetzner server, from scratch. If you already have a Linux server, go to [Install on any other server](install-any-server.md). The examples use `app.exemplu.ro`, the address `203.0.113.10` and "Biserica Exemplu" (the example church): replace them with your own.

## What you need beforehand

- A Hetzner account. If you already have an account with no servers, you can use it. You also need a payment method they accept.
- A domain you control (for example `exemplu.ro`), so you can add a DNS record.
- From the app provider: the **release archive address** (one per version, `vX.Y.Z`), a **user** and an **access key**. The same key downloads the release archive and the app's images. You type the access key only in the terminal, when asked; do not put it in messages and do not keep it in files.
- A computer with `ssh` and an SSH key (if you do not have one: `ssh-keygen -t ed25519`).

## 1. The project and the server

1. In the Hetzner Cloud Console create a new project (or open an existing one).
2. Add the public SSH key under **Security → SSH Keys** (the contents of the file `~/.ssh/id_ed25519.pub`; the file with the `.pub` extension, never the private one).
3. Create a server: image **Ubuntu 24.04**, the smallest type with **2 vCPU and 4 GB RAM** (Hetzner renames its types, so search by resources), on the **x86 architecture (Intel/AMD), not Arm64**, in the location closest to the church, with a public IPv4 address and the SSH key from above.
4. Do not install anything else on the server: the app needs ports 80 and 443 to be free. Only one app is installed per server (a single installation).

The published images are x86 only. On an Arm64 server, downloading them fails with the message "Nu pot descărca imaginea backend. Verificați conexiunea și cheia." ("I cannot download the backend image. Check the connection and the key."), which does not state the real cause. On Arm64 the app can only be installed from source, with `--from-source` (see [Install on any other server](install-any-server.md)).

The installation refuses to start on a server with less than 2 GB of memory or less than 10 GB of free space. The type above exceeds both.

**What you see when it worked:** the server appears in the list, running, with an IPv4 address (`203.0.113.10` in the examples).
**If not:** if the IPv4 address is missing, add one as a "Primary IP" from the Cloud Console (the server must be stopped for that) or create the server again with IPv4 ticked.

## 2. The Hetzner firewall

The firewall is in the Cloud Console under **Firewalls**. Create one and attach it to the server, with these inbound rules:

| Port | Protocol | From |
| --- | --- | --- |
| 22 | TCP | only your own IP address (not "anyone") |
| 80 | TCP | anyone (`0.0.0.0/0` and `::/0`) |
| 443 | TCP | anyone (`0.0.0.0/0` and `::/0`) |

Ports 80 and 443 must be open **from the start**: without them the HTTPS certificate cannot be obtained later, and members cannot open the app. Port 22 open to everyone invites mass login attempts. If your IP address changes (a home connection), update the firewall rule.

**What you see when it worked:** the firewall appears as applied to the server.
**If not:** if you can no longer connect over SSH, your IP address has changed; update the rule for port 22.

## 3. First login and package updates

From your computer:

```
ssh root@203.0.113.10
```

On the first connection SSH asks whether you trust the server; answer `yes` if the address is that of your server. Then, on the server:

```
DEBIAN_FRONTEND=noninteractive apt update && DEBIAN_FRONTEND=noninteractive apt upgrade -y
```

If a text window still appears (for example about services to restart), press Enter for the default. If the file `/var/run/reboot-required` exists after the update, reboot the server with `reboot` and reconnect after a minute. The app is not installed yet, so there is nothing to lose.

**If it does not work:** "Permission denied (publickey)" means the server was created without the SSH key, or that you are using a different key from the one you added; check with `ssh -i ~/.ssh/id_ed25519 root@203.0.113.10`.

## 4. DNS (do it now, propagation takes time)

At the domain provider add an **A** record: the name `app` (that is, `app.exemplu.ro`) pointing to `203.0.113.10`. If the domain also has an IPv6 record (`AAAA`) that does not lead to this server, delete it: the certificate is requested on the address the network picks.

Check (from your computer, or from the server after `apt install -y dnsutils`):

```
dig +short app.exemplu.ro
```

**What you see when it worked:** exactly `203.0.113.10`, a single line.
**If not:** nothing appears or a different address appears: the change has not propagated yet (from a few minutes to a few hours) or the record is wrong. You can continue with the next steps while you wait, but the domain (step 8) does not work until you see the correct address.

## 5. Downloading the release

Each version is published as a GitHub **Release** with a small archive, `church-app-deploy-X.Y.Z.tar.gz`: the `deploy/` folder of that version, whose `deploy/release.env` names the exact images to install. The server needs no git and no copy of the source code. The provider gives you the archive address; below it is written between angle brackets, replace it. The key is typed when asked and is not written in the command:

```
read -rsp 'Access key: ' KEY && echo
sudo mkdir -p /opt/church-app
curl -fL -H "Authorization: Bearer $KEY" -H "Accept: application/octet-stream" <archive-address> | sudo tar -xz -C /opt/church-app
unset KEY
cd /opt/church-app
```

Use the path `/opt/church-app` (a path without spaces: backup scheduling refuses otherwise).

**What you see when it worked:** `curl` finishes without error, and `ls deploy/install.sh deploy/release.env` shows both files. The file `deploy/release.env` holds the registry and the downloaded version.
**If not:**
- `curl: (22) The requested URL returned error: 404` or `401`: the key is wrong, has expired, or cannot read the repository, or the address is wrong. Check both with the provider.
- `gzip: stdin: not in gzip format`: the address is not the archive's download address (it must end in `/releases/assets/<number>`). Ask the provider for the exact address.
- `deploy/release.env` contains values between angle brackets: this is not a release archive. The installation would stop with the message "Lipsește versiunea de instalat" ("The version to install is missing"). Ask the provider for the correct archive.

## 6. The installation

From the `/opt/church-app` folder (inside it, the script is called with the `deploy/` path, exactly as its own messages show it):

```
sudo ./deploy/install.sh
```

What it does, in order: it checks the system (Ubuntu 22.04+ or Debian 12+, memory, space, ports 80 and 443 free), installs `curl` and `openssl` if they are missing, installs Docker with the official script if it does not exist, finds the server's public address, downloads the images, generates all the secret keys into a `.env` file (mode 600), starts the services and waits for the app to be healthy (up to 180 seconds).

**The image access key.** At the start the script asks `Cheia de acces la imagini:` ("Image access key:"). Paste the key you were given (it is not shown on screen) and press Enter. The default user is `church-client`; if the provider gave you a different one, start like this:

```
sudo REGISTRY_USER=<user> ./deploy/install.sh
```

If the script cannot find the server's public address by itself, give it explicitly:

```
sudo ./deploy/install.sh --ip 203.0.113.10
```

**What you see when it worked:** at the end the script prints two lines, similar to:

```
Instalarea s-a încheiat.
Deschideți: http://203.0.113.10/setup?code=COD
```

(The first line means "The installation has finished."; the second means "Open:" followed by the address.)

The setup code is shown once by the script. A restart of the app before the administrator exists replaces it with a new one (the old one stops working). If you lost it, see step 7.

**If it did not work**, the script's messages say what to do. The most common ones:

- "Cheia de acces a fost refuzată. Nu s-a pornit nimic." ("The access key was refused. Nothing was started."): the key or the user is wrong; check with the provider and run again.
- "Portul 80 este ocupat de alt program." ("Port 80 is in use by another program."): stop the program (for example `apache2` or `nginx`) and run again.
- "Aplicația nu a devenit sănătoasă în timp util." ("The app did not become healthy in time."): read the log with `docker compose -p church-app logs backend` (from `/opt/church-app/deploy`) and see [When something goes wrong](troubleshooting.md).

The script can safely be run again: an existing `.env` keeps all its keys and services that are already running are not touched.

## 7. The setup code and the wizard

Open the address shown (`http://203.0.113.10/setup?code=COD`). The wizard has the steps "Contul tău" (Your account), "Biserica" (The church), "Aspect" (Appearance), "Slujitori" (Ministers), "Adresa" (The address), "Email" (Email), "Copii de siguranță" (Backups) and "Documente" (Documents).

**Beware of HTTP.** The domain is only set at the "Adresa" step, while the administrator account is created at the first step. Until then the app answers only on `http://`, so **the setup code and the administrator account password cross the network once, unencrypted**. Do the DNS (step 4) beforehand, so the domain can be entered in the wizard as soon as you reach the "Adresa" step, but do not rely on that to protect the first password. Choose a **temporary password** for the first account, used nowhere else, and change it after HTTPS works: logged in on the new address, `https://app.exemplu.ro/dashboard/profile` (the account's profile page, the "Schimbă Parola" (Change Password) button).

- The code is issued for the first account. If you lost it before creating the administrator account, issue a new one, from `/opt/church-app`: `sudo ./deploy/install.sh --new-code`. If you run `install.sh` again without this option, the script says "Codul a fost deja afișat." ("The code has already been shown.") and shows you only the `/setup` address. If you run `--new-code` after the administrator account exists, the script says "Instalarea este pornită, contul de administrator există deja" ("The installation is running, the administrator account already exists") and gives you the `/setup` address without a code: continue from where you left off.
- At the "Adresa" step you can enter the domain or skip it and enter it later (step 8).

**What you see when it worked:** at the end of the wizard the app is configured; running `sudo ./deploy/install.sh` again, the script says "Aplicația este deja instalată și configurată." ("The app is already installed and configured.") and shows the address.
**If not:** if the wizard stops at a step, the message on the page says what is missing. If the page does not open, see [When something goes wrong](troubleshooting.md).

### Password lost during setup

Resetting the password by email does not work yet (no email is configured), so the password cannot be recovered that way. From `/opt/church-app/deploy`, create a **new** administrator account, with an email address that does not exist yet (the command does not change the password of an account that already exists):

```
read -rsp 'Parola nouă: ' ADMIN_PASSWORD && echo && export ADMIN_PASSWORD
sudo --preserve-env=ADMIN_PASSWORD docker compose -p church-app exec -e ADMIN_EMAIL=admin2@exemplu.ro -e ADMIN_PASSWORD backend node dist/scripts/create-admin.js
unset ADMIN_PASSWORD
```

The first line asks you for the password (the prompt `Parola nouă:` means "New password:") without showing it and without writing it to the command history or into a command's arguments. The command prints "Admin user created with ID: …" and "Admin role assigned". If it prints "Admin user already exists", the email address already had an account: its password **stayed the old one**, but the account was given the administrator role. Use an email address that has no account yet. The command also prints the first and last letter of the password in the terminal (for example `a****z`); do not run it while someone is looking at the screen. Log in with the new account. If the old one was linked to a member (for example the pastor added in the wizard), the link stays with the old account: deactivate the old account from Users only after an administrator has re-linked the member to the new account.

This recovery path was written from the scripts' code and has not been run on a server: not proven yet.

## 8. The domain and HTTPS

If you used the "Adresa" step in the wizard, the domain is already set. If not, set it from `/opt/church-app/deploy`, after the wizard has finished:

```
sudo ./manage.sh domain set app.exemplu.ro
```

The command first checks that the app is running and that the wizard is finished; then it warns you that the access keys (passkeys) created on the old address will stop working, and waits for you to type `da` (Romanian for "yes"; or add `--yes`). After that it checks the name and that DNS leads to this server, switches the web server, restarts the app and waits for it to be healthy. Check:

```
sudo ./manage.sh domain show
```

**What you see when it worked:** "Domeniu salvat: app.exemplu.ro" ("Domain saved") and "Serverul web răspunde pe acest domeniu." ("The web server answers on this domain."); then `https://app.exemplu.ro` opens with a padlock.
Obtaining the real public certificate (Let's Encrypt) from a server on the internet: **not proven yet**; so far it has only been tried locally.

**If it did not work:** "Domeniul nu duce încă la acest server" ("The domain does not lead to this server yet"): DNS has not propagated; wait and repeat. "Asistentul de configurare nu este terminat încă" ("The setup wizard is not finished yet"): finish the wizard first (or set the domain at the "Adresa" step). If `domain show` says "Atenție: aplicația folosește încă altă adresă" ("Warning: the app still uses a different address"), run `sudo ./manage.sh domain restart`. More about the domain and passkeys: [Install on any other server](install-any-server.md#the-domain-and-passkeys).

## 9. The backup

From `/opt/church-app/deploy`, schedule the daily backup (by default at 03:00, or give the time, for example `04:30`):

```
sudo ./manage.sh backup schedule
```

Try one right away, so you know it works, and see the list:

```
sudo ./manage.sh backup run
sudo ./manage.sh backup list
```

**What you see when it worked:** `backup schedule` prints "Copia de siguranță este programată zilnic la 03:00. Jurnal: /var/log/church-app-backup.log" ("The backup is scheduled daily at 03:00. Log: …") and, with no off-server copy, "Atenție: copiile rămân doar pe acest server. Pentru o copie în afara serverului completați BACKUP_S3_* în .env." ("Warning: the copies stay only on this server. For an off-server copy fill in BACKUP_S3_* in .env."). `backup list` shows, under "Pe acest server:" ("On this server:"), the archive made by `backup run`.
**If not:** "Programarea are nevoie de cron, care nu este instalat pe acest server." ("Scheduling needs cron, which is not installed on this server."): run `sudo apt install -y cron` and repeat. "Ora trebuie scrisă HH:MM, de exemplu 03:00." ("The time must be written HH:MM, for example 03:00."): the time was written wrong. Other errors: [When something goes wrong](troubleshooting.md).

Without other settings, the copies stay **on the same server** and are lost along with it. Details, the off-server copy and restoring: [Backups and restore](backup-restore.md). A backup that has never been tried is not a safety net.

## 10. The Pastor role (for the church administrator)

The **Pastor** role is not obtained by claiming the account online: an administrator grants it, from the **Users** page. If the pastor claims their account and does not have the role, the administrator opens it there and adds it.

## What has not been proven yet

- Obtaining the real public certificate on a server on the internet: not proven yet.
- Rebooting the server (the services are configured to start by themselves, but it has not been tried on a real server): not proven yet.
- Recovery with `create-admin`: not proven yet.
- The steps in the Hetzner interface (the names of menus and screens) may differ over time from the description here.
