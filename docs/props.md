# Props

A prop has no bones, so it takes another way: you measure it. The barrel and the chest are included and take seconds. `./bloodlathe example` does this:

```sh
mkdir -p out/chest
cp studio/bloodlathe/spin/examples/chest.json out/chest/prop.json
cp studio/bloodlathe/spin/examples/surface.png out/chest/
./bloodlathe prop out/chest      # writes prop.glb and prop-full.glb there
```

A prop is a folder with two files.

**`surface.png`** is one square picture of four materials, two by two, evenly lit, without gaps, text or shadows. 0 is top left, 1 top right, 2 bottom left, 3 bottom right. 0 and 1 come out as matte things such as wood or cloth, 2 and 3 as metal.

**`prop.json`** lists the pieces, in metres, y up:

| Piece | `depth` | `rows` |
|---|---|---|
| Round, like a barrel | `[]` | From top to bottom: middle x, y and z, half the width, half the depth |
| Flat, like a board | Back and front, `[-0.28, 0.28]` | The outline from the front, x and y, counterclockwise and without dents |

Every piece also has a `name`, a `swatch` from 0 to 3 and a `colour` that tints it, `[1, 1, 1]` for none.

To measure, order one drawing with four views at the same scale: front, side, back and top. Read the sizes off it.

## Bigger things

The car, the temple gate and the ships in the picture on the front page began this way. Each then got a program of its own, 140 to 190 lines of Blood, that lays pieces on their side and paints each from one drawing. That part is not a command yet, and those programs are not in this repository.
