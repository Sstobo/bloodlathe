# Drawings

Good drawings are most of the work. A model is never better than they are.

`./bloodlathe orders NAME` prints the exact words for each one. `./bloodlathe orders NAME head` prints only that one. The words were tried and mended on many characters, so send them unchanged.

## Which image maker

It never has to understand 3D. It has to do four things:

| It must | Because |
|---|---|
| Take pictures as references | Every drawing is made from your picture, and each twin from its own sheet |
| Follow long, exact instructions | Eight views in a set order, arms out, eyes left empty in one exact colour |
| Keep one character the same across eight views | The outlines are cut against each other. Where they disagree, the body suffers |
| Redraw a sheet without moving its outlines | The twin gives the relief, and has to lie exactly over its sheet |

Give it at least 1774 × 887 for the wide sheets and 1254 × 1254 for the square ones. That is what the characters on the front page were made with. Larger is better, as long as the shape is right.

| | State |
|---|---|
| **ChatGPT Images**, through the ChatGPT app on a Mac | Everything in this repository was drawn with it. `./bloodlathe make` orders by itself. It uses the image allowance of your plan and no API key. A sheet takes about a minute, and they run side by side |
| **Any other** | Untested. `./bloodlathe orders` prints words that are not tied to one maker. Try `body` first and look at it: if the eight views hold together, the rest usually does |

A person takes 6 to 8 pictures. A hat, a robe or a tool adds two each. Plan for one or two to be drawn again.

**Your agent needs eyes too.** Its model has to be able to look at pictures, both to describe your character and to judge the drawings. No other AI model is used.

## What it needs

| File in `studio/creatures/NAME/source/` | Shape | Shows |
|---|---|---|
| `master.png` | any | The picture you started with, eyes and all |
| `body.png` | 2:1 | The whole figure from eight sides, arms straight out, without hat or tools |
| `head.png` | 2:1 | The head alone from eight sides, larger |
| `foot.png` | 2:1 | A left shoe or boot. Not needed for bare feet |
| `hand.png` | 1:1 | A left hand from four sides. Only for gloves, scales, fur or paws |
| `hat.png` and other pieces | 2:1 | Things that are shaped by themselves |
| `robe-front.png`, `robe-back.png` | 1:1 | A loose robe, spread out flat with nobody in it |
| `NAME-normal.png` | like its sheet | The twin of each sheet: a normal map with the same outlines. Robes need none |

The picture on the [front page](../README.md#how-it-works) shows a full set.

## Look at each drawing

Look at every picture yourself before you order the ones that depend on it.

- **The same one figure in every cell,** at the same size and height, with empty margin around it. Nothing cut off.
- **The two three-quarter front views look in opposite directions.** This goes wrong most often.
- **Eyes are empty.** Flat magenta `#FF00FF` between the lids, with no shine and no rest of an eye. Magenta nowhere else.
- **Flat backdrop, even light.** No shadows, no text, no lines between the cells.
- **Arms straight out,** level with the shoulders, palms down.
- **Marks stay on their side.** A scar on the left cheek is on the left cheek in all views.
- **A twin has the same outlines as its sheet.** Clothes patterns must not show in it, folds must.

Then measure them:

```sh
./bloodlathe check NAME
```

It says how much of each sheet fits no common shape. Up to 5 % is fine. Above that it says NOT GOOD, and which side spoils it if one does.

## When a drawing is wrong

Move it away and order that one again. What is there is never ordered or overwritten, so its place has to be empty:

```sh
mkdir -p studio/creatures/NAME/source/old
mv studio/creatures/NAME/source/head.png studio/creatures/NAME/source/old/
./bloodlathe orders NAME head
```

If the same thing goes wrong twice, change the words in `"sheets"` of `brief.json`. Say it plainly, with sides: "the scar is on HIS LEFT cheek, picture RIGHT in the front view". A new head or body needs a new twin as well.

- **Clothes hide the body.** Wide sleeves hide the arm. Order a loose robe as a [robe](character-files.md#robes-and-long-hair) and let the body wear what is close to the skin.
- **Long horns** leave no common shape for the sides of a head. Make them shorter, or shape them as a piece of their own.
- **Violet or blue characters** disappear into the blue backdrop. Set `"backdrop": "orange #d06a10"` in `"sheets"`.

## Finer cloth and metal, if you want it

On the body sheet a person is only about two dots to the centimetre. For a hero seen close up, the painted body can be photographed, redrawn in fine detail and painted again. This needs the ChatGPT app on a Mac:

```sh
export PATH="$HOME/.blood/bin:$PATH"
tools/turn blood build studio/bloodlathe/close -o out/close
out/close photo out/figure/NAME/body.glb out/close-NAME
sh studio/bloodlathe/close/order.sh out/close-NAME "who it is and what it wears" studio/creatures/NAME/source/master.png
out/close lay out/figure/NAME/body.glb out/close-NAME out/close-NAME/body.glb
cp out/close-NAME/body.glb out/figure/NAME/body.glb
./bloodlathe build NAME light stand arms move wear fit
```

`lay` says how much of each outline disagrees. Under 2 % is good. Above 4 %, delete that picture and run `order.sh` again.
