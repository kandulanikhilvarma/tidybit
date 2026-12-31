# tidybit

A cozy game about a tall house robot and a lot of mess.

**[Play it in your browser](https://tidybit-two.vercel.app)**

![Bit, an orange robot shaped like a 1970s radio, waving](art/concepts/bit-three-quarter.png)

You drive Bit around a home and do the chores: dishes, laundry, watering, and looking after the people
who live there. It runs in the browser.

**Where it is now:** Bit walks around the kitchen, wipes the worktops, washes the dishes and makes
pancakes, for up to three stars each. A small band plays along and gains a player with each finished
chore. June's note lists what is left to do. The kitchen is finished. Doors lead on to the living room, which is
furnished and gets its chores next, and to the bathroom, which is still full of moving boxes.
The full plan is in [docs/GAME-PLAN.md](docs/GAME-PLAN.md).

![The title screen: the word tidybit in heavy letters, with Bit asleep on its feet in the kitchen behind it](art/concepts/title.png)

![Bit wiping flour and jam off the worktop](art/concepts/wiping.png)

![Bit scrubbing a soapy plate at the sink, with more dishes in the water](art/concepts/dishes.png)

![Bit tossing a pancake at the cobalt stove](art/concepts/breakfast.png)

![Bit cheering at a clean worktop, with three stars on the chore note](art/concepts/stars.png)

![Bit on the way to a sage green door, with a tag that says To the living room](art/concepts/doors.png)

![The kitchen: sage cupboards, a cobalt stove, a cream fridge and a round table](art/concepts/kitchen.png)

## Controls

| Key | Does |
| --- | --- |
| W A S D or arrows | Walk |
| Shift | Jog |
| Space | Hop |
| Click or tap the floor | Walk there |
| Click or tap a thing | Go and touch it |
| Hold and drag on a worktop | Wipe it with a cloth |
| Click the sink | Wash the dishes: scrub in circles, press the tap, drag to the rack |
| Click the stove | Make breakfast: crack, whisk, pour, flick up to flip, press the plate to serve |
| R | Put the mess back |
| Right drag | Look around |
| E | Belly drawer |
| 1 to 8 | Moods |
| T | Stars on or off |
| M | Sound on or off |
| N | June's note with the list of chores |
| Esc | Settings: volumes, sound, stars and Start over. The browser remembers them, and the chores you finish |

## Run it

Needs Node 22 and pnpm.

```
pnpm install
pnpm dev
```

| Command | Does |
| --- | --- |
| `pnpm build` | Checks types and builds into `dist` |
| `pnpm test` | Tests the movement, wiping, dish, breakfast and star rules |
| `pnpm play` | Plays the built game in Chrome (run `pnpm build` first) |

To rebuild the models, install Blender 5.3 and follow the notes at the top of
[art/blender/bit.py](art/blender/bit.py) and the room scripts [kitchen.py](art/blender/kitchen.py),
[living.py](art/blender/living.py) and [bathroom.py](art/blender/bathroom.py). The game loads the baked light as WebP:

```
ffmpeg -i art/blender/bit-ao.png -quality 88 public/assets/bit-ao.webp
ffmpeg -i art/blender/kitchen-room-light.png -quality 92 public/assets/kitchen-room-light.webp
ffmpeg -i art/blender/kitchen-furniture-light.png -quality 92 public/assets/kitchen-furniture-light.webp
```

The other rooms have the same two files, starting with `living` or `bathroom`.

## More

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the code fits together
- [docs/ART-BIBLE.md](docs/ART-BIBLE.md): colours, type and what makes Bit look like Bit
- [docs/AUDIO-BIBLE.md](docs/AUDIO-BIBLE.md): the band, the chore sounds and how loud they are
- [CREDITS.md](CREDITS.md): fonts, libraries and influences

Code is [MIT](LICENSE). Models, pictures and sounds are [CC BY 4.0](LICENSE-ASSETS).
