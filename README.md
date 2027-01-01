# The church app

A web app for a church in Romania, which you install on your own server. It is not a rented service: the members' data stays with you.

## What it does

- keeps records of members, families and membership requests;
- prepares certificates and other documents for members;
- helps schedule ministers and individual singers;
- sends announcements and notifications;
- has a report for the secretariat.

See the [product roadmap](ROADMAP.md) for planned features and their [backlog tasks](backlog/).

The church's name, address and logo are set at first start, in a wizard in the browser. The app does not assume any particular denomination.

## Who it is for

For a church that wants to keep its own data. The installation is done by a person who knows how to work with a Linux server through a terminal; the guides explain every step. You will need a server (or a Coolify service) and a domain name.

## Start here

The complete guide is in [docs/guide/README.md](docs/guide/README.md). There you will find:

- installing on a new server or on an existing one;
- backups and restore;
- updating and rolling back to the previous version;
- solutions for common problems.

Installing on Coolify, the main way, is described in [deploy/COOLIFY.md](deploy/COOLIFY.md); moving an install of the previous layout in [docs/guide/migrate-existing.md](docs/guide/migrate-existing.md).

If you work with an AI assistant, give it [docs/guide/ai/OPERATOR.md](docs/guide/ai/OPERATOR.md): it is the complete reference.

## Images and architecture

Versions are published as Docker images for linux/amd64 servers, and for arm64 where the ARM release has been run. An arm64 server whose version has no arm64 image is installed from source (the `--from-source` option of the installer). The app has a backend (Node.js, Express, TypeScript), a frontend (Next.js) and a PostgreSQL database; Caddy handles the address and the HTTPS certificate.

## Local development

To start the app on your own computer, with fictitious data, read [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md).

## For whoever publishes releases

The publishing steps are in [docs/RELEASING.md](docs/RELEASING.md). The changes of each version are in [CHANGELOG.md](CHANGELOG.md).

## License

The app is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE): anyone may use it for
noncommercial purposes, and nobody may sell it or make money from it. Churches and other religious
organizations may use it for their own activities, and may pay someone to install, update or maintain
their own installation. Selling the app, or offering it as a hosted service to several organizations,
is not allowed. The full terms, with this additional permission, are in [LICENSE](LICENSE).

## No warranty; security is the installer's responsibility

The app is offered as is, without any warranty, including about its security, and its author is not liable
for any damage that comes from using it (see "No Liability" in [LICENSE](LICENSE)).

How safe an installation is depends largely on how it is run. Each church that installs the app, and
whoever installs or maintains it for them, is responsible for its own server, in particular for:

- installing updates when a new version is published;
- the server itself: operating system updates, firewall, HTTPS, and protection against attacks such as
  DDoS where needed;
- strong passwords and who gets an account and which permissions;
- regular backups, kept somewhere other than the server, and checking that they can be restored;
- the members' personal data: the church is the data controller under the GDPR, not the app's author.

Contributions are welcome under the terms in [CONTRIBUTING.md](CONTRIBUTING.md).
