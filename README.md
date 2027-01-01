# Salmon Drift — v5.8

A browser-based 3D drift-racing game built with **React 19 + TypeScript + Vite + Three.js (r188)**.
Race across **24 circuits** (desert canyons, volcanic coasts, alpine snow, neon streets, LEGO/cartoon courses, and F1 GP tracks with 360° circle drive-arounds and continuous **3D stunt sections**) with **26 customizable cars** (including the flagship **HYPERION ULTRA-X**), **7 race modes**, an interactive **3D showroom garage**, replays, photo mode, gamepad/touch controls, and deterministic **Standard Drift** physics (with optional **Jolt Physics WebAssembly** beta backend).

---

## Development & Verification

```bash
bun install      # Or: npm install
bun run dev      # Vite dev server on http://localhost:3000
bun run lint     # TypeScript strict check (tsc --noEmit)
bun test         # Run all unit & integration tests (CI uses Bun)
bun run build    # Production bundle in dist/
bun run preview  # Serve the production build locally
```

The production build uses relative asset URLs (`base: './'`) so it deploys cleanly from any static host or subpath.

---

## Release Highlights (v3.5 – v5.8)

### v5.8 — Road-Blended Stunts, Flush Curbs, AI Loop Traversal & 3D Loop Camera
- **Seamless Road-Matched Stunts (`src/game/stunts.ts`, `src/game/stuntBuilder.ts`)**: Replaced floating untextured stunt shells and towering cyan side panels with road-matched asphalt textures, solid tapered concrete undersides/fascia, and low-profile tapered guardrails with subtle painted trim. Half-pipes now taper `pipeDepth` smoothly from `0` at entry/exit to full U-bowl depth mid-span.
- **Road Surface & Curb Polish (`src/game/roadSurface.ts`)**: Switched apex curbs from gapped blocks to continuous flush segments, lowered/smoothed road shoulders, and suppressed overlapping curbs, sidewalks, rumble strips, crosswalks, lane arrows, studs, and flat road stripes across stunt transition zones.
- **True 3D Loop-de-Loop Traversal for AI Bots & Player (`src/game/raceLogic.ts`, `src/game/ai/aiController.ts`)**: Replaced 2D XZ loop driving with arc-length `stuntU` rail coupling, monotonic `trackS` progress tracking, elevation-gated car collisions, and loop-aware AI acceleration with 2D stuck-recovery disabled inside loops so bots cleanly clear every 360° loop.
- **Loop-Aware 3D Camera & Rig Basis (`src/game/desertScene.ts`)**: Updated `syncRigs()` and all camera presets (`chase`, `far`, `hood`, `cockpit`, `bumper`, `cinematic`) to orient from the car’s true 3D `(forward, up, right)` basis inside loops with tighter clearance and faster smoothing so the camera stays cleanly inside the loop instead of clipping horizontally through the wall.

### v5.7 — Instant Start Race, Post-FX Effect Isolation & Physics Stability Fix
- **18× Faster Race Start (`src/game/desertScene.ts`)**: Added `buildRigSignature()` caching so `resetState()` skips destroying and rebuilding all 6 car rigs (plus `optimizeObject3DTree()` vertex welding and shader recompilation) when the roster/car/customizations match the title screen. Also fired `onPhaseChange('playing')` immediately without stalling the click handler on a redundant synchronous `renderNow()`.
- **No-Op Guard on Quality Updates (`src/game/desertScene.ts`)**: Cached last-applied quality tier, viewport size, and DPR in `applyResolvedQuality()` so unrelated preference updates (audio, minimap, keybindings) no longer reallocate renderer/composer buffers or dirty the shadow map.
- **Dedicated Post-Processing Effect Instances (`src/game/engine/postProcessing.ts`)**: Stopped sharing `BloomEffect`, `VignetteEffect`, and `ToneMappingEffect` instances across `highPass` and `mediumPass`.
- **Standard Drift Default + Jolt WASM Hardening (`src/game/storage/localSettings.ts`, `joltBackend.ts`, `SettingsModal.tsx`)**: Reverted the default physics backend to `standard` (migrating `v2` preferences to `salmon_drift_prefs_v3` so existing v5.5/v5.6 profiles move off the crashing `jolt-wasm` default), skipped stunt triangle extraction when not running Jolt, filtered degenerate/non-finite triangles, destroyed `shapeResult`/`meshSettings`/`triList` in `finally`, and sized Jolt body pools to `1024/1024/512`.

