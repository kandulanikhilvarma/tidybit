# Art bible

## Bit

A 1970s portable radio that grew up tall: almost 1.9 m to the top of the head, and nearly half of that is leg.

![Bit from the front and side](../art/concepts/bit-three-quarter.png)

- The body is a slim rounded box in persimmon enamel. Long cream legs, cobalt wellington boots and rubber
  gloves: dressed for the washing-up.
- The face is a dark screen of 24 by 10 round dots that wraps round the front of the head. Eyes are solid
  shapes. No pupils, no colour.
- The head turns to the player most of the time. If the face is hidden, something is wrong.
- A carry handle on the head, a wooden drawer in the belly, a speaker, and a wound-up cable on the back.
- Joints are dark with steel caps. Arms stretch on steel tubes when Bit reaches far.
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
furniture stays out of it so the player can always find the robot. The paints of the rooms are in
`src/world/palette.json`.

## The kitchen

![The kitchen](../art/concepts/kitchen.png)

Sage cupboards, oak worktops, a cream fridge, and one loud thing: the cobalt stove. A row of cobalt tiles
ties it to Bit's gloves and boots. Shapes are chunky with soft edges, and things look used: a towel on the
door, notes on the fridge, a pet's bowls by the wall. The front of the room is open, like a stage set.

## The living room

![The living room](../art/concepts/living.png)

June played the trumpet for a living, and this room shows it: the trumpet on its stand, a music stand with a tune still on it, records
under the player. The trumpet is the brightest metal in the room. Sage boards run round the walls, so the room belongs with the
kitchen next door. The big thing here is the teal sofa, dark enough that Bit stands out in front of it. Butter yellow comes
back in the lamp, the pouffe and the blanket. Shelves have gaps and the toy box is empty: the chores fill them.

## Dishes

![Bit scrubbing a plate](../art/concepts/dishes.png)

Cream plates with one painted band each: cobalt for plates, butter for saucers, sage for the bowl. They are a
little larger than real ones, because the player looks at them across a whole robot. Foam is chunky, like the
clouds outside. The sponge rests beside the dish between strokes, so what is left to scrub stays in view.

![Bit tossing a pancake](../art/concepts/breakfast.png)

Breakfast is a cream bowl with a teal outside, a black iron pan and a folded coral cloth with the whisk and ladle on it.
Colour tells the player when to act: batter is pale cream, golden is close to the wood, burnt is nearly black. Eggs,
whisk and pancakes are larger than real ones, and Bit holds them in its fingertips so the glove does not hide them.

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
