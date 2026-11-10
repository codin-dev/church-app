#!/usr/bin/env bash
# The only way to publish a version: REGISTRY=<host>/<owner> scripts/release/release.sh <X.Y.Z>
# Order: checks (version, registry name, clean tree, tags, CHANGELOG, tree scan, not yet published, tests)
# -> build both images (linux/amd64) from a git archive of the commit -> scan both images -> build and scan
# the tagged commit -> push both images -> create the local tag vX.Y.Z. Nothing is pushed before every
# check and scan has passed; a scan that cannot run stops the release.
# The git tag is NOT pushed here: push it yourself (git push origin vX.Y.Z), clients take their files from it.
# You must already be logged in to the registry (docker login); the script never logs in.
# The branch keeps a placeholder in deploy/release.env (REGISTRY=<registry>); only the tagged commit, built
# with git plumbing on top of HEAD, holds the real REGISTRY and APP_VERSION. The branch never moves.
# Env: REGISTRY (required, lowercase host/owner, e.g. ghcr.io/<organization>). FORBIDDEN_TERMS_FILE is
# honoured only when REGISTRY is on localhost or 127.0.0.1 (tests); a real release uses the default list.
# No environment variable can replace a step.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
cd "$root"

die() { echo "Eroare: $*" >&2; exit 1; }
say() { echo "==> $*"; }

usage() { echo "Folosire: REGISTRY=<registry>/<organizație> $0 [--first-publish] <X.Y.Z>" >&2; exit 2; }
# --first-publish: the packages do not exist yet, so the registry may answer denied/unauthorized to the manifest check
first_publish=0
version=""; have_version=0
for arg in "$@"; do
  case "$arg" in
    --first-publish) first_publish=1 ;;
    -*) usage ;;
    *) [ "$have_version" -eq 0 ] || usage; version="$arg"; have_version=1 ;;
  esac
done
[ "$have_version" -eq 1 ] || usage
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] ||
  die "Versiunea \"$version\" nu este semver (X.Y.Z, de exemplu 1.2.3)."
next_patch="${version%.*}.$(( ${version##*.} + 1 ))"

registry="${REGISTRY:-}"
host_re='[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]+)?'
seg_re='[a-z0-9]+([._-][a-z0-9]+)*'
[[ "$registry" =~ ^${host_re}(/${seg_re})+$ ]] ||
  die "REGISTRY lipsește sau nu are forma <gazdă>/<organizație> cu litere mici (ex.: ghcr.io/organizatie). Valoarea nu poate fi un text de umplutură."
registry_host="${registry%%/*}"
image_backend="$registry/church-app-backend:$version"
image_frontend="$registry/church-app-frontend:$version"
tag="v$version"

work="$(mktemp -d "${TMPDIR:-/tmp}/release.XXXXXX")"
trap 'rm -rf "$work"' EXIT

# The term list: a real registry always uses the default private list
case "$registry_host" in
  localhost|localhost:*|127.0.0.1|127.0.0.1:*) terms="${FORBIDDEN_TERMS_FILE:-$HOME/.config/chapp/forbidden-terms.txt}" ;;
  *) terms="$HOME/.config/chapp/forbidden-terms.txt" ;;
esac
export FORBIDDEN_TERMS_FILE="$terms"
[ -s "$terms" ] || die "Lista privată de termeni lipsește sau e goală ($terms). Nu public nimic."
say "Lista de termeni interziși: $(wc -l <"$terms" | tr -d ' ') linii"

# The registry name ends up in image metadata, so it is checked against the list first (the term is never printed)
mkdir "$work/registry-check"
printf '%s\n' "$registry" >"$work/registry-check/registry.txt"
registry_rc=0
node scripts/release/scan-terms.mjs "$work/registry-check" >/dev/null 2>&1 || registry_rc=$?
case "$registry_rc" in
  0) ;;
  1) die "Numele registry-ului nu este acceptat de scanare. Alegeți un proprietar (organizație) cu nume neutru." ;;
  *) die "Scanarea nu a putut porni: lista de termeni ($terms) lipsește, e goală sau are o linie nevalidă. Nu public nimic." ;;
