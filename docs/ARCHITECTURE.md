# Architecture

One rule shapes the code: how Bit moves is decided in plain TypeScript that never imports the 3D
library, and the 3D layer only draws the result. The first half can be tested in milliseconds
without a browser.

## What happens in one frame

```mermaid
flowchart LR
  keyboard[input/keyboard] --> motion[robot/motion]
  pointing[input/pointing] --> route[robot/route]
  route --> motion
  wiping[robot/wiping] --> motion
  motion --> gait[robot/gait]
  gait --> limbs[robot/limbs]
  pose[robot/pose] --> springs[robot/spring]
  springs --> limbs
  limbs --> Bit[robot/Bit]
  face[robot/face] --> Bit
  motion --> camera[camera/FollowCamera]
  motion --> doorman[world/Doorman]
  doorman --> rooms[world/rooms]
  rooms --> house[world/House]
  Bit --> sounds[audio/sounds]
  Bit --> puffs[world/Puffs]
  Bit --> grime[counters/Grime]
  grime --> dirt[chores/dirt]
  dirt --> hint[counters/WipeHint]
  grime --> chore[game/chore]
  washing[dishes/washing] --> dishes[dishes/Dishes]
  washing --> dirt
  dishes --> Bit
  dishes --> chore
  cooking[breakfast/cooking] --> breakfast[breakfast/Breakfast]
  breakfast --> Bit
  breakfast --> chore
  chore --> note[ui/ChoreNote]
  chore --> day[ui/DayNote]
  loading[app/loading] --> title[ui/Title]
  opening[app/Opening] --> title
  chore --> hearing[audio/Hearing]
  hearing --> sounds
```

1. `keyboard` turns held keys into a direction. It lets go of everything when the window loses focus.
   A click or tap goes through `pointing` to `route`, which finds a way round the furniture. Pressing a
   key cancels it.
2. `motion` moves the body: speed, turning, hops and bumping into boxes. It runs in fixed steps of
   1/120 s, so a slow computer gets the same walk as a fast one.
3. `gait` decides where the feet go. A planted foot stays fixed to the floor until it is time to step.
4. `pose` picks what the upper body wants (a mood, a walk, an idle habit). `spring` chases it, which
   is where the wobble in the handle, drawer and arms comes from.
5. `limbs` bends elbows and knees to reach a target, stretching the tubes when it is too far.
6. `face` draws a 24 by 10 grid of dots.
7. The head turns to face the camera, or the thing Bit is touching, so the face stays in view.
   `FollowCamera` moves with Bit and never turns by itself: left on the keys is always left on screen.
8. `Bit` copies all of that onto the model, then plays a step sound for each foot that landed.

## Where things live

| Folder | Holds |
| --- | --- |
| `src/app` | Page shell, loading, settings and saves in the browser's storage, and the stage: the live state everything shares |
| `src/robot` | Bit |
| `src/input`, `src/camera`, `src/audio` | Keys and clicks, camera, sounds made in code |
| `src/world` | The rooms, the doors between them, and what fetches and lets go of rooms |
| `src/game` | The lists of rooms and chores, where the doors are, the rules every chore shares, what a day holds, bolts and skills, and what a save looks like |
| `src/chores` | One folder per chore: goals, rules, what only that chore draws, and the `kit.ts` that hands it to the game. `dirt.ts` and `stains.ts` are shared |
| `src/ui` | Title, June's note, chore note, evening and morning, settings, notices about the save |
| `art/blender` | Scripts that build the models |
| `art/concepts` | Pictures of the models |
| `public/assets` | Files the game downloads |
| `tests` | `*.test.ts` run without a browser, `*.spec.ts` play the built game in Chrome |

State that changes every frame lives on the `Stage` object. State the page shows (mood, drawer, sound)
lives in a small zustand store, so React only renders when one of those changes.

## The model

`art/blender/bit.py` builds Bit from code, using the shape tools in `shapes.py`. Each moving part is its own named object, pointing down
from its joint. The whole robot shares one material:

