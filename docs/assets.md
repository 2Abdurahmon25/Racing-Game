# External Asset & Texture Authoring Pipeline

Salmon Drift renders fully procedurally out of the box, with optional hooks for external PBR textures and compressed `.glb` meshes.

## 1. Material Maker PBR Textures (`public/textures/`)

Author seamless tiling materials in **Material Maker** (`https://github.com/RodZill4/material-maker`) — e.g., asphalt grain, wet asphalt roughness, sandstone strata, brushed alloy rims — and export optimized PNG or WebP maps into `public/textures/`:

- `public/textures/road_albedo.webp`
- `public/textures/road_normal.webp`
- `public/textures/road_roughness.webp`
- `public/textures/sand_albedo.webp`
- `public/textures/sand_normal.webp`
- `public/textures/sand_roughness.webp`

Use `loadOptionalPbrSet()` in `src/game/textures.ts` to hydrate external maps when present. If any file is missing, the engine automatically falls back to its built-in procedural canvas PBR textures with zero errors.

## 2. Optimizing Blender / glTF Assets (`meshoptimizer` + `glTF-Transform`)

Salmon Drift registers `MeshoptDecoder` automatically on `GLTFLoader` inside `src/game/engine/resourceManager.ts` (`createOptimizedGltfLoader()`).

Before placing `.glb` car bodies, wheels, spoilers, or prop models into `public/models/`, compress them:

```bash
# Optimize geometry, dedupe materials, and compress textures with glTF-Transform
npx @gltf-transform/cli optimize input.glb public/models/car_opt.glb \
  --compress meshopt \
  --texture-compress webp

# Or use meshoptimizer's gltfpack directly
gltfpack -i input.glb -o public/models/car_opt.glb -c -tc
```

## 3. VFX Reference

Do **not** bundle the Effekseer WebGL runtime alongside Three.js — runtime effects are handled by `three.quarks` (`src/game/engine/vfxSystem.ts`) and GPU `InstancedMesh` pools. Use Effekseer purely as a visual authoring reference for drift smoke, sparks, spray, and nitro plumes.
