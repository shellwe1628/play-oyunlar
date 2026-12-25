# Sparkrise (TR: Kıvılcım) — concept

Slug `kivilcim` · portrait 720×1280 · genre: one-touch reflex arcade

## Why this game exists

The owner played the first batch on a phone: the two slow, thinking-heavy games were
"very bad", the fast tapping one was fine. They asked for games in the style of
CrazyGames' hits. The single most-voted single-player game on the site is a
one-button "hold to rise, release to fall" corridor flyer (6M votes). This is an
original game in that genre, turned ninety degrees so it suits one thumb on a
phone held upright.

**The bar: fun inside the first ten seconds.** If a tester is not dodging within
three seconds of opening the game and retrying within one second of dying, the
build has failed, whatever the tests say.

## Pitch

A spark races up a glowing shaft. Hold to veer right, let go to veer left. Thread the
zigzag, grab the gems, do not touch the walls.

## Core loop

- The spark always climbs. Its path is a pure zigzag: while the screen is held it
  travels up-right at 45°, otherwise up-left at 45°. No inertia, no gravity — the
  direction changes the instant the finger goes down or up. The whole screen is the
  button.
- The shaft scrolls down toward the player. Walls, spike blocks and moving bars form
  a corridor. Any contact is death: the spark shatters, the screen kicks, and a tap
  restarts the level at once (no menu, no countdown longer than a beat).
- Three gems per level sit on riskier lines. A level is 35–50 seconds long. Progress
  is shown as a percentage; the best percentage is kept and shown on death, so every
  attempt says "you got further".
- Gates change the rules mid-level: **fast** / **slow** (scroll speed), **mini**
  (the spark shrinks and the corridor tightens), **flip** (held = left, released =
  right, until the next flip gate). Each gate is introduced alone in an easy stretch
  before it is combined.

## Modes and content for the vertical slice

- **Levels 1–10**, each with its own colour scheme and a hand-ordered sequence of
  seeded pattern segments (straights, steps, slaloms, pinches, bar rhythms), so
  difficulty rises on purpose rather than by chance. Level 1 must be finishable by a
  first-time player within about five attempts; level 10 should take a good player
  dozens. Levels unlock in order.
- **Endless** (unlocked after level 3): segments are drawn at random from a rising
  difficulty pool, speed creeps up, best height is saved.
- **Skins**: eight spark shapes and eight trail colours bought with gems. Purely
  cosmetic; shown on the menu so there is always something to want.
- **Daily shaft**: one seeded endless run per calendar date, best of the day, streak.

## Feel (this is most of the game)

- Bright and loud, not dark and sparse: saturated two-colour gradients that shift
  with progress, glowing walls, a long ribbon trail behind the spark that draws the
  zigzag you flew.
- A driving synthesized beat (kick, bass, arp) generated in code and tied to scroll
  speed; background shapes pulse on the beat. Gates land on the beat where possible.
- Near misses (passing within a few pixels of a wall) throw sparks and a rising tick;
  consecutive near misses raise a short-lived "edge" combo that only awards style
  points and bigger effects.
- Death: 60–90 ms freeze, shatter into shards in the spark's colour, screen kick,
  low thud; the level is playable again within 600 ms. An attempt counter ticks up.
- Finishing a level: slow-motion burst through a ring, percentage slams to 100,
  gems fly into the counter.
- Haptics through the platform interface on death, gate and finish.

## Flow

App open → title with a big pulsing "tap to play" → the last unlocked level starts
immediately. Level select, endless, daily and skins are one tap away from the title
but never in the way. After death: tap = retry. After a finish: next level starts
on tap. No interstitial between a death and a retry.

## Sim (pure, in `src/sim/`)

Fixed-step and deterministic (a fixed tick, independent of frame rate), so the same
seed and the same input timeline always give the same run:
`buildLevel(id)` / `buildEndless(seed)` → geometry (wall polylines, blocks, moving
bars, gates, gems); `RunSim(level)` with `step(held)`, position, speed, size, flip
state, progress, gems taken, near-miss detection, death cause.

Unit tests must cover: direction changes on the exact tick input changes; collision
with walls, blocks and moving bars including at mini size; each gate's effect and its
end; gems collected only by overlap; progress reaches exactly 100 % at the finish
ring; determinism; **every level 1–10 is completable** — a search-based autopilot
finds an input timeline that finishes it, with a stated safety margin in pixels and a
minimum reaction window in milliseconds per level, and those two numbers get
strictly harder from level 1 to level 10; all three gems of every level are
reachable on a finishing run; endless segments never produce an impossible join at
any speed over a large seeded sample.

## Live race

Two sparks in the same shaft at the same moment, over the internet or against the computer; whoever
gets higher takes the round, two rounds win (five at most, with ties). The race itself (server,
referee, pairing, rooms, names) is `@oyun/core/table` and `racer`; its numbers are
`RACES.kivilcim` in core.

- **Fair by construction** (`src/sim/versus.ts`): both build the shaft from the round's seed,
  straight (no view twists), without gems, with the same power-up levels. No continue, ad, record,
  quest or gem comes from a race; the save keeps only `versus: { played, won }`. Whoever changes the
  shaft, the kit or the sim raises `RACES.kivilcim.version`, so that old and new apps never meet.
- **Lobby** (`src/scenes/VersusScene.ts`): draws the table's pages. Without a server address
  (`VITE_OYUN_ONLINE`; web builds also take `?server=ws://…`) only the computer's page exists.
- **In the shaft** (`src/scenes/duel.ts`, mode `versus` of the game scene): the race clock starts
  every round, 3-2-1 after the two banners; a finger already down counts. The rival is a rose wisp
  at its real height, drawn about a quarter of a second in the past from five samples a second
  (`src/sim/foe.ts` finds the corner between two of them), under the hazards and fading beside the
  player; off the screen it is a tag with its distance. Where one of the two crashes hangs a string
  of flags: the line to pass. Whoever is out watches the other.
- **No pause over the line.** The app in the background keeps its place in the shaft; back in it the
  run waits for a finger, 2.5 s at most. Against the computer the pause menu stops the clock.
  Giving up asks first, below the spark, while the climb goes on.
- **The computer** (`src/sim/bot.ts`) flies the same shaft through the human model: it sees late and
  lands its turns off the mark, more so on the easier levels, and so crashes where people do. Its
  line is planned in slices of half a second of flight, ahead of time. Over 100 seeds the middle
  height is about 135, 276, 430 and 1150 m.

## Test hook

