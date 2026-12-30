# Bloodlathe, for agents

Bloodlathe is for AI game design in the Blood language. You turn one picture into a painted 3D character or creature that walks, ready for a game. You run the commands, get the drawings made, and look at every picture. The checks measure shape and movement. Only you can see whether it looks right.

Run everything from the root of this repository. `./bloodlathe next NAME` always says what a character needs now.

## Deliver first, then make it better

**Get a finished character in front of the user as soon as you can.** This matters more than a perfect one.

- **Show every step.** Show each drawing the moment it is there, say in a line what you see, and go on. Don't wait for an answer unless the user has to make a drawing.
- **The first build that leaves a character is the delivery.** Give it to the user at once, before you change anything, even if a check wasn't content. Say what you will improve.
- **Then keep working on it.** One change at a time, the worst thing first. Say what you are changing, build, show the result beside the one before.
- **Newer isn't always better.** Earlier builds stay in `out/kept/` and in the stage. If the new one looks worse, say so and go back.
- Stop when nothing you can see is wrong, when two changes in a row brought nothing, or when the user says it's good.

## 1. Set up, once

```sh
./bloodlathe setup
```

Then you need a picture. If the user hasn't given you one, ask for it now.

## 2. Begin a character

`NAME` is small letters, digits and hyphens. The picture has to be a PNG of the whole figure.

**Which body has it?** Leave `BODY` out for people and anything on two legs.

| `BODY` | For |
|---|---|
| | People, robots, monsters on two legs |
| `beast` | Four legs with one or many long necks: a hydra, a long-necked dragon or dinosaur. With wings if you like |
| `chain` | A long body of segments, each with a pair of legs: a centipede, of shell or steel |
| `prop` | A thing without bones: a car, a ship, a house, a chest. You measure it yourself from four drawings, so follow [Cars, ships, buildings](docs/props.md) in place of steps 3 to 7 |

[More about creatures](docs/creatures.md). No arms like tentacles and nothing that drives on bones yet: say so, and offer the nearest body.

**Wings** aren't drawn. The questions ask whether it has some, `bat` or `feathers`, and the build puts them on. `./bloodlathe wings NAME bat` gives them to one that is finished. [More](docs/creatures.md#wings).

**On a Mac with the ChatGPT app,** one command does steps 2 to 4. Run it in the background and show the drawings from `studio/creatures/NAME/source/` as they arrive. It shows the first build, then sharpens it. Then go on with step 7:

```sh
./bloodlathe make NAME PICTURE.png "who it is, in one line" BODY
```

**Everywhere else,** look at the picture and answer the questions about it yourself. They come as a JSON schema, and every field needs an answer:

```sh
./bloodlathe questions BODY > questions.json
# write answers.json
./bloodlathe start NAME PICTURE.png "who it is, in one line" answers.json
```

Your answers go straight into the words for the drawings. Write plain, exact English. LEFT and RIGHT are always the character's own.

## 3. Get the drawings

```sh
./bloodlathe orders NAME
```

This prints, for each drawing that is missing, its name, its aspect ratio, the pictures to attach and the words. Use your image tool. Attach the pictures in the order given, send the words unchanged, and save the result as `studio/creatures/NAME/source/SHEET.png`.

- A drawing whose attached pictures don't exist yet has to wait for them. Each `-normal` comes after its own sheet. Everything else can be made at the same time, but look at `body` first, or `trunk`, or `segment`.
- **No image tool?** Give the user the words, the pictures to attach and the file name, one drawing at a time, and wait.

Look at each drawing before you go on, and show it to the user. [How to tell a good one](docs/drawings.md#look-at-each-drawing).

## 4. Check and build

```sh
./bloodlathe check NAME      # measures the drawings in seconds
./bloodlathe build NAME      # some minutes
```

If a drawing is NOT GOOD, get that one made again. Don't repair the mesh. `ANYWAY=1` before the command builds regardless.

Exit code 0 is good. 2 means a check found something wrong: read the lines that say NOT GOOD, WRONG or "falls". 1 means it stopped.

## 5. Deliver

The build ends by leaving the character open in the stage, a page in the browser where it plays its moves and can be knocked over. **Give the user that address and the `.glb` right away:** `out/figure/NAME/NAME.glb`, or `out/beast/NAME/NAME.glb` for a beast or chain. A beast's file also says [what each head can do in a fight](docs/creatures.md#it-knows-how-to-fight), so tell the user it can attack without recorded moves. `./bloodlathe show NAME` opens it again.

## 6. Make it sharp

The first build is blurred close up, because a whole body on one sheet has too few dots. So do this for every person, machine and beast, right after you delivered:

```sh
./bloodlathe sharpen NAME
```

It photographs the painted body, has it drawn again in fine detail and builds once more. On a Mac with the ChatGPT app it does all of that by itself, and `make` has already done it. Everywhere else it prints the words for the drawings that are missing: make them, then run it again. Show the user the new one beside the first. [More](docs/drawings.md#sharp-cloth-hide-and-metal).

## 7. Look, and make it better

`./bloodlathe next NAME` lists the pictures to open. For a person they are in `out/figure/NAME/`, in this order:

1. `eyes-close.png`: both eyes look straight ahead, with lids, and no magenta is left.
2. `head-painted.png`: one nose, one mouth, nothing doubled or blurred.
3. `gear-seen.png`, if there is one: hat, pack and tools are where they belong, from every side.
4. `seen.txt`: feet on the floor, no joint bent the wrong way.

Tell the user what still looks wrong, then mend the worst of it and show them again. How? [Troubleshooting](docs/troubleshooting.md).

## Rules

- Never paint eyes on the skin. The drawings have empty magenta sockets, and real eyeballs go in.
- Hands and bare feet come ready-made. Don't shape them.
- Settings of one character live in `studio/creatures/NAME/`. Don't change the tools for one character.
- `out/` can be deleted. All of it is built again, except the earlier builds in `out/kept/`.

## Changing the code

The tools are written in Blood, which is newer than what you were trained on. Run `blood show --docs NAME` before you write any, and `blood check` when you are done. [What lives where](docs/how-it-works.md#where-the-code-is).
