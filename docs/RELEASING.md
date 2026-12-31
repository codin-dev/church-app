# Publishing a release

A guide for whoever publishes new versions of the app (not for whoever installs it; the [guide](guide/README.md) is addressed to them). Publishing always goes through `scripts/release/release.sh` and `scripts/release/github-release.sh`: either from GitHub Actions (one button, the usual way) or from your own computer (the fallback, when Actions minutes run out or GitHub Actions is down).

## Preparing the version in the feature PR

To include the version in the feature PR, add the new note under Unreleased and run
`node scripts/release/changelog.mjs stamp X.Y.Z YYYY-MM-DD` on that branch. The check requires a new
note in the new section. After the squash merge run **Release 1: prepare (dev)** on dev as usual.
When that version is first and Unreleased is empty, the workflow opens the PR to main directly.
Verify the release PR and continue at step 3 below.

## The usual way: one button in GitHub Actions

Along the way, every PR to `dev` that changes the app adds its line under `## [Unreleased]` in `CHANGELOG.md`, written for whoever installs the app. The **Changelog check (PRs, automatic)** workflow fails the PR without one; a PR with nothing to tell them (tests, CI, internal docs) gets the `no-changelog` label. Dependabot PRs are not checked. The check lives in `.github/workflows/changelog-check.yml` and runs `scripts/release/changelog.mjs check`.