`state()`: mode, level, progress, alive, attempts, gems, speed, size, flipped.
`act('hold', boolean)`, `act('autopilot', boolean)` (replays the solver's timeline),
`act('start', {mode, level})`. The smoke test finishes level 1 on autopilot, dies by
never touching, retries, and checks the retry was playable within 600 ms. A separate
test plays with real touch only: it presses and releases following the solver's
timeline and must get past 30 % of level 1, then dies and retries by tap.

## Monetisation hooks (interface only, no provider)

Rewarded: "continue from here" once per attempt on levels (resume at the last gate
passed); double gems after a finish. Interstitial: at most once every three finished
levels, never between a death and a retry.

## Out of scope for the slice

Level editor, online leaderboards, more than ten levels, music tracks beyond the
generated beat.

---

## Built (vertical slice)

### What exists

- **One scene for the whole loop** (`src/scenes/GameScene.ts`): the title is drawn over the live
  shaft; the first press anywhere starts level N (last unlocked) at that press, and the press is
  the run's first input edge. Death → 80 ms freeze → shatter (shards, sparks, camera kick, thud,
  heavy haptic) → card with %, a this-attempt-vs-best bar, best, attempt, style → any press from
  260 ms restarts (no scene change, no fade, no menu). Finish → ring burst, confetti, 100 % slam,
  slow-motion coast → card (+gems, style, rewarded "double gems" with a confirmation) → press →
  next level (interstitial at most every 3rd finished level, never after a death; one advance per
  finish, however many taps). Pause → core's menu → "tap to continue": the run resumes on the
  player's press and that press is the hold.
- **Levels 1-10**, **Endless** (unlocks after level 3; speed creeps 480→650 px/s; grows ahead of
  the spark — a longer build of the same seed is swapped in, never a finish), **Daily shaft**
  (seeded by local date; its own best; each gem of the day pays once per date), **Level select**
  (locked cards shake and say "finish level N first"), **Skins** (8 shapes × 8 trails, the first
  trail costs 3 gems = level 1's gems). Rewarded "continue from the last gate" once per attempt
  (exact `RunSim.clone()` snapshot; stale ad callbacks are ignored).
- **Launch**: every run starts at 20 % speed and reaches full speed after 800 px of climb, inside
  a full-width chamber: nothing can kill in the first ~1.6 s whatever the input (tested for all
  levels and endless). On the very first run a big "← LET GO!" appears as the first wall
  approaches, then "HOLD! →" for the other side; then never again (saved).
- **Gates**: fast / slow / 1× speed, mini / big, flip / unflip. Flip has a two-way-chevron
  purple band; the return is its own calm mint band "NORMAL" / "DÜZ" with "Controls back to
  normal". While flipped, a "⇄ FLIPPED" tag rides under the spark. Banners sit in the top band
  under the HUD, ~0.6 s, out of the flight path; edge-combo text sits under the spark.
- **Input** (`src/input/HoldInput.ts` + `src/sim/input.ts`): window pointer events, union of
  fingers, every lost-finger path cleared. Each press/release is queued with its event time and
  applied from the first tick whose end time is at or after it; one edge per tick, so a tap
  shorter than a tick still gives one held tick. The run clock is real elapsed time
  (`performance.now()` through core's `realTimeDelta`, capped at 100 ms per frame for players,
  200 ms under automation) — Phaser's smoothed delta is not used, so the first seconds after
  load/refocus run at real speed. No tick of a run comes from before its start press.
- **Sim** (`src/sim/`, pure, 120 Hz): builder, patterns, levels, endless, run, solver, human
  model, progress, skins, music, input queue.
- **Solver**: forward DP over (tick, 2-px bin, input), exact replay, minimum hold, gems, forced
  first input, planning from a mid-run state (`from`), a windowed `prepare` (endless autopilot
  plans 6 s ahead and re-plans every 3 s), and a "comfort" objective (max sum of capped
  clearance minus a per-switch cost = the line a person flies).
- **Human model** (`src/sim/human.ts`): flies the comfort line; commits each input change
  250 ms ahead from the offset it sees then (accounting for changes already committed); each
  change lands with uniform ±40 ms noise. It finishes every level with zero noise (tested).
- **Render**: wall chunks baked once; pooled sprites/particles; one trail Graphics. Drawn
  hazards are within a few px of the lethal ones: bars 2 px outside the capsule, block teeth
  4 px past the diamond, edges' solid stroke 3 px; bars are drawn at the spark's interpolated
  time.
- **Audio**: step sequencer on core's music bus, steps = positions in the shaft (tempo follows
  speed; gates on the 256-px beat grid land on a kick).
- **Level worlds** (`src/render/World.ts`, `worldArt.ts`): each level/theme has a motif (rays,
  circuit, aurora, rain, hex, tunnel, waves, grid, bokeh, embers): two parallax tile layers,
  flowing ribbons and a pool of 22 motif sprites (rise/fall/drift/radiate/twinkle/travel),
  all pumping on the beat and speeding up with speed gates. Baked once per load; Float32Array
  state, no per-frame allocation. Endless steps through the motifs with height and marks every
  250 m with a line, banner, chime and haptic.
- **Walls** (`src/render/EdgeFx.ts`): one additive Graphics: a beat pulse along both edges, a
  travelling highlight per wall, and up to 6 ripples that run along the wall from a near miss.
- **Objects**: gems spin, glint and swell/lean toward an approaching spark; bars carry a sliding
  glint and glow pulse; blocks have a rotating aura; each gate kind moves its own way (fast tiles
  rush, slow tiles crawl, flip oscillates, mini/big bands pulse), crossed gates dim; the finish
  shows rings and beams building over its last 1600 px. Lethal shapes did not change.
- **Spark and skins**: idle motion per shape (pulse, spin, fast spin, wiggle, 60° beat steps,
  breathe, flicker), squash on turns, a charge-up of converging sparks/halos in the start
  chamber, a different shatter per shape (shard texture, speed, gravity, count), and 8 trail
  behaviours (ribbon, sparks with falling embers, pixels, comet, dots, lightning, helix, rainbow).
- **Screens**: title logo with gradient, shine sweep and beat bounce, and a demo spark zigzagging
  with the chosen trail; level select cards carry their world's scrolling motif (locked cards
  dimmed in their own colours); death card slides in and counts up (retry still at 260 ms);
  finish card has rotating rays behind 100 %; the FINISH label bursts up out of the spark's way.
- **HUD band**: a gradient shade under the HUD; gate and finish labels fade as they enter it
  (hazards stay drawn).
- **`?fx=0`** turns off the new presentation (worlds, wall fx, trail styles, demo spark); the
  scene keeps a running hash of sim state (`simHash` in the test hook) for the presentation test.