- The first UV set points each face at one pixel of a strip made from `src/robot/palette.json`.
  Change a colour there and both the game and the Blender pictures follow.
- The second UV set carries baked soft shadow (`bit-ao.webp`).

## The rooms

Each room has a script in `art/blender/`: `kitchen.py`, `living.py`, `bathroom.py`. What they share is in `room.py`: floor
planks, walls round doors and windows, the view outside, a few things found in more than one room, and everything about paint,
baking and export. A room script says where things stand and builds what only that room has. Each writes four things, here for the kitchen:

| File | Holds |
| --- | --- |
| `kitchen.glb` | Four objects: `floor`, `walls`, `furniture`, and `outside` (the view from the window) |
| `kitchen-room-light.webp`, `kitchen-furniture-light.webp` | Soft light, baked. Direct sun is left out |
| `src/world/kitchen-boxes.json` | A box round each piece of furniture |

`src/world/Room.tsx` puts them together, and `Kitchen.tsx` adds what only the kitchen has. The sun is live, so Bit's shadow falls on the floor and
furniture shades Bit. Everything softer comes from the baked images, and the room's live soft light is
switched off so it is not counted twice.

Building a room twice gives the same model twice. The baked light needs that: each corner of the model has its own place in
the light image. Some Blender tools leave faces in a different order on every run, so `in_order` in `shapes.py` sorts them. `export 0`
then rebuilds a model in seconds and keeps its light, as long as no shape has changed.

All rooms share the paints in `src/world/palette.json`. A new paint moves the others in the paint strip, so after adding one
every room has to be exported again. The light images stay right.

The boxes do two jobs: the solid ones stop Bit, and all of them catch clicks, which is far cheaper than
testing every cup and tile. The camera follows Bit on a short leash so the room stays in frame.

Reflections are the expensive part of a surface, so only metal and glossy paint get them. Matte paint uses a
cheaper material. When frames stay slow, `App.tsx` lowers the resolution of the 3D picture a step at a
time, down to three quarters. The page text stays sharp.

`src/camera/SmoothEdges.tsx` softens jagged edges after the picture is drawn. The browser's built-in smoothing
gave slightly cleaner thin lines but cost about 10 ms of a 25 ms frame on built-in graphics.

## Rooms and doors

The rooms stand in a row from right to left: kitchen, living room, bathroom. A door joins the left wall of one to the right
wall of the next. `src/game/house.ts` holds how wide each room is, where its doors are and the way from any room to any other. It draws
nothing, so its rules are tested without a browser.

Every room has the same middle, and only the room Bit is in is drawn. That keeps the camera, the sun and the clicks the same
everywhere, and a new room costs nothing while Bit is somewhere else.

`src/world/Doorman.tsx` looks at the doors on every frame:

1. Within 2.2 m of a door, or when Bit has been sent through it, `rooms.ts` fetches the model and light of the next room.
2. The door is solid until the room is ready. Then it swings open. A tag says where it leads, that it is opening, or that
   it did not open. Clicking the door or walking up to it again is another try, and Bit stays where it is until then.
3. Close to an open door, Bit is drawn to its middle, so nobody has to aim.
4. Past the wall, the screen is covered for 0.15 s. Behind the cover Bit moves to the other side and the new room is
   drawn three times, because the first time is slow. Then the cover lifts and the door shuts behind Bit.
5. A room two doors away is let go: its shapes and pictures leave the graphics memory. The kitchen always stays,
   because the day starts and ends there.

A line on June's note works from any room. The errand remembers the chore, and Bit goes through one door after the other until it gets there.

A door has the colour of the room it leads to. The hall behind it is a small box, painted on the inside only, with a
second box round it in the colour of the background, so it cannot be seen from outside the house.

The living room is furnished but has no chores yet. The floor in front of the windows, the bookcase and the toy box is kept
clear for them, and a test walks Bit to each. The bathroom is still in moving boxes and dust sheets.

