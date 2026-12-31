# In your game

`out/figure/NAME/NAME.glb` is an ordinary binary glTF 2.0 file: mesh, textures, skeleton and moves in one.

| | |
|---|---|
| Units | Metres. Y is up, the soles are at 0 |
| Facing | Along +Z. Its left is +X |
| Rest pose | T-pose, arms straight out, palms down |
| Skeleton | 65 bones, named as in Quaternius's Universal Animation Library |
| Eyes | `eye-left` and `eye-right`, pieces of their own on the `Head` bone |
| Moves | Those of `moves.txt`, and its own `Stand` and `Walk` |

`NAME-full.glb` is the same character with more detail, for close-ups and films.

## Bones

`root` > `pelvis` > `spine_01` > `spine_02` > `spine_03` > `neck_01` > `Head`

| Under | Bones, each with `_l` and `_r` at the end |
|---|---|
| `spine_03` | `clavicle` > `upperarm` > `lowerarm` > `hand` |
| `hand` | `thumb`, `index`, `middle`, `ring` and `pinky`, each `_01` > `_02` > `_03` > `_04_leaf` |
| `pelvis` | `thigh` > `calf` > `foot` > `ball` > `ball_leaf` |

Other moves made for this skeleton fit as they are. For any other rig, use your engine's humanoid retargeting.

Moves run on the spot. Move the character yourself. How fast each recorded one goes stands in [`moves.json`](../library/parts/humanoid/moves.json) under `goes`, for the mannequin of 1.83 m. A smaller body has to go slower, by the length of its legs, or its feet slide.

## Robes and long hair

These are saved as parts named `cloth-`, `lining-` and `hair-`, and are meant to be simulated while the game runs. The solver is in [`engine/physics/cloth`](../engine/physics/cloth), written in Blood, and compiles to WebAssembly. Other engines need their own cloth on these parts. `NAME-bare.glb` is the character without them.

One robe costs about 3 to 6 ms a frame on one processor core. That suits a player or a boss, not a crowd.

## Rights

The hands, feet, skeleton and recorded moves are CC0. The rest of a model comes from your drawings, so the terms of your image maker apply. [THIRD-PARTY.md](../THIRD-PARTY.md).

## Far away and in crowds

A model of 30,000 triangles is wasted on somebody ten dots high. Get the far-off versions ready beforehand, not while the game loads:

```sh
./bloodlathe far NAME              # its walk, or its swim
./bloodlathe far NAME Walk Strike  # these moves
```

They land in `far/` beside the model:

| File | For |
|---|---|
| `lighter.glb` | The middle distance. The same body with at most 6,000 triangles and smaller pictures, on the same bones, with all its moves |
| `MOVE-low.png`, `-high.png`, `-top.png` | Far away: flat cards with a snapshot on them, taken from eye level, from a wall and from a tower. Colour without light, clear where nothing is |
| `MOVE-low-facing.png` and so on | The same dots with the way each one faces, as `colour * 2 - 1`: x to the right of the camera, y up, z towards it. Light the cards with it, or leave it out |
| `far.json` | How the sheets are laid out |

**How to read a sheet.** One row for each side: the first from the front, the next ones round to the creature's own left. One frame in it for each moment, spread evenly over `seconds`; in a move that `loops` the first frame follows the last. `far.json` says for each move:

- `dots`: how wide and high a frame is on the sheet, `metres`: how wide and high to draw the card.
- `low`: where the card's lower edge lies, in metres from the spot it stands on, up the card. The figure stands in the middle of its width.
- `tilt`: from how high each sheet looks down, in radians. Take the sheet nearest to your camera.

To draw one, turn the card to the camera. Take the angle from the way the creature faces round to the camera, divide a full turn by `sides`, and round to the nearest row.

`sides=32`, `shots=8`, `dots=128` and `triangles=3000` change what comes out. A sheet can't be wider or higher than 8,192 dots.

Long hair and robes are photographed as they lie on the bones. Nothing blows them about here, so very long hair stands out more than it does in the stage.