### v5.6 — GPU Fill-Rate Optimization, Real Quality Tier Scaling & Sky Clipping Fix
- **Real Per-Tier DPR & Composer Scaling (`src/game/engine/postProcessing.ts`, `desertScene.ts`)**: Added `getTierPixelRatio()` (`low: 1.0`, `medium: 1.25`, `high: Math.min(devicePixelRatio, 2)`) and resized both the WebGL renderer and `EffectComposer` whenever quality tier changes.
- **Tiered Post-Processing Passes (`src/game/engine/postProcessing.ts`)**: Split `EffectPass` into `highPass` (SpeedOptics + Bloom + Vignette + SMAA + ACES Filmic) and `mediumPass` (lighter Bloom + Vignette + ACES Filmic, no SMAA or DoF); `low` tier now bypasses the HalfFloat composer completely and renders directly to the backbuffer with native `ACESFilmicToneMapping`.
- **Shadow Map & Fog-Sheet Tiering (`src/game/desertScene.ts`)**: Scaled directional shadows per tier (`high: 1024`, `medium: 512`, `low: off`) and disabled the extra half-resolution `sandFogGroup` render + composite pass on `low` tier.
- **Perf Overlay & Sky Dome Far Plane (`src/game/desertScene.ts`, `src/App.tsx`)**: Gated full `estimateSceneStats(this.scene)` traversals behind `F3` perf overlay visibility (every 24 frames), and raised both `camera` and `fogCamera` far planes from `1150` to `2200` so the radius-`1400` sky dome is never frustum-clipped.

### v5.5 — Continuous Stunts, Jolt Primary Solver, AI Fixes & Rendering Upgrade
- **Continuous Stunt Geometry & Single-Source Collisions (`src/game/stunts.ts`, `src/game/stuntBuilder.ts`)**: Fixed the loop-de-loop C0/C1 entry/exit discontinuity by anchoring entry, circle, and exit to a unified reference frame with smoothstep helix offset and finite-difference ramp tangents/normals. Shared cross-section helpers keep half-pipe decks and Jolt triangle colliders in exact parity (`pipeDepth`), offset guardrails onto the lip, skip pylons on loops/inverted frames, and emit indexed smooth-normal decks.
- **Jolt Physics WASM Primary Solver (`src/game/physics/joltBackend.ts`, `physicsBackend.ts`)**: Promoted `jolt-wasm` as the default physics backend with `loadStuntTriangles()` mesh collider loading and seamless automatic fallback to `StandardPhysicsBackend` if WASM fails or runs headless.
- **Orthonormal Car & Camera Stability (`src/game/desertScene.ts`, `cameraController.ts`, `raceLogic.ts`)**: Replaced degenerate `setFromUnitVectors` with zero-allocation orthonormal `Matrix4.makeBasis()` alignment to stop upside-down heading flips; fixed antiparallel 180° flips when `camFwd` is collinear with `currentUp`; added shortest-arc airborne normal slerp, smooth lateral guardrail clamping, elevation-gated river checks (`y < 1.8`), instant safe-anchor reset (`R`), and a **Full Stunt Roll / Horizon-Locked** comfort toggle.
- **Stunt Entry Speed Gates & AI Racecraft (`src/game/ai/aiController.ts`, `RaceHud.tsx`)**: Added amber→green speed-gate arches and a compact HUD stunt approach indicator; re-enforced `stuntMinSpeed` after `blockedCapSpeed` so AI never stalls in loops; switched peer clearance to a two-pass check; preserved stuck recovery until cleared; applied corner `mistakeWave` to steering; and deduplicated nitro lockout checks.
- **CI Standardized on Bun (`.github/workflows/ci.yml`)**: Switched CI to `actions/checkout@v5` + `oven-sh/setup-bun@v2` matching `bun.lock`.
- **v5.5 Rendering & VFX Pipeline (`src/game/engine/postProcessing.ts`, `shaders.ts`, `vfxSystem.ts`, `terrain.ts`)**:
  - **Merged Post-Processing (`SpeedOpticsEffect`)**: `HalfFloatType` HDR pipeline with **radial blur**, **heat haze** distortion, lightweight horizon **depth of field**, mipmap **bloom**, SMAA, vignette, and **ACES Filmic tone mapping**.
  - **Lighting, Materials & Atmosphere**: Procedural **HDR lighting** & cached **shadow mapping** (with self-shadowing across tracks/stunts), **PBR materials** with **metalness maps**, **subsurface scattering** foliage/sand sheen, water **refraction**/Fresnel shader, **atmospheric scattering** & directional **phase functions**, **ray-marched** sky/sun god rays, and surface **decals** (skid marks, curbs, wear).
  - **Geometry, Particles & Destruction**: GPU **instancing**, subdivided curved stunt decks (**subdivision**), procedural `fastnoise-lite` terrain (**procedural terrain**), **additive blending** on boost pads/glows/sparks, high-speed **ribbon trails** (vapor/skids), and an **extra-detailed destruction system** with particle puffs, sparks, flying debris chunks, volumetric blasts, and impact hit-stop.

