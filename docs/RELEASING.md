# Publishing a release

A guide for whoever publishes new versions of the app (not for whoever installs it; the [guide](guide/README.md) is addressed to them). The only way to publish is `scripts/release/release.sh`.

## Before publishing

1. Add to `CHANGELOG.md` a section `## [X.Y.Z] - date`, with at least one line of text under the heading (not just headings). Without it the script refuses the version.
2. Commit everything. The git tree must be clean, with no new uncommitted files.
3. Start a local test database: the backend tests run with `REQUIRE_PG=1`.
4. Log in to the registry with `docker login`. The script does not authenticate by itself.
5. Have the private list of forbidden terms on your computer, in `~/.config/chapp/forbidden-terms.txt`. Without it the script publishes nothing. The list never goes into the repository.

## The command

```bash
REGISTRY=ghcr.io/exemplu scripts/release/release.sh 1.2.3
```

`REGISTRY` is required, in the form `<host>/<organization>`, in lowercase (`ghcr.io/exemplu` is an example; use your own organization). The version must be semver `X.Y.Z`. The images are named `<REGISTRY>/church-app-backend:X.Y.Z` and `<REGISTRY>/church-app-frontend:X.Y.Z`.

The `--first-publish` option is only used the first time a package is published. In that case the registry answers "denied" or "unauthorized" when checking that the version does not exist yet, because the package does not exist; the option skips that answer. If the packages exist, do not use it: a "denied" then means wrong authentication.

## What the script does, in order

1. Checks the version, the registry name (this name goes through the scan too), the clean tree, that the tag `vX.Y.Z` exists neither locally nor on `origin`, and the section in `CHANGELOG.md`.
2. Scans the file tree for forbidden terms.
3. Checks in the registry that the version is not already published. A published version is never overwritten.
4. Runs the backend tests (`REQUIRE_PG=1`), then the frontend and script tests.
5. Builds both images for linux/amd64, from an archive of the current commit, and checks the architecture.
6. Scans the two images.
7. Builds the tag's commit and scans it.
8. Publishes the images (frontend first, then backend) and creates the tag `vX.Y.Z` locally.

Nothing is published before all the checks and scans pass. A scan that cannot start stops the publishing. No environment variable can skip a step.

## The tag

On the branch, `deploy/release.env` keeps placeholder values (`REGISTRY=<registry>`, `APP_VERSION=<version>`). Only the tag's commit has the real values. The branch is not moved.

The tag is only created locally. **Push it yourself**: `git push origin vX.Y.Z`.

## The GitHub Release

Clients do not clone the repository. They install from a release archive. After the tag is on GitHub, create the release:

```bash
scripts/release/github-release.sh 1.2.3
```

It needs the GitHub CLI (`gh`), logged in with access to the repository. The script:

1. checks that the tag exists locally and on `origin` (same commit) and that its `deploy/release.env` holds the real values;
2. takes the notes from the version's section in `CHANGELOG.md`;
3. refuses if the release already exists (a published release is never overwritten);
4. builds `church-app-deploy-X.Y.Z.tar.gz` from the tag's `deploy/` folder, without `deploy/tests`, and scans it for forbidden terms;
5. creates the release with that archive attached;
6. prints the archive's API address (`https://api.github.com/repos/<owner>/<repo>/releases/assets/<id>`).

Send that address to the clients. The install and update guides download it with `curl` and the client's access key.

## If publishing stops halfway

If the frontend image was published but the backend one was not, the script's message says what to do: delete the version from the frontend package (on the package page, under "Versions"), check that the backend does not have it either, then run again; or publish the next patch version. If the images were published but the tag was not created, the script gives you the right `git tag` command.

## Rules for whoever prepares a release

- **`deploy/Caddyfile`.** Caddy starts with `--resume`, so it keeps the configuration saved at first start. A change in `Caddyfile` (routes, headers, the log filter) does not reach servers that are already installed, and `update` does not apply it. The rule: no change in `Caddyfile` without a step that applies it on update. Until this is solved, the problem stays open.
- **The client's files.** An update from the registry uses the Compose files from the downloaded folder, not those of the new version. Tell clients to download the new version's release archive first, then run `update`. If the requested version differs from the one in `deploy/release.env`, `update` shows a warning and continues.
- **Architecture.** The images are linux/amd64 only. arm64 servers use the install from source.
- **Long migrations.** After an update, the app has 180 seconds to be healthy, otherwise it rolls back automatically. A long migration can exceed the time; the client can raise `UPDATE_HEALTH_SECONDS`.
- **Empty church name.** See the note in `CHANGELOG.md`: an old installation with an empty church name no longer issues documents.

## Access keys for clients

The repository and the images are private. One key per client serves both: it downloads the release archive and pulls the images.

- On GitHub (GHCR), the registry user must be a real GitHub account. Create one account per client, with a neutral name (for example `client-exemplu`, not the church's name). Add it to the repository as a collaborator with **Read** access, and give it read access to the two packages (on each package page, "Package settings" → "Manage access").
- The key is a classic personal access token of that account, with the scopes `repo` (it only reaches repositories where the account is a collaborator) and `read:packages`. Set an expiry date and renew it before it expires.
- With a single shared client account, all clients use the same key, and one client's access cannot be revoked alone. Prefer one account per client.
- the key is given to the client on a channel separate from the guide and is written only once, at installation, by the client, in their own terminal;
- one client's key is revoked (or the account removed as a collaborator) without affecting the other clients;
- the record of keys (who has which key, when it was given) is kept in a private place, outside the repository. No key and no real client name goes into the repository.

The installation uses the user `church-client` if another one is not given through `REGISTRY_USER`. With one account per client, tell each client to install with `REGISTRY_USER=<their account>`.