1. In GitHub: **Actions → Release 1: prepare (dev) → Run workflow**, branch `dev`, type the version (`X.Y.Z`). It turns `## [Unreleased]` into `## [X.Y.Z] - today` (under a new, empty Unreleased) on a new branch `release/X.Y.Z` and opens the PR `docs: changelog for X.Y.Z` from it into `dev` (`dev` accepts changes only through PRs). It refuses an empty Unreleased section or a version that already has a section. Opening PRs needs **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**; without it the step only warns and prints the address to open the PR by hand.
2. Merge that PR with **squash**. Its checks do not start (it is opened with the workflow's token), so GitHub waits for them forever: tick **Merge without waiting for requirements to be met (bypass rules)**. It only changes `CHANGELOG.md`, and the release runs every test again.
3. The merge starts **Release 1b: open the PR to main (automatic)**, which opens the PR `Release X.Y.Z` from `dev` to `main` and deletes the `release/X.Y.Z` branch. Merge that PR with a **merge commit**, again with the bypass (its checks do not start either).
4. In GitHub: **Actions → Release 2: Intel/AMD (amd64) → Run workflow**, branch `main`, type the version (`X.Y.Z`), **Run workflow**.
5. Wait until it has finished (a second queued release run replaces a pending one), then run **Actions → Release 3: ARM (arm64) → Run workflow**, branch `main`, with the same version. It adds arm64 to the published images, so `<image>:X.Y.Z` becomes one multi-arch image (the Compose files do not change). It refuses if the Intel/AMD release of that version does not exist, and it can be run again safely: an image that already has arm64 is left alone.

The Intel/AMD workflow (`.github/workflows/release-amd64.yml`) logs in to GHCR with the workflow's own token, runs `release.sh`, pushes the tag and runs `github-release.sh`. The client archive's address is at the end of the "Create the GitHub Release" step's log, and on the release page. The ARM workflow (`.github/workflows/release-arm64.yml`) runs `scripts/release/release-arm64.sh` on a native Arm runner (`ubuntu-24.04-arm`): it builds the arm64 images from the tag, pushes `X.Y.Z-arm64` and merges it with `X.Y.Z`. From a laptop: `REGISTRY=<registry>/<owner> scripts/release/release-arm64.sh X.Y.Z` (on an Arm machine, or slowly under emulation).

Retention: after the GitHub Release, the workflow runs `scripts/release/prune-images.sh`, which keeps the newest 10 versions tagged `X.Y.Z` of each image in GHCR and deletes the older ones. Untagged versions are left alone (they can be parts of a tagged image). Git tags and GitHub Releases stay; a deleted image can be rebuilt from its tag with `release.sh`. A failure there is only a warning: the release is already out. By hand: `scripts/release/prune-images.sh <owner> [keep]`, with a gh token that may delete packages (`delete:packages`).

One-time setup, before the first run from Actions: on each of the two package pages (`church-app-backend`, `church-app-frontend`) open **Package settings → Manage Actions access**, add the `church-app` repository and give it the **Admin** role. Without access the push to GHCR is refused (`denied`); with only **Write** the push works but removing old versions fails (the release itself is still published).

A release takes about 15-20 Actions minutes. The repository is public, so GitHub's standard runners cost nothing; the workflows still avoid running the same checks twice (see the comments at the top of each file in `.github/workflows/`).

## The fallback: from your own computer

The same scripts, run locally. It is slower on an Apple Silicon Mac (the amd64 images are built under emulation). The steps below describe it.

## Before publishing

1. `CHANGELOG.md` must have a section `## [X.Y.Z] - date`, with at least one line of text under the heading (not just headings). Without it the script refuses the version. `node scripts/release/changelog.mjs stamp X.Y.Z YYYY-MM-DD` makes it from the Unreleased section.
2. Commit everything. The git tree must be clean, with no new uncommitted files.
3. Start a local test database: the backend tests run with `REQUIRE_PG=1`.
4. Log in to the registry with `docker login`. The script does not authenticate by itself.

## The command

```bash
REGISTRY=ghcr.io/exemplu scripts/release/release.sh 1.2.3
```

`REGISTRY` is required, in the form `<host>/<organization>`, in lowercase (`ghcr.io/exemplu` is an example; use your own organization). The version must be semver `X.Y.Z`. The images are named `<REGISTRY>/church-app-backend:X.Y.Z` and `<REGISTRY>/church-app-frontend:X.Y.Z`.

The `--first-publish` option is only used the first time a package is published. In that case the registry answers "denied" or "unauthorized" when checking that the version does not exist yet, because the package does not exist; the option skips that answer. If the packages exist, do not use it: a "denied" then means wrong authentication.

## What the script does, in order

1. Checks the version, the registry name, the clean tree, that the tag `vX.Y.Z` exists neither locally nor on `origin`, and the section in `CHANGELOG.md`.
2. Checks in the registry that the version is not already published. A published version is never overwritten.
3. Runs the backend tests (`REQUIRE_PG=1`), then the frontend and script tests.
4. Builds both images for linux/amd64, from an archive of the current commit, and checks the architecture.
5. Builds the tag's commit.
6. Publishes the images (frontend first, then backend) and creates the tag `vX.Y.Z` locally.

Nothing is published before all the checks pass. No environment variable can skip a step.

The release does not scan for forbidden terms. That scan runs once per change, on the pull request into `dev`
(`.github/workflows/terms-scan.yml`), and a release only ships code that came in through those pull requests.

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
4. builds `church-app-deploy-X.Y.Z.tar.gz` from the tag's `deploy/` folder, without `deploy/tests`;
5. creates the release with that archive attached;
6. prints the archive's API address (`https://api.github.com/repos/<owner>/<repo>/releases/assets/<id>`).

Send that address to the clients. The install and update guides download it with `curl` and the client's access key.

## If publishing stops halfway

If the frontend image was published but the backend one was not, the script's message says what to do: delete the version from the frontend package (on the package page, under "Versions"), check that the backend does not have it either, then run again; or publish the next patch version. If the images were published but the tag was not created, the script gives you the right `git tag` command.

## Update feed

The app tells administrators and secretaries about new versions by reading one small public file, `church-app-latest.json`: a list of the latest 30 releases (version, publish date, the notes from `CHANGELOG.md`), newest first. The last steps of **Release 2: Intel/AMD (amd64)** and of **Release 3: ARM (arm64)** both run `scripts/release/update-feed.mjs`, so the version reaches the feed even when Release 3 is not run. Whichever runs first adds the version; the other finds it already in the file and changes nothing. The amd64 images and the GitHub Release are already published by then. Until Release 3 runs, an Arm server installs or updates that version with `--from-source`.

Set up once:

1. Create a **public Gist** with a single file named `church-app-latest.json` and the content `{ "schemaVersion": 1, "releases": [] }`.
2. Create a classic personal access token with **only the `gist` scope** and an expiry date (renew it before it expires). Save it as the repository secret `UPDATE_FEED_TOKEN`. It is used only for the two Gist calls: the release date is read with the workflow's own token (`github.token`, `contents: read`), because a `gist`-only token cannot reach the private repository.
3. Save two repository variables: `UPDATE_FEED_GIST_ID` (the Gist's id) and `UPDATE_FEED_URL` (the raw address, without a revision: `https://gist.githubusercontent.com/<account>/<gist-id>/raw/church-app-latest.json`). The first is used by this step; the second is baked into the backend image by the release.

The script refuses (and publishes nothing) when the version is older than the newest in the file, when the `CHANGELOG.md` section of the tag is empty, when the notes of a version reach 20 000 characters, when the file would reach 100 KB, when the Gist file is not valid JSON, or when the forbidden-terms scan finds a match.

If the step fails: the images and the GitHub Release are already published, so nothing else needs repeating. Fix the cause and run it from your own computer, with `gh` logged in with the `gist` scope and access to the repository. Leave `GH_TOKEN` and `GITHUB_TOKEN` unset: outside GitHub Actions the script does not ask for a token and `gh` uses its own login.

```bash
UPDATE_FEED_GIST_ID=<gist-id> node scripts/release/update-feed.mjs X.Y.Z
```

Running it again for a version already in the file changes nothing. To correct an entry, edit the Gist by hand. Another app uses its own Gist with its own file, `<app>-latest.json`.

## Rules for whoever prepares a release

- **`deploy/Caddyfile`.** Caddy starts with `--resume`, so it keeps the configuration saved at first start. A change in `Caddyfile` (routes, headers, the log filter) does not reach servers that are already installed, and `update` does not apply it. The rule: no change in `Caddyfile` without a step that applies it on update. Until this is solved, the problem stays open.
- **The client's files.** An update from the registry uses the Compose files from the downloaded folder, not those of the new version. Tell clients to download the new version's release archive first, then run `update`. If the requested version differs from the one in `deploy/release.env`, `update` shows a warning and continues.
- **Architecture.** `release.sh` publishes linux/amd64. arm64 is added afterwards by `release-arm64.sh` (the ARM workflow), which turns `X.Y.Z` into a multi-arch image. Until it has run, arm64 servers use the install from source.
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
