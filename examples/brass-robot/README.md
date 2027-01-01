# The brass robot

The robot from the [front page](../../README.md): its first picture, all its drawings and its settings. Build it to see whether everything works on your computer, or look here for what good drawings are like.

```sh
mkdir -p studio/creatures && cp -r examples/brass-robot studio/creatures/
./bloodlathe build brass-robot
```

It takes about two minutes and needs no image maker. What you should see, from a clean copy on Linux on 1 January 2027:

- `mean match 81.81 %`. The one on the front page had 80.87 %, so a number like that is no bad sign by itself
- A model with bones, which stands, talks, walks and looks around: `Survey`
- `RESULT: faults`, with two remarks about the telescope: its holder and one ring are `hidden from every side`. They don't matter

For the finer build: `./bloodlathe better brass-robot`. All eight drawings are here, so nothing is ordered. It took four minutes there, matched 80.85 % and made the same two remarks.

**What is here**

| | |
|---|---|
| `source/master.png` | The first picture. Cut out of a larger one that showed three robots |
| `source/body.png`, `head.png`, `hand.png`, `foot.png` | The drawings, each with its `-normal.png` |
| `brief.json` | Who it is, how tall, and the words for the drawings |
| `gear.json` | Telescope and aerial, each measured and added by hand |
| `character.json`, `moves.txt` | Stand, walk, `Survey` and two ready-made moves |

**It won't look just like the front page.** That one was built on 30 December 2026 with an earlier version, before this repository began. Head and boot were drawn twice, and two rounds of polish by hand followed. Most of that is in the settings here. What settled its feet then was a script that isn't.

**Left and right are alike on it.** For a robot whose arms or boots differ, see [Machines](../../docs/notes.md#machines).

Made with ChatGPT Images. Ours, [MIT](../../LICENSE), like everything here.
