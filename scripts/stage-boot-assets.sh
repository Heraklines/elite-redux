#!/usr/bin/env bash
# Run from the project root. Use the exact same commit as the CDN redirects.
set -euo pipefail
[[ "${ER_ASSETS_SHA:?}" =~ ^[0-9a-f]{40}$ ]]
dir="$(mktemp -d "${RUNNER_TEMP:?}/er-boot.XXXXXX")"
git init -q "$dir"
git -C "$dir" remote add origin https://github.com/Heraklines/er-assets.git
git -C "$dir" fetch --filter=blob:none --depth=1 --no-tags origin "$ER_ASSETS_SHA"
git -C "$dir" sparse-checkout set --no-cone --stdin < deploy/boot-assets.txt
git -C "$dir" checkout --detach "$ER_ASSETS_SHA"
echo "ER_BOOT_ASSETS=$dir" >> "${GITHUB_ENV:?}"
