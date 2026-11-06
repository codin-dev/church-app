# The church's guide to installation and maintenance

Here you will find everything you need to put the church's app on your own server and keep it running. The guides are written for the person doing the installation, who knows how to work with a Linux server through a terminal; every step is explained briefly.

## Reading order

1. [Install on a Hetzner server](install-hetzner.md): for anyone who does not have a server yet. It starts from zero, with a new server.
2. [Install on any other server](install-any-server.md): for anyone who already has a Linux server (Ubuntu or Debian). Docker does not need to be installed beforehand: the install script installs it if it is missing.
3. [Coolify](../../deploy/COOLIFY.md): for anyone who already uses Coolify and wants to install from it.
4. [Backups and restore](backup-restore.md): read it right after the installation. A backup you have never tried is not a safety net.
5. [Update and rollback](update-rollback.md): for when a new version comes out or something stops working after an update.
6. [When something goes wrong](troubleshooting.md): common problems and what to do in each case.

## For an AI assistant

If you ask an AI assistant for help (for example for a guided installation or a problem that is hard to pin down), give it the file [ai/OPERATOR.md](ai/OPERATOR.md). It is the complete reference, in English, with all the commands, variables and script messages, and the assistant can follow it step by step.

## Examples in the guides

The names in the examples are invented: the domain `exemplu.ro`, the address `203.0.113.10` and "Biserica Exemplu" (the example church). Replace them with your own.
