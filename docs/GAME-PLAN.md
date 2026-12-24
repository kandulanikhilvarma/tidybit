# tidybit: game plan

Status: approved on 2026-12-23. Phase 1 is built and was checked for release on 2026-12-24. Phase 2 has a [plan](superpowers/plans/2026-12-25-phase-2.md) and has not started.
Date: 2026-12-23

## 1. The game in short

You are **Bit**, a tall house robot on its first job. You walk around a warm, sunlit home and do every chore by hand: wash up, cook, mop, fold, water the garden, walk to the shop and carry the groceries back. Each chore leaves the home visibly better. Stars reward doing it neatly and with style. Nobody loses.

**Runs on:** web browsers first, then Android and iPhone from the same code.

**Why it should work:** cleaning is satisfying when you can see, hear and feel the change. Everything below serves that moment.

### Decided by you

- Original robot, logo and world, in the spirit of the Tuesday Labs site
- Name: tidybit
- You drive the robot directly, in third person
- Cozy: no failing, no forced timer, up to 3 optional stars
- Public GitHub repo with visuals, structure and architecture, and no AI credit lines in commits

### Goals

1. Moving Bit is fun even with no chore to do.
2. The title screen makes people stop and look.
3. A new player finishes a first chore within 2 minutes, without a wall of text.
4. Runs smoothly on an ordinary laptop, including the one it is built on.

### Not in this version

Online multiplayer, accounts, real-money purchases, ads, user-made houses.

### What would count as failure

- It looks like a copy of Voxel or the Tuesday Labs brand.
- Chores feel like holding a button and watching a bar fill.
- It looks great in screenshots and stutters in play.

## 2. Ways to build it

| Option | Good | Bad | Verdict |
|---|---|---|---|
| **Three.js in the browser, wrapped as an app** | Opens from a link, small download, one codebase for web and phones, works on this PC | We build more game tooling ourselves | **Chosen** |
| Godot 4 | Proper game editor, free, light | Heavier web download, weaker web rendering, harder to match the website-style interface | Backup |
| Unreal Engine 5 | Best raw graphics | No official web export since UE4; the editor needs far more than this PC's 5.9 GB memory | Ruled out |

This PC: Ryzen 3 7330U, integrated Radeon graphics, 5.9 GB memory, 142 GB free disk. If the game runs well here, it should run well for most players.

**About "highest resolution":** the picture renders at the screen's native sharpness, with text and logo as vectors so they stay crisp at any size. Soft, realistic light is calculated ahead of time in Blender and stored in the textures. The target is a high-end animated film made with toys, not a photograph. A photo-real kitchen like the website's hero image is not realistic for a game in a browser.

## 3. Bit, the robot

Bit has to be recognisable from its shadow and must not be mistaken for Voxel. Voxel is a tall yellow box with pink arms, bent legs and two square LED eyes. Bit is different in shape, colour and face.

| Part | Design | Why |
|---|---|---|
| Body | One slim rounded shell, like a 1970s portable radio. Almost 190 cm tall | Friendly, readable at phone size |
| Colour | Persimmon orange enamel, cream front plate, cobalt blue sleeves and feet, small scuffs at the edges | Matches the interface colours |
| Face | Dark glass strip with a 24 x 10 dot display. Eyes, moods and icons are drawn in dots | Many expressions, very cheap to draw |
| Handle | A carry handle on top that tilts like an eyebrow | Shows mood from any distance |
| Belly drawer | A real drawer that slides out | It is the inventory: keys, spoons and lost socks go in it |
| Arms | Telescoping, with soft three-finger mitts | Reaches high shelves; good comedy |
| Legs and feet | Two long legs with visible knees, chunky rubber boots | Clear footsteps, planted stance |
| Tools | Mitts click off and swap for sponge, mop, whisk, shears, hose | Every chore has its own look and sound |

**Personality:** earnest, proud, slightly clumsy. Loves a mess. Never talks in words.

**Moods:** curious, focused, proud, startled, sleepy, embarrassed, delighted, low battery.

### Movement

- Responds to input within 100 ms. Starts and stops with weight.
- Walk, jog, skid-turn, hop, climb a stool, crouch, reach, push, carry one-handed, carry two-handed, slip on wet floor.
- Feet lock to the ground so they never slide. Hands reach for the actual object, wherever it is.
- The body bobs and leans on a spring. The drawer rattles when you run.
- Carried items matter: a full soup pot sways, a tall stack of plates wobbles.
- Left alone, Bit looks around, polishes its own handle, tries a small dance, or naps.
- Bit is made of rigid parts, so it needs no skin deformation. That is cheap to run and always looks clean.

