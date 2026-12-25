#!/usr/bin/env bash
# One entry point. Native Windows uses Git Bash with --resume-only.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
cd "$ROOT"
unset RELEASE_ROOT RELEASE_PARTIAL OPENROUTER_API_KEY
export VITE_OPENROUTER_API_KEY=''
for directory in dist dist-integration; do
  if [[ -L "$directory" ]]; then
    printf 'Refusing redirected project directory: %s\n' "$directory" >&2
    exit 1
  fi
done
mkdir -p dist
echo "Current files: $ROOT/dist/<stamped-filename> -> v<version>/<stamped-filename>"
echo "Web ZIP first (mount deferred) -> Android and symbols -> Linux -> Windows cross-build"
echo "Windows 11 continuation: bash build_all.sh --resume-only"
exec node scripts/release-state.mjs "$@"