esac

say "Verific arborele git"
clean_tree() { [ -z "$(git status --porcelain --untracked-files=all)" ]; }
clean_tree || die "Există modificări necomise sau fișiere noi (arbore murdar). Comiteți sau ștergeți-le, apoi rulați din nou."
start_commit="$(git rev-parse HEAD)"
git rev-parse -q --verify "refs/tags/$tag" >/dev/null && die "Tag-ul git $tag există deja local."
git remote get-url origin >/dev/null 2>&1 || die "Nu există remote-ul origin, deci tag-ul nu poate fi publicat."
remote_tags="$(git ls-remote --tags origin "refs/tags/$tag" 2>/dev/null)" ||
  die "Nu pot întreba remote-ul origin despre tag-ul $tag. Verificați conexiunea și rulați din nou."
[ -z "$remote_tags" ] || die "Tag-ul $tag există deja pe origin."

say "Verific CHANGELOG.md"
[ -f CHANGELOG.md ] || die "Lipsește CHANGELOG.md."
section="$(awk -v h="## [$version]" 'index($0, h) == 1 { on = 1; next } /^## / { on = 0 } on' CHANGELOG.md)"
grep -Eq '^[[:space:]]*[^[:space:]#]' <<<"$section" || die "CHANGELOG.md nu are o secțiune cu conținut pentru $version (titlu \"## [$version] - data\" și cel puțin o linie de text, nu doar titluri)."

say "Scanez arborele de fișiere după termeni interziși"
node scripts/release/scan-terms.mjs . >"$work/tree-scan.log" 2>&1 || {
  cat "$work/tree-scan.log" >&2
  die "Scanarea arborelui a eșuat sau a găsit termeni interziși (scan). Nu public nimic."
}

say "Verific că versiunea nu e deja publicată"
for image in "$image_backend" "$image_frontend"; do
  if answer="$(docker manifest inspect "$image" 2>&1)"; then
    die "Versiunea $version este deja publicată ($image). O versiune publicată nu se suprascrie."
  fi
  case "$answer" in
    *"manifest unknown"*|*"MANIFEST_UNKNOWN"*|*"no such manifest"*|*"NAME_UNKNOWN"*) ;;
    *"denied"*|*"unauthorized"*)
       if [ "$first_publish" -eq 1 ]; then continue; fi
       printf '%s\n' "$answer" >&2
       die "Registry-ul ($registry) a răspuns \"denied\"/\"unauthorized\" pentru $image. Dacă pachetul nu există încă (prima publicare), verificați manual în GitHub Packages și rulați din nou cu --first-publish; altfel verificați docker login." ;;
    *) printf '%s\n' "$answer" >&2
       die "Nu pot afla din registry ($registry) dacă $version există (răspuns neclar). Verificați manual în registry și conexiunea." ;;
  esac
done

say "Rulez testele (testele backend cer o bază de date locală de test, REQUIRE_PG=1)"
(cd backend && REQUIRE_PG=1 npm test) || die "Testele backend au eșuat. Ele cer o bază de date locală de test pornită și accesibilă; dacă baza nu răspunde, porniți-o și rulați din nou."
node_tests=()
while IFS= read -r f; do node_tests+=("$f"); done < <(git ls-files 'frontend/*.test.ts' 'scripts/release/*.test.mjs' 'deploy/tests/*.test.mjs')
[ "${#node_tests[@]}" -gt 0 ] || die "Nu am găsit testele frontend și ale scripturilor."
node --test "${node_tests[@]}" || die "Testele frontend sau ale scripturilor au eșuat."

