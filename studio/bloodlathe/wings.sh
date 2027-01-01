#!/bin/sh
# Wings for a finished figure or beast, the last step of all. figure.sh and beast.sh call it by themselves when brief.json says "wings", so a body that is built again keeps them.
#   studio/bloodlathe/wings.sh NAME [bat|feathers|none] [span=6] [size=1.2] [colours=#rrggbb,#rrggbb]      with words: writes them into brief.json first
# span: from tip to tip in metres, as the brief has it from the first picture, and it stays when only another word is given. size: times as large as usual for this body, in place of span.
# The body without them stays beside it as NAME-wingless.glb. Ends with 2 if the check of the wings isn't content.
set -eu; cd "$(dirname "$0")/../.."; export PATH="$HOME/.blood/bin:$PATH"
name=${1:?whose wings?}; shift; me=studio/creatures/$name; o=out/figure/$name; [ -f "$o/$name.glb" ] || o=out/beast/$name
[ -f "$me/brief.json" ] && [ -f "$o/$name.glb" ] || { echo "there is no finished $name yet: build it first" >&2; exit 1; }
[ $# -eq 0 ] || node -e '
  const [f, ...words] = process.argv.slice(1), fs = require("fs"), b = JSON.parse(fs.readFileSync(f, "utf8")), kind = words.find(w => /^(bat|feathers|none)$/.test(w)) ?? String(b.wings ?? "bat").split(" ")[0]
  const bad = words.find(w => !/^(bat|feathers|none|(size|span)=\d+(\.\d+)?|colours=#[0-9a-f]{6}(,#[0-9a-f]{6})?)$/i.test(w)); if (bad) { console.error(`bat, feathers, none, span=6, size=1.2 or colours=#rrggbb,#rrggbb, not ${bad}`); process.exit(1) }
  if (kind == "none") delete b.wings; else if (b.four_arms) { console.error("Wings and four arms on one body are not possible yet. Take the arms off first: ./bloodlathe fourarms NAME none"); process.exit(1) } else { const said = words.filter(w => w.includes("=")), old = String(b.wings ?? "").split(" ").filter(w => w.startsWith("span=") && !said.some(x => /^s(ize|pan)=/.test(x))); b.wings = [kind, ...said, ...old].join(" ") }
  fs.writeFileSync(f, JSON.stringify(b, null, 2) + "\n")' "$me/brief.json" "$@"
node studio/bloodlathe/skill/scripts/steps.mjs at "$name" wings || true
for n in "$name" "$name-full"; do [ ! -f "$o/$n-wingless.glb" ] || mv "$o/$n-wingless.glb" "$o/$n.glb"; done
rm -f "$o/wings.txt"
wings=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).wings ?? ""' "$me/brief.json"); [ -n "$wings" ] || exit 0
[ -x out/wings ] && [ -z "$(find studio/bloodlathe/wings testing/limbs/*.blood engine/play/moves engine/model -name '*.blood' -newer out/wings | head -1)" ] || tools/turn blood build studio/bloodlathe/wings -o out/wings
good=0; from=$(date +%s)
for n in "$name" "$name-full"; do
  [ -f "$o/$n.glb" ] || continue
  cp -p "$o/$n.glb" "$o/$n-wingless.glb"
  # shellcheck disable=SC2086
  out/wings on "$o/$n-wingless.glb" "$o/$n.glb" $wings || { mv "$o/$n-wingless.glb" "$o/$n.glb"; exit 1; }
done
out/wings check "$o/$name.glb" > "$o/wings.txt" || good=2
node studio/bloodlathe/skill/scripts/steps.mjs built "$name" wings "$from" "$o" || true
cat "$o/wings.txt"; exit "$good"
