# Art bible

## Bit

A portable radio from the 1970s that grew arms and legs.

![Bit from the front and side](../art/concepts/bit-three-quarter.png)

- The body is one rounded box in persimmon enamel. Everything else is smaller and quieter than the body.
- The face is a dark screen of 24 by 10 round dots, set high. Eyes are solid shapes. No pupils, no colour.
- A carry handle on top, a wooden drawer in the belly, a speaker and a wind-up cable on the back.
- Arms and legs are tubes that stretch when Bit reaches too far. Boots are big, round and cobalt.
- Bit never talks. Feeling comes from the eyes, the arms, the lean of the body and short sounds.

## Colours

| Name | Value | Where |
| --- | --- | --- |
| Persimmon | `#FF5A1F` | Bit, main buttons |
| Cobalt | `#1769E0` | Arms, boots, dial |
| Cream | `#F4F1E8` | Header and panels |
| Ink | `#1B1A18` | Text, hairlines, wordmark |
| Sage | `#7F8F78` | Rooms and furniture |
| Oak | `#C98F55` | Wood |

The paints on Bit are in `src/robot/palette.json`. In the finished rooms persimmon belongs to Bit:
furniture stays out of it so the player can always find the robot.

## Wordmark

`tidybit`, lowercase, drawn as our own strokes in `src/ui/Wordmark.tsx`. The two dots over the i's are
Bit's eyes, and they blink. Ink on a light background. No outline, shadow or tilt.

## Type

- Hanken Grotesk for sentences and buttons
- M PLUS Rounded 1c for labels and keys

## Page

Flat panels, 1 px ink lines, 10 px corners on buttons. No shadows and no glass. The 3D room fills the
window, and the page sits on its edges.

## Light

One warm sun from the front left, a soft sky, and baked shadow in the corners. Colours stay clean in the
shade.
