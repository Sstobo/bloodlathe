# Bloodlathe, for agents

You turn one picture into a painted 3D character that walks. You run the commands, get the drawings made, and look at every picture. The checks measure shape and movement. Only you can see whether it looks right.

Run everything from the root of this repository. `./bloodlathe next NAME` always says what a character needs now.

## 1. Set up, once

```sh
./bloodlathe setup
./bloodlathe example      # proves the setup: ends in out/chest/prop.glb
```

The first build also compiles the tools. Run it in the background if your commands have a time limit.

## 2. Begin a character

`NAME` is small letters, digits and hyphens. The picture has to be a PNG of the whole figure.

**On a Mac with the ChatGPT app,** one command does steps 2 to 4. Then go on with step 5:

```sh
./bloodlathe make NAME PICTURE.png "who it is, in one line"
```

**Everywhere else,** look at the picture and answer the questions about it yourself. They come as a JSON schema, and every field needs an answer:

```sh
./bloodlathe questions > questions.json
# write answers.json
./bloodlathe start NAME PICTURE.png "who it is, in one line" answers.json
```

Your answers go straight into the words for the drawings. Write plain, exact English. LEFT and RIGHT are always the character's own.

## 3. Get the drawings

```sh
./bloodlathe orders NAME
```

This prints, for each drawing that is missing, its name, its aspect ratio, the pictures to attach and the words. Use your image tool. Attach the pictures in the order given, send the words unchanged, and save the result as `studio/creatures/NAME/source/SHEET.png`.

- A drawing whose attached pictures don't exist yet has to wait for them. Each `-normal` comes after its own sheet. Everything else can be made at the same time, but look at `body` first.
- **No image tool?** Give the user the words, the pictures to attach and the file name, one drawing at a time, and wait.

Look at each drawing before you go on. [How to tell a good one](docs/drawings.md#look-at-each-drawing).

## 4. Check and build

```sh
./bloodlathe check NAME      # measures the drawings in seconds
./bloodlathe build NAME      # some minutes
```

If a drawing is NOT GOOD, get that one made again. Don't repair the mesh. `ANYWAY=1` before the command builds regardless.

Exit code 0 is good. 2 means a check found something wrong: read the lines that say NOT GOOD, WRONG or "falls". 1 means it stopped.

## 5. Look, then report

Open these in `out/figure/NAME/`, in this order:

1. `eyes-close.png`: both eyes look straight ahead, with lids, and no magenta is left.
2. `head-painted.png`: one nose, one mouth, nothing doubled or blurred.
3. `gear-seen.png`, if there is one: hat, pack and tools are where they belong, from every side.
4. `seen.txt`: feet on the floor, no joint bent the wrong way.

Then tell the user where `NAME.glb` is and what still looks wrong. Something is off? [Troubleshooting](docs/troubleshooting.md).

## Rules

- Never paint eyes on the skin. The drawings have empty magenta sockets, and real eyeballs go in.
- Hands and bare feet come ready-made. Don't shape them.
- Settings of one character live in `studio/creatures/NAME/`. Don't change the tools for one character.
- `out/` can be deleted at any time. Everything in it is built again.

## Changing the code

The tools are written in Blood, which is newer than what you were trained on. Run `blood show --docs NAME` before you write any, and `blood check` when you are done. [What lives where](docs/how-it-works.md#where-the-code-is).
