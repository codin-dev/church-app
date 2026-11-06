# Changelog

Every published version has a section titled `## [X.Y.Z] - date` with at least one line.
`scripts/release/release.sh` refuses a version without one.

Published images are linux/amd64 only. Servers with another architecture (arm64) install and update with `--from-source`.

## [0.1.0] - 2026-11-06

The first version of the product for installing on your own server: one-command installation (`deploy/install.sh`), a startup wizard, the church's name and logo in Settings, updates with automatic rollback, scheduled backups (also to S3) with restore, changing the domain, installation on Coolify. Guides in `docs/guide/` and a reference for AI assistants in `docs/guide/ai/`.

### Note for existing installations

Documents (certificates, letters, the member record, the membership form, the secretariat report) take the church's name, address and logo from Settings. If the church name is empty, the app no longer issues certificates and letters and shows: "Completați numele bisericii în Setări înainte de a emite documente." (Romanian for "Fill in the church name in Settings before issuing documents."). Before updating, open Settings and fill in the church name; then update.