## Wiping

The mess is a grid of half-centimetre squares over the worktops, 1,036 by 98. Each square has a colour
and an amount left.

1. Pressing on a worktop gives Bit an errand with `wipe` set. While the button is held, `Bit` puts the cloth
   under the pointer, and `worktop.ts` keeps it off the toaster, the sink and the stove.
2. `robot/wiping.ts` picks the hand and the side steps. The cloth stays beside Bit, never in front of it,
   so its back does not hide the job. Beside the fridge there is no room for that, so Bit works left-handed.
3. `Grime` tells `dirt.ts` where the cloth really went, which is not always where the pointer is. Each square
   loses an amount set by how far the cloth slid over it, so slow and fast computers clean the same,
   and a cloth that lies still cleans nothing.
4. The amounts go to the graphics card as an image. The worktop's own paint mixes the grime in, so it takes the
   same light and shadow as the wood and needs no extra drawing.

The camera leans in during a wipe and goes back three seconds later, or at once if Bit walks off. A
moving camera would slide the cloth along under a still pointer, so the cloth only moves when the pointer does.
The camera aims a little from the cloth towards Bit. That keeps both the job and Bit's whole head in the picture. A
phone screen is narrow, so there it aims between the two of them from further back.

Until the first wipe, a paper tag on the mess says "Hold and drag to wipe". `dirt.heaps()` lists the worst looking places
and `WipeHint` takes the first one that is on screen and not behind Bit. After that it comes back only when Bit
stands near worktops that are still dirty.

At 75% the remaining grime starts to glow. At 95% the rest goes by itself.

`worktop.ts` lists what stands on the worktops by hand. Move something in `kitchen.py` and that list needs the same change.

## Washing up

Five dishes wait in the sink. Pressing the sink gives Bit an errand whose `job` is `dishes`, and it stays there until the last
dish is racked or the player sends Bit away. `dishes/washing.ts` runs one dish at a time and knows nothing about 3D:

| Phase | What happens | Ends when |
| --- | --- | --- |
| `lift` | The dish comes out of the water | It is up |
| `scrub` | The sponge follows the pointer. Each dish has its own `dirt` grid, the same kind the worktops use | It is 95% clean, or the player presses the tap from 60% |
| `soapy` | Waits for the tap | The tap is pressed |
| `rinse` | The dish goes under the water and the suds run off | About a second and a half later |
| `rack` | The dish follows a drag along a path to its slot. A plain click takes it there too | It lands |

- Walking off puts the dish back in the sink, as clean as it was.
- Food on a dish takes nearly twice the rubbing of grime on a worktop, or a small saucer would be clean before the
  player had gone round it once.
- `createRounds` adds up how far the strokes turn. Scrubbing to and fro cancels out, so only circles count.
- Close to the rack the dish slides home by itself. It only chips if it arrives faster than 2.5 m/s.
- `Dishes.tsx` draws all of it and runs before `Bit` in the frame. It tells Bit where to stand (`stage.bench`) and where each
  hand goes (`stage.grips`). The left hand holds the rim and the right one the sponge.
- The camera comes closer than it does for wiping. It turns to the rack while the water is still running, so it stands
  still by the time the player drags.
- `DishHint` puts one tag at a time next to the thing to use. After the first dish it only shows when the player has
  waited four seconds.

## Making breakfast

Pressing the stove, the bowl or the eggs gives Bit an errand whose `job` is `breakfast`. `breakfast/cooking.ts` runs the
recipe and knows nothing about 3D:

| Phase | What happens | Ends when |
| --- | --- | --- |
| `egg` | Bit takes an egg from the box | It is over the bowl |
| `crack` | One press knocks the egg on the rim, the next opens it | It is open |
| `open`, `shells` | The yolk drops in and the shells go back in the box | There are two eggs in the bowl |
| `whisk` | The whisk follows the pointer round the bowl | It has gone 1.6 m through the batter |
| `scoop` | Bit fills the ladle | It is over the pan |
| `pour` | Batter runs for as long as the player holds | The ladle is empty, or the player lets go after at least 0.3 of it |
| `cook` | The side that is down browns | The player flips or serves the pancake |
| `toss` | The pancake turns over in the air | It lands |
| `serve` | Bit tips the pan over the plate | The pancake lands, and Bit scoops the next one |
| `butter` | A piece of butter goes on the third pancake | Bit cheers |

- The first side is golden after 4.5 seconds and the second after 3. A side is pale below 0.85 of that and burnt at twice it.
- A press on the pan, or a drag upwards, flips. A quick drag sends the pancake high. Its speed is measured from the last
  moment the hand was still, so resting on the pan first does not spoil it.
- Pressing the plate or dragging to the right serves.
- Walking off keeps the eggs, the batter and the finished pancakes.
- `moves.ts` says where the pan, tools, pancakes and hands are at each moment. `shapes.ts` builds them, `paints.ts` holds the
  browning, bubbles, swirl and steam, and `Breakfast.tsx` draws them before `Bit` in the frame.
- The camera has its own lens for the stove. On a narrow screen it stands further back, so the face, pan and plate all fit.

## Chores and stars

A chore is a plain object: a name, a fresh `start()` state, a test for when it is `over`, and one goal for each
star. `createRun` in `game/chore.ts` plays it. The chore's code writes what happened into `run.work` and calls
`run.check()`, which hands back any star just earned. Nothing in `src/game` or a `rules.ts` file knows about 3D,
sound or the page.

| Star | Means | On the worktops | At the sink | At the stove |
| --- | --- | --- | --- | --- |
| Done | The job is finished. Always given | 75% clean | All 5 in the rack | 3 pancakes on the plate |
| Neat | It meets the standard in the game plan | 95% clean | No spots, nothing chipped | Every side golden, none pale or burnt |
| Flourish | It was done with style | 8 wipes or fewer. One press is one wipe, if it took something off | Every dish scrubbed once round, one way | Every pancake tossed high |

- Stars come in order, so a sloppy job gets no flourish however quick it was.
- Flourish is decided only when the chore is over, because style can still slip before then.
- On the worktops, a scripted careful player cleaned everything in 2 wipes and a hasty one took 12, which is where the 8 comes from.
- Stars are never taken away, and no rule can fail a chore.
- Turning stars off hides the goals and the bells. The chore plays the same, and the stars are still counted, so
  turning them back on shows what was earned.

### The list of chores

`src/game/chores.ts` has a card for each of the 26 chores: its name, its room, the day it first turns up, the hand
actions it trains and whether it is built yet. `src/game/places.ts` lists the five rooms. Both are plain data.

A built chore hands the game a kit, and the rest of the game never names a chore:

| In the kit | Does |
| --- | --- |
| `rules` | The `Chore` from `rules.ts` |
| `lay` | Lays out the mess and returns what the chore moves about, with a `reset` for the next go |
| `finish` | Leaves everything as it is once the chore is done, for a player who comes back to it |
| `begin` | Sends Bit to it, with `stage.workAt` for a job at the counter or a route of its own |
| `Scene` | What there is to see in the room. Drawn from the start, so the mess shows before Bit gets there |
| `Hint` | The paper tag that says what to do next |

`createStage` makes a run and lays out the mess for every kit: `stage.runs.dishes` is how far the dishes are and
`stage.things.dishes` is the dishes themselves. `App` draws each `Scene` and `Hint`, `DayNote` lists the built
chores, and `stage.begin(id)` starts one.

To add a chore:

1. Make `src/chores/<id>/` with its rules, scene, hint and `kit.ts`, and test the rules in `tests`.
2. Call `showProgress` every frame from the scene: the note shows whichever chore Bit is doing.
3. Add its line to `Built` in `src/chores/kit.ts` and its kit to `src/chores/kits.ts`.
4. Mark its card `built`. `tests/chores.test.ts` fails if the cards, the kits and their names disagree.