## 4. The home and every chore

Eight places. Each opens as you progress and has its own light, sound and colour accent.

| Place | Chore | What your hands do | Neat means |
|---|---|---|---|
| **Kitchen** | Wash dishes | Scrub in circles, rinse, rack | No spots, nothing chipped |
| | Wipe counters | Sweep the cloth, follow the grime | 95% or more clean |
| | Make breakfast | Crack, whisk, pour, flip | Golden, not burnt |
| | Cook dinner | Chop to a rhythm, stir, season | Right order, right heat |
| | Bake bread | Knead, shape, time the oven | Good rise and colour |
| | Put groceries away | Sort to fridge, freezer, shelf | Everything in its place |
| | Take out rubbish | Tie, carry, sort recycling | Right bin, no drips |
| **Living room** | Tidy toys and books | Carry, throw, shelve | Everything home |
| | Vacuum | Steer, lift rugs, get corners | 95% or more clean |
| | Dust shelves | Reach, do not knock things over | Nothing fallen |
| | Plump cushions | Punch and set | All upright |
| | Clean windows | Squeegee in straight pulls | No streaks |
| **Bathroom** | Scrub the tub | Foam, scrub, rinse | It shines |
| | Mirror | Spray and wipe | No smears |
| | Mop the floor | Mop your way out of the room | No footprints left |
| | Unclog the drain | Pull, twist, react | Water runs |
| | Restock towels | Fold and stack | Edges line up |
| **Bedroom** | Make the bed | Pull corners, smooth, place pillows | No creases |
| | Put clothes away | Hang or fold by type | Right drawers |
| | Lay out tomorrow's outfit | Match to weather and note | Fits the note |
| | Breakfast in bed | Balance a tray on the stairs | Nothing spilled |
| **Laundry** | Sort the wash | Toss by colour and fabric | No pink shirts |
| | Run the machine | Load, dose, set the dial | Right programme |
| | Hang out washing | Peg along the line | Evenly spaced |
| | Iron | Glide, never stop too long | Flat, no scorch |
| | Pair socks | Memory match | All paired |
| **Garden** | Water plants | Aim the hose, watch the soil | Each plant's level |
| | Mow the lawn | Drive clean stripes | Straight stripes |
| | Pull weeds | Grip, wiggle, pull | Roots come out |
| | Plant and harvest | Dig, sow, return on later days | Ready to pick |
| | Rake leaves | Pile up, then jump in | One pile |
| **Street and shop** | Buy groceries | Follow the list, squeeze fruit, pay | List and budget met |
| | Collect post and parcels | Stack and carry | Nothing dropped |
| | Walk the bins to the kerb | Push and steer | Lined up |
| **Hall and personal care** | Find lost things | Follow clues, check the drawer | Found |
| | Pack the day bag | Fit items in the space | All items fit |
| | Tea and reminders | Brew to taste, bring on time | How they like it |

That is 37 chores. They share eight hand actions (wipe, scrub, carry, sort, pour, cut, aim, steer), so each new chore is mostly new content and not new code.

**Who lives here:** June, a retired trumpet player, and Crumb, a cat who causes about a third of the mess. At first June appears only through handwritten notes on the fridge. She arrives in person in phase 3.

## 5. How a day plays

```
Morning   Bit boots up. A note on the fridge lists 5 chores.
Choose    Pick any 3. The other 2 are extra credit.
Do        8 to 15 minutes, any order, no timer pressure.
Surprise  One small event: Crumb knocks over a plant, rain hits the washing.
Evening   The camera glides through each room, before and after.
Reward    Stars, bolts, a thank-you note. Spend or save.
```

### Stars, per chore

1. **Done:** you finished. Always awarded.
2. **Neat:** you met the "neat" line in the table.
3. **Flourish:** you did it with style. Examples: no drops, a clean combo, a good throw, finishing under a relaxed target time.

### Progress

- **30 days in 5 chapters.** Each chapter opens new places and ends in a set piece: a dinner party, a storm, a garden fair, a big spring clean, June's concert at home.
- **Bolts** are the only currency. You earn them by playing. They cannot be bought.
- **Skills:** each of the 8 hand actions levels from 1 to 5 as you use it. Higher levels feel better to use: wider wipes, steadier trays, longer reach.
- **Workshop:** paints, boots, handles, face styles, tool skins, and useful upgrades such as a bigger drawer or a spring jump.
- **Home:** furniture, wallpaper and plants that stay in the house.
- **Lost and found:** 40 hidden objects, each with a one-line story.
- **Free day:** any place, any chore, no goals.
- **Daily mess:** one shared challenge a day, the same for everyone. Missing a day costs nothing.

