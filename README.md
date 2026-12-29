# Salmon Drift — v4

A browser-based 3D drift-racing game built with **React 19 + TypeScript + Vite + Three.js (r188)**.
24 circuits (including LEGO/cartoon and F1 GP tracks with 360° circle drive-arounds), 25 customizable cars, 7 race modes, a 3D showroom garage, replays, and photo mode.

---

## Development & Verification

```bash
npm install
npm run dev      # Vite dev server on http://localhost:3000
npm run lint     # TypeScript strict check (tsc --noEmit)
npm test         # Run all 50 unit & integration tests (tsx --test)
npm run build    # Production bundle in dist/
npm run preview  # Serve the production build locally
```

The production build uses relative asset URLs (`base: './'`).

---

## Highlights (v3.5 – v4)

- **v4 Engine Modernization**:
  - Modularized `desertScene.ts` into dedicated engine/world modules (`focusManager`, `garageController`, `cameraController`, `worldBuilder`, `vfxSystem`, `postProcessing`, `audioEnhancer`, `bvhHelper`, `devTools`).
  - Replaced chained Three.js post-passes with `pmndrs/postprocessing` (`HalfFloatType`, merged `EffectPass` with Bloom, Vignette, SMAA, ACES tone mapping) and added **Low / Medium / High / Auto** graphics quality presets with hysteresis.
  - Integrated `FastNoiseLite`, `three-mesh-bvh`, `three.quarks`, `meshoptimizer` (`MeshoptDecoder`), and `howler` spatial audio companion.
- **v3.7 Redesign (1-to-1)**:
  - **Title Screen Command Deck**: 7 mode tabs, 10 biome filters, vertical track selector with biome gradients, live SVG track preview with roundabout markers, elevation sparkline, 2×3 specs grid, and driver XP bar.
  - **Race HUD & Minimap**: Left-stripe position card flush above a full 6-row live vertical leaderboard with gap deltas, centered millisecond lap timer with embedded sector arrowhead progress bar, borderless floating circuit minimap with directional `YOU` arrow and `N` compass rose, curved 32-segment LED RPM bar, glowing orange gear square, and `NITRO // N2O` gauge.
  - **Results Modal**: Metallic gold victory banner, slanted rank badge, primary/secondary telemetry cards, best lap divider, XP progress bar, and replay/photo/garage/race-again actions.
- **v3.6 World & Physics**:
  - Solid object collisions (`track.solidColliders`) for trees, rocks, buildings, arches, poles, and roundabout islands.
  - 360° circular drive-arounds on all 24 circuits (twin carousels on F1 circuits).
  - 7 deterministic procedural route modes (`CHICANE`, `SWEEPER`, `REVERSE`, `ALT SPLIT`, `HAIRPIN`, `CHAOS`, `SWITCHBACK`).
- **v3.5 Optimizations**:
  - GPU instancing, cached shadow updates, 3-level LOD, deterministic PRNG (`src/game/engine/rng.ts`), and material pooling.
- **Preserved Core Fixes**:
  - Canvas focus restoration (`tabindex="0"`, capture-phase keydown, centralized focus helper, 3s stuck-throttle watchdog).
  - Nitro lockout hysteresis (cuts out at ≤3%, locked until ≥30%).

---

## External Asset & Authoring Pipeline

See [`docs/assets.md`](docs/assets.md) for:
- **Material Maker** procedural PBR texture authoring into `public/textures/` (with automatic fallback to built-in canvas PBR textures in `src/game/textures.ts`).
- **glTF-Transform / meshoptimizer (`gltfpack`)** optimization workflow for future `.glb` vehicles and props loaded via `MeshoptDecoder`.

---

## Project Layout

```text
src/
  App.tsx                  UI shell, screens, career flow, throttled HUD updates
  components/              Title screen, RaceHud, MinimapCanvas, Garage, Modals
  game/
    desertScene.ts         Core engine orchestrator (renderer, loop, race state)
    engine/
      vfxSystem.ts         Extracted particle/skid/vapor/debris/spark pools
      garageController.ts  Car selection & visual customization controller
      cameraController.ts  Chase/replay/photo cameras & screenshot capture
      focusManager.ts      Centralized canvas focus & stale-input guard
      perfMonitor.ts       Smoothed FPS/GPU/frame metrics & auto quality tiering
      resourceManager.ts   Safe disposal & GLTF MeshoptDecoder registration
      devTools.ts          Dev-only stats-gl & lil-gui wiring (import.meta.env.DEV)
      rng.ts               Deterministic mulberry32 PRNG
    world/
      worldBuilder.ts      Track/river/atmosphere construction & environment maps
    physics/
      vehiclePhysics.ts    Arcade-sim drift physics & nitro hysteresis
    ai/                    Spline racing-line & overtaking AI
    modes/                 7 race modes & championship scoring
    progression/           Career XP, unlocks, upgrades & achievements
    storage/               IndexedDB career save & localStorage preferences
    textures.ts            Procedural PBR sets + optional public/textures/ loader
    terrain.ts             FastNoiseLite-enhanced heightfield + BVH raycast support
    roadSurface.ts         Multi-layer road geometry + BVH raycast support
    sound.ts               Web Audio + Howler.js layered & spatial audio hooks
```

---

## Controls

| Action | Key |
| --- | --- |
| Steer / throttle / brake | `A` `D` / `W` / `S` or arrow keys |
| Nitro boost | `Space` |
| Camera cycle | `C` |
| Pause / restart | `P` / `R` |
| Performance overlay | `F3` |
| Photo mode / Replay | Pause menu or post-race results |

Touch controls and gamepads are supported.

---

## Credits

Original game and design by **2Abdurahmon25** — [Racing-Game](https://github.com/2Abdurahmon25/Racing-Game).
