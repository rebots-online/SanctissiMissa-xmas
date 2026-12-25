#!/usr/bin/env bash
# §L.72.6: finish a complete run that was built on a machine without a GitHub login.
# Usage, in a copy of the repository that can push: scripts/finish-run.sh <…-finish.bundle>
set -euo pipefail
BUNDLE="$(realpath "${1:?Name the finish bundle of the run}")"
cd "$(dirname "${BASH_SOURCE[0]}")/.."
git fetch --no-tags origin '+refs/heads/master:refs/remotes/origin/master'
git bundle verify "$BUNDLE"
VERSION="$(git bundle list-heads "$BUNDLE" | sed -n 's|^[0-9a-f]* refs/release-finish/||p')"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo 'The bundle does not hold exactly one run' >&2; exit 1; }
git fetch --no-tags "$BUNDLE" "refs/release-runs/$VERSION:refs/release-runs/$VERSION" \
  "refs/release-finish/$VERSION:refs/release-finish/$VERSION"
exec python3 scripts/release.py --finish --bundled --version "$VERSION"
