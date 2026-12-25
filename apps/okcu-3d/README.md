# Sallanan Okçular 3D (`apps/okcu-3d`)

The existing game `games/okcu` drawn in side-view 3D. **The rules are not copied**: this app
imports the simulation straight from `games/okcu/src/sim` (aliases `@sim/*`, and `@okcu/*` for
other Phaser-free files of the game) and only replaces the drawing (three.js instead of Phaser).
The goal is the same game, same feel, same information on screen, in 3D with characters of its own.

## Run and check

```text
npm run dev -w apps/okcu-3d          # http://localhost:5180 (usually already running; do not start a second one, do not stop it)
npx tsc -p apps/okcu-3d/tsconfig.json   # typecheck (strict, noUncheckedIndexedAccess)
cd apps/okcu-3d && node tools/shot.mjs --url "http://localhost:5180/?seed=5&auto=1" --out shots/x --at 2,6
```

`tools/shot.mjs` takes headless screenshots (software WebGL, so judge looks, not frame rate) and
prints module failures and console errors; read its header for `--eval`, `--clip`, `--size`.
`tools/cila-shots.mjs` captures the menus' motion moments (a level-up, coins flying to the counter, the
result card, the tabs arriving) frozen at exact times into `tools/out-cila/`; `src/ui/juice.ts` holds the
shared motion pieces they show. `tools/cila-play.mjs` takes a burst of in-play frames from the moment a
condition on the world turns true (its header shows how to push an event into `w.events` to stage a moment).
URL switches are listed at the top of `src/main.ts` (`seed`, `wave`, `chapter`, `bow`, `armor`,
`auto`, `off`, `speed`, `angle`). `window.__okcu3d` exposes `w` (the world), `game`, `stage`, `shoot()`,
`skip()`.

Camera angles (`src/view/angles.ts`, applied in `src/view/stage.ts`): Side, Angled and Low are eye
offsets of the lens-shift camera, so the gameplay plane, `toScreen` / `toLogical` and the DOM overlay
are the same on all three; the HUD's camera button (top left in play) cycles them and the choice is
kept in localStorage (`oyun:okcu-3d:angle`), `?angle=side|angled|low` overrides it. The backdrop is
authored for the Side eye, so the stage shears its root group (`okcu-backdrop`) against the eye
offset and it looks the same on every angle; a new backdrop layer needs nothing extra as long as
it hangs under that root. `tools/acilar-shots.mjs` takes the same frozen moment on every angle
(`shots`), prints how far the plane moved between angles and the `toLogical(toScreen(p))` round
trip (`measure`), exercises the button (`button`) and stages the two cinematic swings (`cine`),
into `tools/out-acilar/`.

Modes (the Events tab, `src/ui/events.ts`): **Blitz** and **Boss Rush**. Their rules, numbers and
what a mode run may write to the save are the simulation's (`games/okcu/src/sim/modes.ts`,
`createWorld({ mode })`, tests in `games/okcu/tests/unit/modes.test.ts` and `modes-3d.test.ts`); the
app only starts them (`Game.startRun({ mode })`, `Game.mode`), draws the Blitz clock and score in
the HUD, and shows the result card with the mode's score and best (`RunResult.mode`). They are
played on a seventh arena theme that is in no chapter, Sunset Canyon (`src/view/arena/themes.ts`:
the arena's theme tables are the game's six plus this one; views pick the theme by `w.theme`,
never by the wave). `?mode=blitz|bossrush` opens a mode directly as a test run (the save is left
alone), `?mode=bossrush&boss=N` (1 … 6) starts the rush at that boss, and `window.__okcu3d.bot(true)`
turns the aim bot on after the page has loaded. `tools/modlar-shots.mjs` plays both modes from the
Events tab on a seeded save and captures the cards, the clock, the result cards and the arena
(`--angle angled|low`, `--lang tr`) into `tools/out-modlar/`.

The 2D game is the reference for how everything should look and move:
`npm run dev -w games/okcu -- --port 5173` runs it if you want reference screenshots.

## Layout and ownership