## Days

`src/game/day.ts` decides what a day holds.

- `planDay(day)` works the note out from the day number alone, with no chance in it, so a save only has to remember
  the number. It lists the chores that open that day, then the ones that have come up least.
- From day 7 no chore is on three notes in a row. The last day of a chapter names chores that must be done, and keeps
  them off the note the day before unless they open then.
- Chores that are not built are left out. June's own words for a day wait until every chore open by then is built.
- `mayEnd` lets a day end after any three chores on the note, once the named ones are done.
- `clockAt` gives the time in the house. Only finished chores move it on, and it stops at 21:00.

### Evening and morning

`time` in the panel store says which part of the day it is, and `stage.endDay()` starts the way round:

| `time` | What happens | Ends |
| --- | --- | --- |
| `day` | The player plays | "End the day" on June's note |
| `dusk` | A curtain closes. Behind it the morning's mess is laid out, the camera takes a picture of it, and the room is put back as Bit left it | When both are drawn, about two seconds |
| `tour` | The camera glides for 4 seconds while the picture slides away | By itself, or with any key or a tap |
| `evening` | Stars, bolts and June's thank-you | "Good night" |
| `dawn` | A curtain again, with the new day's number. The next mess is laid out behind it | After about two seconds |

- The save is on the next day from the moment the day ends, before anything is shown. Closing the page during the
  evening loses nothing, and a day another tab has already ended is refused like any other old write.
- `camera/Tour.tsx` has the camera whenever it is not `day` and `FollowCamera` has it the rest of the time. The picture
  is copied right after the room is drawn, because the browser forgets it at the end of the frame.
- With less motion asked for, the camera stands still and the picture is swapped for the room after two seconds.
- `world/daylight.ts` has the colours for five times of day and mixes the two nearest. 10:00 is the light the room was
  baked in. The baked images stay the same: the paint multiplies them by a colour. The sun keeps its place, because
  its shadows have to agree with the baked ones.
- A foot further from Bit than any stride could leave it means Bit was put somewhere else, so `gait` moves it along
  without a step.

## Bolts and skills

`withChore` in `src/game/save.ts` adds both when a chore ends. June's note and the evening show the bolts. Nothing shows the skills yet.

- `src/game/bolts.ts`: a chore is worth 10 bolts for done, 15 with neat and 20 with flourish. Doing it again the same
  day pays only for stars that are new.
- `src/game/skills.ts`: every finished chore is practice for the hand actions on its card, also when it is done again.
  A hand reaches levels 2 to 5 after 2, 5, 9 and 14 chores, and is then 6, 12, 18 and 25% easier to use.
- `stage.ease(hand)` gives that as a number from 1 to 1.25. Each kit gets it too, in `lay`. Ask for it at the moment it
  is needed, because it can change while the page is open.

| Hand | What gets easier |
| --- | --- |
| `wipe` | The cloth is wider, in what it cleans and in how it is drawn |
| `scrub` | The sponge is wider, in the same way |
| `aim` | A gentler flick sends a pancake high |
| `carry`, `pour` | Counted, and used by nothing yet |

A skill must never cost a star. A wider sponge has a dish clean in fewer turns, so the flourish asks for fewer turns
by the same amount, and `tests/rewards.test.ts` tries it at 25 hand speeds.

## Saves

A save is one line of JSON under `tidybit.save` in the browser's own storage. It never leaves the player's device.
`src/game/save.ts` says what is in it and reads it back. `src/app/keep.ts` is the only file that touches the storage for it.

- `createStage` loads the save once and puts every finished chore back as done, with its stars. A chore the player
  was halfway through is not in the save, so it starts again.
- `write` in the stage is the only place that saves. A chore that ends calls it, whichever chore it is. Doing a
  chore again can add stars and never takes one away. A new mess is not saved, so a reload brings the finished chores back.
