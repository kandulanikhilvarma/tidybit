# Audio bible

Every sound in tidybit is made in code while you play. There are no recordings to download.

## Rules

1. **One key.** The music uses only the white keys, and Bit speaks five of them (C, D, E, G, A). Star bells
   and rinsed plates use the same five. Whatever sounds together, fits together.
2. **The hand makes the sound.** A chore has a start, a loop and a finish. The loop gets louder, quicker and
   brighter as the hand speeds up, and stops when it stops.
3. **Clean things squeak.** Cloth and sponge both squeak more as the grime goes.
4. **Work earns music.** The piano plays alone at first. Each finished chore brings in one more player.
5. **Bit is heard first.** Music steps back while Bit speaks.
6. **Nothing startles.** A chipped plate or a smoking pan is louder than usual but stays well below full volume.

## Channels

| Slider | Starts at | What is in it | Share sent to the room echo |
| --- | --- | --- | --- |
| Music | 60 | Piano, bass, brushes, trumpet | 10% |
| Effects | 80 | Steps, motor, chores, stars | 24% |
| Bit's voice | 80 | One short phrase for each mood | 30% |
| Room | 60 | Fridge, clock, street, birds | 12% |

A slider at half gives a quarter of the signal, because ears hear loudness in steps.

## The band

84 beats a minute, swung, 16 bars before the chords come round. `src/audio/score.ts` writes each bar as a list
of notes and knows nothing about audio, so the tests can read the music.

| Chores done | Who plays |
| --- | --- |
| 0 | Electric piano: soft chords and a few high notes |
| 1 | Upright bass joins: root, fifth, and a step towards the next chord |
| 2 | Brushes join: a sweep on each beat, taps on two and four |
| 3 | Muted trumpet joins: a tune, then its answer, then a rest while the piano fills in |

A new player starts the tune from the top, so it is heard within two bars. "New mess" sends everyone but the
piano home.

## Chore loops

| Loop | Texture | Full pace |
| --- | --- | --- |
| Cloth | Hiss that swells with each row of threads | 1.6 m/s |
| Sponge | Soft rub full of small bubbles | 0.9 m/s |
| Whisk | Wires ticking on the bowl, thicker as the batter mixes | 0.7 m/s |
| Tap | A rush with bubbles in it | on or off |
| Pan | Fine fizz with louder spits, darker when it burns | follows the heat |

Textures are two seconds long and are played slower or faster with the hand.

## The room

`src/audio/room.ts` works out the echo from the size of the room in metres: five walls answer one by one, then
a wash that loses its brightness first. A new room needs five numbers. The fridge, clock and window get louder
as Bit walks up to them.

A door opens with a latch and a breath of air, and shuts with a soft thud and the latch. In another room the kitchen's
fridge, clock and window are as far away as they would be in a real house. The living room and bathroom still use the kitchen's echo.

## Measured levels

Rendered to files at the starting volumes and measured with ffmpeg's loudness meter (LUFS, closer to 0 is louder):

| Sound | LUFS |
| --- | --- |
| Piano alone, then the full band | -29, -25 |
| Bit's voice | -26 |
| Wiping, slow on grime, then fast on clean wood | -38, -27 |
| Frying | -32 |
| Beside the fridge | -36 |
| Room from the far corner | -44 |
| All sliders full, everything at once | -12, peak 0.95 of full scale |

## Later

Captions for important sounds, rain and time of day, more floors and more rooms come with the parts of the
game that need them. See [the game plan](GAME-PLAN.md).
