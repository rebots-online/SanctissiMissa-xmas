#!/usr/bin/env bash
# Free disk space on a disposable GitHub-hosted runner before an Android build.
# Every Android job needs it: one ABI's APK already carries the whole corpus and
# all prebuilt voice libraries, and the image leaves only about 6 GB free.
set -eo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] && [ "${RUNNER_ENVIRONMENT:-}" = github-hosted ] || { echo "Hosted runners only" >&2; exit 1; }

echo "Disk usage before hosted-image cleanup"
df -h "$GITHUB_WORKSPACE" "$ANDROID_HOME"

sdkmanager="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
if installed="$("$sdkmanager" --list_installed)"; then
  mapfile -t removable_sdk < <(
    printf '%s\n' "$installed" | awk -F'|' '
      {
        path = $1
        gsub(/^[[:space:]]+|[[:space:]]+$/, "", path)
        if ((path ~ /^ndk;[0-9.]+$/ && path != "ndk;27.0.12077973") ||
            path ~ /^system-images;[A-Za-z0-9._;-]+$/ ||
            path == "emulator") print path
      }'
  )
  for component in "${removable_sdk[@]}"; do
    echo "Uninstalling unused installed SDK component: $component"
    if ! "$sdkmanager" --uninstall "$component"; then
      echo "::warning::Could not uninstall SDK component $component; continuing with remaining reclamation"
    fi
  done
else
  echo "::warning::Could not enumerate installed SDK components; skipping SDK reclamation"
fi

# This is a fresh hosted job with no project container builds. Keep
# every image if any container is present (running or stopped).
if command -v docker >/dev/null 2>&1; then
  if containers="$(docker ps -aq)" && [ -z "$containers" ]; then
    if ! docker image prune --all --force; then
      echo "::warning::Unused hosted-image Docker reclamation did not complete"
    fi
  else
    echo "Docker reclamation skipped: container inventory unavailable or nonempty"
  fi
fi

# Only uninstall explicitly unused, package-manager-owned runner
# tooling. No autoremove and no project or SDK paths are touched.
if command -v dpkg-query >/dev/null 2>&1; then
  mapfile -t unused_packages < <(
    dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' \
      | awk '$1 == "installed" && $2 ~ /^(dotnet-sdk-[0-9.]+|google-chrome-stable|microsoft-edge-stable|ghc)$/ {print $2}'
  )
  if [ "${#unused_packages[@]}" -gt 0 ]; then
    if plan="$(sudo apt-get -s remove --no-auto-remove "${unused_packages[@]}")"; then
      # Refuse any proposed removal beyond the allowlist.
      if printf '%s\n' "$plan" | awk '
        /^(Remv|Purg) / && $2 !~ /^(dotnet-sdk-[0-9.]+|google-chrome-stable|microsoft-edge-stable|ghc)$/ {bad=1}
        END {exit bad}'; then
        if ! sudo apt-get -y remove --no-auto-remove "${unused_packages[@]}"; then
          echo "::warning::Optional hosted-image package reclamation did not complete"
        fi
      else
        echo "Optional package reclamation skipped: dependencies outside allowlist would be removed"
      fi
    else
      echo "::warning::Could not simulate optional package removal; skipping"
    fi
  fi
fi

# Preinstalled toolchains this project never uses. They belong to the throwaway
# hosted image, not to the project.
for unused in /usr/share/dotnet /usr/share/swift /opt/ghc /usr/local/.ghcup \
              /opt/hostedtoolcache/CodeQL; do
  if [ -d "$unused" ]; then
    echo "Removing unused hosted toolchain: $unused"
    sudo rm -rf "$unused"
  fi
done

echo "Disk usage after hosted-image cleanup"
df -h "$GITHUB_WORKSPACE" "$ANDROID_HOME"
