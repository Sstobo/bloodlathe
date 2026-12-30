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