- `turn` goes up by one with each write. A write is refused when the stored turn is the same or higher, because then
  another tab has got as far or further. The page says so and offers to load that progress.
- Text that cannot be read, or that a newer version of the game wrote, moves to `tidybit.save.old` and the player is
  told. If a later visit finds no save and can read that text, it goes on from there.
- When the browser stores nothing, the game plays on and says once that progress will be forgotten.
- Start over, in the settings, asks first. It writes an empty save with the next turn, so a tab left open cannot
  bring the old game back.

## Title, notes and settings

1. `index.html` shows a line of plain text until the code is in, and a link to try again if it does not arrive.
2. `app/loading` counts the bytes of the two models as they arrive and the title's button fills up with them.
   The server does not say how long a packed file is, so the sizes are written down there. After a model is
   rebuilt, a test fails until they are updated.
3. `Opening` marks the room as ready after three drawn frames. Only then can Bit be woken. Until the player
   does, it sends Bit sleepwalking between four spots. This is off for people who ask for less motion.
4. If a model does not load or the browser cannot draw, `Catch` removes the room and the title offers to try again.
5. `DayNote` lists the day's chores and sends Bit to the one that is pressed. Once enough is done it can end the day.
   `ChoreNote` takes its place while Bit works.
6. Bit's moods are in the settings panel, and keys 1 to 8 pick them without opening it. `settings` keeps volumes, sound and stars in the browser's own storage. Odd or missing values go back to the
   start values, and the game plays on when storage is blocked.

## Sound

```mermaid
flowchart LR
  score[score: notes of a bar] --> band[band]
  band --> music((music))
  texture[texture] --> loops[loops]
  body[body] --> effects((effects))
  things[things] --> effects
  loops --> effects
  speak[body: speak] --> voice((voice))
  ambience[ambience] --> room((room))
  music --> mixer[mixer]
  effects --> mixer
  voice --> mixer
  room --> mixer
  mixer --> echo[room echo]
  echo --> out[limiter, speakers]
  mixer --> out
```

`src/audio/sounds.ts` is the only door: the rest of the game calls `sounds.step()`, `sounds.wipe(speed, clean)`
and so on. `buildSounds` takes any audio clock, so a tool can play the game into a file and measure it.

- Loops run all the time at zero volume. Chores send them the hand's speed on every frame.
- The band and the clock on the wall are booked 0.6 s ahead by a timer that does not wait for frames, so music
  keeps time when drawing is slow.
- `Hearing` counts the finished chores and tells the band how many may play. In the evening it is always all of them.
- `score`, `texture` and `room` are plain arithmetic with a fixed seed. The same bar always comes out the same.

The sound list and the rules behind it are in [AUDIO-BIBLE.md](AUDIO-BIBLE.md).

## Limits

| | Limit |
| --- | --- |
| Draw calls | 150 |
| Triangles | 250,000 |
| First download | 15 MB |
| Each further room | 10 MB |
| Bit | 40,000 triangles, 1.5 MB |

`tests/play.spec.ts` and `tests/doors.spec.ts` check the first two in every room on every run.

Measured on 2026-12-23 on a Ryzen 3 7330U laptop with built-in graphics, 1920 by 1080, walking, jogging and
hopping for 8 seconds, with other programs running. Two runs of the kitchen averaged 58.4 and 57.3 frames a
second at full resolution. 95% of frames took 23.1 ms or less and the slowest took 83 ms. The empty test
floor, measured between them, averaged 60.1, so the kitchen is just short of the 60 in the game plan. It draws
170,341 triangles in 62 draw calls.

Wiping was measured the same day in Chrome without a window, so compare it only with its own idle runs. Four runs of
7 seconds of fast strokes averaged 50.9 to 59.7 frames a second, against 58.5 to 60.1 standing idle. Three later runs
with the chore note on screen averaged 58.0 to 60.1 wiping and 60.1 to 60.2 idle. On 2026-12-24, with the hint added, two runs averaged 59.8 and
59.9 wiping. Later that day, on battery, seven
runs averaged 36 to 56 wiping. The version before the hint, measured in turn with it, got 43 to 45 against 45 to 56, so
the hint is not what slows it down. The final camera has not been measured on mains power yet.

