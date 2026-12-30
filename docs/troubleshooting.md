# Troubleshooting

`./bloodlathe next NAME` says what a character needs now. `out/figure/NAME/spin.log` and `report.txt` say what the first step saw.

## It stops

| It says | Do this |
|---|---|
| `NOT GOOD: order the sheet again` | The sides of that drawing don't fit one shape. [Order that one again](drawings.md#when-a-drawing-is-wrong). `ANYWAY=1 ./bloodlathe build NAME` goes on regardless |
| `no empty eye sockets` | The eyes were drawn, or the magenta is not `#FF00FF`. Order the sheet again |
| `Blood needs Clang 16 or newer` | Install it, or name it in `BLOOD_CC` |
| `The picture has to be a PNG` | Convert it. On a Mac: `sips -s format png IN --out OUT.png` |
| `has a brief already` | The name is taken. Use another, or remove `studio/creatures/NAME/` |
| A line in `seen.txt` with NOT GOOD, WRONG or "falls" | [What is tested](movement.md#what-is-tested) |

## It looks wrong

| You see | Why, and what to do |
|---|---|
| Doubled or splintered nose, lips or eyes | The views don't quite match. Set `"spin": "--straight"` in `brief.json` and build again. That lets the drawings be turned a little to fit |
| A second socket on the temple | A side view shows an eye it should not. Order the head again |
| A stare | Too much white, or the opening is too tall. Set `wide` and `high` in [`eyes.json`](character-files.md#eyes) |
| Two eyes in one socket | An eye was painted on. Order the sheet again with empty sockets |
| A dark streak of brow on the temple | Try `"spin": "--straight --unturned --temples"`, and look at both sides afterwards |
| Blurred clothes, sharp face | It is the first build. `./bloodlathe sharpen NAME`: [why, and how](drawings.md#sharp-cloth-hide-and-metal) |
| Smooth, puffy face | The `head-normal.png` twin is missing or shows light and shadow instead of directions |
| Seam or colour step at the wrist | The end of the sleeve was found in the wrong place. Set it: `"arms": "man cut=0.3"` |
| Hands too small or too large | Set `hand_percent` in `brief.json` |
| A skirt's hips or knees bend in the wrong place | Give the joints in `joints.json` |
| Hat too high, too low or tilted | Set `tip` in `gear.json`, in degrees |
| Feet slide in your game | Its speed doesn't fit its legs. [Moves](in-your-game.md#bones) |

## Known limits

- Two legs and the human skeleton. Close-fitting clothes are part of the skin.
- Ready-made hands are smooth. An old man's hands get his colour, not his wrinkles.
- Skin at the lower back can stretch under stiff gear in a deep bend.
- The brow can show twice at the temple, where the front and side drawings meet.
- No faces that move, and no version for the far distance.