### v5.1 — Modular 3D Stunt Tracks & Surface-Relative Physics
- **Procedural Stunt Geometry (`src/game/stunts.ts`, `src/game/stuntBuilder.ts`)**: Added deterministic (`mulberry32`) high-segment spline decks, raised guardrails, instanced support pylons, and BVH acceleration for **Loop-de-Loops**, **Corkscrews / Barrel Rolls**, **Banked Wall Rides (75°–110°)**, **Half-Pipes / U-Ramps**, **Twisted Ribbons (180° inverted road)**, and **Gap Jumps** across 7 featured circuits.
- **Surface-Relative Downforce & Alignment (`src/game/physics/vehiclePhysics.ts`)**: Tracks surface normals along local `-up`, aligns pitch/roll smoothly on steep banks and inversions, applies speed-scaled artificial local downforce on slopes `> 45°` and upside-down segments, and detaches under gravity below threshold speed.
- **Boost Pads & Stunt-Aware Camera**: Deterministic Boost Pads precede stunt entrances and trigger forward impulse (preserving the `3% / 30%` nitro lockout hysteresis) with animated chevrons and SFX.

### v4.5 — Jolt Physics WASM Adapter
- **WebAssembly Rigid-Body Backend (`src/game/physics/joltBackend.ts`)**: Integrated `jolt-physics` behind `PhysicsBackend` with Vite `?url` lazy loading, explicit `Jolt.destroy()` lifecycle cleanup via `disposePhysicsResource()`, and `benchmarkPhysicsStep()`.

### v4 — Engine Modernization
- **Modularized Engine Architecture**: Extracted `focusManager`, `garageController`, `cameraController`, `worldBuilder`, `vfxSystem`, `postProcessing`, `bvhHelper`, and `devTools` out of `desertScene.ts`.
- **Adaptive Quality & Open-Source Stack**: **Low / Medium / High / Auto** presets with hysteresis (`AutoQualityController`), `fastnoise-lite`, `three-mesh-bvh`, `stats-gl`, and `lil-gui` (dev only).

### v3.7 — Complete UI Redesign (1-to-1)
- **Title Screen Command Deck**: 7 mode tabs, 10 biome filters, vertical track selector, live SVG track preview with roundabout markers, elevation sparkline, 2×3 specs grid, and driver XP bar.
- **Race HUD & Results Modal**: Left-stripe position card, 6-row live leaderboard, millisecond timer + sector progress bar, borderless minimap, 32-segment LED RPM bar, `NITRO // N2O` gauge, and metallic gold victory modal.