say "Construiesc imaginile (linux/amd64) din arhiva commit-ului $start_commit"
mkdir "$work/src"
git archive "$start_commit" | tar -x -C "$work/src"
# OCI labels: the version, and the source repository when origin is on GitHub (GHCR then links the package to the
# repository). The repository address comes from origin, so no account name is written in the code.
labels=(--label "org.opencontainers.image.version=$version")
origin_url="$(git config --get remote.origin.url)"
if [[ "$origin_url" =~ ^(https://|git@|ssh://git@)github\.com[:/]([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$ ]]; then
  repo_name="${BASH_REMATCH[3]%.git}"
  labels+=(--label "org.opencontainers.image.source=https://github.com/${BASH_REMATCH[2]}/$repo_name")
fi
docker build --platform linux/amd64 --build-arg "APP_VERSION=$version" "${labels[@]}" -t "$image_backend" "$work/src/backend" || die "Construirea imaginii backend a eșuat."
docker build --platform linux/amd64 --build-arg "APP_VERSION=$version" "${labels[@]}" -t "$image_frontend" "$work/src/frontend" || die "Construirea imaginii frontend a eșuat."
for image in "$image_backend" "$image_frontend"; do
  arch="$(docker image inspect --format '{{.Architecture}}' "$image")" || die "Nu pot inspecta imaginea $image."
  [ "$arch" = "amd64" ] || die "Imaginea $image nu este amd64 (este \"$arch\"). Serverele clienților sunt amd64. Nu public nimic."
done

for image in "$image_backend" "$image_frontend"; do
  say "Scanez imaginea $image (durează)"
  "$here/scan-image.sh" "$image" || die "Scanarea imaginii $image a eșuat sau a găsit termeni interziși. Nu public nimic."
done

say "Pregătesc commit-ul din tag (release.env cu valorile reale; ramura nu se schimbă)"
tmp_index="$work/index"
blob="$(printf 'REGISTRY=%s\nAPP_VERSION=%s\n' "$registry" "$version" | git hash-object -w --stdin)"
GIT_INDEX_FILE="$tmp_index" git read-tree "$start_commit"
GIT_INDEX_FILE="$tmp_index" git update-index --add --cacheinfo "100644,$blob,deploy/release.env"
tree="$(GIT_INDEX_FILE="$tmp_index" git write-tree)"
tag_commit="$(git commit-tree "$tree" -p "$start_commit" -m "release: $version")"
mkdir "$work/tagged"
git archive "$tag_commit" | tar -x -C "$work/tagged"
node scripts/release/scan-terms.mjs "$work/tagged" >"$work/tagged-scan.log" 2>&1 || {
  cat "$work/tagged-scan.log" >&2
  die "Arborele din tag a găsit termeni interziși sau scanarea a eșuat (scan). Nu public nimic."
}

# The checks took long: nothing may have changed meanwhile
clean_tree && [ "$(git rev-parse HEAD)" = "$start_commit" ] || die "Arborele git s-a schimbat în timpul verificărilor. Rulați din nou."

say "Public imaginile"
docker push "$image_frontend" || die "Publicarea $image_frontend a eșuat. Nicio imagine nu e publicată complet (în registry pot rămâne straturi sau o versiune parțială: verificați pachetul church-app-frontend). Rulați din nou."
docker push "$image_backend" || die "Publicarea $image_backend a eșuat, iar $image_frontend ESTE deja publicată. Recuperare: în GitHub, Packages > church-app-frontend > Versions, ștergeți versiunea $version (Delete version) și verificați că nici church-app-backend nu are $version, apoi rulați din nou; sau publicați următoarea versiune patch ($next_patch) cu o secțiune în CHANGELOG."

git tag -a "$tag" -m "Release $version" "$tag_commit" ||
  die "Imaginile $version sunt publicate, dar tag-ul $tag nu s-a creat. Creați-l manual pe commit-ul $tag_commit (git tag -a $tag $tag_commit)."

say "Gata: versiunea $version este publicată (linux/amd64; serverele arm64 folosesc --from-source)."
echo "ATENȚIE: tag-ul $tag este doar local. Clienții iau fișierele din el, deci publicați-l acum: git push origin $tag"
