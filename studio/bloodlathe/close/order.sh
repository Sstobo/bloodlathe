#!/bin/sh
# Has the photographs that `close photo` made drawn again in fine detail, on the Mac, from the root of the repo:
#   sh studio/bloodlathe/close/order.sh FOLDER "WHO AND WHAT IT IS MADE OF" MASTER.png [MORE PICTURES OF ITS MATERIALS ...]
# Photographs made with `whole` (there is an above-photo.png) belong to a machine: other words, and the pictures front, back, left, right, above and arms.
# Front and back first: the other four go by them. What is there is not ordered again. Look at each beside its photograph, then `close lay`.
set -eu; d=$1; who=$2; shift 2; refs=; for r in "$@"; do refs="$refs --ref $r"; done
in="Work ONLY inside the Bloodlathe folder, never in a folder beside it, and save every result there."
all="The first attached picture is a flat photograph of the paint of a 3D model on plain blue. Some of its paint is blurred, smeared, streaked or broken into flakes. Draw the same picture again with ALL of it crisp. The outlines lie EXACTLY where they are: same size, same place, same pose, every edge against the blue exactly over the old one. Do not move, shrink, enlarge, turn, tidy or complete any shape, and leave blue what is blue, the round hole of a missing arm too. What the frame cuts off stays cut off. Every seam, strap, buckle, muscle, wound and stain stays in exactly the same spot. What is blurred, streaked, flaky or in dark patches becomes real material that carries on from the clear parts beside it in one continuous surface: single threads, stitches, pores, scratches and fine folds. The other attached pictures show the same creature and its materials. Same colours and same brightness as in the photograph. Completely even flat light, no cast shadows, no dark underside, no gloss, no rim light. No perspective. Flat plain blue backdrop #1f3fd0. No ink outlines, no text, nothing new."
two="two pictures side by side, left the upper half without the arms, right the lower half"
arm="cut off at the shoulder and the hand, in four rows: from the front, from straight above, from behind, from straight below. Bands, seams and folds run right round it in one piece, where now a line of flakes runs along its middle"
go() { [ ! -f "$d/$1-photo.png" ] || [ -f "$d/$1.png" ] || node tools/art/image.mjs "$in $all It shows $who: $3. $in" --out "$d/$1.png" --aspect "$2" --ref "$d/$1-photo.png" $refs; }
if [ -f "$d/above-photo.png" ]; then
  # a machine: hard plates in place of cloth and hide, and its top, which no drawing ever showed
  all="The first attached picture is a flat photograph of the paint of a 3D model of a machine on plain blue. It is far too coarse: blurred, smeared, wavy, broken into flakes. Draw the same picture again in razor-sharp fine detail. The OUTLINES lie EXACTLY where they are: same size, same place, same pose, every edge against the blue exactly over the old one. Do not move, shrink, enlarge, turn, tidy or complete the outline, and leave blue what is blue, the round hole of a missing arm too. What the frame cuts off stays cut off. Inside the outline every plate, hatch, louvre, hose, ram, bolt and scratch stays in the same spot, but becomes hard and engineered: what is wavy or melted turns into flat plates with straight chamfered edges and visible thickness, thin shut lines, small bolts, crisp louvres, round rams, ribbed hoses, fine scratches, bare metal along the edges, soot and oil in the corners. Smears, flakes and patches become plates or machinery that carry on from the clear parts beside them. The other attached pictures show the same machine and its materials. Same colours and same brightness as in the photograph. Completely even flat light, no cast shadows, no dark underside, no gloss, no rim light. No perspective. Flat plain blue backdrop #1f3fd0. No text, no numbers, no emblems, nothing new."
  body="the whole standing machine without its arms, which are cut off beside the shoulders, seen"
  go front 2:3 "$body from straight in front" & a=$!
  go back 2:3 "$body from straight behind" & b=$!
  wait $a; wait $b; refs="--ref $d/front.png --ref $d/back.png $refs"
  go left 2:3 "$body from its own left side, it faces the left edge" & a=$!
  go right 2:3 "$body from its own right side, it faces the right edge" & b=$!
  go above 3:2 "the whole machine with its arms stretched out, seen from straight above, its front towards the lower edge. Nobody ever drew its top, so most of the middle is meaningless patches in wrong colours: keep the outline, and put there what such a machine carries on top, armour plates, cooling louvres, hatches, hoses and dark machinery in the gaps, in the colours of the other pictures, meeting the plates round it" & c=$!
  go arms 2:3 "only its two stretched-out arms, cut off beside the shoulders, in three rows of two, the left arm in the left column and the right arm in the right one: from the front, from behind, from straight below. Each ends in a flat round steel coupling seen from its edge. Bands and seams run right round in one piece" & e=$!
  wait $a; wait $b; wait $c; wait $e; ls -la "$d"; exit 0
fi
go front 3:2 "$two, seen from straight in front" & a=$!
go back 3:2 "$two, seen from straight behind" & b=$!
wait $a; wait $b; refs="--ref $d/front.png --ref $d/back.png $refs"
go left 3:2 "$two, seen from its own left side, it faces the left edge" & a=$!
go right 3:2 "$two, seen from its own right side, it faces the right edge" & b=$!
go arm-left 2:3 "its stretched-out left arm, $arm" & c=$!
go arm-right 2:3 "its stretched-out right arm, $arm" & e=$!
wait $a; wait $b; wait $c; wait $e; ls -la "$d"
