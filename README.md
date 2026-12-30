# Salmon Drift — v5.1

A browser-based 3D drift-racing game built with **React 19 + TypeScript + Vite + Three.js (r188)**.
Race across **24 circuits** (desert canyons, volcanic coasts, alpine snow, neon streets, LEGO/cartoon courses, and F1 GP tracks with 360° circle drive-arounds and modular **3D stunt sections**) with **26 customizable cars** (including the flagship **HYPERION ULTRA-X**), **7 race modes**, an interactive **3D showroom garage**, replays, photo mode, gamepad/touch controls, and an optional **Jolt Physics WebAssembly** backend.

---

## Development & Verification

```bash
npm install
npm run dev      # Vite dev server on http://localhost:3000
npm run lint     # TypeScript strict check (tsc --noEmit)
npm test         # Run all unit & integration tests (tsx --test)
npm run build    # Production bundle in dist/
npm run preview  # Serve the production build locally
```

The production build uses relative asset URLs (`base: './'`) so it deploys cleanly from any static host or subpath.

---

## Release Highlights (v3.5 – v5.1)

### v5.1 — Modular 3D Stunt Tracks & Surface-Relative Physics
- **Procedural Stunt Geometry (`src/game/stunts.ts`, `src/game/stuntBuilder.ts`)**: Added deterministic (`mulberry32`) high-segment spline decks, raised guardrails, instanced support pylons, and BVH acceleration for **Loop-de-Loops** (horizontally offset entry/exit to eliminate self-intersection), **Corkscrews / Barrel Rolls**, **Banked Wall Rides (75°–110°)**, **Half-Pipes / U-Ramps**, **Twisted Ribbons (180° inverted road)**, and **Gap Jumps** across 7 featured circuits.
- **Surface-Relative Downforce & Alignment (`src/game/physics/vehiclePhysics.ts`)**: Tracks surface normals along local `-up`, aligns pitch/roll smoothly on steep banks and inversions, applies speed-scaled artificial local downforce on slopes `> 45°` and upside-down segments, and detaches under gravity below threshold speed.
- **Boost Pads & Stunt-Aware Camera**: Deterministic Boost Pads precede stunt entrances and trigger forward impulse (preserving the `3% / 30%` nitro lockout hysteresis) with animated chevrons and SFX, while the follow camera interpolates its up-vector along the shortest arc without gimbal lock (preserving `V` rear-view and `C` camera cycling).

### v4.5 — Jolt Physics WASM Adapter
- **Opt-In Rigid-Body Backend (`src/game/physics/joltBackend.ts`)**: Added `jolt-physics` (WebAssembly) behind a clean `PhysicsBackend` interface alongside the default deterministic `StandardPhysicsBackend`.
- **Zero Cost Unless Enabled**: Jolt WASM is lazy-loaded via Vite `?url` (`locateFile`) only when **Settings → Camera & HUD → Physics Engine → Jolt WASM (Beta)** is selected.
- **Explicit Memory Lifecycle**: Every Jolt body, shape setting, filter, and `JoltInterface` is removed and released via `Jolt.destroy()` through `disposePhysicsResource()` in `src/game/engine/resourceManager.ts`, with automatic fallback to the standard drift solver if WASM fails to initialize.
- **Unit Tests & Benchmark Helper**: Added `src/game/physics/joltBackend.test.ts` and `benchmarkPhysicsStep()` to compare frame times between `standard` and `jolt-wasm` backends.

### v4 — Engine Modernization
- **Modularized Engine Architecture**: Extracted core subsystems out of `src/game/desertScene.ts` (`focusManager`, `garageController`, `cameraController`, `worldBuilder`, `vfxSystem`, `postProcessing`, `bvhHelper`, `devTools`).
- **Post-Processing & Adaptive Quality**: Replaced chained Three.js passes with **`pmndrs/postprocessing`** (`HalfFloatType`, merged `EffectPass`: Bloom, Vignette, SMAA, ACES Filmic tone mapping) and added **Low / Medium / High / Auto** graphics quality presets with hysteresis (`AutoQualityController`).
- **Integrated Open-Source Stack**:
  - **`fastnoise-lite`**: Deterministic terrain strata noise seeded via `mulberry32`.
  - **`three-mesh-bvh`**: Static terrain bounding-volume hierarchy acceleration (auto-disposed on teardown).
  - **`stats-gl` & `lil-gui`**: Dev-only live tuning & profiling drawer gated behind `import.meta.env.DEV`.

### v3.7 — Complete UI Redesign (1-to-1)
- **Title Screen Command Deck**: 7 mode tabs, 10 biome filters, vertical track selector with biome gradients, live SVG track preview with roundabout markers, elevation sparkline, 2×3 specs grid, and driver XP bar.
- **Race HUD & Minimap**: Left-stripe position card flush above a full 6-row live vertical leaderboard with gap deltas, centered millisecond lap timer with embedded sector progress bar, borderless floating circuit minimap with directional `YOU` arrow and `N` compass rose, curved 32-segment LED RPM bar, glowing orange gear badge, and `NITRO // N2O` gauge.
- **Results Modal**: Metallic gold victory banner, slanted rank badge, primary/secondary telemetry cards, best lap divider, XP progress bar, and replay/photo/garage/race-again actions.

### v3.5 – v3.6 — World, Physics & Optimization
- **Solid Object Collisions**: Trees, palms, cacti, rocks, buildings, brick arches, floodlight poles, and roundabout islands are physically solid with glancing bounce physics (`track.solidColliders`).
- **360° Roundabouts on All 24 Circuits**: Full drivable circular carousels with curbs, lane guides, and center monuments (twin carousels on F1 tracks).
- **Deterministic Random Routes**: 7 procedural route variants (`CHICANE`, `SWEEPER`, `REVERSE`, `ALT SPLIT`, `HAIRPIN`, `CHAOS`, `SWITCHBACK`) seeded with `mulberry32` (zero `Math.random()` in `src/game/`).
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
