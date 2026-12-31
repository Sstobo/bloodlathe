# The duel

A test stage for movement. The same figure plays the same move twice, side by side: as `main` does it, and as this branch does it. The floor is drawn in, and whatever sinks into it is red.

```sh
testing/duel/duel.sh BODIES show
```

`BODIES` holds `ostrak.glb` and `armored-warrior.glb` as `main` left them on 31 December 2026. They are checked by [their sums](bodies.sha256) and aren't in this repository. The third body, the mannequin with a pole of 1.9 m, is made here.

| File | What it does |
|---|---|
| `figure.mjs` | Reads a finished file and measures it, without the tools that made it |
| `measure.mjs` | The numbers for any finished file |
| `pack.mjs`, `index.html`, `draw.mjs` | The page |
| `clip.mjs` | A film of it, for somebody who can't open the page |

## Experiments

| | Passes when | Measured |
|---|---|---|
| Weapons that know the floor: `off_the_floor` in [`hand.blood`](../../studio/bloodlathe/loose/hand.blood) | No weapon more than 1 cm under, 120 times a second. No joint past its limit. Each blow within 1/30 s of before | Was 24.9 cm, now 0. No joint farther past its limit than in the recording. Blows on time to 1/120 s |

Still open: in the last pose of `Sword_Heavy_Combo` the end of Ostrak's handle now goes through his belly, where on `main` it went into his knee. Over the whole move as much of the maul is inside him as before, 6.5 % against 6.7 %. Nothing keeps a weapon out of the body yet.

A finished figure gets it without a new build: `loose again FIGURE.glb library/parts/humanoid/humanoid.moves OUT.glb`.
