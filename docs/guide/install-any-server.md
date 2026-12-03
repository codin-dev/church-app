# Install on any other server

For the developer who already has a Linux server (at Hetzner or elsewhere, a virtual machine, a server at the church). The steps are the same as in [Install on a Hetzner server](install-hetzner.md); here are the server requirements and the differences. The examples use `app.exemplu.ro`, `203.0.113.10` and "Biserica Exemplu" (the example church).

## What the server needs

`install.sh` checks these things at the start and stops, without changing anything, if one does not match:

| Requirement | Value |
| --- | --- |
| System | Ubuntu 22.04 or newer, or Debian 12 or newer. Recommended: Ubuntu 24.04 |
| Memory | at least 2 GB (recommended 2 vCPU and 4 GB RAM) |
| Free space | at least 10 GB, for the first installation |
| Ports | 80 and 443 free on the server (no other web server or proxy) |
| Installations | one installation of the app per server (the supported setup; the update and image-cleanup guides assume it) |
| Privileges | `sudo` (the installation needs an administrator) |
| Architecture | x86 (Intel/AMD, amd64) for the published images; on Arm64 downloading them fails with the misleading message "Nu pot descărca imaginea backend. Verificați conexiunea și cheia." ("I cannot download the backend image. Check the connection and the key."), and `--from-source` is used |
| Cron | the `cron` package, for scheduled backups (`sudo apt install -y cron` if it is missing; on a minimal Debian it is often missing) |
| Internet | outbound access to the image registry, to the code repository, to Docker Hub (the `postgres` and `caddy` images), to `get.docker.com` (if Docker is missing), to `api.ipify.org` (the public address) and, optionally, to `gist.githubusercontent.com` (the new-version notice; with `UPDATE_FEED_URL` set to an empty value in `.env` the check is off); with `--from-source` also to the package repositories used by the build |

The script installs `curl`, `openssl` and, if it is missing, Docker (with the official script from `get.docker.com`) by itself. If Docker already exists, it must have the `docker compose` plugin and answer to `docker info`; otherwise the script says what is missing. The `flock` command (the `util-linux` package) comes with Ubuntu and Debian.

Ports 80 and 443 must be reachable from the internet: port 80 and port 443 are the ones through which the HTTPS certificate is obtained and used. Ports published by Docker are not filtered by `ufw`: the provider's firewall is what counts. Open them there before you set the domain. For port 22 (SSH), restrict access to your own address.

## The steps

1. Connect to the server and update the packages: `sudo apt update && sudo apt upgrade -y`.
2. Download the release archive (the `deploy/` folder of one version) from the address the provider gives you, with your access key. The address is between angle brackets, replace it; the key is typed when asked:

```
read -rsp 'Access key: ' KEY && echo
sudo mkdir -p /opt/church-app
curl -fL -H "Authorization: Bearer $KEY" -H "Accept: application/octet-stream" <archive-address> | sudo tar -xz -C /opt/church-app
unset KEY
cd /opt/church-app
```

   For an installation from source (`--from-source`, for example on Arm64) you need the full source code of the version instead: `sudo git clone --branch <version-tag> --depth 1 <repository-address> /opt/church-app`.

3. Install (the image access key is asked for in the terminal, it is not written in the command):

```
sudo ./deploy/install.sh
```

4. Open the address from the final message, go through the wizard, then the domain and the backup, exactly as in [steps 7-9 of the Hetzner guide](install-hetzner.md#7-the-setup-code-and-the-wizard).

The `manage.sh` commands below are run from the `deploy/` folder (`cd /opt/church-app/deploy`).

The script's options:

| Option | What it does |
| --- | --- |
| `--ip <IPv4 address>` | the server's public address, if the script cannot find it by itself |
| `--new-code` | issues a new setup code, if the wizard is not finished and the first code was lost |
| `--from-source` | builds the images from the source code, with no access key (see below) |

The environment variables `REGISTRY_USER` (default `church-client`) and `REGISTRY_KEY` (the key, as an alternative to the prompt in the terminal; in a terminal with no keyboard, for example an automation, it is the only way) are given in front of the command: `sudo REGISTRY_USER=<user> ./deploy/install.sh`. Do not put the key in the command history: prefer the prompt in the terminal.

## Differences from Hetzner

- **The firewall** is your provider's, not the one in the Hetzner Cloud Console. The rules are the same: 80 and 443 open, 22 only for your own address.
- **A user other than `root`**: use a user with `sudo` rights and put `sudo` in front of every `docker` command and of editing `.env` (the file belongs to the administrator, mode 600).
- **A server behind NAT** (a server at the church): the address shown by the install script is the router's public address, and ports 80 and 443 must be forwarded to the server. Without that the certificate cannot be obtained. From inside the church's network, the router's public address may not open (it depends on the router). Not proven yet on such a network.

## Installing from source, without a registry key

If you do not have an image access key, `--from-source` builds the images from the downloaded code:

```
sudo ./deploy/install.sh --from-source
```

The build takes a few minutes and needs internet; building the interface on a 2 GB server can run out of memory (not proven yet). This is also the path for an Arm64 server. In this mode `deploy/release.env` is no longer needed. The installation remembers the mode (`COMPOSE_FILE=compose.yml:compose.source.yml` in `.env`), so a later run without the option stays in the same mode. The version is named `source-<short hash>`.

## Coolify

If the server already has [Coolify](https://coolify.io) and you want to install from it, do not use `install.sh`: read [deploy/COOLIFY.md](../../deploy/COOLIFY.md). There the domain, HTTPS and backups are handled differently, and `manage.sh` is not used at all: the domain is the one you give the Frontend in Coolify, and Coolify sends the backups to S3. On an empty server the Coolify path is the simpler one: one pasted command installs Coolify too.

## The domain and passkeys

- **Passkeys are tied to the address.** Passkeys created under the old address (for example `http://203.0.113.10` or another domain) stop working after you change the address. Users can still log in with their password and re-create their passkeys. `manage.sh domain set` and `manage.sh domain clear` warn you and ask you to type `da` (Romanian for "yes"). Choose the final domain before users create passkeys.
- **`FRONTEND_URL` in `.env`.** A new installation does not need it: the address comes from the saved domain (or from `PUBLIC_URL`). If you set it anyway, `FRONTEND_URL` changes only the addresses in links; passkeys stay tied to the saved domain until you also set `WEBAUTHN_RP_ID` (the domain name, without `https://`) and `WEBAUTHN_ORIGIN` (the whole address, with `https://`) to the same values. With a `FRONTEND_URL` different from the saved domain and without these two, passkeys do not match the links. After editing `.env`, restart the app: `sudo docker compose -p church-app up -d` in the `deploy/` folder.
- **Removing the domain** (`sudo ./manage.sh domain clear`) returns the app to the IP address, with no HTTPS.
- **The domain commands**: `sudo ./manage.sh domain show` shows the state; `sudo ./manage.sh domain restart` restarts the app so it uses the saved address, if that differs.

If `domain set` stops with exit code 3, the change did not finish, and reverting the web server to its previous state did not succeed: the server may answer on the new domain or without HTTPS. The message says to run `manage.sh domain set <name>` or `manage.sh domain clear` again, then `manage.sh domain show`.

## After the installation

- Backups: [Backups and restore](backup-restore.md).
- New versions: [Update and rollback](update-rollback.md). Update the files first (download the new version's tag), then run `update`.
- Problems: [When something goes wrong](troubleshooting.md).

Not proven yet: rebooting the server, the real public certificate on a server on the internet, installation on a network with NAT.
