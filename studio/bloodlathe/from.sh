#!/bin/sh
# One picture and one line of text in, a finished figure out. Nobody has to write or mend anything in between.
#   studio/bloodlathe/from.sh NAME PICTURE.png "who it is, in one line" [beast|chain]      on a Mac with the ChatGPT app: it reads the picture and draws the sheets on the owner's plan
# 1 the brief writes itself (skill/scripts/brief.mjs), 2 all drawings are ordered at once (sheets.mjs), 3 figure.sh builds and checks. Each can be run alone; run this again and it goes on where it stopped.
# beast: four legs and long necks; chain: a long body of segments (skill/scripts/bodies.mjs). Both end up in out/beast/NAME/NAME.glb.
# The figure ends up in out/figure/NAME/NAME.glb. Ends with 2 if a check isn't content.
set -eu; [ $# -eq 3 ] || [ $# -eq 4 ] || { sed -n 2,6p "$0" >&2; exit 1; }
case $1 in *[!a-z0-9-]*|'') echo "a name of small letters, digits and hyphens" >&2; exit 1 ;; esac
case $2 in /*) picture=$2 ;; *) picture=$PWD/$2 ;; esac
cd "$(dirname "$0")/../.."; me=studio/creatures/$1; s=studio/bloodlathe/skill/scripts
[ -f "$me/brief.json" ] || if [ -n "${4:-}" ]; then node $s/bodies.mjs "$4" "$me" "$picture" "$3"; else node $s/brief.mjs "$me" "$picture" "$3"; fi
node $s/sheets.mjs "$me" all
case ${4:-} in beast) studio/bloodlathe/beast.sh "$1" ;; chain) studio/bloodlathe/pieces.sh "$1" ;; *) studio/bloodlathe/figure.sh "$1" ;; esac