| File | What |
|---|---|
| `src/main.ts` | world, clock, drag → shot mapping, module wiring, test hook |
| `src/contract.ts` | the interfaces between parts (`Stage`, `Frame`, `Module`, `ArchersView`, `BowHandle`, `FxView`, `Game`) |
| `src/coords.ts` | simulation px ↔ scene metres. Always convert through it |
| `src/assets.ts` | loads the archers' parts from `public/assets/archer.glb` |
| `src/view/stage.ts` | renderer, camera, lights, shadows, shake, screen mapping, camera angles |
| `src/view/duelcam.ts` | the duel's camera |
| `src/view/angles.ts` | the camera angles' eye offsets, glide and cinematic swing, the lens-shift maths (pure) |
| `src/view/arena.ts` | sky and backdrop per theme, ledges, walls, movers and ropes, props, plates, targets, apples |
| `src/view/arena/themes.ts` | the arena themes: the game's six worlds and the modes' Sunset Canyon |
| `src/view/archers.ts` | one puppet per archer: pose, face, hit bulge, weapon |
| `src/view/rig.ts` | carries the model's segments onto the ragdoll points, bends the elbows, swings the cape, scarf and headband |
| `src/view/archers/looks.ts` | who wears what in which colours; joins the parts into one mesh; the archers' material |
| `src/view/archers/outfit.ts`, `gear.ts` | what is carried: shield, staffs, ward, weak-spot ring; bows and the other weapons |
| `art/archer.py`, `art/lib.py` | the archers' model, built in Blender from code |
| `src/view/arrows.ts` | arrows, bombs, orbs, trails |
| `src/view/fx.ts` | event effects, damage numbers, slow motion, shake requests |
| `src/view/bowglow.ts` | the bow's glow by level |
| `src/ui/*` | DOM HUD, menus, cards, result, aim line, sound (see "The interface") |

## The interface

The menus are a tournament ground on the floating islands, built of real materials:

- **`ui/theme.ts` is the only source of colours and materials.** Oak boards with iron bolts carry
  content, navy cloth with a stitched hem carries what hangs (banners, plates, the pavilion behind the
  tab pages), gold leaf is for the one main action of a screen, painted wood for the other buttons
  (blue; green means "watch an ad"), wax seals for counts. A screen imports the recipes and only lays
  things out; it never writes a new colour of its own.
- `ui/texture.ts` draws the grain, planks, weave and gold leaf once at start (no image files);
  `ui/icons.ts` holds the glyphs (SVG, no emoji); `ui/kit.ts` the shared pieces (heading on a rope,
  segments, scroller, ropes, arrow, target face); `ui/juice.ts` the motion: `hang` (a board comes down
  its ropes), `unfurl` and `sway` (cloth), `shineLoop`, `flyTo` (coins into the purse), `cloudSweep`
  (a chapter change).
- `ui/voice.ts` is the announcer: every headline of a fight (wave banner, praise, tips) goes through
  its one lane, one at a time, so two texts never lie on each other. Numbers at the point of a hit stay
  in `view/fx/text.ts`.
- `ui/fmt.ts` writes numbers and dates the way the language does (1.972 and 1,06; 22 Aralık). Never
  print a `toFixed` or a date key.
- The face is Grenze ExtraBold (`ui/font/`, SIL OFL 1.1), latin and latin-ext for Turkish, its lining
  figures made the default.
- Motion uses `transform` and `opacity` only, presses take about 0.11 s, entrances stay under 0.3 s
  with short staggers, input is never held back. `calmMotion()` (prefers-reduced-motion, `?calm=1`)
  turns loops, flights and entrances off.

**Adventure map** (`ui/route.ts`; rules in `games/okcu/src/sim/routes.ts`): in the `route` phase
`createRoute(ui, parent, hooks).sync({ stage, stops })` shows the fork and calls `hooks.pick(index)`;
`Game.pickRoute(index)` applies it. The stops taken stay on the HUD's stage track (`ui/track.ts`).
Only the chapters' runs have forks (`createWorld({ routes })` in `main.ts`), never the daily or a mode.

**Weekly gifts** (`ui/week.ts`; rules in `games/okcu/src/sim/weekly.ts`): `createWeek(ui, parent,
{ gifts, view, claim })` draws the seven days in the Events tab from plain data; `events.ts` gives it
the save.

