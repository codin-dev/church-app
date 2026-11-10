# Changelog

Every published version has a section titled `## [X.Y.Z] - date` with at least one line.
`scripts/release/release.sh` refuses a version without one.

Published images are linux/amd64, and linux/arm64 where the separate Arm release has been run for that version. A server whose version has no arm64 image installs and updates with `--from-source`.

## [Unreleased]

- arm64 images: a second workflow, Release (ARM arm64), adds arm64 to an already published version, so `X.Y.Z` is one multi-arch image. The existing release workflow is now named Release (Intel/AMD amd64).
- Postgres 17. A test install on 15 is reinstalled or restored from a backup into a new install.

## [0.1.1] - 2026-11-06

Installing or updating to it works exactly as for 0.1.0.

- The fonts are served by the app itself instead of being downloaded from Google Fonts while the frontend is built, so a build no longer depends on Google (the look is the same).
- The images carry OCI labels: a description, the version and the source repository, shown on their GHCR pages.
- Releases are published from GitHub Actions with one button (Actions → Release), with the same checks as before.
- Every pull request runs the backend, frontend and deploy script tests; the deploy script tests now pass on Linux too.

## [0.1.0] - 2026-11-06

The first version of the product for installing on your own server: one-command installation (`deploy/install.sh`), a startup wizard, the church's name and logo in Settings, updates with automatic rollback, scheduled backups (also to S3) with restore, changing the domain, installation on Coolify. Guides in `docs/guide/` and a reference for AI assistants in `docs/guide/ai/`.

### Note for existing installations

Documents (certificates, letters, the member record, the membership form, the secretariat report) take the church's name, address and logo from Settings. If the church name is empty, the app no longer issues certificates and letters and shows: "Completați numele bisericii în Setări înainte de a emite documente." (Romanian for "Fill in the church name in Settings before issuing documents."). Before updating, open Settings and fill in the church name; then update.
