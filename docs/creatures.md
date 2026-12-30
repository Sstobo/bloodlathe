# Creatures

Bodies that aren't a person's. The steps are the same as in [AGENTS.md](../AGENTS.md), with one word more at the beginning. Everything a body has several of is drawn and shaped **once**, straight and by itself, and used as often as needed. So five heads cost one drawing.

## `beast`: four legs and long necks

A hydra, or anything on four legs with 1 to 9 long necks.

```sh
./bloodlathe make NAME PICTURE.png "a swamp hydra with five heads" beast
```

- **Drawings:** `trunk` and `head` from eight sides, `neck` and `tail` as three rows (from above, from the side, from below), a flat `fin` if it has one, and a `-normal` of each but the fin.
- **The head is drawn with its mouth open and without teeth.** Bloodlathe sets the teeth in.
- **Moves:** Idle, Walk, Charge, Strike, Frenzy and Roar. Necks and tail are moved by physics, then saved in the file.
- **Don't draw one without its `-normal`.** Without them a head came out with four eyes.
- Weak spots: the crowns of the heads are blurred from straight above, and teeth are plain cones. Only one such beast has been made so far.

`"necks"` and `"tall"`, the height of the back in metres, are in `studio/creatures/NAME/brief.json`.

## `chain`: a long body of segments

A centipede of shell or steel, with 4 to 20 segments.

```sh
./bloodlathe make NAME PICTURE.png "a cyborg centipede" chain
```

- **Drawings:** `segment`, `skull` and `leg`, and where it has them `claw`, `tail`, and `tank` and `pod`, two things that ride on its back. A `-normal` of each but the last two.
- **Moves:** Idle, Walk, Charge and Strike.
- **Every piece hangs on a bone of its own,** `Segment3`, `Leg3L`, `Tank4`, so a game can move, blow off or tear away each.
- **Green lamps shine by themselves.** Other colours don't yet.
- It has no eyeballs: its eyes are drawn on the skull.
- A blue or violet creature needs an orange backdrop. The questions ask for that.
- Weak spots: all segments are the same piece, and so are all legs. Only one such body has been made so far.

Counts and sizes are in one line of `brief.json`, in heights of a segment:

```json
"chain": "many=12 thin=0.42 leg=2.25 knee=0.36 ankle=0.62 tanks=1,3,4 pods=2"
```

Change it, then `./bloodlathe build NAME join check` takes seconds. `ONLY="tail" ./bloodlathe build NAME spin` shapes only that piece again.
