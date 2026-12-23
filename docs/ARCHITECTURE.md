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
  Bit --> sounds[audio/bitSounds]
  Bit --> puffs[world/Puffs]
  Bit --> grime[world/Grime]
  grime --> dirt[world/dirt]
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
| `src/app` | Page shell, and the stage: the live state everything shares |
| `src/robot` | Bit |
| `src/input`, `src/camera`, `src/audio` | Keys and clicks, camera, sounds made in code |
| `src/world` | The place Bit stands in |
| `src/ui` | Wordmark |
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

## The kitchen

`art/blender/kitchen.py` builds the room the same way and writes four things:

| File | Holds |
| --- | --- |
| `kitchen.glb` | Four objects: `floor`, `walls`, `furniture`, and `outside` (the view from the window) |
| `kitchen-room-light.webp`, `kitchen-furniture-light.webp` | Soft light, baked. Direct sun is left out |
| `src/world/kitchen-boxes.json` | A box round each piece of furniture |

`src/world/Kitchen.tsx` puts them together. The sun is live, so Bit's shadow falls on the floor and
furniture shades Bit. Everything softer comes from the baked images, and the room's live soft light is
switched off so it is not counted twice.

The boxes do two jobs: the solid ones stop Bit, and all of them catch clicks, which is far cheaper than
testing every cup and tile. The camera follows Bit on a short leash so the room stays in frame.

Reflections are the expensive part of a surface, so only metal and glossy paint get them. Matte paint uses a
cheaper material. When frames stay slow, `App.tsx` lowers the resolution of the 3D picture a step at a
time, down to three quarters. The page text stays sharp.

`src/camera/SmoothEdges.tsx` softens jagged edges after the picture is drawn. The browser's built-in smoothing
gave slightly cleaner thin lines but cost about 10 ms of a 25 ms frame on built-in graphics.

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

At 75% the remaining grime starts to glow. At 95% the rest goes by itself.

`worktop.ts` lists what stands on the worktops by hand. Move something in `kitchen.py` and that list needs the same change.

## Limits

| | Limit |
| --- | --- |
| Draw calls | 150 |
| Triangles | 250,000 |
| First download | 15 MB |
| Bit | 40,000 triangles, 1.5 MB |

`tests/play.spec.ts` checks the first two on every run.

Measured on 2026-12-23 on a Ryzen 3 7330U laptop with built-in graphics, 1920 by 1080, walking, jogging and
hopping for 8 seconds, with other programs running. Two runs of the kitchen averaged 58.4 and 57.3 frames a
second at full resolution. 95% of frames took 23.1 ms or less and the slowest took 83 ms. The empty test
floor, measured between them, averaged 60.1, so the kitchen is just short of the 60 in the game plan. It draws
170,341 triangles in 62 draw calls.

Wiping was measured the same day in Chrome without a window, so compare it only with its own idle runs. Four runs of
7 seconds of fast strokes averaged 50.9 to 59.7 frames a second, against 58.5 to 60.1 standing idle.
