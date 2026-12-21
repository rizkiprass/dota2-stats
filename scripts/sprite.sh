#!/usr/bin/env bash
# Build minimap hero sprite sheet + CSS from icons extracted by sprite-extract.sh.
#
# Usage: ./sprite.sh [src_dir] [out_dir]
set -euo pipefail
shopt -s nullglob

SRC="${1:-icons}"
OUT="${2:-../web/src/assets}"
COLS=16
TILE=32 # game icons are natively 32x32

files=("$SRC"/npc_dota_hero_*_png.png)
((${#files[@]})) || { echo "no icons found in $SRC" >&2; exit 1; }

mkdir -p "$OUT"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

for f in "${files[@]}"; do
  n=$(basename "$f"); n=${n#npc_dota_hero_}; n=${n%_png.png}
  # "x32>" = only shrink if larger; native 32px icons pass through untouched.
  # -extent pads anything non-square/smaller to a centered 32x32 tile.
  magick "$f" -filter Lanczos -resize "${TILE}x${TILE}>" \
    -background none -gravity center -extent "${TILE}x${TILE}" \
    "$tmp/$n.png"
done

tiles=("$tmp"/*.png)
magick montage "${tiles[@]}" -tile "${COLS}x" -geometry "${TILE}x${TILE}+0+0" \
  -background none "$OUT/minimap-sprite.png"

# CSS: tile order = sorted glob order, same as montage.
# Size-agnostic: sheet is sized relative to the element (COLS*100% x ROWS*100%)
# and positions are percentages, so `size-4`, `size-12` etc. just work.
# For tile c of N: p% = c / (N - 1) * 100.
# Wrapped in @layer components so Tailwind utilities (size-*, w-*) win.
ROWS=$(( (${#tiles[@]} + COLS - 1) / COLS ))
pct() { awk -v c="$1" -v n="$2" 'BEGIN { if (n <= 1 || c == 0) print "0"; else printf "%.4g%%\n", c / (n - 1) * 100 }'; }
{
  cat <<EOF
/**
 * Sprite Usage:
 * <span class="dms hero_code"></span>
 */

@layer components {
  .dms {
    background-image: url("./minimap-sprite.png");
    background-repeat: no-repeat;
    background-size: $((COLS * 100))% $((ROWS * 100))%;
    display: inline-block;
    width: ${TILE}px;
    height: ${TILE}px;
  }

EOF
  i=0
  for p in "${tiles[@]}"; do
    n=$(basename "$p" .png)
    printf '  .dms.%s { background-position: %s %s; }\n' "$n" \
      "$(pct $((i % COLS)) "$COLS")" "$(pct $((i / COLS)) "$ROWS")"
    i=$((i + 1))
  done
  echo "}"
} > "$OUT/minimap-sprite.css"

echo "done: ${#tiles[@]} icons → $OUT/minimap-sprite.{png,css}"