- **Content round: 40 levels in 4 worlds** (`src/sim/levels.ts`, `patterns.ts`): world 1 is the
  original ten (geometry frozen; a test replays the old and new code bit for bit). Worlds 2-4 add
  eight mechanics, each introduced alone at q 0 on its own level with a one-time cue: split paths
  (islands, gem in the narrow branch, L11), lasers blinking on the beat in a checkerboard (L13),
  spinners (L16), wind zones that bend the 45° line (L21), moving walls / pistons (L23), dark
  sections lit around the spark (L26, presentation only), portal pairs (L31), mirror twin (L34).
  Levels 20/30/40 are boss finales (a code-drawn eye in the backdrop, HP bar, cracks per cleared
  section, "boss down" at the finish). The sim stays pure: new hazards are in `sdf`, wind and
  portals in `RunSim.step` and the solver's transition, so the solver and human model cover them.
- **Stars** (finish, all 3 gems in one finished run, no near miss) and **star-gated worlds**
  (15 / 36 / 60 stars, and 80 for world 5); 2 gems per new star, world clear bonus
  20/30/40/50 (60 for world 5).
- **Trail collection** (`src/sim/skins.ts`, `render/Trail.ts`): 22 trails in tiers (common, rare,
  epic, legendary, mythic, earned), animated styles up to layered mythic ones with a
  colour-shifting spark; 4 earned only (rank Comet, 7-day streak, 5 clean levels, world 4).
  Shop (`SkinsScene`) with a live preview, buy / equip / try for one run.
- **Ranks** (`src/sim/meta.ts`, `RanksScene`): 12 ranks with code-drawn badges, a pure score,
  the ladder with breakdown, a records board (best per level with attempts and date, endless
  best with date, daily history), feats (20 achievements with gems); rank on the title,
  rank-up ceremony across the top of the cards (never blocks the retry).
- **Excitement**: flow meter (gems and perfect sections; 5 levels bring music layers 4-5, a
  brighter world, a longer, fatter trail; reset on death), PERFECT callouts, 25/50/75 %
  milestones, "so close" at ≥ 85 %, new-best fanfares sized by the improvement, daily streak
  reward ladder 5/6/7/8/10/12/20 then 12.
- **Save v3** with a v2 → v3 migration (levels, gems, skins, records kept; finish and gem stars
  derived; tested).