The dishes bring the kitchen to 230,595 triangles in 80 draw calls. They were measured on 2026-12-24 on battery, with other
programs keeping the processor at 100%, so only the comparison counts: wiping averaged 37.9 frames a second both with
the dishes and in the version before them, and washing averaged 42.7. The dishes have not been measured on an idle
computer yet.

Breakfast brings it to 247,499 triangles in 101 draw calls at the end of a run, so the kitchen is close to its limit and
anything new has to replace something. Measured on 2026-12-24 at 1920 by 1080, plugged in, with a render running on the same
computer: 59.3 frames a second standing at the stove and 60.2 whisking. The version before it, measured just before and
just after, averaged 59.5 and 46.7 standing in the same place, so the other program can cost more than breakfast does.

The door adds 1,528 triangles to the kitchen, which leaves it about 1,000 short of the limit at the end of a run. Measured on 2026-12-25,
walking through every door:

| Room | Triangles | Draw calls | Download |
| --- | --- | --- | --- |
| Kitchen, idle | 246,723 | 96 | comes with the game |
| Living room, unfurnished | 107,235 | 66 | 0.6 MB |
| Living room, furnished (2027-01-01) | 147,807 | 66 | 2.0 MB |
| Bathroom, unfurnished | 105,627 | 65 | 0.8 MB |

At 1920 by 1080 the living room ran at 58.2 and 59.4 frames a second and the bathroom at 60.0, with other programs keeping the
processor at 100%. The kitchen got 48.1 and 54.2 in the same run. In a calmer moment, at 1440 by 810 and in turn with the version
before the doors, it averaged 58.8 and 60.0 against 60.2 both times.

The furnished living room was measured on 2027-01-01 at 1920 by 1080 in a hidden browser window: 59.4 and 60.0 frames a second. The
bathroom ran at 60.0 and the kitchen at 59.7 and 60.0 in the same walk, all at full sharpness. That leaves about 100,000 triangles for
what the living-room chores bring.

After 20 trips to the bathroom and back the graphics memory holds no more shapes or pictures than after 2.

### Release check of phase 1

Done on 2026-12-24 on the laptop above, plugged in, in Chrome.

| | Limit | Result |
| --- | --- | --- |
| Frames a second at 1920 by 1080 | 60 | 59.8 and 60.0 idle, 56.2 and 60.0 walking, 59.7 and 58.9 jogging |
| First download | 15 MB | about 2.3 MB |
| Draw calls | 150 | 95 idle, 85 at the stove |
| Triangles | 250,000 | 245,195 idle, 212,213 at the stove |
| One chore | 2 minutes | worktops 75 s, dishes 47 s, breakfast 64 s |

- The speed was measured on the local build and holds only while the computer has time to spare. With other programs
  keeping the processor at 70 to 100%, runs of the published site averaged mostly 37 to 60 frames a second, and one
  stretch of 15 seconds fell below 10. The picture was then 1,680 pixels wide or less, because the game lowers its
  sharpness by itself. The published site has not been measured at full sharpness on a quiet computer.
- A script with a mouse played the chores, from the title to June's thank-you. It knows where everything is, so it says
  nothing about how long a first-timer needs.
- No real phone was tried. A phone-sized window in Chrome was.

The play-through found one fault. The title slides away downwards and left 337 pixels under the page. The browser could
scroll there by itself to show a button that was still sliding in, and the whole game sat too high. `.page` now clips
what hangs over its edge, and a test tries to scroll it.

For about 3 seconds during a release the page can name code that is not there yet. It was seen in 2 of 49 looks while this
check was published. A player who arrives then gets the "tidybit did not load" message and can try again. For the same
reason hashed files are not kept for a year: a "not found" answer could be kept as long.
