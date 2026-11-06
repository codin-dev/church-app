# Changelog

Every published version has a section titled `## [X.Y.Z] - date` with at least one line.
`scripts/release/release.sh` refuses a version without one.

Published images are linux/amd64 only. Servers with another architecture (arm64) install and update with `--from-source`.

## [0.1.0] - 2026-11-06

Prima versiune a produsului pentru instalare pe serverul propriu: instalare cu o singură comandă (`deploy/install.sh`), asistent de pornire, numele și sigla bisericii din Setări, actualizare cu revenire automată, copii de siguranță programate (și în S3) cu restaurare, schimbarea domeniului, instalare pe Coolify. Ghiduri în `docs/guide/` și referință pentru asistenți AI în `docs/guide/ai/`.

### Notă pentru instalările existente

Documentele (adeverințe, scrisori, fișa membrului, formularul de înscriere, raportul de secretariat) iau numele bisericii, adresa și sigla din Setări. Dacă numele bisericii este gol, aplicația nu mai emite adeverințe și scrisori și afișează: „Completați numele bisericii în Setări înainte de a emite documente.” Înainte de actualizare, deschideți Setări și completați numele bisericii; apoi actualizați.
