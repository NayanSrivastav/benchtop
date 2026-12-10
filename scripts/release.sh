#!/usr/bin/env bash
# Cut a release with the git-flow layout:
#   develop  ->  release/X.Y.Z  ->  main (tagged vX.Y.Z)  ->  merged back into develop
# It bumps VERSION, turns "## Unreleased" in CHANGELOG.md into "## vX.Y.Z - date",
# pushes main, develop and the tag, and creates a GitHub release when gh is installed.
# main is what GitHub Pages serves, so a release is also a deploy.
#
# Usage: scripts/release.sh 1.2.0
set -euo pipefail

v="${1:-}"
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Usage: scripts/release.sh X.Y.Z" >&2; exit 1; }
cd "$(dirname "$0")/.."

[[ -z "$(git status --porcelain)" ]] || { echo "The working tree has changes. Commit or stash them first." >&2; exit 1; }
git rev-parse -q --verify "refs/tags/v$v" >/dev/null && { echo "Tag v$v already exists." >&2; exit 1; }

has_origin=false
if git remote get-url origin >/dev/null 2>&1; then
  has_origin=true
  git fetch -q origin
fi
sync() { # bring a local branch up to date with origin, fast-forward only
  git checkout -q "$1"
  if $has_origin && git rev-parse -q --verify "origin/$1" >/dev/null; then git merge -q --ff-only "origin/$1"; fi
}

sync develop
git checkout -q -b "release/$v"

echo "$v" > VERSION
# The sidebar shows the version, so keep it in step.
sed -i.bak -E "s/const VERSION='[0-9]+\.[0-9]+\.[0-9]+'/const VERSION='$v'/" tabs/shell.js && rm -f tabs/shell.js.bak
grep -q "const VERSION='$v'" tabs/shell.js || { echo "Could not update the version in tabs/shell.js" >&2; exit 1; }
python3 - "$v" <<'PY'
import sys, datetime, re
v = sys.argv[1]
p = "CHANGELOG.md"
s = open(p).read()
if "## Unreleased" not in s:
    sys.exit("CHANGELOG.md has no '## Unreleased' section")
s = s.replace("## Unreleased", "## Unreleased\n\n## v%s - %s" % (v, datetime.date.today().isoformat()), 1)
open(p, "w").write(s)
PY
git commit -qam "Release v$v"

sync main
git merge -q --no-ff "release/$v" -m "Merge release/$v into main"
git tag -a "v$v" -m "Benchtop v$v"

git checkout -q develop
git merge -q --no-ff "release/$v" -m "Merge release/$v into develop"
git branch -q -d "release/$v"

if $has_origin; then
  git push -q origin main develop "v$v"
  if command -v gh >/dev/null 2>&1; then
    notes=$(awk -v h="## v$v" '$0 ~ "^"h {on=1; next} on && /^## / {exit} on' CHANGELOG.md)
    gh release create "v$v" --title "v$v" --notes "${notes:-Benchtop v$v}" >/dev/null && echo "GitHub release v$v created."
  fi
fi
echo "Released v$v. main and develop are updated and tagged."