**Duel** (rules: `games/okcu/src/sim/duel.ts`; title button, open from the start): `ui/duel.ts` draws the
lobby (rivals, or two players on one phone), the versus intro, the plates with round pips and clock, the
turn's pennon and the result; `view/duelcam.ts` is its camera (frames both, eases to the shooter, follows the
arrow, lands on the hit; the intro renders the two halves with a scissor); `view/archers/rivals.ts` dresses
the rivals and the red and blue pair from the existing parts. `Game.startRun({ duel })`,
`Game.beginDuel()`, `Game.skipDuel()`. A pull in a duel is measured on the screen, not in the moving
picture (`pullAt` in `ui/hud.ts`). `?duel=0 … 4|two` opens one as a test run. `window.__okcu3d` has
`duelShot()` (the shot that would hit now), `duelArcher(side)` and `freeze(on)` (stops the clock for a picture).

**Arena** (rules: `games/okcu/src/sim/arena.ts`; the duel page's third tab): `ui/arena/index.ts` is the lobby and
the match's hooks, `ui/arena/field.ts` the sideways field (aiming, power-ups, plates, result), `view/arenacam.ts` its
camera, `match/match.ts` a match against the computer or over the line. The app stays upright: `stage.landscape(true)`
turns the page by CSS and the player turns the phone. `?arena=0 … 3` starts one against the computer,
`?server=ws://127.0.0.1:8787` uses a server on this machine (`apps/online`). `window.__okcu3d.arenaPlan(skill)`
is the shot a computer of that skill would take now.

**Challenge a friend** (`ui/challenge.ts`; links and codes: `packages/core/src/challenge.ts`): the Events
tab's red button starts a run on a new seed, a link (`?k=CODE` in the browser) shows its card once the title is
free. `Game.startRun({ challenge: { seed, target } })`; such a run has no bank (`main.ts`).

## Conventions

- Simulation units: logical px, portrait 720 × 1280, y down; angles in that frame. Scene: metres,
  y up, 80 px = 1 m, the logical frame centred on the origin in the plane z = 0. Gameplay happens
  in that plane; depth (z) is only for looks.
- Modules read the world and the frame's events; only `Game` methods change the world.
- The world object is replaced on restart: never keep references to it, its archers or arrows
  across frames; key your pooled objects by `archer.id` / array index and drop the ones that vanish.
- Lint rules of the repo apply: no `any`, `import { type X }` for types, no `console.log`
  (`console.warn` / `console.error` are allowed).
- Target is a phone: pool objects, share geometries and materials, avoid per-frame allocation in
  hot loops, keep shadow-casting lights to one.

## Assets

`public/assets/archer.glb` is our own model: about 90 parts (body, faces, hats, clothes, armour) built
by `art/archer.py` in the simulation's proportions. Never edit the file; change the script and run

```text
python3.13 -m venv v && v/bin/pip install bpy      # Blender as a Python module, about 430 MB, once
v/bin/python apps/okcu-3d/art/archer.py            # writes public/assets/archer.glb (7 s)
v/bin/python apps/okcu-3d/art/archer.py out.glb out.blend   # also a scene to open in Blender
```

- There are no animation clips: every pose is the simulation's ragdoll plus `games/okcu/src/anim`.
- The reference pose in `archer.py` (shoulders, hips, arm and leg lengths) is repeated at the top of
  `rig.ts`, and the segment order (`SEG`) in `lib.py`; change both sides together.
- A part's colours are slots (`skin`, `dye`, `steel` …). A new costume is a new entry in `lookFor`.
- Expressions are the parts `eyes_*`, `mouth_*` and `brow_*`, chosen by the animation layer's
  `eyes` and `mouth`.

## Test APK

Built by the shared test pipeline (`tools/apk.mjs`, see `apps/test-paketi/README.md`):
`npm run apk -- okcu3d` gives its own test app `com.playoyunlar.noodlearchers3d.test` with the
in-app updater, and the bundle `npm run apk` carries it as the `okcu3d` card. The pipeline also
runs on Windows (JDK 21 + Android SDK via JAVA_HOME / ANDROID_HOME).

## Not verified

Never run on a phone. Not part of `npm run gate`.