### What makes it satisfying

- Dirt comes off exactly where you wipe, and the clean surface catches the light.
- Remaining dirt glows softly at the end so nobody hunts for the last speck.
- A clear chime at 100%, and Bit does a small proud pose.
- Things snap into place with a soft click and slight pull.
- Every chore visibly changes the room, and the room stays changed that day.

### What we learn from great games

| Game | Lesson |
|---|---|
| Chibi-Robo! | A small robot helping a household can carry a whole story |
| PowerWash Simulator | Precise dirt removal and a completion chime are enough reward |
| Unpacking | Objects tell you about a person without dialogue |
| Overcooked | Kitchen steps flow when stations are clear at a glance |
| Astro Bot | Every surface should react, look and sound different |
| Animal Crossing | Short days and a home you shape bring people back |

Lessons only. No characters, levels, art or music are copied.

## 6. Sound

Sound is half of the satisfaction, so it is built with each chore and not added at the end.

- **Bit's voice:** short tones from a five-note scale, bent upward for questions and downward for worry. Always in key with the music.
- **Body:** boot steps for wood, tile, rug, grass, gravel and wet floor; servo hum that follows speed; drawer slide and rattle.
- **Chores:** each has a start, a loop that follows your hand speed, and a finish. Scrubbing gets squeakier as the surface gets cleaner.
- **Rooms:** the bathroom rings, the bedroom is soft and quiet, the garden is open air. The same step sounds right in each.
- **Ambience:** fridge hum, clock, street through the window, birds, rain. Changes with time of day.
- **Music:** warm small-band sound: upright bass, brushes, electric piano, muted trumpet. It starts sparse, and each finished chore adds an instrument, so by evening the full band plays.
- **Controls:** separate sliders for music, effects, voice and ambience, plus captions for important sounds.

Sources: our own synthesised sounds, plus recordings under a CC0 licence, each listed in `CREDITS.md`.

## 7. Look and interface

The site's design language, translated into a game, with our own logo, words and pictures.

| Element | Choice |
|---|---|
| Colours | Persimmon `#FF5A1F`, cobalt `#1769E0`, cream `#F4F1E8`, ink `#1B1A18`, sage `#7F8F78`, oak `#C98F55` |
| Headings | Hanken Grotesk, large and tight |
| Labels | M PLUS Rounded 1c, small capitals, thin rule beneath |
| Shapes | 10 px corners, flat fills, hairlines, no shadows or glass effects |
| Layout | Four-column grid, edge to edge |

Both fonts are free alternatives to ABC Diatype. Their licences are confirmed before they go in the repo.

**Logo:** heavy lowercase letters drawn from scratch as a vector. "tidybit" has two letter i's, so their two square dots are Bit's eyes. They blink, look at the pointer, and squint when you press Play.

**Title screen:** the kitchen is live 3D. Bit potters about behind the giant logo and reacts to the pointer.

```
 SPILL IT      + | LEAVE IT      + | DROP IT       + | LOSE IT       +
 ----------------+-----------------+-----------------+----------------
 JUNE'S HOUSE      DAY 4, 08:12 AM                     A GAME ABOUT CHORES
 ---------------------------------------------------------------------

   t i d y b i t        (full width, Bit walking behind the letters)

 Good morning,
 Bit ->

 [ CONTINUE ]                                     [ NEW DAY          ]
```

**In play:** almost nothing on screen. The chore list is a paper note you can pull up. Prompts sit next to the object. Percent clean appears only while you clean.

**Controls**

| | Computer | Gamepad | Phone |
|---|---|---|---|
| Move | WASD | Left stick | Left thumb |
| Look | Mouse | Right stick | Drag right side |
| Use hands | Left click and move | Right trigger and stick | Drag on the object |
| Grab or drop | E | A | Tap |
| Hop | Space | B | Button |
| Note | N | Y | Tap the note |

**Comfort:** remappable keys, hold or toggle, one-handed mode, reduced motion, larger text, colour-blind safe hints, sound captions.

## 8. How it is built

