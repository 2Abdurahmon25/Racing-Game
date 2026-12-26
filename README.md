# Salmon Drift — v2.0 "Overhaul"

A 3D drift-racing game built with **React 19 + TypeScript + Vite + three.js**.
Five circuits, seven cars, five race modes, a 3D showroom garage, replays and photo mode.

This release is a full **graphics and presentation overhaul** of the original
`2Abdurahmon25/Racing-Game` codebase. Gameplay, physics, AI, career progression
and save data are unchanged — everything below the HUD has been rebuilt.

---

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # production bundle in dist/
npm run preview      # serve the production build
```

The production build uses relative asset URLs, so `dist/index.html` can also be
opened directly from a folder without a web server.

---

## What changed

### 1. New atmospheric sky (`src/game/skySystem.ts`)
The old three-stop gradient dome is gone. The sky is now a single-pass
procedural atmosphere with:

- a Rayleigh/Mie-inspired gradient whose hue follows sun elevation, so dawn,
  noon, sunset and night are genuinely different lighting conditions rather
  than tint swaps;
- an **HDR sun disc and corona** that feeds the bloom pass — the sun actually
  glows instead of being a flat circle;
- a **moon disc with a blue halo** for night racing;
- a **twinkling star field** with a faint galactic band;
- drifting **cumulus clouds** with sun-side silver lining, self-shadowing and
  horizon fade;
- an aerial-perspective haze band that fuses the dome into the terrain horizon.

Output is linear HDR, so the `OutputPass` performs exactly one tone-mapping step.

### 2. Physically-plausible surfaces (`src/game/textures.ts`)
The asphalt used to read as brown woven fabric because a 256 px texture was
stretched across a 24 m road. It is now:

- a multi-scale aggregate (per-pixel grit + fine gravel + coarse stone clusters);
- two burnished **wheel paths** where rubber has polished the binder;
- bitumen-rich **tar seams** that read darker and glossier;
- warm **sand drift** encroaching from the shoulders;
- mapped with a **square world-space texel footprint** (6 m tiles) so nothing smears.

Painted edge lines were removed from the texture and rebuilt as real geometry —
they stay crisp at any distance and any angle. Sand ripples were noise-warped so
they no longer read as repeating corduroy.

### 3. Geological terrain shading (`src/game/terrain.ts`)
- strata are now **horizontal and finely laminated** instead of a swirling
  caramel marble (warp amplitude cut by ~70 %, three band frequencies plus a
  fine lamina layer);
- added **erosion gullies**, desert varnish staining and cavity occlusion;
- the palette was desaturated toward real sandstone;
- canyon walls were pulled back and lowered so the horizon and sky are visible
  from the chase camera.

### 4. Instanced vegetation (`src/game/vegetation.ts`)
Palms and cacti were the most cartoonish elements in the game. They are now:

- **alpha-cut palm fronds** drawn from a procedural feather atlas (leaflet
  notches, bright rachis, sun-bleached tips) instead of solid green blades;
- built with **three layered frond rings** at different tilts for a full crown;
- merged into per-variant geometry and drawn with **one InstancedMesh per
  variant** — a full circuit of foliage now costs ~12 draw calls instead of
  several thousand;
- completed with **1 100 dry grass tufts**, 420 scattered rocks, 260 scrub
  bushes and river reeds, all instanced.

### 5. Circuit furniture (`src/game/circuitProps.ts`)
The track now reads as a race venue, not a road in a desert:

- **grandstands** with terraced seating, a roof, steel columns and an instanced
  crowd of ~700 individually coloured spectators;
- **floodlight masts** with emissive lamp heads that bloom;
- **sponsor billboards** with generated livery textures;
- **braking distance boards** (100 / 50).

### 6. Cinematic post-processing
- **SMAA** subpixel morphological anti-aliasing keeps shut-lines and guardrails crisp;
- **chromatic aberration** that grows toward the frame edges;
- a filmic grade with **split toning** (cool shadows, warm highlights), a proper
  S-curve, saturation control, aspect-corrected vignette and luminance-modulated
  grain;
- re-tuned **bloom** (lower threshold, higher strength) so emissives glow
  without washing out the sky.

### 7. Lighting rebalance
- the three stacked sand-fog planes that washed the entire frame in brown were
  cut back to a subtle ground haze;
- exposure, sun intensity, hemisphere fill and environment intensity were
  rebalanced so shadows read as shadows;
- the shadow map was raised to 2048² with a tighter 46 m frustum that follows
  the player, giving sharper contact shadows under the cars.

---

## Patch 2.0.1 — "car won't move" fix

A report came in that after buying a car in the garage and pressing **RACE CAR**,
the car would sit on the grid while the race timer kept counting.

Root cause: `handleStart` called `button.blur()` before starting the race. In
Firefox that can drop focus to the browser chrome, so the page stops receiving
`keydown` events — the timer kept running off `requestAnimationFrame`, but the
throttle never reached the engine.

Fixes shipped:

- the canvas is now focusable (`tabindex="0"`) and **re-focuses the game surface**
  right after `startRace()` / `restartRace()` and whenever the player clicks the
  game, so keyboard control is always restored;
- driving keys are now captured on `document` in the **capture phase**, so a
  focused overlay or a stopped propagation path can no longer swallow input;
- a **stuck watchdog** re-seats the car on the track centreline if the player
  holds throttle for 3 seconds without moving (and is not in water), so a car
  can never be permanently pinned against geometry.

---

## Patch 2.1 — handling, water, weather & content

- **Nitro hysteresis**: the tank no longer oscillates against its 3 % floor, so holding
  `Space` after a boost runs dry no longer stutters the car. Boost locks out until the
  tank recharges to 30 % or the key is released.
- **Car models**: widebody fender arches seat the wheels (no more tyre-through-shell
  clipping), wider track, deeper tinted glass with a clearcoat finish, proper mirror
  housings with reflective glass, DRL strips and amber corner indicators, plus soft
  volumetric headlight cones that only appear at night.
- **Two new cars**: VULCAN GT3 (S1 track, flat-six club racer) and TEMPEST RS
  (S2 hybrid AWD hypercar).
- **Water**: continuous hydroplane spray from all four corners, white water wake and
  expanding splash rings while crossing, plus a stronger entry splash.
- **Car-to-car contact**: real momentum exchange along the collision normal with
  restitution, off-centre hits now yaw the recipient, and harder impacts trade damage.
- **Nitro flames**: HDR-boosted plume with a white-hot core and embers spat from the
  exhaust while boosting.
- **Rain**: 420 fast diagonal rain streaks, wet-asphalt roughness/color response and
  reflective puddles scattered along the racing line.

---

## Project layout

```
src/
  App.tsx                  UI shell, screens, career flow
  components/              Title screen, HUD, garage, modals, minimap
  game/
    desertScene.ts         Engine: renderer, camera, race loop, effects
    skySystem.ts           NEW  procedural atmosphere
    circuitProps.ts        NEW  grandstands, floodlights, billboards
    vegetation.ts          NEW  instanced flora and ground clutter
    textures.ts            Procedural PBR texture sets
    terrain.ts             Height field + strata shader
    track.ts               Spline, sampling, props, rivers
    carBuilder.ts          Procedural car geometry and materials
    worldProps.ts          Landmarks, gantry, roadside furniture
    shaders.ts             Water, smoke, nitro, grading shaders
    physics/               Vehicle dynamics
    ai/                    AI drivers
    modes/                 Race mode logic
    progression/           Career and upgrades
    storage/               IndexedDB saves