- **Polish round** (superseded in look by "Look: a fireworks maker's night" below; presentation only; sim, levels, timing and save untouched). Shared helpers in
  `src/render/menuFx.ts`: a neon wipe between scenes (140 ms out, the time the old black fade
  took; the slab slides off in the next scene), drifting motes behind the menus, press squash/pop
  for cards, tabs and tiles, staggered entrances, count-ups, and award chips (feats, new trails,
  streak rewards) that show one at a time at the bottom edge, clear of the spark.
  - Play: gates, flow-ups, deaths and finishes tint the **rim of the screen** (`edge-frame`) and
    leave the corridor clear; the full-screen flash is down to a faint wash (gate 0.22 → 0.07,
    death white 0.55 → level colour 0.2, finish 0.6 → 0.22). Shake is one low kick per event
    (death 0.75 → 0.5, finish 0.45 → 0.3, boss 0.5, "so close" no longer adds one). A gate opens a
    ring in its colour from the spark; a collected gem starts above the spark and arcs into its
    slot with a ping; the progress bar has a head that breathes with the beat; epic and rarer
    trails light a flare at the spark's head (legendary/earned add orbiting motes, mythic a ring).
  - Death: a hit star and shock ring at the point of impact, the card wears neon edges in the
    level's colour; on retry the card slides off over the run that has already started (retry
    lock unchanged at 260 ms). Finish: the card rises, title and 100 % slam, stars land one by
    one, gems fly from the spark into the counter, which counts up; "double gems" counts on from
    the total shown. A rank-up at a finish waits for the card, so the 100 % slam in the HUD is
    not covered. The HUD drops in at a run's start; the ready plate lifts away over the run.
  - Screens: the ready plate (mode name on a neon-edged band, the level's stars), level select
    (sliding tab light, cards arriving from the side of the new world, stars popping, a halo on
    the level to play next; the level the last finish unlocked shakes its lock off, once, kept
    in the scene registry for the session only, not in the save), shop (frame in the item's tier colour, streaks in the stage, halo on
    the selected tile, twinkles on legendary+ tiles, wallet counts down on a purchase, a gold tick
    instead of a greyed-out "equipped" button), ranks (badge on turning rays, score count-up,
    bar fill with a glint, rows arriving in order, a light on the current rank).
  - Reduced motion (`prefers-reduced-motion`, `isCalm`): wipes become fades, entrances and
    count-ups land at once, motes stand still, no zoom punches, hit star or card slides, flashes
    and confetti are cut to about a third.
  - Measured after the round (same software-rendered machine, level 10 autopilot, 16 s): own
    update avg 1.31 ms (p95 7.4) with the free trail, 1.44 ms (p95 7.0) with the mythic Supernova
    trail; retry on the game clock unchanged (tap taken at 264 ms, run advancing at 297 ms at
    33 ms frames; 272 / 289 ms at 17 ms frames); presentation test: same sim hash with fx on/off.

- **View twists, world 5 and Dive mode** (spec: `docs/superpowers/specs/2026-11-22-kivilcim-acilar-girdap-design.md`).
  The camera shows the same flight differently for a stretch; the sim is not told.
  - **Twists** (`src/sim/twist.ts`, pure; data in `track.twists`, like dark sections): a pose is a
    function of the spark's height only, so it is deterministic and stands still while paused.
    `dive` flips the view top to bottom (the spark sits at 33 % of the screen and flies down; hold
    is still screen-right), `side` mirrors it across the anti-diagonal (the spark flies right from
    the left edge, hold = up: the genre's original "hold to rise"; a mirror fold, never a turn),
    `tilt` leans the world up to 12 degrees, `rock` sways it slowly, `far` zooms out to 0.8,
    `near` zooms in to 1.22 (only under a SLOW gate, in a narrow stretch). Leans zoom out just
    enough to keep the whole shaft on screen for the base lookahead and are centred sideways.
    Twists of different families stack (dive + lean, far + lean); dive and side never do.
  - **Where the view changes**: only in a twist chamber (`patterns.ts` `twist` segment): a wide
    (560 px), empty, straight stretch with no gate, hazard or gem (tested). There is one cue
    per chamber (`twistCues` in `sim/twist.ts`): the banner and the hold arrow come up 350 px
    (at least half a second) before the pose starts to move, also when a chamber eases one
    twist out and the next one in (levels 46 to 50 chain chambers that way: the cue then names
    the twist that is coming and stays up through both changes). Tested tick by tick on levels
    41-50 and on endless stretches: at every departure from a settled view the cue is already
    up and nothing moved since it came up. The banner sits in the HUD band, names the twist and
    says what hold does; the gold arrow from the spark points where hold will go once the view
    has settled (tested against the pose for side, stacked and chained twists); the first time
    a twist is met, and whenever hold changes direction, the banner stays about 2 s or more. A
    gate with the twist's own glyphs marks the middle of the change (dive: chevrons parting both
    ways, side: quarter-turn arrows, lean: slanted strokes, sway: swaying strokes, zoom: brackets
    spreading or closing); the way back is a mint band, "NORMAL VIEW". Never on the launch,
    the crux (needle and rhythm run) or the finish (tested).
  - **Scene** (`GameScene.applyPose`, `toScreen`): the world container sits in a `view` container
    that carries the pose; in the normal view the two add up to the old placement, so worlds
    1-4 draw exactly as before. Everything drawn at the spark (spark, twin, glow, rings, hit
    star, dark-section light, gem fly-off, combo text) goes through `toScreen`; the spark leans
    along its flight on screen; world labels are mirrored back; the backdrop drifts the way the
    shaft runs. Walls beside the shaft (seen when leaning, zoomed out or sideways) are a filler
    with the chunks' stripes (`Shaft.ts`). The HUD, banners and cards never move.
  - **Reduced motion**: twists switch at the gate instead of moving (a 280 ms dip in the world's
    brightness marks it), a sway is a fixed lean of 60 % of its amplitude, the arrow does not
    pulse. `?fx=0` turns twists off with the rest of the presentation; `?twist=0` turns only
    them off. Roll never exceeds 12 degrees a second (levels: 11.5 measured; sways 7).
  - **World 5, Vortex** (levels 41-50, palettes 10-19, motifs `vortex` and `whirl`: sprites
    circle a point behind the shaft and are drawn into it): no new hazard. 41 dive, 42 lean
    and sway, 43 zoom out and in, 44 side: each family alone on its level; 45-49 combine them
    with the eight mechanics; 50 is the boss (dive with mirror twin and portals, side with
    moving walls, a FAST stretch in the normal view, then dive + 10 degree lean through a dark
    mirror section and spinners; the eye has three spiral arms that thin out as it is hit).
    Opens after level 40 with 80 stars (two per level; the ladder is 15 / 36 / 60 / 80), world
    clear pays 60 gems, feat "Vortex Tamer" (65) earns the Maelstrom trail (new style: an aura,
    a neon core and little whirls along the path).
  - **Dive mode** (title deck: Endless | Dive | Daily): the endless generator from its own seed
    stream (`rng.fork('dive')`, kept for the session), shown under one dive twist from start to
    end, in world 5's palettes. Own ready plate and death card (both sit below the spark), own
    best (`diveBest`, `diveDate`), a gem per 250 m as in Endless, two feats (500 m, 1500 m),
    counted in the score beside the endless best (cap 200). Unlocks with Endless (level 3).
    Any death under a dived view, a dive stretch of a level included, gets the low card: the
    band sits below the spark, the retry prompt tucks under it, the continue button takes the
    bottom edge and the award chips go above the spark. Death shards fall down the screen
    whichever way the view is turned (the gravity is taken back through the pose).
  - **Endless and Daily**: above 300 m, some segments are shown leaning (6-9 degrees), swaying
    (5) or zoomed out (0.82), easing in around the join before the segment and out around the
    join after it. Never on a crux: not a needle or a rhythm run, not beside one, nothing above
    difficulty 0.6 (so they stop where the shaft gets hard, around the twentieth segment); never a gate
    block or a segment beside one; always far enough from the stretch before for its own cue
    to come up on a settled view (44 stretches in 16 sampled runs of 60 segments, two or three
    a run; lookahead never under the normal view's, roll at most 11 degrees a second: tested).
    Drawn from `rng.fork('twists')` after the shaft is built: the geometry is the same with or
    without them (tested), so the daily shaft is the same for everyone.
  - **Save**: still version 3. `normalize` grows `levels` from 40 to 50 and adds the dive
    fields; a 40-level save with the last boss beaten is moved from `unlocked` 40 to 41 (it
    could not say so before). Tested with a literal save from the 40-level build.

### Power-ups (Endless and Dive only)
`sim/powers.ts`. A power-up hangs beside the centre of the standard port, 60 px below a segment
join, so it can always be flown through on a clean line (solver test: 8 px clearance, 100 ms
inputs). The first comes at the first fitting join above 200 m, then one about every 800 m (at
least 350 m apart), never the same one twice in a row. They are drawn from their own rng stream
after the shaft is built: a seed's walls, bars and gems are what they were before power-ups
existed (fingerprints of the old generator are in the tests). Levels 1-50 and the daily shaft
never have them.
- **Shield**: takes one hit, then the spark is safe for 1 s (1.3 / 1.6 / 2 s upgraded): it slides
  along walls and passes through blocks and bars, and the safe moment never ends inside a hazard.
  Only one is held; a second one pays 2 gems.
- **Magnet**: 8 s (9.5 / 11 / 13), takes gems within 230 px (260 / 300 / 340). Laid only where at
  least two gems hang on the next 450 m.
- **Slow time**: 4 s (5 / 6 / 7) at 0.6 speed, eased in over 0.25 s and out over 0.6 s. Climb,
  sideways speed and the clock of the moving bars slow down together, so the 45 degree line and
  every bar's place at every height stay the same. It prefers the join before a needle or a rhythm
  run.
- Upgrades: shield 25 / 60 / 120 gems, magnet 15 / 40 / 80, slow time 20 / 50 / 100 (510 in all).

Measured with the human model (24 seeds x 12 attempts, comfort line, `powers.human.test.ts`),
median endless height without powers, with them, fully upgraded:

| timing noise | none | powers | upgraded | powers per run | gems per run |
|---|---|---|---|---|---|
| 40 ms | 4391 m | 5245 m (+19 %) | 5467 m (+25 %) | 3.7 | 1.2 -> 3.6 |
| 60 ms | 2599 m | 3168 m (+22 %) | 3444 m (+33 %) | 2.1 | 0.6 -> 1.7 |

### Weekly gifts
`sim/calendar.ts` on core's `weekly.ts`: 5, 6, 8, 10, 12, 15 gems, and on day 7 the trail "Seventh
Day" (index 23), which comes from nowhere else; a player who has it gets 40 gems. A missed day
costs nothing; a clock turned back pays nothing.

### Ghost race (1.2)

Your own best attempt flies beside you. The climb does not depend on the input, so a ghost is
about line and distance: it is always drawn at the spark's height (in Endless slow time bends
ticks against height, so height is the only clock both share), and passing it means flying higher
than it died.

- `src/sim/ghost.ts` (pure): `GhostRecorder` keeps the input of every tick as run lengths;
  `encodeGhost` / `decodeGhost` one short string (about 200 characters for a finished level, at most
  1600; at most 6000 for a daily, Endless or Dive run; ten minutes at most, else not kept);
  `replayGhost` flies it through a second `RunSim` once, when the shaft is loaded or a run ends (3 to
  7 ms for a whole level on the build machine), and keeps x by height: no second sim during a run.
- **Which attempt**: until a level is finished, the furthest. Then the best finished run: more gems,
  then fewer near misses. Every finish takes the same time, so what is left to beat are the gem and
  the clean star, and that is the line worth following. A finished ghost is never "passed"; a
  finish better than it gets the chip "Better than your ghost!". Equal runs change nothing.
- **Exact or gone**: a ghost carries `trackPrint`, a hash of everything a run can touch plus the
  sim's own numbers, and its end. Another print, or a replay that does not end on the same tick, in
  the same place, in the same way, drops it. So a changed level loses its ghost; if `RunSim`'s rules
  change without a number changing, raise the first entry of `RULES`. A run that used a continue
  is not recorded (`spoil`); a pause changes nothing (no ticks run); power-ups and upgrades replay
  because the upgrade levels are kept with the run; view twists are only drawn.
- **Daily**: today's best. **Endless, Dive**: a retry has always flown the same shaft, so the best
  attempt in this shaft is the ghost there. The record run is kept with its seed: "Race my best" on
  the ready screen loads that shaft with its ghost, "New shaft" goes back. The record height hangs in
  the shaft as a string of paper flags with a tag on the wall (`render/Bunting.ts`), in the daily too.
- **Look** (`render/GhostView.ts`): a wisp of cold smoke, ash, matte, no glow, under every hazard
  that moves or glows; it draws itself in beside walls and spikes and fades where it flies the
  player's own line. Passed, it flares up in sparks and its smoke burns away behind the spark; a
  banner in the top band ("PAST YOUR GHOST!", or "PAST YOUR BEST!" when it was the record), a chime
  and a buzz. An explanation banner (gate, twist, mechanic) is read out first.
- The switch is the ghost button over the bench (on at first; `ghost` in the save). Runs are
  recorded either way. `scenes/rivals.ts` holds all of it for the scene.

### Challenge a friend (1.2)

`@oyun/core/pure` carries `{game, mode, seed, score}` in a link. This game's modes (`src/sim/dare.ts`),
never to be reused: **0 Endless**, **1 Dive**; score = height in metres as shown. Every Endless and
Dive seed goes through `challengeSeed`, so every run can be sent.

- The death card of both modes has "Challenge" where a level has "Continue": the share sheet, or the
  link on the clipboard and a toast.
- A link shows a card at the title (`render/DareCard.ts`), never over a run; opened elsewhere, a toast
  says that it waits. Play flies that seed even while the mode is locked (only this once: the tile
  stays locked), with the friend's height as rose and cream flags and the end of the HUD fuse. The
  death card says beaten, a tie or how much was missing. Retry flies it again; home ends it.
- It counts as a normal run (same rules, same record, quests and gems picked up in the shaft).
  Nothing reads the number in the link except the line, the fuse and the result: a code can be
  forged. No names, no free text.

### Save
Still version 3: `power` (three upgrade levels), `week` (last day claimed, gifts claimed) and
`ghost` (the ghost switch, on) are added by `normalize`, tested with literal old saves. The ghosts
have a store of their own (`src/ghosts.ts`, key `oyun:kivilcim:ghosts`, version 1): the save is
written several times a run and stays small, and a damaged ghost store can never cost progress.
What is not a ghost in it becomes none, the rest is kept.

### Look: a fireworks maker's night
One light source runs through every screen: the hot thing is the thing to press, everything else is
cool, dark and matte. Colours live in `src/textures.ts` (`HEAT`, plus the shaft `PALETTES`, which did
not change).
- **Materials** (`src/render/material.ts`, drawn once on canvas, then cached textures): red-hot tubes
  with brass-ruled paper collars (primary buttons, chosen tabs), cold rolled paper (secondary),
  scooped firework labels (sheets), black-powder grain over all of it. Accents are the ember-gold
  family; one cool colour, the gems. A world's colour appears in its shaft and as its printed paper
  (`printedPaper`: level cards, bands of the ready and finish cards), nowhere as an outline.
- **Fuses** (`src/render/fuse.ts`): every progress bar is a cord that burns to a live spark (HUD,
  quests, rank, death card, level cards, upgrade steps); dividers are cold cord; one runs round PLAY.
- **Type**: Shrikhand for names and big numbers, Barlow Semi Condensed for everything read (both OFL,
  latin and latin-ext subsets, licences in `src/fonts/`). No middle dots, stars or gems as glyphs.
- **Layers**: the vignette is at depth 9, over the shaft and under the spark, HUD and menus, so it
  never greys a text. The HUD shade does not touch the rows the player steers by.
- **Title**: rank on the left, quests, ranking, vibration, sound as one group on the right; weekly
  gifts and the small Privacy link above the ends of the bench. The boss's eye waits for the run.
- **Contrast** wall against corridor, same frame of the same run, old look -> this look: the mean
  ratio is higher on all 20 palettes or equal (2.5-9.0 : 1). Light beams drift at random behind the
  shafts of levels 8 and 9, so those two are the average of five moments (4.24 -> 4.25, 6.69 -> 6.87).
  The bright edge line against the wall gained on all 20 (12.5-16.0 -> 14.4-16.4 : 1).

### Motion
Everything here is drawing only; nothing delays a press. With reduced motion things appear in place,
bursts shrink to a couple of sparks and nothing loops.
- **Title**: the sign drops in cold (300 ms), a spark flies along it and lights the letters (560 ms),
  PLAY, the ring, the bench and its cards follow within 400 ms. Idle: three fuses burn on loops, one
  runs round PLAY, the ring turns, embers drift.
- **Between screens**: a sheet burns away along its edge (`wipeTo` / `wipeIn`). Lists arrive in 30-50 ms
  steps. Buttons sink 100-160 ms and throw sparks (`src/render/sparks.ts`, a pool of 72).
- **Death**: shatter, then a sheet burnt off at both edges; the fuse runs to how far you got (300 ms).
  Retry lock is still 260 ms. **Finish**: printed band, stars stamped down 130 ms apart with sparks,
  gems fly into the counter. Quest and weekly gems fly to the purse.
- **Powers** (`src/render/PowerView.ts`, plain data in, see its header): in the shaft a brass-rimmed
  paper shell with a gold sign; taken, the sign flies to the HUD tin, whose ring burns down and blinks
  in the last quarter. Shield: a thin ring round the spark, breaks into nine arcs with a 60 ms stop,
  then blinks while it still guards. Magnet: dashed rings close in from its reach, gems streak to the
  spark in 150 ms. Slow time: the rim of the screen turns deep blue, the corridor keeps its colours.
- **Weekly gifts** (`src/render/WeekCard.ts`): seven packets, today's is hot, day 7 shows its trail.

### Tuning numbers

- Tick 120 Hz. Spark radius 13 px (mini 7.5); drawn ~34 px. Lateral speed = scroll speed.
  Gates: fast ×1.38, slow ×0.72. Launch ramp 20 %→100 % over 800 px; opening chamber walls at
  the screen edges for 340 px.
- Level base speeds (px/s): 470, 485, 500, 510, 525, 540, 555, 570, 585, 600.
- Crux per level: needle at q = 0.08, 0.18, 0.28, 0.37, 0.46, 0.54, 0.60, 0.66, 0.72, 0.78
  (sets the margin) and a rhythm zigzag with legs 256 … 142 px (sets the window).
- Slalom: 3-5 blocks, spacing 500→340 px, gap 200→130 px. Non-crux slaloms/zigzags of levels
  7-10 are capped near q 0.5 (they were the human model's wall).

Solver table (margin = largest clearance a finishing plan keeps everywhere with every
press/release ≥ 100 ms; window = largest minimum press/release of any finishing plan):

| Level | Length | Margin | Window | Speed |
|---|---|---|---|---|
| 1 | 44.1 s | 47.85 px | 591.7 ms | 470 |
| 2 | 46.4 s | 43.55 px | 541.7 ms | 485 |
| 3 | 46.3 s | 39.84 px | 491.7 ms | 500 |
| 4 | 48.8 s | 36.13 px | 441.7 ms | 510 |
| 5 | 47.5 s | 32.81 px | 400.0 ms | 525 |
| 6 | 49.9 s | 29.10 px | 358.3 ms | 540 |
| 7 | 46.7 s | 25.98 px | 325.0 ms | 555 |
| 8 | 46.2 s | 24.22 px | 300.0 ms | 570 |
| 9 | 46.4 s | 21.29 px | 283.3 ms | 585 |
| 10 | 43.3 s | 18.55 px | 258.3 ms | 600 |

Human-model table (200 seeded attempts per level, react 250 ms, noise ±40 ms):

| Level | Finished | Mean progress |
|---|---|---|
| 1 | 100.0 % | 100 % |
| 2 | 100.0 % | 100 % |
| 3 | 99.0 % | 100 % |
| 4 | 92.5 % | 98 % |
| 5 | 79.0 % | 93 % |
| 6 | 62.5 % | 92 % |
| 7 | 33.5 % | 77 % |
| 8 | 29.0 % | 82 % |
| 9 | 26.5 % | 74 % |
| 10 | 10.0 % | 63 % |

Both solver columns strictly decrease (tested); the human table is tested for ≥ 50 % at level 1,
≥ 30 % at level 2, no rise > 3 points, no drop > 30 points, level 10 in (0, 15 %]. The model is a
practised player: it knows the line from the first attempt, so a first-timer will do worse than
level 1's 100 % for the first few tries. Endless: 70 seeds × 14 segments at creeping, minimum and
maximum speed and 8 deep runs, solved with 1 px to spare and replayed (tested).

Worlds 2-4 (`tests/unit/world*.test.ts`, same model, 200 attempts, seed 1000+id). Margin and
window shrink strictly inside each world; each world opens easier than the boss before it but
harder than the previous world's first level, and each boss is harder than the last.

| Level | Len | Margin | Window | Speed | Human | | Level | Len | Margin | Window | Speed | Human |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 11 split | 35.5 s | 39.45 | 391.7 | 500 | 99.0 % | | 31 portal | 35.6 s | 30.27 | 333.3 | 530 | 75.5 % |
| 12 | 41.0 s | 36.52 | 375.0 | 510 | 93.5 % | | 32 | 37.1 s | 28.32 | 316.7 | 540 | 63.0 % |
| 13 laser | 38.1 s | 33.79 | 350.0 | 520 | 92.5 % | | 33 | 36.3 s | 25.98 | 300.0 | 550 | 46.5 % |
| 14 | 38.2 s | 31.45 | 333.3 | 530 | 76.0 % | | 34 mirror | 37.9 s | 24.22 | 283.3 | 560 | 36.5 % |
| 15 | 38.2 s | 29.30 | 316.7 | 540 | 64.0 % | | 35 | 37.3 s | 22.27 | 275.0 | 570 | 34.5 % |
| 16 spin | 35.4 s | 26.17 | 291.7 | 550 | 62.5 % | | 36 | 36.8 s | 20.12 | 258.3 | 580 | 20.0 % |
| 17 | 36.4 s | 23.83 | 275.0 | 560 | 35.5 % | | 37 | 35.6 s | 18.36 | 233.3 | 590 | 21.5 % |
| 18 | 36.2 s | 21.48 | 250.0 | 570 | 31.5 % | | 38 | 35.8 s | 16.41 | 216.7 | 600 | 9.5 % |
| 19 | 35.5 s | 18.95 | 233.3 | 580 | 20.0 % | | 39 | 36.6 s | 14.06 | 200.0 | 610 | 8.5 % |
| 20 boss | 42.4 s | 16.21 | 208.3 | 590 | 8.5 % | | 40 boss | 42.0 s | 12.70 | 183.3 | 620 | 2.0 % |
| 21 wind | 40.0 s | 34.57 | 358.3 | 515 | 94.5 % | | | | | | | |
| 22 | 38.0 s | 32.81 | 341.7 | 525 | 89.5 % | | | | | | | |
| 23 piston | 36.7 s | 30.47 | 325.0 | 535 | 84.5 % | | | | | | | |
| 24 | 38.2 s | 27.93 | 308.3 | 545 | 61.0 % | | | | | | | |
| 25 | 36.4 s | 25.00 | 291.7 | 555 | 53.0 % | | | | | | | |
| 26 dark | 36.2 s | 22.07 | 275.0 | 565 | 44.0 % | | | | | | | |
| 27 | 36.7 s | 20.51 | 250.0 | 575 | 35.0 % | | | | | | | |
| 28 | 35.8 s | 18.55 | 233.3 | 585 | 22.0 % | | | | | | | |
| 29 | 36.0 s | 16.41 | 216.7 | 595 | 15.5 % | | | | | | | |
| 30 boss | 38.3 s | 14.26 | 200.0 | 605 | 5.5 % | | | | | | | |

Every level of worlds 2-4 also has a finishing plan with margin above NEAR_PX (the "no near
miss" star is possible) and a finishing all-gems plan (tested).

World 5 (`tests/unit/world5.test.ts`: the same suite, unchanged; same model, 200 attempts, seed
1000+id). It opens harder than world 4 opened and easier than its boss, and level 50 is the
hardest level by margin, window and the model's finish rate.

| Level | Twists | Len | Margin | Window | Speed | Human |
|---|---|---|---|---|---|---|
| 41 | dive (intro) | 37.6 s | 29.49 | 325.0 | 540 | 73.5 % |
| 42 | lean, sway (intro) | 41.8 s | 26.95 | 308.3 | 550 | 53.0 % |
| 43 | zoom out, zoom in (intro) | 39.8 s | 25.00 | 291.7 | 560 | 43.5 % |
| 44 | side (intro) | 37.0 s | 22.46 | 275.0 | 570 | 38.5 % |
| 45 | dive; dive + lean | 37.9 s | 20.90 | 258.3 | 580 | 20.5 % |
| 46 | sway; zoom out | 36.1 s | 18.36 | 241.7 | 590 | 13.5 % |
| 47 | side; dive; zoom in | 42.2 s | 16.21 | 233.3 | 600 | 12.5 % |
| 48 | dive + sway; side | 37.1 s | 14.45 | 208.3 | 610 | 7.5 % |
| 49 | zoom out + lean; side; dive | 38.5 s | 12.70 | 200.0 | 620 | 7.5 % |
| 50 boss | dive; side; dive + lean | 47.6 s | 11.33 | 175.0 | 630 | 1.0 % |

The solver and the model do not know about twists: these numbers are for the geometry. What a
twist costs a person is not modelled (see Unfinished).

Two cautions about that table. Level 50's margin of 11.33 px is what the bisection returns, and
feasibility is not monotonic in the clearance there (a plan exists at 11.75, none at 11.5, none
from 12), so the number is not a bound in either direction; the suite therefore also solves
every level of a world at the clean star's own clearance (NEAR_PX + 1 = 11 px, 100 ms holds)
and replays that plan tick for tick with no near miss. And the twist chambers are geometry:
`TWIST_LEAD`, `TWIST_TAIL` (`patterns.ts`) and `MAX_ROLL_DPS` (through `easeFor`, which sets
how long a lean's chamber is) move everything after them in levels 41-50, including which
beat lines gates and lasers land on. They are not free presentation knobs: changing one means
re-running the world 5 suite and re-reading this table.

Lookahead under each twist (`tests/unit/twist.test.ts`, every level 41-50, every second tick).
The normal view shows 930 px ahead of the spark to the screen edge, 700 px of it below the HUD
band; in time, the tightest existing view is that at the fastest speed the game reaches (endless
cap under FAST, 897 px/s): 1.04 s and 0.78 s. Measured to an 8 px step (normal: 928 / 696):

| Twist | Ahead, fully on | Clear of the HUD band | Zoom | Fastest roll |
|---|---|---|---|---|
| dive | 928 px | 928 px (nothing of the HUD is ahead) | 0.92 (0.79-0.85 with a lean) | - |
| side | 936 px | 936 px | 0.67 | - |
| lean 6-10 degrees | 984 px or more | 744 px or more | 0.85-0.89 | 11.5 deg/s |
| sway 6-7 degrees | 976 px or more | 728 px or more | 0.91-0.92 | 7.0 deg/s |
| zoom out | 1160 px | 872 px | 0.80 | - |
| zoom in | 760 px = 1.76 s at its SLOW speed | 568 px = 1.31 s | 1.22 | - |

During every ease the lookahead stays at or above the normal view's (tested per tick); zoom in
is the one twist below it in px, which is why it only exists under a SLOW gate (the rule is
tested in seconds: at least 1.04 s and 0.78 s).

Progress score (`meta.ts`, pure, tested): 10 per star + 15 per level finished + endless best/10
(cap 400) + 10 per best-streak day (cap 30) + 4 per daily day (cap 100) + 10 per trail and 5 per
shape owned beyond the free one + 15 per feat. Ranks at 0, 60, 150, 280, 450, 650, 900, 1200,
1550, 1950, 2400, 2900: Ember, Flicker, Spark, Glow, Flare, Blaze, Torch, Beacon, Comet, Nova,
Pulsar, Supernova.

Gem income against prices (the figures below are for worlds 1-4; world 5 adds level gems 30,
stars 60, world clear 60 and feats 100 = 250 more one-time gems, and Dive pays like Endless).
One-time income: level gems 120, stars 240 (2 each), world clears
140, feats 425 = 925; repeating: daily streak 5-20 a day plus the day's gems, endless 1 per
250 m. Prices: trails 3, 6, 10 (common), 15, 20, 26, 32 (rare), 40, 48, 56, 64 (epic), 80, 95,
110, 125 (legendary), 160, 200 (mythic) = 1090, shapes 6-32 = 120; 4 trails are earned only.

| Stage (one ~15 min session) | Typical income | Next trail costs |
|---|---|---|
| First session, world 1 levels 1-5 | ~35 (3 gems + ~3 stars/level, First Light 5) | 3 / 6 / 10 / 15 |
| Finishing world 1 | ~60-80 (stars, world clear 20, Ignited 15, Starlit 15) | 20-32 |
| World 2 | ~40-60 + world clear 30, Prism Breaker 25 | 40-64 (epic) |
| World 3 | ~40-60 + daily 5-12 + clear 40 | 64-95 |
| World 4 / replaying for stars | ~40-60 + daily + endless + clear 50 | 110-200 |

### Measured

- Retry (smoke test, in the page from the death): tap accepted 262 ms after death, run restarted
  at 262 ms, sim advancing at 395 ms.
- Stepped-clock input tests: a 5 ms tap between frames → exactly one held tick (3 of 3); a press
  3 ms before the end of a 200 ms frame → every tick ending before it ran released, the first held
  tick is the first ending after it; at 30 fps with Phaser's 16.7 ms clamp emulated the run kept
  0.993 sim s per real s in the first second and 1.001 later.
- Own JavaScript per frame while playing (earlier measurement): avg 1.3 ms, p95 8 ms on this
  software-rendered machine.
- Animation round, level 10 autopilot, the old and new builds run back to back twice (load ~6):
  own update avg 1.65 / 1.64 ms before → 2.09 / 1.89 ms after (p95 7.5 / 7.3 → 8.4 / 8.1, max
  18.3 / 10.9 → 12.5 / 12.6); step+render avg 3.82 / 3.99 → 5.49 / 3.92 ms. About +0.3-0.45 ms.
- Presentation test (`tests/e2e/presentation.spec.ts`): levels 6 and 34 (mirror twin, portals,
  dark section) on autopilot under a stepped clock with `fx=1` and `fx=0` give the same sim
  hash, tick, position and gems.
- Retry latency on the game clock (stepped, so machine load cannot affect it): tap taken
  264 ms after death, run advancing at 297 ms (33 ms frames, fx on and off), 272 / 289 ms at
  17 ms frames; identical for the build before the animation round.
- Content round, own update per frame, autopilot, load ~4: level 10 avg 2.35 ms (max 14.3),
  level 40 avg 2.29 (max 13.1), level 30 avg 2.04 (max 9.6), level 20 avg 1.83 (max 8.0). New
  hazards are drawn with one Graphics per frame (no baking), so no mid-run hitch.
- Twist round. Unit: 212 tests (17 files); e2e: 33 tests, run twice in a row after the review
  fixes, 33 of 33 both times. Sim hash, tick, position and gems on a stepped clock are the same with twists
  on, with `?twist=0` and with `?fx=0` (levels 41 dive, 42 lean and sway, 43 zoom in, 44 side,
  45 dive under a lean, 47 a chained chamber; 41 and 48 again in the fx on/off test; an endless
  run with and without its stretches). Own update per frame on this machine's GPU (headless
  Chrome, D3D11, RTX 3060 Ti, real clock, autopilot, last 240 frames): level 10 normal view avg
  0.28 ms (step+render 1.16), level 44 sideways 0.16 (0.80), level 42 leaning 0.18 (0.81): no
  cost that shows on a desktop GPU. Not measured on a phone.
- One texture per batch (`GameScene.create`, see "Unfinished" for why). Level 50 on the
  autopilot, real clock, the setting flipped every 1.5 s between Phaser's default (16 units)
  and 1. Draw calls per frame: 25.7 -> 38.9 on software GL, 25.6 -> 39.1 on the GPU (about 13
  more, +52 %; 37 in the normal view, 38-40 dived or sideways, 42-43 mid-fold). Step+render
  time per frame: 1.87 -> 1.79 ms on software GL (318 and 346 frames in the same 21 s: no
  slower), 1.37 -> 1.27 ms on the GPU at a steady 60 fps. Phones always ran this path.
- Human model and seeds: the streams the table uses (seed 1000+id) start with finishes on
  levels 8-10 (L8 `FFF.......F.`, L9 `F......F.F..`, L10 `.F.F........`); over 200 attempts they
  give the table's 29.0 / 26.5 / 10.0 %, fresh seeds 32.0 / 22.5 / 13.5 %. Lucky starts, not a
  wrong table.

### Deviations from the concept, and why

- **No separate menu or result scene**; title and cards are overlays of the game scene.
- **The run starts on the first press** and starts slow (launch ramp), not at full speed.
- **Flip ends on its own gate** (`unflip`), not a second flip; speed gates end on "1× speed".
- **Hit-stop only on death**; gates get a zoom punch.
- **Gradient art is canvas-drawn** rather than core texture recipes.
- **Phaser touchcancel fix** (`src/input/touchCancelFix.ts`).
- **Frame cap differs under automation** (200 ms vs 100 ms for players), so game time follows the
  wall clock on this ~5 fps build machine; tests that need exact timing use Playwright's clock.
- **Real-touch test uses the Playwright clock and re-plans from the spark's real state** before
  each move (open-loop replay random-walked off the line). It proves press/release steering,
  >30 % of level 1 with real CDP touches (32.2 % last run), multi-touch and cancel safety, and
  tap-to-retry; not real-time latency.

### Candidates for core

- A music step sequencer driven by position on the music bus.
- Canvas (gradient) texture recipes.
- The Phaser touchcancel `cancelable` check.
- A hold input with timestamped edges and a per-tick edge queue (`HoldInput` + `EdgeQueue`).
- Real-time deltas for real players (Phaser's 16.7 ms clamp after load/refocus slows every
  fixed-tick game for its first ~2-4 s).
- A letterbox styling hook.
- A presentation toggle plus a running sim hash in the test hook, to prove visuals never touch
  the sim.
- Pooled, typed-array "world" sprite layers (motif + motion spec) for animated backgrounds.

### Unfinished / not verified

- Keys/shortcuts were not built: climb speed is input-independent, so a "shortcut" cannot save
  time, and a key would make hazards depend on run history (solver state ×2). Speed ramps are
  covered by the existing speed gates.
- Not heard: the audio mix was never listened to. Not run on a phone (frame time, haptics,
  audio latency). Levels are tuned against a model, not people.
- Twists were looked at in screenshots (390x844) and proved harmless to the sim, never played by
  a person: whether a fold disorients, whether the sideways view at zoom 0.67 is comfortable on
  a small phone, and what each twist costs in finish rate are unknown. The solver and the human
  model fly the geometry only.
- Fixed, kept here because it will bite again if the setting is lost: under a software
  rasteriser (headless Chromium's SwiftShader, a desktop browser without hardware acceleration)
  walls and bars showed screen-aligned holes whenever the view was rotated. Phaser 4.2.1's
  multi-texture shader (`GetTexture-glsl.js`) picks its sampler with `outTexDatum == float(i)`
  and falls through to transparent; that varying is constant over a quad, but a software
  rasteriser does not interpolate it exactly across a rotated triangle. `GameScene.create()`
  sets `renderNodes.setMaxParallelTextureUnits(1)`, the path Phaser takes by itself on phones.
  `tests/e2e/twists.spec.ts` samples both walls under a lean (level 42) and a dive under a lean
  (level 45) in default headless Chromium, and as a control turns the default back on and
  expects the holes (38 and 20 of its samples). The screenshots in `tests/artifacts/girdap/`
  are taken on that software GL.
- Dive has no online board (the boards live in `store/apps.json`).
