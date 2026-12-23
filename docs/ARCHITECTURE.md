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
  motion --> gait[robot/gait]
  gait --> limbs[robot/limbs]
  pose[robot/pose] --> springs[robot/spring]
  springs --> limbs
  limbs --> Bit[robot/Bit]
  face[robot/face] --> Bit
  motion --> camera[camera/FollowCamera]
  Bit --> sounds[audio/bitSounds]
  Bit --> puffs[world/Puffs]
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

## Limits

| | Limit |
| --- | --- |
| Draw calls | 150 |
| Triangles | 250,000 |
| First download | 15 MB |
| Bit | 40,000 triangles, 1.5 MB |

`tests/play.spec.ts` checks the first two on every run.

Measured on 2026-12-23 on a Ryzen 3 7330U laptop with built-in graphics, 1920 by 1080, walking, jogging and
hopping for 8 seconds: 59 frames a second on average. 95% of frames took 18.1 ms or less and the slowest
took 71 ms. That is the test floor only; the kitchen gets its own measurement.
