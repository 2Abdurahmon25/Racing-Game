# Salmon Drift — v5.0

A browser-based 3D drift-racing game built with **React 19 + TypeScript + Vite + Three.js**.
Race across **24 circuits** (desert canyons, volcanic coasts, alpine snow, neon streets, toy-block courses, and Grand Prix tracks with 360° circle drive-arounds) with **25 customizable cars**, **7 race modes**, an interactive **3D showroom garage**, packed 10-minute replays, photo mode, analogue gamepad/touch controls, and an optional **Jolt Physics WebAssembly** backend.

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

---

## Release Highlights (v5.0)

- **Fixed-Timestep Loop & Hit-Stop (`src/game/engine/frameLoop.ts`)**: Consistent physics across 30–240 Hz displays with ease-out impact hit-stop.
- **Handbrake, Drift-to-Earn Nitro & Hydroplaning (`src/game/physics/vehiclePhysics.ts`, `tuning.ts`)**: Dedicated handbrake slide (`Shift` / `RB` / `DRF`), faster nitro recharge while drifting (preserving the 3% cutoff / 30% rearm hysteresis), and high-speed water hydroplaning.
- **Analogue Gamepad & Touch Controls (`src/game/input/gamepadAndTouch.ts`, `MobileControls.tsx`)**: Analogue steering/throttle/brake with configurable deadzones and response curves, plus coarse-pointer touch controls with handbrake.
- **Procedural Web Audio Engine (`src/game/sound.ts`)**: Master compressor/limiter, RPM-driven engine synthesis, dual-band tire squeal, surface/wind/nitro layers, spatial pass-by SFX, and a lookahead music scheduler.
- **Gameplay & Save Correctness**: Wrong-way lap exploit fix, off-track and wrong-way HUD alerts, Sprint Race Gold/Silver/Bronze PAR medals, all 24 maps registered in `VALID_MAP_IDS`, save-version quarantine and `updatedAt` selection, and packed `Float32Array` replay ring buffer (up to 10 minutes @ 30 Hz).
- **Rendering, UX & Resilience**: Offscreen static minimap cache with DPR scaling, 60 Hz adaptive quality recovery, extended material pool deduplication, WebGL context-loss handlers, Fresnel/SSS fog ordering fix, `KeyV` hold rear-view camera, focus-trapped accessible dialogs, dynamic 24-map records count, and React `ErrorBoundary`.
- **Lean Dependencies**: Removed unused `three.quarks`, `meshoptimizer`, `howler`, `autoprefixer`, and `esbuild` packages.

---

## Controls

| Action | Default Key |
| --- | --- |
| Accelerate / Brake | `W` / `S` or `↑` / `↓` |
| Steer Left / Right | `A` / `D` or `←` / `→` |
| Handbrake Drift | `Shift` |
| Nitro Boost | `Space` |
| Rear-View Camera (hold) | `V` |
| Reset to Track | `Backspace` |
| Cycle Camera | `C` |
| Pause / Restart | `P` / `R` |
| Mute Audio | `M` |
| Toggle Perf Overlay | `F3` |

Keys can be remapped inside **Settings → Controls**. Gamepads and mobile touch controls are supported automatically.

---

## Preserved Core Invariants

- **Canvas Focus Restoration**: `tabIndex={0}` on the WebGL canvas, capture-phase `keydown` listener, centralized focus helper (`src/game/engine/focusManager.ts`), and 3-second stuck-throttle watchdog.
- **Nitro Lockout Hysteresis**: Cuts out at `≤ 3%` charge and stays locked until `≥ 30%` to prevent oscillation.
- **Deterministic Simulation**: All terrain, props, routes, and effects derive from `mulberry32` (`src/game/engine/rng.ts`).
- **Throttled React HUD Updates**: Live telemetry ticks via direct DOM refs to prevent 60 Hz React re-renders.
