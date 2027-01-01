import * as THREE from 'three';
import { getRoadProfile, RoadProfile } from './roadProfiles';
import { GameTextures } from './textures';
import { isArcInStuntZone } from './stunts';
import { TrackData, sampleTrackAt } from './track';

export interface RoadWetnessHandle {
  uWetness: { value: number };
  uDust: { value: number };
  profile: RoadProfile;
  roadMat: THREE.MeshStandardMaterial;
  markingMats: THREE.MeshStandardMaterial[];
}

export interface RoadSurfaceResult {
  handles: RoadWetnessHandle[];
  beaconMaterials: THREE.MeshStandardMaterial[];
}

function addUv2(geo: THREE.BufferGeometry): void {
  const uv = geo.getAttribute('uv');
  if (uv) geo.setAttribute('uv2', uv.clone());
}

function isNearRiver(track: TrackData, x: number, z: number, pad = 2.0): boolean {
  for (const rv of track.rivers) {
    const dx = x - rv.x;
    const dz = z - rv.z;
    const along = Math.abs(dx * rv.tx + dz * rv.tz);
    const lat = Math.abs(dx * rv.nx + dz * rv.nz);
    if (along < rv.riverWidth * 0.5 + pad && lat < track.roadHalfWidth + 6.5) return true;
  }
  return false;
}

function isNearShortcutInterior(track: TrackData, x: number, z: number, pad = 1.5): boolean {
  const sc = track.shortcut;
  if (!sc || sc.samples.length < 6) return false;
  // Ignore the very ends where shortcut overlaps the main road
  const minSq = (sc.roadHalfWidth + pad) * (sc.roadHalfWidth + pad);
  for (let i = 4; i < sc.samples.length - 4; i++) {
    const pt = sc.samples[i];
    const dx = x - pt.x;
    const dz = z - pt.z;
    if (dx * dx + dz * dz < minSq) return true;
  }
  return false;
}

/**
 * Signed curvature helper around sample index `i` on the closed main loop.
 */
function sampleCurvatureAtIndex(track: TrackData, i: number, span = 4): number {
  const n = track.samples.length;
  const prev = track.samples[(i - span + n) % n];
  const next = track.samples[(i + span) % n];
  return prev.tx * next.tz - prev.tz * next.tx;
}

/**
 * Injects world-space non-tiling AAA asphalt variation:
 * - Multi-scale repaved sections, construction seams & aggregate drift
 * - Longitudinal rubberized wheel-track wear + darker corner racing-line apex rubber
 * - Braking zone darkening approaching tight turns
 * - Tar-sealed hairline cracks & irregular bitumen snake repairs
 * - Biome-specific organic edge encroachment (sand drift, moss/dirt, salt dust, snow slush)
 * - Contact AO darkening along asphalt edges
 * - Dynamic rain wetness & realistic flush puddles driven by `uWetness`
 */
