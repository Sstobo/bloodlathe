# Movement

Every character gets two kinds of moves in the same file.

## Ready-made moves

84 recorded moves by Quaternius come along: walking, talking, farming, swords, spells, swimming, sitting. Write the names you want into `studio/creatures/NAME/moves.txt`, one a line:

```text
Idle_Loop
Walk_Loop
Sword_Attack
```

Then `./bloodlathe build NAME stand arms move`. A name that ends in `_Loop` repeats. To see them all with a short description:

```sh
node -p 'require("./library/parts/humanoid/moves.json").map(m => m.name + ": " + m.says).join("\n")'
```

## Moves of its own

`character.json` says who it is, and the build works out how such a body stands and walks. A plain one is written the first time:

```json
{
  "name": "fish-engineer",
  "kilos": 125.0,
  "pace": 1.25,
  "moves": [
    {"name": "Stand", "loops": true, "steps": [{"stand": 8}]},
    {"name": "Walk", "loops": true, "steps": [{"walk": 0.96}]},
    {"name": "Run", "loops": true, "steps": [{"jog": 1}]},
    {"name": "Turn_Left", "steps": [{"stand": 1.5, "turn": 90, "steady": true}]},
    {"name": "Turn_Right", "steps": [{"stand": 1.5, "turn": -90, "steady": true}]}
  ]
}
```

Everything has a default for a strong person at ease, so write only what is special. By itself the walk lets the shoulders follow behind the hips, swings each arm with the other leg, lifts the heel to push off, and stands breathing, with its weight going from foot to foot. Somebody heavy for the length of their legs steps slower and waddles instead. Then run `./bloodlathe build NAME move`, which takes seconds.

| Somebody says | Change |
|---|---|
| walks like somebody else | `manner` in `walk`, [one word](#how-it-carries-itself) |
| heavier, lighter | `kilos` |
| small and quick, a slow giant | `pace`: 1 for a person's legs, 2 for legs a quarter as long, 0.9 for a goblin of 3 m |
| slower, more tired | Lower `quick` of the joints. `springs` 8 to 9 in `walk` sinks into each step |
| looser, floppier | `damp` 0.3 and `holds` 0.1 to 0.5 |
| stands broader or narrower | `wide` in `walk`: half the way between its feet, in lengths of its leg. 0.12 is a person. The first sheet gives broad hips more by itself |
| bent, proud | `turn` of `spine_01` to `spine_03`, `neck_01` and `Head`. `stoop` in `walk` |
| limps | `left` and `right` in `walk` that differ: `takes`, `share`, `lift`, `tip`, `stamp` |
| restless | `sways`, or more `idles` in `walk`: 1 as usual, 0 stands like a statue |
| swings its arms more or less | `arms` and `elbows` in `walk`, in degrees |
| stiff, or loose in the trunk | `counters` in `walk`: degrees the shoulders turn against the hips. `rolls`: how far it leans from foot to foot |
| shuffles | `pushes` in `walk`: degrees the heel lifts to push off. 0 keeps the foot flat |

Every word is explained in [`sheet.blood`](../studio/bloodlathe/perform/sheet.blood).

### Running and turning

`Run` is the recorded `Jog_Fwd_Loop` with each body's own weight in it: the same long strides, swinging arms and bounce, but a heavy one comes down on the whole foot, sinks into it and stays on it longer, and his back and head come after. His feet stand still on the ground. `seen.txt` says how fast he runs, in metres a second: move him through your game at that speed. The recording itself stays in the file too, as it was.

`Turn_Left` and `Turn_Right` are worked out from the body. Every step of a move of its own can turn, or run:

```json
{"name": "Chase", "steps": [
  {"stand": 1, "turn": 90, "steady": true},
  {"walk": 1.2, "seconds": 1},
  {"run": 3, "seconds": 3, "turn": -60},
  {"stand": 2}
]}
```

- `jog`: how much of its weight is in `Run`: 1 all of it, 0.5 half, 0 none. Only alone in a move that loops, and only if `Jog_Fwd_Loop` is in `moves.txt`, as it is by itself.
- `run`: metres a second. A calmer run for moves of several steps, worked out from its weight alone: heavy bodies pound along low and slowly. It sets off from a stand or out of a walk, and takes a few steps to slow down. Somebody with very broad hips stops before he walks on.
- `turn`: degrees to its left, less than 0 to its right. On the spot the head looks there first, the chest follows, and the feet step round. On its way it goes in an even bend and leans into it.
- `steady`: not done before both feet stand.
- How it runs: `"run": {…}` beside `walk`, with `stands` and `airs` in seconds, `kicks` and `wide` in lengths of its leg, `leans`, `arms`, `elbows` and `counters` in degrees.

**A `character.json` you have doesn't get the run and the turns by itself.** Add the three lines from the example at the top, or delete the file, and run `./bloodlathe build NAME move`.

### How it carries itself

The questions about a picture ask for it, and the answer stands in `brief.json` as `walks`. The first `character.json` takes it over as `manner`:

| Word | For |
|---|---|
| `at ease` | Everybody else. It needs no word |
| `proud` | Upright, chest out, long steps: a knight, a king |
| `weary` | Bent, slow, feet hardly lifted: old, ill or worn out |
| `brisk` | Quick steps and busy arms |
| `swaggering` | Broad and rolling, arms out from the sides: a brute, a pirate, a champion |
| `wary` | Crouched, arms up, head up: a thief, a hunted creature |

To change it later, write `"walk": {"manner": "proud"}` into `character.json` and run `./bloodlathe build NAME move`. Whatever else the sheet says still counts on top. A `fast` one takes it as `walks=proud`. The recorded moves, such as `Walk_Loop`, stay as they are.

## What is tested

`seen.txt` holds the result. The build ends with 2 if something is wrong.

- **Skin:** feet in or above the floor, hands inside the body, torn skin.
- **Joints:** no knee, elbow, hip or neck past its limit.
- **Balance:** a walk and a stop at nine weights, from 8 % lighter to 8 % heavier.
- **Falls:** eight pushes and blows, on open ground and against a log, a crate and a wall.

The tests don't see a dull pose. Look at the model.

## Not yet

No faces, no moving jaws. Only two legs.