### v3.5 – v3.6 — World, Physics & Optimization
- **Solid Object Collisions & 360° Roundabouts**: Physically solid props and drivable circular carousels on all 24 circuits (twin carousels on F1 tracks).
- **Clean Non-Overlapping Route Variants**: Deterministic route variants (`CHICANE`, `SWEEPER`, `REVERSE`, `ALT SPLIT`) seeded with `mulberry32` and validated by `hasCleanSplineGeometry` to eliminate overlapping loops.
- **Rendering Optimizations**: GPU instancing, cached shadow updates, 3-level LOD with hysteresis, and shared material pooling.

---

## Controls

| Action | Default Key |
| --- | --- |
| Accelerate / Brake | `W` / `S` or `↑` / `↓` |
| Steer Left / Right | `A` / `D` or `←` / `→` |
| Nitro Boost | `Space` |
| Cycle Camera | `C` |
| Pause / Restart | `P` / `R` |
| Toggle Perf Overlay | `F3` |

Keys can be remapped inside **Settings → Controls**. Gamepads and mobile touch controls are supported automatically.

---

## Preserved Core Invariants

- **Canvas Focus Restoration**: `tabIndex={0}` on the WebGL canvas, capture-phase `keydown` listener, centralized focus helper (`src/game/engine/focusManager.ts`), and 3-second stuck-throttle watchdog.
- **Nitro Lockout Hysteresis**: Cuts out at `≤ 3%` charge and stays locked until `≥ 30%` to prevent oscillation.
- **Deterministic Simulation**: All terrain, props, routes, and effects derive from `mulberry32` (`src/game/engine/rng.ts`).
- **Throttled React HUD Updates**: Live telemetry ticks at `~16.7 Hz` via direct DOM refs to prevent 60 Hz React re-renders.

---

## Project Structure

```text
src/
├── App.tsx                       # App shell, HUD ref wiring, modal orchestration
├── components/                   # TitleScreen, RaceHud, ResultsModal, Garage, SettingsModal, PauseModal
├── game/
│   ├── desertScene.ts            # Main Three.js engine orchestrator
│   ├── cars.ts / maps.ts / track.ts / terrain.ts / roadSurface.ts / sound.ts
│   ├── physics/
│   │   ├── vehiclePhysics.ts     # Pacejka drift physics & surface grip model
│   │   ├── physicsBackend.ts     # PhysicsBackend interface + StandardPhysicsBackend
│   │   ├── joltBackend.ts        # Opt-in Jolt Physics WASM adapter + benchmark helper
│   │   └── joltBackend.test.ts   # Adapter lifecycle & contract tests
│   ├── engine/                   # postProcessing, vfxSystem, bvhHelper, devTools,
│   │                             # resourceManager, focusManager, cameraController, garageController,
│   │                             # materialPool, chunkCuller, geometryOpt, perfMonitor, replaySystem, rng
│   ├── world/worldBuilder.ts     # Track, river, and atmosphere construction
│   ├── ai/ / modes/ / input/ / progression/ / storage/
│   └── *.test.ts                 # Unit & integration test suite
docs/assets.md                    # Material Maker PBR & glTF-Transform / gltfpack asset guide
.github/workflows/ci.yml          # CI: lint, test, and production build on main
```

---

## Asset Pipeline

See [`docs/assets.md`](docs/assets.md) for optional external workflows:
- **Material Maker** procedural PBR textures → `public/textures/` (loaded via `loadOptionalPbrSet()` with automatic procedural fallback).
- **glTF-Transform / gltfpack** mesh optimization → loaded via `createOptimizedGltfLoader()` (`MeshoptDecoder`).

---

## Jolt WASM Benchmark Checklist

When evaluating `jolt-wasm` vs `standard` for future promotion to default:
1. Run `npm test` to confirm contract parity across `physics.test.ts`, `tracks.test.ts`, and `joltBackend.test.ts`.
2. Call `benchmarkPhysicsStep(backend, 120, 1/60)` on both backends with `track.solidColliders` loaded.
3. Compare p50/p95 frame time (ms), WASM cold-start latency (`initTimeMs`), and free/total allocator bytes (`freeMemoryBytes` / `totalMemoryBytes`) over a 5-lap 6-car race.
4. Confirm roundabout island bounces and solid-collider contacts match calibrated feel before switching the default backend.