function applyAsphaltWorldShader(
  mat: THREE.MeshStandardMaterial,
  profile: RoadProfile,
  uWetness: { value: number },
  uDust: { value: number },
  options?: { isShortcut?: boolean },
): void {
  const isShortcut = options?.isShortcut ? 1.0 : 0.0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.sdWetness = uWetness;
    shader.uniforms.sdDust = uDust;
    shader.uniforms.sdPatchCol = { value: new THREE.Vector3(...profile.asphaltPatchTint) };
    shader.uniforms.sdCreepCol = { value: new THREE.Vector3(...profile.edgeCreepColor) };
    shader.uniforms.sdCreepStrength = { value: profile.edgeCreepStrength };
    shader.uniforms.sdCreepWidth = { value: profile.edgeCreepWidth };
    shader.uniforms.sdCrackDensity = { value: profile.crackDensity };
    shader.uniforms.sdPatchContrast = { value: profile.patchContrast };
    shader.uniforms.sdRubberWear = { value: profile.rubberWear };
    shader.uniforms.sdDryRough = { value: profile.dryRoughness };
    shader.uniforms.sdWetRough = { value: profile.wetRoughness };
    shader.uniforms.sdIsShortcut = { value: isShortcut };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aCurv;
         attribute float aMergeAlpha;
         attribute float aRoadArc;
         varying vec3 sdWorldPos;
         varying vec2 sdRoadUv;
         varying float sdCurv;
         varying float sdMergeAlpha;
         varying float sdRoadArc;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 sdWp = modelMatrix * vec4(transformed, 1.0);
         sdWorldPos = sdWp.xyz;
         sdRoadUv = uv;
         sdCurv = aCurv;
         sdMergeAlpha = aMergeAlpha;
         sdRoadArc = aRoadArc;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float sdWetness;
         uniform float sdDust;
         uniform vec3 sdPatchCol;
         uniform vec3 sdCreepCol;
         uniform float sdCreepStrength;
         uniform float sdCreepWidth;
         uniform float sdCrackDensity;
         uniform float sdPatchContrast;
         uniform float sdRubberWear;
         uniform float sdDryRough;
         uniform float sdWetRough;
         uniform float sdIsShortcut;
         varying vec3 sdWorldPos;
         varying vec2 sdRoadUv;
         varying float sdCurv;
         varying float sdMergeAlpha;
         varying float sdRoadArc;

         float sdRdHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }
         float sdRdNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(sdRdHash(i), sdRdHash(i + vec2(1.0, 0.0)), u.x),
             mix(sdRdHash(i + vec2(0.0, 1.0)), sdRdHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }
         float sdRdFbm(vec2 p) {
           float v = 0.0;
           float a = 0.5;
           for (int i = 0; i < 3; i++) {
             v += a * sdRdNoise(p);
             p *= 2.03;
             a *= 0.5;
           }
           return v;
         }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         vec2 sdWpXZ = sdWorldPos.xz;
         float sdU = clamp(sdRoadUv.x, 0.0, 1.0);
         float sdAbsCurv = abs(sdCurv);

         // Multi-scale world-space noise breaks any texture tiling completely
         float sdMacro = sdRdFbm(sdWpXZ * 0.028);
         float sdMed = sdRdFbm(sdWpXZ * 0.14 + vec2(7.3, -4.1));
         float sdFine = sdRdNoise(sdWpXZ * 1.15);

         // Repaved asphalt sections & subtle transverse construction joints every ~46m
         float sdSlabNoise = sdRdHash(vec2(floor(sdRoadArc / 46.0), 13.7));
         float sdSeamBand = 1.0 - smoothstep(0.0, 0.16, abs(fract(sdRoadArc / 46.0) - 0.5) * 46.0);
         float sdRepave = mix(0.84, 1.14, sdSlabNoise);
         diffuseColor.rgb *= mix(1.0, sdRepave, sdPatchContrast * 0.62);
         diffuseColor.rgb *= mix(1.0, 0.86 + sdMacro * 0.28, 0.68);
         diffuseColor.rgb = mix(diffuseColor.rgb, sdPatchCol, sdSeamBand * sdPatchContrast * 0.48);

         // Irregular rectangular asphalt repair patches (darker/smoother bitumen)
         vec2 sdPatchCell = floor(sdWpXZ * 0.075);
         float sdPatchRand = sdRdHash(sdPatchCell);
         vec2 sdPatchLocal = abs(fract(sdWpXZ * 0.075) - 0.5);
         float sdPatchBox = step(sdPatchLocal.x, 0.34) * step(sdPatchLocal.y, 0.38);
         float sdPatchMask = sdPatchBox * smoothstep(0.80, 0.86, sdPatchRand) * sdPatchContrast;
         diffuseColor.rgb = mix(diffuseColor.rgb, sdPatchCol * 0.85, sdPatchMask * 0.58);

         // Hairline tar-sealed snake cracks (warped ridge field)
         float sdCrackField = sdRdFbm(sdWpXZ * 0.24 + sdMed * 1.6);
         float sdCrackLine = (1.0 - smoothstep(0.0, 0.018 + 0.010 * sdCrackDensity, abs(sdCrackField - 0.5)));
         float sdCrackGate = smoothstep(0.45, 0.72, sdRdFbm(sdWpXZ * 0.055 + 3.1));
         float sdCrack = sdCrackLine * sdCrackGate * sdCrackDensity;
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.36, sdCrack * 0.72);

         // Burnished twin-lane wheel tracks + corner apex rubber accumulation
         float sdTrackL1 = exp(-pow((sdU - 0.21) / 0.055, 2.0));
         float sdTrackL2 = exp(-pow((sdU - 0.39) / 0.055, 2.0));
         float sdTrackR1 = exp(-pow((sdU - 0.61) / 0.055, 2.0));
         float sdTrackR2 = exp(-pow((sdU - 0.79) / 0.055, 2.0));
         float sdWheelWear = clamp(sdTrackL1 + sdTrackL2 + sdTrackR1 + sdTrackR2, 0.0, 1.0);
         float sdApexRubber = smoothstep(0.10, 0.34, sdAbsCurv) * (0.45 + 0.55 * sdWheelWear);
         float sdRubberTotal = clamp((sdWheelWear * 0.52 + sdApexRubber * 0.62) * sdRubberWear, 0.0, 0.85);
         diffuseColor.rgb *= (1.0 - sdRubberTotal * 0.34);

         // Subtle crown highlight in road center + gentle oil/grime line inside lanes
         float sdCenterGrime = exp(-pow((sdU - 0.30) / 0.032, 2.0)) + exp(-pow((sdU - 0.70) / 0.032, 2.0));
         diffuseColor.rgb *= (1.0 - sdCenterGrime * 0.09 * sdRubberWear);

         // Organic biome edge encroachment (sand drift, moss, salt dust, snow slush)
         float sdEdgeDist = min(sdU, 1.0 - sdU);
         float sdEdgeWarp = (sdMed - 0.5) * 0.11 + (sdFine - 0.5) * 0.04;
         float sdCreepMask = (1.0 - smoothstep(0.0, max(0.04, sdCreepWidth + sdEdgeWarp), sdEdgeDist));
         sdCreepMask = clamp(sdCreepMask * sdCreepStrength + sdDust * 0.24 * (0.45 + 0.55 * sdMacro), 0.0, 0.90);
         diffuseColor.rgb = mix(diffuseColor.rgb, sdCreepCol * (0.86 + sdFine * 0.24), sdCreepMask);

         // Contact ambient occlusion darkening tightly at both asphalt borders
         float sdBorderAo = smoothstep(0.0, 0.065, sdEdgeDist);
         diffuseColor.rgb *= mix(0.68, 1.0, sdBorderAo);

         // Dynamic rain wetness & low-lying puddles directly in tarmac (zero floating ovals!)
         float sdPuddleNoise = sdRdFbm(sdWpXZ * 0.068 + vec2(-2.4, 5.7));
         float sdRutBias = sdWheelWear * 0.14 + (1.0 - smoothstep(0.0, 0.22, sdEdgeDist)) * 0.10;
         float sdPuddle = smoothstep(0.58 - sdRutBias * 0.45, 0.72, sdPuddleNoise + sdRutBias * 0.35) * sdWetness;
         float sdDampDark = mix(1.0, 0.62, sdWetness * (0.72 + 0.28 * sdMacro));
         diffuseColor.rgb *= sdDampDark * mix(1.0, 0.74, sdPuddle);

         // Subtle dry dust film lift only when sandstorm blows
         diffuseColor.rgb = mix(diffuseColor.rgb, sdCreepCol * 0.95, sdDust * 0.16);

         if (sdIsShortcut > 0.5) {
           diffuseColor.a *= sdMergeAlpha;
         }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         // Keep dry roads authentically matte; burnished rubber & tar slightly smoother
         float sdBaseRough = mix(sdDryRough * 0.90, sdDryRough * 1.06, sdMacro);
         roughnessFactor = clamp(roughnessFactor * sdBaseRough + sdCreepMask * 0.12, 0.25, 0.98);
         roughnessFactor -= sdRubberTotal * 0.14 + sdPatchMask * 0.18 + sdCrack * 0.20;
         // Wet rain film & glassy puddles drop roughness smoothly for sky/lamp reflections
         roughnessFactor = mix(roughnessFactor, max(sdWetRough, 0.16), sdWetness * 0.85);
         roughnessFactor = mix(roughnessFactor, 0.045, sdPuddle);
         roughnessFactor = clamp(roughnessFactor, 0.04, 0.98);`,
      );
  };
  mat.customProgramCacheKey = () =>
    `sd_asphalt_${profile.mapId}_${isShortcut > 0.5 ? 'sc' : 'main'}`;
}

/**
 * Alpha-feathered organic biome shoulder ribbon shader that blends smoothly
 * from compacted roadside dirt/gravel/curb edge out into natural terrain.
 */
function applyShoulderShader(
  mat: THREE.MeshStandardMaterial,
  profile: RoadProfile,
  uWetness: { value: number },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.sdWetness = uWetness;
    shader.uniforms.sdInnerCol = { value: new THREE.Vector3(...profile.innerShoulderColor) };
    shader.uniforms.sdOuterCol = { value: new THREE.Vector3(...profile.outerShoulderColor) };
    shader.uniforms.sdDitchShade = { value: profile.ditchShadowStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 sdShWorldPos;
         varying vec2 sdShUv;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 sdSwp = modelMatrix * vec4(transformed, 1.0);
         sdShWorldPos = sdSwp.xyz;
         sdShUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float sdWetness;
         uniform vec3 sdInnerCol;
         uniform vec3 sdOuterCol;
         uniform float sdDitchShade;
         varying vec3 sdShWorldPos;
         varying vec2 sdShUv;

         float sdShHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }
         float sdShNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(sdShHash(i), sdShHash(i + vec2(1.0, 0.0)), u.x),
             mix(sdShHash(i + vec2(0.0, 1.0)), sdShHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float sdAcross = sdShUv.x; // 0 = inner road edge, 1 = outer terrain feather
         float sdN1 = sdShNoise(sdShWorldPos.xz * 0.24);
         float sdN2 = sdShNoise(sdShWorldPos.xz * 1.15);
         float sdGrain = sdShHash(floor(sdShWorldPos.xz * 5.0));

         float sdBlendT = smoothstep(0.14, 0.68, sdAcross + (sdN1 - 0.5) * 0.26);
         vec3 sdCol = mix(sdInnerCol, sdOuterCol, sdBlendT);
         // Loose gravel / pebble speckle near inner asphalt lip
         sdCol *= (0.86 + sdN2 * 0.22 + sdGrain * 0.08);
         // Subtle compacted drainage swale trough shadow near mid-shoulder
         float sdSwale = exp(-pow((sdAcross - 0.30) / 0.16, 2.0));
         sdCol *= (1.0 - sdSwale * sdDitchShade * 0.45);
         // Darken slightly when wet
         sdCol *= mix(1.0, 0.72, sdWetness * 0.75);

         // Organic jagged outer alpha feather so NO rectangular strip edge ever shows
         float sdFade = 1.0 - smoothstep(0.52, 0.96, sdAcross + (sdN1 - 0.5) * 0.32 + (sdN2 - 0.5) * 0.10);
         diffuseColor.rgb = sdCol;
         diffuseColor.a *= clamp(sdFade, 0.0, 1.0);`,
      );
  };
  mat.customProgramCacheKey = () => `sd_shoulder_${profile.mapId}`;
}