```

## Controls

| Action | Key |
| --- | --- |
| Steer / throttle / brake | `A` `D` / `W` / `S` or arrow keys |
| Nitro boost | `Space` |
| Pause / restart | `P` / `R` |
| Photo mode | available from the pause menu |

Gamepad and touch controls are supported.

---

## Version 2.2 — Maps, Random Routes, River Fords & Road Props

- **3 New Maps** (8 total circuits): **Emerald Valley** (highland forest sweepers & ranger towers), **Amber Mesa** (terraced ochre canyon switchbacks & stepped buttes), and **Jade Harbor** (turquoise coastal bay & lighthouses).
- **Per-Race Random Route Variants**: Toggle `Random: On/Off` or press `Roll` on the title screen to generate deterministic seeded route variants (`CHICANE`, `SWEEPER`, `REVERSE`, `ALT SPLIT`) with shifted rivers, ford gaps, and shortcut arcs.
- **Ford-Style River-Crossing Visuals** (`src/game/riverCrossings.ts`): Submerged cobblestone ford decks, wet asphalt approach aprons, amber threshold stripes, graduated depth gauge posts, riverbank riprap boulders, animated whitewater foam bands, and overhead ford warning frames.
- **Additional Road Props** (`src/game/roadProps.ts`): Curvature-detected corner chevron boards, red/white outer tire-barrier stacks, roadside reflective delineator bollards, steel guardrails, and sector timing gantries (`S1`/`S2`).
- **Headlights Removed**: Removed front headlight buckets, lenses, DRLs, roof light pods, volumetric beams, and SpotLight emitters across all vehicles, replacing front housings with clean sculpted brake-cooling intake ducts and carbon roof fairings.

## Version 2.2.2 — Boost Lockout Patch

- **Depleted Nitro Lockout**: Boost now locks out as soon as fuel reaches `3%` or below and stays locked until it recharges back to `30%` (even if Space is kept held or tapped early), eliminating rapid low-fuel boost stuttering.
- **N2O Gauge Threshold Marker**: Added a subtle tick line at the `30%` recharge mark and a muted bar tint while nitro is locked out and recharging.

---

## Credits

Original game and design by **2Abdurahmon25** — [Racing-Game](https://github.com/2Abdurahmon25/Racing-Game).
Rendering overhaul, additional systems and documentation in this release.
