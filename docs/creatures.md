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

### It knows how to fight

Every beast's `.glb` says what it can strike with, so one brain can make any of them fight, with no recorded attacks and no code of its own. Each head picks the nearest prey that no other head has taken, rears back, strikes and draws back, and its neck bends to wherever the head goes.

Bones say most of it. They are always called the same: `Neck1_0`, `Neck1_1` and on to `Head1` and `Jaw1`, the same for every other neck, `Tail0` and on, and `FrontLeft`, `FrontRight`, `BackLeft` and `BackRight`, each with `Thigh`, `Shin` and `Foot`. What bones can't say stands in the file's scene, under `extras.attack`:

```json
{ "kilos": 9000, "parts": [
  { "from": "Neck1_0", "to": "Head1", "jaw": "Jaw1", "gape": 0.8, "kilos": 146, "does": ["bite", "spit"] }
] }
```

| | |
|---|---|
| `kilos` | The weight of the whole beast, and in each part the weight of that part |
| `from`, `to` | The first and the last bone of a part that strikes |
| `jaw`, `gape` | The bone that opens, and how much farther than in the file, in radians. Left out where there is no jaw |
| `does` | One or more of `bite`, `spit`, `sting`, `grab`, `whip` |

You don't write any of this. It is worked out from the shape and the brief, and every head bites unless you say otherwise. To change it, put only what is different into `brief.json`, then run `./bloodlathe build NAME join check`:

```json
"attack": { "parts": [ { "does": ["bite", "spit"] }, { "from": "Neck2_0", "kilos": 200 } ] }
```

A part without `from` goes for all heads. The build says NOT GOOD if a bone or a value is missing. Then it lets the beast fight for half a minute, without a picture, and says NOT GOOD if a head never strikes or the beast can't keep on its feet.

The brain is [`testing/limbs/heads`](../testing/limbs/heads), written in Blood. It draws nothing, so any game can use it: give it the prey, step it, and read where every bone is and who was bitten. So far it uses necks with heads. The format has room for tails, tentacles and claws. A model without `attack` loads and fights with guessed weights.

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

## Wings

For a person, a monster on two legs or a `beast`. Not for a `chain` yet.

```sh
./bloodlathe wings NAME bat
./bloodlathe wings NAME feathers size=0.8 colours=#8a5a40,#2a1a14
./bloodlathe wings NAME none
```

It takes seconds. The word goes into `brief.json` as `"wings": "bat"`, so every later build keeps them. The body without them stays beside it as `NAME-wingless.glb`.

- **Nobody draws them.** `bat` is skin between an arm and three long fingers, for dragons, gargoyles and demons. `feathers` is 29 long feathers a wing under rows of small ones, for angels and birds.
- **Size and place come from the body,** its skeleton and its back. `size=0.8` makes them smaller.
- **Colours come from its skin.** `colours=` sets them: over the bones or on the small feathers first, then between the bones or on the long feathers.
- **They are folded in every move it has,** and it gets two more: `Hover` and `Fly`. Both are loops. In the file it hangs just high enough that no wingtip meets the ground, and your game moves it from there.
- **The beat isn't made up.** It is one beat of a flyer worked out by physics, whose wings push air and follow a measured bat.
- **Bones:** `LeftWingArm`, `LeftWingFore`, then `LeftWingFinger1` to `3`, each with a `LeftWingTip1` to `3`, and `LeftWingFlank`. Or `LeftWingHand` and `LeftWingFeather1` to `12`, each for two or three long feathers. The same with `Right`.
- **It is checked:** nothing goes through the ground, the loops close, the skin doesn't tear, and folded wings stay out of the body.
- Weak spots: a pack on the back sits between the wings, long hair and robes don't make room for them, and the body doesn't take off or land by itself.