/**
 * Adds realistic weathered paint chipping/fading noise to flush painted road markings
 * so rural/desert roads feel sun-bleached and lived-in while urban/neon markings pop.
 */
function applyWornPaintShader(
  mat: THREE.MeshStandardMaterial,
  profile: RoadProfile,
  uWetness: { value: number },
  tag: string,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.sdWetness = uWetness;
    shader.uniforms.sdPaintWear = { value: profile.paintWear };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 sdPtWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         sdPtWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float sdWetness;
         uniform float sdPaintWear;
         varying vec3 sdPtWorldPos;
         float sdPtHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }
         float sdPtNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(sdPtHash(i), sdPtHash(i + vec2(1.0, 0.0)), u.x),
             mix(sdPtHash(i + vec2(0.0, 1.0)), sdPtHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float sdChipA = sdPtNoise(sdPtWorldPos.xz * 0.45);
         float sdChipB = sdPtNoise(sdPtWorldPos.xz * 2.1);
         float sdFadeMask = smoothstep(sdPaintWear * 0.55 - 0.15, sdPaintWear * 0.95 + 0.25, sdChipA * 0.65 + sdChipB * 0.35);
         diffuseColor.a *= clamp(mix(1.0, sdFadeMask, sdPaintWear * 0.78), 0.18, 1.0);
         diffuseColor.rgb *= mix(1.0, 0.80, sdWetness * 0.65);`,
      );
  };
  mat.customProgramCacheKey = () => `sd_paint_${profile.mapId}_${tag}`;
}

function createCheckeredLineTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const cols = 16;
  const rows = 3;
  const cw = 256 / cols;
  const rh = 64 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#f1f3f5' : '#181b20';
      ctx.fillRect(col * cw, r * rh, cw, rh);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createGoreHatchTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);
  ctx.strokeStyle = 'rgba(235, 232, 224, 0.90)';
  ctx.lineWidth = 14;
  for (let y = -128; y < 384; y += 44) {
    ctx.beginPath();
    ctx.moveTo(8, y + 36);
    ctx.lineTo(64, y);
    ctx.lineTo(120, y + 36);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Helper to emit a spline-following flush paint strip at lateral offset `latOffset`
 * skipping river crossing gaps cleanly.
 */
function buildSplineRibbonStrip(
  track: TrackData,
  latOffset: number,
  halfWidth: number,
  y: number,
  mat: THREE.Material,
  opts?: {
    dashed?: boolean;
    dashLen?: number;
    gapLen?: number;
    skipRivers?: boolean;
    skipGroundedStunts?: boolean;
    skipAllStunts?: boolean;
    filterFn?: (i: number, curv: number) => boolean;
  },
): THREE.Mesh | null {
  const n = track.samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const dashed = opts?.dashed ?? false;
  const dashPeriod = (opts?.dashLen ?? 4.2) + (opts?.gapLen ?? 5.4);
  const dashLen = opts?.dashLen ?? 4.2;
  const skipRivers = opts?.skipRivers ?? true;

  let vBase = 0;
  for (let i = 0; i < n; i++) {
    const sm = track.samples[i];
    const next = track.samples[(i + 1) % n];

    if (dashed && sm.s % dashPeriod > dashLen) continue;
    if (skipRivers && (isNearRiver(track, sm.x, sm.z, 2.2) || isNearRiver(track, next.x, next.z, 2.2))) {
      continue;
    }
    if (
      opts?.skipGroundedStunts &&
      (isArcInStuntZone(track.stunts, track.totalLength, sm.s, 1.5, ['half-pipe', 'gap-jump']) ||
        isArcInStuntZone(track.stunts, track.totalLength, next.s, 1.5, ['half-pipe', 'gap-jump']))
    ) {
      continue;
    }
    if (
      opts?.skipAllStunts &&
      (isArcInStuntZone(track.stunts, track.totalLength, sm.s, 2.0) ||
        isArcInStuntZone(track.stunts, track.totalLength, next.s, 2.0))
    ) {
      continue;
    }
    if (opts?.filterFn) {
      const curv = sampleCurvatureAtIndex(track, i, 4);
      if (!opts.filterFn(i, curv)) continue;
    }

    const p0x = sm.x + sm.nx * (latOffset - halfWidth);
    const p0z = sm.z + sm.nz * (latOffset - halfWidth);
    const p1x = sm.x + sm.nx * (latOffset + halfWidth);
    const p1z = sm.z + sm.nz * (latOffset + halfWidth);
    const p2x = next.x + next.nx * (latOffset - halfWidth);
    const p2z = next.z + next.nz * (latOffset - halfWidth);
    const p3x = next.x + next.nx * (latOffset + halfWidth);
    const p3z = next.z + next.nz * (latOffset + halfWidth);

    positions.push(
      p0x, y, p0z,
      p1x, y, p1z,
      p2x, y, p2z,
      p3x, y, p3z,
    );
    uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    indices.push(vBase, vBase + 1, vBase + 2, vBase + 1, vBase + 3, vBase + 2);
    vBase += 4;
  }

  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds the complete Salmon Drift v3.5 road deck, tapered shortcut merge,
 * biome-feathered organic shoulders, raised urban curbs/sidewalks, selective
 * apex curbing, flush worn road markings, start/finish grid, crosswalks,
 * lane arrows, merge gore chevrons, and reflective cat's-eye road studs.
 */
export function buildRoadSurfaceAndDetails(
  track: TrackData,
  textures: GameTextures,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
): RoadSurfaceResult {
  const cfg = track.mapConfig;
  const profile = getRoadProfile(cfg.id);
  const { samples, roadHalfWidth } = track;
  const n = samples.length;

  const uWetness = { value: 0.0 };
  const uDust = { value: 0.0 };
  const beaconMaterials: THREE.MeshStandardMaterial[] = [];
  const markingMats: THREE.MeshStandardMaterial[] = [];

  // ------------------------------------------------------------------ 1. Main Asphalt Ribbon
  const positions = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const curvs = new Float32Array((n + 1) * 2);
  const mergeAlphas = new Float32Array((n + 1) * 2);
  const roadArcs = new Float32Array((n + 1) * 2);
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const base = i * 6;
    positions[base] = s.x - s.nx * roadHalfWidth;
    positions[base + 1] = 0.04;
    positions[base + 2] = s.z - s.nz * roadHalfWidth;
    positions[base + 3] = s.x + s.nx * roadHalfWidth;
    positions[base + 4] = 0.04;
    positions[base + 5] = s.z + s.nz * roadHalfWidth;

    const arcLen = i === n ? track.totalLength : s.s;
    const vCoord = arcLen / (roadHalfWidth * 2);
    uvs[i * 4] = 0;
    uvs[i * 4 + 1] = vCoord;
    uvs[i * 4 + 2] = 1;
    uvs[i * 4 + 3] = vCoord;

    const curvVal = sampleCurvatureAtIndex(track, i % n, 5);
    curvs[i * 2] = curvVal;
    curvs[i * 2 + 1] = curvVal;
    mergeAlphas[i * 2] = 1.0;
    mergeAlphas[i * 2 + 1] = 1.0;
    roadArcs[i * 2] = arcLen;
    roadArcs[i * 2 + 1] = arcLen;

    if (i < n) {
      const sNext = samples[(i + 1) % n];
      const insideGroundedStunt =
        isArcInStuntZone(track.stunts, track.totalLength, s.s, -3.5, ['half-pipe', 'gap-jump']) &&
        isArcInStuntZone(track.stunts, track.totalLength, sNext.s, -3.5, ['half-pipe', 'gap-jump']);
      if (!insideGroundedStunt) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  roadGeo.setAttribute('aCurv', new THREE.BufferAttribute(curvs, 1));
  roadGeo.setAttribute('aMergeAlpha', new THREE.BufferAttribute(mergeAlphas, 1));
  roadGeo.setAttribute('aRoadArc', new THREE.BufferAttribute(roadArcs, 1));
  addUv2(roadGeo);
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshStandardMaterial({
    color: profile.asphaltTint,
    map: textures.road.map,
    normalMap: textures.road.normalMap,
    normalScale: new THREE.Vector2(profile.aggregateStrength, profile.aggregateStrength),
    roughnessMap: textures.road.roughnessMap,
    aoMap: textures.road.aoMap,
    aoMapIntensity: 0.9,
    roughness: profile.dryRoughness,
    metalness: profile.dryMetalness,
  });
  roadMat.userData.baseRoughness = profile.dryRoughness;
  roadMat.userData.baseColor = profile.asphaltTint;
  applyAsphaltWorldShader(roadMat, profile, uWetness, uDust, { isShortcut: false });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  worldGroup.add(roadMesh);

  // ------------------------------------------------------------------ 2. Seamless Tapered Shortcut Ribbon
  if (track.shortcut && track.shortcut.samples.length > 2) {
    const sc = track.shortcut;
    const scN = sc.samples.length;
    const scPos = new Float32Array(scN * 2 * 3);
    const scUv = new Float32Array(scN * 2 * 2);
    const scCurv = new Float32Array(scN * 2);
    const scAlpha = new Float32Array(scN * 2);
    const scArc = new Float32Array(scN * 2);
    const scIdx: number[] = [];

    for (let i = 0; i < scN; i++) {
      const s = sc.samples[i];
      const base = i * 6;
      const distEnd = Math.min(i, scN - 1 - i);
      const mergeT = Math.min(1, distEnd / 5);
      const hw = sc.roadHalfWidth * (0.72 + 0.28 * mergeT);
      scPos[base] = s.x - s.nx * hw;
      scPos[base + 1] = 0.043;
      scPos[base + 2] = s.z - s.nz * hw;
      scPos[base + 3] = s.x + s.nx * hw;
      scPos[base + 4] = 0.043;
      scPos[base + 5] = s.z + s.nz * hw;
      const vCoord = s.s / (sc.roadHalfWidth * 2);
      scUv[i * 4] = 0;
      scUv[i * 4 + 1] = vCoord;
      scUv[i * 4 + 2] = 1;
      scUv[i * 4 + 3] = vCoord;
      scCurv[i * 2] = 0.14;
      scCurv[i * 2 + 1] = 0.14;
      scAlpha[i * 2] = mergeT;
      scAlpha[i * 2 + 1] = mergeT;
      scArc[i * 2] = s.s;
      scArc[i * 2 + 1] = s.s;

      if (i < scN - 1) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        scIdx.push(a, b, c, b, d, c);
      }
    }
    const scGeo = new THREE.BufferGeometry();
    scGeo.setAttribute('position', new THREE.BufferAttribute(scPos, 3));
    scGeo.setAttribute('uv', new THREE.BufferAttribute(scUv, 2));
    scGeo.setAttribute('aCurv', new THREE.BufferAttribute(scCurv, 1));
    scGeo.setAttribute('aMergeAlpha', new THREE.BufferAttribute(scAlpha, 1));
    scGeo.setAttribute('aRoadArc', new THREE.BufferAttribute(scArc, 1));
    addUv2(scGeo);
    scGeo.setIndex(scIdx);
    scGeo.computeVertexNormals();

    const scMat = new THREE.MeshStandardMaterial({
      color: profile.asphaltTint,
      map: textures.road.map,
      normalMap: textures.road.normalMap,
      normalScale: new THREE.Vector2(profile.aggregateStrength * 1.05, profile.aggregateStrength * 1.05),
      roughnessMap: textures.road.roughnessMap,
      aoMap: textures.road.aoMap,
      aoMapIntensity: 0.9,
      roughness: profile.dryRoughness,
      metalness: profile.dryMetalness,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    applyAsphaltWorldShader(scMat, profile, uWetness, uDust, { isShortcut: true });

    const scMesh = new THREE.Mesh(scGeo, scMat);
    scMesh.receiveShadow = true;
    worldGroup.add(scMesh);

    // Painted merge gore chevrons at shortcut entry & exit junctions
    const goreTex = createGoreHatchTexture();
    const goreMat = new THREE.MeshStandardMaterial({
      map: goreTex,
      transparent: true,
      roughness: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const goreGeo = new THREE.PlaneGeometry(2.6, 6.2);
    goreGeo.rotateX(-Math.PI / 2);
    for (const samplePt of [sc.samples[1], sc.samples[scN - 2]]) {
      const gMesh = new THREE.Mesh(goreGeo, goreMat);
      gMesh.position.set(samplePt.x, 0.056, samplePt.z);
      gMesh.rotation.y = Math.atan2(-samplePt.tx, -samplePt.tz);
      worldGroup.add(gMesh);
    }

    // Subtle reflective entry/exit guide beacons (non-floating, steel grounded posts)
    const guideGlowMat = new THREE.MeshStandardMaterial({
      color: profile.reflectorColor,
      emissive: profile.reflectorColor,
      emissiveIntensity: 1.5,
      roughness: 0.24,
    });
    beaconMaterials.push(guideGlowMat);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2d3340, metalness: 0.82, roughness: 0.34 });
    const postGeo = new THREE.CylinderGeometry(0.11, 0.14, 2.2, 8);
    const capGeo = new THREE.OctahedronGeometry(0.26, 0);
    for (const markerSample of [sc.samples[3], sc.samples[scN - 4]]) {
      for (const side of [-1, 1]) {
        const px = markerSample.x + markerSample.nx * side * (sc.roadHalfWidth + 0.65);
        const pz = markerSample.z + markerSample.nz * side * (sc.roadHalfWidth + 0.65);
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(px, 1.1, pz);
        post.castShadow = !isSoftwareGl;
        const cap = new THREE.Mesh(capGeo, guideGlowMat);
        cap.position.set(px, 2.38, pz);
        worldGroup.add(post, cap);
      }
    }
  }

  // ------------------------------------------------------------------ 3. Multi-Layer Organic Feathered Shoulders
  const shMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  applyShoulderShader(shMat, profile, uWetness);

  for (const side of [-1, 1]) {
    const shPos = new Float32Array((n + 1) * 2 * 3);
    const shUv = new Float32Array((n + 1) * 2 * 2);
    const shIdx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const innerLat = side * (roadHalfWidth - 0.18);
      const outerLat = side * (roadHalfWidth + profile.shoulderWidth);
      const base = i * 6;
      shPos[base] = s.x + s.nx * innerLat;
      shPos[base + 1] = 0.032;
      shPos[base + 2] = s.z + s.nz * innerLat;
      shPos[base + 3] = s.x + s.nx * outerLat;
      shPos[base + 4] = -0.08; // slopes gently flush down into terrain apron
      shPos[base + 5] = s.z + s.nz * outerLat;

      const vCoord = (i === n ? track.totalLength : s.s) / 8;
      shUv[i * 4] = 0;
      shUv[i * 4 + 1] = vCoord;
      shUv[i * 4 + 2] = 1;
      shUv[i * 4 + 3] = vCoord;

      if (i < n) {
        const sNext = samples[(i + 1) % n];
        if (
          isArcInStuntZone(track.stunts, track.totalLength, s.s, -2.5, ['half-pipe', 'gap-jump']) &&
          isArcInStuntZone(track.stunts, track.totalLength, sNext.s, -2.5, ['half-pipe', 'gap-jump'])
        ) {
          continue;
        }
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        if (side > 0) shIdx.push(a, b, c, b, d, c);
        else shIdx.push(a, c, b, b, c, d);
      }
    }
    const shGeo = new THREE.BufferGeometry();
    shGeo.setAttribute('position', new THREE.BufferAttribute(shPos, 3));
    shGeo.setAttribute('uv', new THREE.BufferAttribute(shUv, 2));
    shGeo.setIndex(shIdx);
    shGeo.computeVertexNormals();
    const shMesh = new THREE.Mesh(shGeo, shMat);
    shMesh.receiveShadow = true;
    worldGroup.add(shMesh);
  }

  // ------------------------------------------------------------------ 4. Raised Urban Curbs + Sidewalks OR Selective Apex Curbs
  const dummy = new THREE.Object3D();

  if (profile.hasSidewalk) {
    // True poured-concrete curb & raised pedestrian sidewalk (Jade Harbor, Neon District, Iron Foundry)
    const curbMat = new THREE.MeshStandardMaterial({
      color: profile.curbBaseColor,
      map: textures.concreteWeathered,
      roughness: 0.84,
      metalness: 0.04,
    });
    const walkMat = new THREE.MeshStandardMaterial({
      color: profile.curbBaseColor,
      map: textures.concreteWeathered,
      roughness: 0.88,
      metalness: 0.03,
    });
    const curbStep = 5.4;
    const curbSteps = Math.floor(track.totalLength / curbStep);
    const curbGeo = new THREE.BoxGeometry(0.38, 0.19, curbStep + 0.15);
    const walkGeo = new THREE.BoxGeometry(2.35, 0.16, curbStep + 0.15);
    const curbMatrices: THREE.Matrix4[] = [];
    const walkMatrices: THREE.Matrix4[] = [];

    for (let i = 0; i < curbSteps; i++) {
      const sArc = i * curbStep;
      if (isArcInStuntZone(track.stunts, track.totalLength, sArc, 3.0)) continue;
      const sm = sampleTrackAt(track, sArc);
      const yaw = Math.atan2(-sm.tx, -sm.tz);
      for (const side of [-1, 1]) {
        const cx = sm.x + sm.nx * side * (roadHalfWidth + 0.18);
        const cz = sm.z + sm.nz * side * (roadHalfWidth + 0.18);
        if (isNearRiver(track, cx, cz, 2.5) || isNearShortcutInterior(track, cx, cz, 1.8)) continue;
        dummy.position.set(cx, 0.085, cz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        curbMatrices.push(dummy.matrix.clone());

        dummy.position.set(
          sm.x + sm.nx * side * (roadHalfWidth + 1.52),
          0.072,
          sm.z + sm.nz * side * (roadHalfWidth + 1.52),
        );
        dummy.updateMatrix();
        walkMatrices.push(dummy.matrix.clone());
      }
    }
    if (curbMatrices.length > 0) {
      const cInst = new THREE.InstancedMesh(curbGeo, curbMat, curbMatrices.length);
      for (let i = 0; i < curbMatrices.length; i++) cInst.setMatrixAt(i, curbMatrices[i]);
      cInst.receiveShadow = true;
      cInst.castShadow = !isSoftwareGl;
      cInst.computeBoundingSphere();
      worldGroup.add(cInst);
    }
    if (walkMatrices.length > 0) {
      const wInst = new THREE.InstancedMesh(walkGeo, walkMat, walkMatrices.length);
      for (let i = 0; i < walkMatrices.length; i++) wInst.setMatrixAt(i, walkMatrices[i]);
      wInst.receiveShadow = true;
      wInst.computeBoundingSphere();
      worldGroup.add(wInst);
    }
  } else if (profile.edgeTreatment === 'rumble-strip') {
    // Low flush rumble strips along highways/mountain passes
    const rumbleMat = new THREE.MeshStandardMaterial({
      color: 0x3b3f45,
      roughness: 0.90,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    for (const side of [-1, 1]) {
      const strip = buildSplineRibbonStrip(
        track,
        side * (roadHalfWidth - 0.36),
        0.22,
        0.048,
        rumbleMat,
        { dashed: true, dashLen: 0.65, gapLen: 0.85, skipRivers: true, skipAllStunts: true },
      );
      if (strip) worldGroup.add(strip);
    }
  }

  // Continuous, low-profile flush motorsport apex curbs (zero floating gaps or protruding bricks)
  const apexBaseMat = new THREE.MeshStandardMaterial({ color: profile.curbBaseColor, roughness: 0.78 });
  const apexAccMat = new THREE.MeshStandardMaterial({ color: profile.curbAccentColor, roughness: 0.68 });
  const curbSegArc = track.totalLength / n;
  const apexGeo = new THREE.BoxGeometry(0.64, 0.075, curbSegArc * 1.12);
  const apexBaseMats: THREE.Matrix4[] = [];
  const apexAccMats: THREE.Matrix4[] = [];
  for (let i = 0; i < n; i++) {
    const sm = track.samples[i];
    if (isArcInStuntZone(track.stunts, track.totalLength, sm.s, 4.0)) continue;
    const curv = sampleCurvatureAtIndex(track, i, 5);
    if (!profile.continuousRacingCurbs && Math.abs(curv) < profile.apexCurbThreshold) continue;
    const innerSide = curv >= 0 ? 1 : -1;
    const ax = sm.x + sm.nx * innerSide * (roadHalfWidth + 0.32);
    const az = sm.z + sm.nz * innerSide * (roadHalfWidth + 0.32);
    if (isNearRiver(track, ax, az, 4.0) || isNearShortcutInterior(track, ax, az, 2.5)) continue;
    dummy.position.set(ax, 0.036, az);
    dummy.rotation.set(0, Math.atan2(-sm.tx, -sm.tz), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    if (i % 2 === 0) apexBaseMats.push(dummy.matrix.clone());
    else apexAccMats.push(dummy.matrix.clone());
  }
  if (apexBaseMats.length > 0) {
    const bInst = new THREE.InstancedMesh(apexGeo, apexBaseMat, apexBaseMats.length);
    for (let i = 0; i < apexBaseMats.length; i++) bInst.setMatrixAt(i, apexBaseMats[i]);
    bInst.receiveShadow = true;
    bInst.computeBoundingSphere();
    worldGroup.add(bInst);
  }
  if (apexAccMats.length > 0) {
    const aInst = new THREE.InstancedMesh(apexGeo, apexAccMat, apexAccMats.length);
    for (let i = 0; i < apexAccMats.length; i++) aInst.setMatrixAt(i, apexAccMats[i]);
    aInst.receiveShadow = true;
    aInst.computeBoundingSphere();
    worldGroup.add(aInst);
  }

  // ------------------------------------------------------------------ 5. Flush Painted Road Markings (Zero floating boxes!)
  const makePaintMat = (hexColor: number, tag: string, isNeon = false): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({
      color: hexColor,
      roughness: isNeon ? 0.36 : 0.72,
      metalness: 0.02,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      emissive: isNeon ? hexColor : 0x000000,
      emissiveIntensity: isNeon ? 0.95 : 0.0,
    });
    if (!isNeon) {
      applyWornPaintShader(m, profile, uWetness, tag);
    }
    markingMats.push(m);
    if (isNeon) beaconMaterials.push(m);
    return m;
  };

  const centerMat = makePaintMat(profile.centerLineColor, 'center', profile.neonMarkings);
  const edgeMat = makePaintMat(profile.edgeLineColor, 'edge', profile.neonMarkings);

  // Centerline matching biome RoadProfile
  if (profile.centerLineStyle === 'double-yellow' || profile.centerLineStyle === 'double-white') {
    for (const off of [-0.21, 0.21]) {
      const m = buildSplineRibbonStrip(track, off, 0.095, 0.056, centerMat, {
        skipRivers: true,
        skipGroundedStunts: true,
      });
      if (m) worldGroup.add(m);
    }
  } else if (profile.centerLineStyle === 'worn-yellow') {
    const m = buildSplineRibbonStrip(track, 0, 0.11, 0.056, centerMat, {
      dashed: true,
      dashLen: 4.8,
      gapLen: 6.4,
      skipRivers: true,
      skipGroundedStunts: true,
    });
    if (m) worldGroup.add(m);
  } else {
    // dashed-yellow or dashed-white
    const m = buildSplineRibbonStrip(track, 0, 0.11, 0.056, centerMat, {
      dashed: true,
      dashLen: 3.8,
      gapLen: 5.4,
      skipRivers: true,
      skipGroundedStunts: true,
    });
    if (m) worldGroup.add(m);
  }

  // Outer painted edge lines (crisp on highways/harbor, slightly inset from shoulders)
  for (const side of [-1, 1]) {
    const edge = buildSplineRibbonStrip(track, side * (roadHalfWidth - 0.85), 0.115, 0.055, edgeMat, {
      skipRivers: true,
      skipGroundedStunts: true,
    });
    if (edge) worldGroup.add(edge);
  }

  // Start / Finish Checkered Strip aligned directly under the overhead gantry (s = 28)
  const startSm = sampleTrackAt(track, 28);
  const startYaw = Math.atan2(-startSm.tx, -startSm.tz);
  const checkTex = createCheckeredLineTexture();
  const checkMat = new THREE.MeshStandardMaterial({
    map: checkTex,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const checkGeo = new THREE.PlaneGeometry(roadHalfWidth * 2 - 1.4, 2.2);
  checkGeo.rotateX(-Math.PI / 2);
  const checkMesh = new THREE.Mesh(checkGeo, checkMat);
  checkMesh.position.set(startSm.x, 0.058, startSm.z);
  checkMesh.rotation.y = startYaw;
  checkMesh.receiveShadow = true;
  worldGroup.add(checkMesh);

  // 6 Staggered Starting Grid Bracket Boxes behind Start/Finish line
  const gridMat = makePaintMat(0xeaecef, 'grid', false);
  const gridBarGeo = new THREE.PlaneGeometry(2.7, 0.24);
  gridBarGeo.rotateX(-Math.PI / 2);
  const gridSideGeo = new THREE.PlaneGeometry(0.22, 1.35);
  gridSideGeo.rotateX(-Math.PI / 2);
  for (let g = 0; g < 6; g++) {
    const sPos = track.totalLength - (6.5 + g * 6.2);
    const gm = sampleTrackAt(track, sPos);
    const lat = g % 2 === 0 ? -3.4 : 3.4;
    const gYaw = Math.atan2(-gm.tx, -gm.tz);
    const gx = gm.x + gm.nx * lat;
    const gz = gm.z + gm.nz * lat;
    const front = new THREE.Mesh(gridBarGeo, gridMat);
    front.position.set(gx, 0.057, gz);
    front.rotation.y = gYaw;
    worldGroup.add(front);
    for (const sx of [-1.24, 1.24]) {
      const sideLeg = new THREE.Mesh(gridSideGeo, gridMat);
      sideLeg.position.set(
        gx + gm.nx * sx - gm.tx * 0.65,
        0.057,
        gz + gm.nz * sx - gm.tz * 0.65,
      );
      sideLeg.rotation.y = gYaw;
      worldGroup.add(sideLeg);
    }
  }

  // Painted Crosswalks (Jade Harbor, Neon District, Iron Foundry)
  if (profile.hasCrosswalks) {
    const stripeMat = makePaintMat(0xebedf0, 'crosswalk', false);
    const cwGeo = new THREE.PlaneGeometry(0.56, 3.6);
    cwGeo.rotateX(-Math.PI / 2);
    const cwMatrices: THREE.Matrix4[] = [];
    for (const rel of [0.14, 0.44, 0.72]) {
      const sArc = rel * track.totalLength;
      if (isArcInStuntZone(track.stunts, track.totalLength, sArc, 14)) continue;
      const sm = sampleTrackAt(track, sArc);
      if (isNearRiver(track, sm.x, sm.z, 12)) continue;
      const yaw = Math.atan2(-sm.tx, -sm.tz);
      for (let lat = -(roadHalfWidth - 1.8); lat <= roadHalfWidth - 1.8; lat += 1.25) {
        dummy.position.set(sm.x + sm.nx * lat, 0.058, sm.z + sm.nz * lat);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cwMatrices.push(dummy.matrix.clone());
      }
    }
    if (cwMatrices.length > 0) {
      const cwInst = new THREE.InstancedMesh(cwGeo, stripeMat, cwMatrices.length);
      for (let i = 0; i < cwMatrices.length; i++) cwInst.setMatrixAt(i, cwMatrices[i]);
      cwInst.computeBoundingSphere();
      worldGroup.add(cwInst);
    }
  }

  // Painted Directional Lane Arrows on Straightaways
  if (profile.hasLaneArrows) {
    const arrowMat = new THREE.MeshStandardMaterial({
      map: textures.laneArrow,
      transparent: true,
      roughness: 0.74,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const arrowGeo = new THREE.PlaneGeometry(1.75, 3.8);
    arrowGeo.rotateX(-Math.PI / 2);
    const arrowMatrices: THREE.Matrix4[] = [];
    for (let i = 18; i < n; i += 38) {
      const curv = Math.abs(sampleCurvatureAtIndex(track, i, 5));
      if (curv > 0.14) continue;
      const sm = track.samples[i];
      if (isNearRiver(track, sm.x, sm.z, 10) || isArcInStuntZone(track.stunts, track.totalLength, sm.s, 8)) continue;
      const yaw = Math.atan2(sm.tx, sm.tz);
      for (const laneLat of [-roadHalfWidth * 0.42, roadHalfWidth * 0.42]) {
        dummy.position.set(sm.x + sm.nx * laneLat, 0.057, sm.z + sm.nz * laneLat);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        arrowMatrices.push(dummy.matrix.clone());
      }
    }
    if (arrowMatrices.length > 0) {
      const aInst = new THREE.InstancedMesh(arrowGeo, arrowMat, arrowMatrices.length);
      for (let i = 0; i < arrowMatrices.length; i++) aInst.setMatrixAt(i, arrowMatrices[i]);
      aInst.computeBoundingSphere();
      worldGroup.add(aInst);
    }
  }

  // ------------------------------------------------------------------ 6. Reflective Cat's-Eye Road Studs
  if (profile.hasRoadStuds) {
    const housingGeo = new THREE.BoxGeometry(0.18, 0.045, 0.22);
    const lensGeo = new THREE.BoxGeometry(0.14, 0.025, 0.05);
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x5c626c,
      metalness: 0.78,
      roughness: 0.35,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: profile.roadStudColor,
      emissive: profile.roadStudColor,
      emissiveIntensity: profile.neonMarkings ? 1.8 : 0.85,
      roughness: 0.18,
    });
    beaconMaterials.push(lensMat);

    const hMats: THREE.Matrix4[] = [];
    const lMats: THREE.Matrix4[] = [];
    const step = profile.roadStudSpacing;
    const count = Math.floor(track.totalLength / step);
    for (let i = 0; i < count; i++) {
      const sArc = i * step + 3;
      if (isArcInStuntZone(track.stunts, track.totalLength, sArc, 4.0)) continue;
      const sm = sampleTrackAt(track, sArc);
      if (isNearRiver(track, sm.x, sm.z, 3.0)) continue;
      const yaw = Math.atan2(-sm.tx, -sm.tz);
      // Center + both edge line studs
      const lats = [0, -(roadHalfWidth - 0.85), roadHalfWidth - 0.85];
      for (const lat of lats) {
        const sx = sm.x + sm.nx * lat;
        const sz = sm.z + sm.nz * lat;
        dummy.position.set(sx, 0.052, sz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        hMats.push(dummy.matrix.clone());

        dummy.position.set(sx, 0.072, sz);
        dummy.updateMatrix();
        lMats.push(dummy.matrix.clone());
      }
    }
    if (hMats.length > 0) {
      const hInst = new THREE.InstancedMesh(housingGeo, housingMat, hMats.length);
      const lInst = new THREE.InstancedMesh(lensGeo, lensMat, lMats.length);
      for (let i = 0; i < hMats.length; i++) {
        hInst.setMatrixAt(i, hMats[i]);
        lInst.setMatrixAt(i, lMats[i]);
      }
      hInst.computeBoundingSphere();
      lInst.computeBoundingSphere();
      worldGroup.add(hInst, lInst);
    }
  }

  // ------------------------------------------------------------------ 7. 360° Roundabout Circle Drive-Arounds (EVERY map!)
  for (const rb of track.roundabouts) {
    // Wide seamless circular asphalt apron from island edge to outer wall
    const ringGeo = new THREE.RingGeometry(rb.islandRadius - 0.6, rb.outerRadius + 0.2, 64, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({
      color: rb.style === 'f1' ? 0x3b3f46 : rb.style === 'lego' ? 0x525a66 : 0x454a52,
      map: textures.road.map,
      roughness: rb.style === 'f1' ? 0.72 : 0.84,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(rb.x, 0.044, rb.z);
    ringMesh.receiveShadow = true;
    worldGroup.add(ringMesh);

    // Outer circular lane line
    const outerLineGeo = new THREE.RingGeometry(rb.outerRadius - 1.3, rb.outerRadius - 0.75, 64, 1);
    outerLineGeo.rotateX(-Math.PI / 2);
    const outerLineMat = makePaintMat(
      rb.style === 'lego' ? 0xffd60a : rb.style === 'f1' ? 0xf8fafc : 0xeaecef,
      `rb_out_${rb.index}`,
      false,
    );
    const outerLine = new THREE.Mesh(outerLineGeo, outerLineMat);
    outerLine.position.set(rb.x, 0.056, rb.z);
    worldGroup.add(outerLine);

    // Inner circular lane line framing the center island
    const innerLineGeo = new THREE.RingGeometry(rb.islandRadius + 0.7, rb.islandRadius + 1.25, 48, 1);
    innerLineGeo.rotateX(-Math.PI / 2);
    const innerLine = new THREE.Mesh(innerLineGeo, outerLineMat);
    innerLine.position.set(rb.x, 0.056, rb.z);
    worldGroup.add(innerLine);

    // Segmented raised curb ring around the central island (red/white F1, yellow/red LEGO, pink/white cartoon, stone/amber classic)
    const curbColorA =
      rb.style === 'f1'
        ? 0xdc2626
        : rb.style === 'lego'
        ? 0xe62222
        : rb.style === 'cartoon'
        ? 0xec4899
        : profile.curbAccentColor;
    const curbColorB =
      rb.style === 'f1'
        ? 0xf8fafc
        : rb.style === 'lego'
        ? 0xfacc15
        : rb.style === 'cartoon'
        ? 0xffffff
        : profile.curbBaseColor;

    const segCount = 24;
    const curbArcGeo = new THREE.BoxGeometry(1.15, 0.42, ((2 * Math.PI * rb.islandRadius) / segCount) * 0.96);
    const curbMatA = new THREE.MeshStandardMaterial({ color: curbColorA, roughness: rb.style === 'lego' ? 0.35 : 0.72 });
    const curbMatB = new THREE.MeshStandardMaterial({ color: curbColorB, roughness: rb.style === 'lego' ? 0.35 : 0.72 });
    const curbInstA = new THREE.InstancedMesh(curbArcGeo, curbMatA, segCount / 2);
    const curbInstB = new THREE.InstancedMesh(curbArcGeo, curbMatB, segCount / 2);
    let ia = 0;
    let ib = 0;
    for (let s = 0; s < segCount; s++) {
      const ang = (s / segCount) * Math.PI * 2;
      const cx = rb.x + Math.cos(ang) * rb.islandRadius;
      const cz = rb.z + Math.sin(ang) * rb.islandRadius;
      dummy.position.set(cx, 0.21, cz);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      if (s % 2 === 0) curbInstA.setMatrixAt(ia++, dummy.matrix);
      else curbInstB.setMatrixAt(ib++, dummy.matrix);
    }
    curbInstA.computeBoundingSphere();
    curbInstB.computeBoundingSphere();
    worldGroup.add(curbInstA, curbInstB);

    // Outer circular guard/curb ring around perimeter so the 360° drive-around boundary is unmistakable
    const outerSegs = 36;
    const outWallGeo = new THREE.BoxGeometry(0.95, 0.85, ((2 * Math.PI * rb.outerRadius) / outerSegs) * 0.92);
    const outWallInstA = new THREE.InstancedMesh(outWallGeo, curbMatA, outerSegs / 2);
    const outWallInstB = new THREE.InstancedMesh(outWallGeo, curbMatB, outerSegs / 2);
    let oa = 0;
    let ob = 0;
    for (let s = 0; s < outerSegs; s++) {
      const ang = (s / outerSegs) * Math.PI * 2;
      // Leave clean drive-through entry & exit openings aligned with the main track road!
      const lx = Math.cos(ang) * rb.outerRadius;
      const lz = Math.sin(ang) * rb.outerRadius;
      const latProj = Math.abs(lx * rb.nx + lz * rb.nz);
      const alongProj = Math.abs(lx * rb.tx + lz * rb.tz);
      if (latProj < track.roadHalfWidth + 1.8 && alongProj > rb.outerRadius * 0.45) {
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.position.set(rb.x, -5, rb.z);
        dummy.updateMatrix();
      } else {
        dummy.position.set(rb.x + lx, 0.42, rb.z + lz);
        dummy.rotation.set(0, -ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
      }
      if (s % 2 === 0) outWallInstA.setMatrixAt(oa++, dummy.matrix);
      else outWallInstB.setMatrixAt(ob++, dummy.matrix);
    }
    outWallInstA.computeBoundingSphere();
    outWallInstB.computeBoundingSphere();
    worldGroup.add(outWallInstA, outWallInstB);

    // Dashed mid-lane ring guides showing the 360° orbit path
    const dashCount = 24;
    const dashR = (rb.islandRadius + rb.outerRadius) * 0.5;
    const dashGeo = new THREE.PlaneGeometry(0.45, 3.2);
    dashGeo.rotateX(-Math.PI / 2);
    const dashMat = makePaintMat(rb.style === 'lego' ? 0xfacc15 : 0xe2e8f0, `rb_dash_${rb.index}`, false);
    const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    for (let s = 0; s < dashCount; s++) {
      const ang = (s / dashCount) * Math.PI * 2;
      dummy.position.set(rb.x + Math.cos(ang) * dashR, 0.058, rb.z + Math.sin(ang) * dashR);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dashInst.setMatrixAt(s, dummy.matrix);
    }
    dashInst.computeBoundingSphere();
    worldGroup.add(dashInst);

    // Raised central island plaza cap
    const capGeo = new THREE.CylinderGeometry(rb.islandRadius - 0.35, rb.islandRadius - 0.1, 0.45, 32);
    const capColor =
      rb.style === 'lego'
        ? 0x16a34a
        : rb.style === 'cartoon'
        ? 0xfde047
        : rb.style === 'f1'
        ? 0x1e5c2c
        : track.mapConfig.apronColor;
    const capMat = new THREE.MeshStandardMaterial({
      color: capColor,
      roughness: rb.style === 'lego' ? 0.32 : 0.85,
    });
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.position.set(rb.x, 0.22, rb.z);
    capMesh.receiveShadow = true;
    worldGroup.add(capMesh);
  }

  return {
    handles: [{ uWetness, uDust, profile, roadMat, markingMats }],
    beaconMaterials,
  };
}