| Job | Tool | Reason |
|---|---|---|
| 3D | Three.js with React Three Fiber | Mature, large community |
| Drawing mode | WebGL 2 | Reaches the most phones and older laptops; our lighting is precalculated, so WebGPU adds little |
| Physics | Own code for Bit; Rapier when loose objects need it | Bit moves the same on every computer |
| Code | TypeScript, React, Vite, Zustand | Type-safe, quick to test |
| Models, rig, light | Blender 5.3, driven by scripts | Already installed; every model can be rebuilt from the repo |
| Sound | Web Audio directly | Needed for room echo and speed-following loops |
| Saves | On the player's device | No account, no personal data |
| Phone app | Capacitor | Same code as the web version |
| Hosting | Vercel | Free tier, a live link for each update |
| Tests | Vitest and Playwright | Rules checked in code, real browser checks for play |

Game rules (stars, days, chores, saves) live apart from the 3D code. They can be tested without drawing anything.

### Performance limits

| | Limit |
|---|---|
| Frame rate on this PC | 60 fps at 1080p on Medium |
| Frame rate on a mid-range phone | 30 fps or better |
| First playable download | 15 MB or less |
| Each further place | 10 MB or less |
| Draw calls per view | 150 or fewer |
| Triangles per view | 250,000 or fewer |

Only one place is loaded at a time, plus its neighbour. If frames drop, resolution lowers slightly before anything else does.

### Repository

```
tidybit/
  README.md            what it is, screenshots, how to run
  LICENSE              MIT for code
  LICENSE-ASSETS       CC BY 4.0 for art and sound
  CREDITS.md           every outside sound and font
  docs/
    GAME-PLAN.md       this file
    ARCHITECTURE.md    diagrams of how the parts connect
    ART-BIBLE.md       Bit, rooms, colours, logo rules
    AUDIO-BIBLE.md     sound list and rules
    CHORES.md          how to add a chore
  art/
    blender/           scripts that build models and bake light
    logo/              vector sources
    concepts/          sketches and turnarounds
  public/assets/       finished models, textures, sound
  src/
    app/               start-up, loading, routes
    game/              pure rules: days, stars, bolts, skills, saves
    chores/            one folder per chore
    robot/             movement, reach, moods, tools
    world/             places, props, dirt, light
    camera/            follow camera, evening tour
    audio/             mixer, room echo, voice, music layers
    input/             keyboard, gamepad, touch
    ui/                title, note, workshop, settings
  tests/               rules, browser play-through, speed check
```

Commits carry your name only.

## 9. Build order

Each phase ends with something you can play. You approve before the next one starts.

**Phase 1: one perfect kitchen.** Repo, Bit with full movement, the kitchen, 3 chores (dishes, counters, breakfast), stars, sound, title screen, live web link.
*Done when:* it holds 60 fps on this PC, a first-timer finishes a chore in 2 minutes, and you enjoy just walking around.

**Phase 2: the whole house.** Living room, bathroom, bedroom, laundry, day cycle, bolts, workshop, skills, saves. Chapters 1 to 3.
*Done when:* days 1 to 18 play from start to finish.

**Phase 3: outside, and company.** Garden, street, shop, hall, June, Crumb, weather. Chapters 4 and 5, lost and found, daily mess.
*Done when:* all 37 chores and all 30 days work.

**Phase 4: phones and polish.** Touch tuning, Android and iPhone apps, comfort options, full music, trailer and store pictures.
*Done when:* the app runs on a real phone and passes store checks.

Phase 1 is deliberately small. If the kitchen is not fun, more rooms will not fix it.

### Main risks

| Risk | Answer |
|---|---|
| Art made by scripts looks plain | Bit and the kitchen get the most time; you review pictures of Bit before the room is built |
| Too big to finish | Every phase can stand alone as a release |
| Light calculation is slow on this PC | Bake one place at a time at modest size, overnight if needed |
| Looks too close to Voxel | Side-by-side check of shape, colour and face before release |

## 10. What is needed from you

**For phase 1**

| Item | Status |
|---|---|
| GitHub login | Ready; `tidybit` is free on your account |
| Blender 5.3 | Installed |
| Node, pnpm, git | Ready |
| ffmpeg (free, prepares sound files) | Installed |
| Three.js debugging plugin (parallax-threejs) | Optional, helps find graphics faults |
| Vercel account connection | Connected; needs your OK to publish the live link |

**Later, for the phone apps**

- Android: Android Studio (free) and a Google Play developer account
- iPhone: a paid Apple Developer account, and a Mac or a cloud build service

Not needed: Unreal, Unity, paid 3D generators.
