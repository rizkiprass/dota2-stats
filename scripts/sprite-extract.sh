#!/usr/bin/env bash
# Extract Dota 2 minimap hero icons from the game's VPK.
#
# Usage: ./sprite-extract.sh [out_dir]
#   out_dir  defaults to "icons" (what sprite.sh reads)
#
# Env overrides:
#   DOTA_DIR  path to "dota 2 beta" install dir (skips auto-detect)
#   S2V_CLI   path to Source2Viewer-CLI binary
#             (https://github.com/ValveResourceFormat/ValveResourceFormat/releases)
set -euo pipefail
shopt -s nullglob

OUT="${1:-icons}"
APPID=570
VPK_FILTER="panorama/images/heroes/icons/"

die() { echo "error: $*" >&2; exit 1; }

# --- locate Steam libraries -------------------------------------------------
steam_roots=(
  "$HOME/.local/share/Steam"
  "$HOME/.steam/steam"
  "$HOME/.steam/root"
  "$HOME/.var/app/com.valvesoftware.Steam/.local/share/Steam" # flatpak
  "$HOME/snap/steam/common/.local/share/Steam"                # snap
  "$HOME/Library/Application Support/Steam"                   # macOS
)

steam_libraries() {
  local root vdf
  for root in "${steam_roots[@]}"; do
    vdf="$root/steamapps/libraryfolders.vdf"
    [[ -d "$root/steamapps" ]] && echo "$root"
    [[ -f "$vdf" ]] && sed -n 's/^[[:space:]]*"path"[[:space:]]*"\(.*\)"[[:space:]]*$/\1/p' "$vdf"
  done | while read -r lib; do
    [[ -d "$lib" ]] && realpath "$lib"
  done | sort -u
}

find_dota() {
  local lib manifest installdir dir
  while IFS= read -r lib; do
    manifest="$lib/steamapps/appmanifest_$APPID.acf"
    [[ -f "$manifest" ]] || continue
    installdir=$(sed -n 's/^[[:space:]]*"installdir"[[:space:]]*"\(.*\)"[[:space:]]*$/\1/p' "$manifest")
    dir="$lib/steamapps/common/${installdir:-dota 2 beta}"
    [[ -f "$dir/game/dota/pak01_dir.vpk" ]] && { echo "$dir"; return 0; }
  done < <(steam_libraries)
  return 1
}

if [[ -n "${DOTA_DIR:-}" ]]; then
  dota="$DOTA_DIR"
else
  dota=$(find_dota) || die "Dota 2 not found in any Steam library. Set DOTA_DIR=/path/to/'dota 2 beta'."
fi
vpk="$dota/game/dota/pak01_dir.vpk"
[[ -f "$vpk" ]] || die "VPK not found: $vpk"
echo "dota: $dota"

# --- locate Source2Viewer CLI -----------------------------------------------
cli="${S2V_CLI:-}"
if [[ -z "$cli" ]]; then
  # ./tools first: the AUR source2viewer-cli-bin package ships the binary
  # without libSkiaSharp.so, so texture decoding fails. Unzip the full
  # release (cli-linux-x64.zip) into ./tools instead.
  for c in ./tools/source2viewer/Source2Viewer-CLI Source2Viewer-CLI source2viewer-cli; do
    if command -v "$c" >/dev/null 2>&1; then cli=$(command -v "$c"); break; fi
  done
fi
[[ -n "$cli" ]] && cli=$(realpath "$cli")
[[ -n "$cli" && -x "$cli" ]] ||
  die "Source2Viewer-CLI not found. Download from
  https://github.com/ValveResourceFormat/ValveResourceFormat/releases
  then put it on PATH, in ./tools/, or set S2V_CLI=/path/to/Source2Viewer-CLI"

# --- extract ----------------------------------------------------------------
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# run from $tmp so the CLI's exceptions.txt doesn't land in the repo
log="$tmp/s2v.log"
if ! (cd "$tmp" && "$cli" -i "$vpk" --vpk_filepath "$VPK_FILTER" -d -o "$tmp/out") >"$log" 2>&1 ||
  grep -q 'failed to process' "$log"; then
  tail -n 20 "$log" >&2
  [[ -f "$tmp/exceptions.txt" ]] && head -n 5 "$tmp/exceptions.txt" >&2
  die "Source2Viewer-CLI failed"
fi

rm -rf "$OUT" && mkdir -p "$OUT"
count=0
while IFS= read -r -d '' f; do
  mv "$f" "$OUT/"
  count=$((count + 1))
done < <(find "$tmp" -type f -name 'npc_dota_hero_*_png.png' -print0)

((count)) || die "no hero icons extracted (check $VPK_FILTER still exists in the VPK)"
echo "done: $count icons → $OUT/"
