import * as THREE from 'three';
import FastNoiseLite from 'fastnoise-lite';
import { MapConfig } from './maps';
import { GameTextures } from './textures';
import { RockObstacle, TrackData } from './track';
import { optimizeGeometry } from './engine/geometryOpt';
import { buildChunkedInstancedMeshes, ChunkLodManager } from './engine/chunkCuller';
import { attachStaticBvh } from './engine/bvhHelper';
import { mulberry32 } from './engine/rng';

/**
 * Deterministic FastNoiseLite sampler seeded via Salmon Drift's mulberry32 PRNG
 * for terrain strata variation, erosion gullies, and biome blending.
 */
export function createFastNoiseSampler(seed: number, frequency = 0.015): (x: number, y: number) => number {
  const rng = mulberry32(seed);
  const fnl = new FastNoiseLite(Math.floor(rng() * 1_000_000));
  fnl.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2);
  fnl.SetFractalType(FastNoiseLite.FractalType.FBm);
  fnl.SetFractalOctaves(4);
  fnl.SetFrequency(frequency);
  return (x: number, y: number) => fnl.GetNoise(x, y);
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2(x * freq, y * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return v / norm;
}

function ridgedFbm(x: number, y: number, octaves = 4): number {
  let v = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(x * freq, y * freq) * 2 - 1);
    v += amp * n * n;
    norm += amp;
    amp *= 0.5;
    freq *= 2.08;
  }
  return v / norm;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Adds geological horizontal terracing to cliff heights so canyon walls form
 * stepped sandstone ledges, basalt scarps, or wind-sculpted desert ridges.
 */
function terrace(h: number, stepHeight: number, sharpness = 0.65): number {
  const s = h / stepHeight;
  const f = s - Math.floor(s);
  const terraced = Math.floor(s) + smoothstep(0.18, 0.82, f);
  return (s * (1 - sharpness) + terraced * sharpness) * stepHeight;
}

/**
 * Resolves shader biome mode from MapConfig.id or landmarkStyle:
 * 0 = Desert/Canyon/Mesa/Gorge, 1 = Lush Valley/Forest/Rural/Wasteland,
 * 2 = Golden Farmland, 3 = Alpine/Tundra Snow, 4 = Industrial/Urban, 5 = Coastal/Harbor
 */
export function resolveTerrainBiomeMode(mapIdOrStyle?: string): number {
  switch (mapIdOrStyle) {
    case 'emerald-valley':
    case 'valley':
    case 'verdant-wasteland':
    case 'wasteland':
    case 'redwood-canopy':
    case 'redwood':
    case 'willow-countryside':
    case 'rural':
    case 'lego-brick-town':
    case 'lego':
    case 'toon-sunshine-island':
    case 'cartoon':
    case 'monza-carousel-f1':
    case 'f1':
      return 1;
    case 'golden-farmland':
    case 'farmland':
    case 'toy-block-canyon':
    case 'toy':
      return 2;
    case 'alpine-circuit':
    case 'alpine':
    case 'cloudpeak-pass':
    case 'mountain':
    case 'frostveil-tundra':
    case 'tundra':
      return 3;
    case 'iron-foundry':
    case 'industrial':
    case 'neon-district':
    case 'neon':
    case 'apex-ring-f1':
    case 'f1-tech':
    case 'marina-night-gp-f1':
    case 'f1-night':
      return 4;
    case 'obsidian-coast':
    case 'coast':
    case 'jade-harbor':
    case 'harbor':
    case 'pacific-highway':
    case 'highway':
      return 5;
    default:
      return 0;
  }
}

/**
 * Injects world-space triplanar strata, biome ground surfaces (desert sand,
 * meadow wildflower grass, farmland furrows, alpine snowdrifts, industrial yards,
 * coastal basalt), and crevice shading customized per biome map.
 */
export function applyCanyonStrataShader(
  material: THREE.MeshStandardMaterial,
  sunDir: THREE.Vector3,
  terrainColors: MapConfig['terrainColors'],
  options?: { isRockOnly?: boolean; cacheTag?: string; biomeMode?: number },
): void {
  const isRockOnly = options?.isRockOnly ? 1.0 : 0.0;
  const cacheTag = options?.cacheTag ?? 'default';
  const biomeMode = options?.biomeMode ?? resolveTerrainBiomeMode(cacheTag);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDirW = { value: sunDir.clone().normalize() };
    shader.uniforms.uIsRockOnly = { value: isRockOnly };
    shader.uniforms.uBiomeMode = { value: biomeMode };
    shader.uniforms.uSandCol = { value: new THREE.Vector3(...terrainColors.sand) };
    shader.uniforms.uScreeCol = { value: new THREE.Vector3(...terrainColors.scree) };
    shader.uniforms.uRockLight = { value: new THREE.Vector3(...terrainColors.rockLight) };
    shader.uniforms.uRockDark = { value: new THREE.Vector3(...terrainColors.rockDark) };
    shader.uniforms.uCapCol = { value: new THREE.Vector3(...terrainColors.cap) };
    shader.uniforms.uRimCol = { value: new THREE.Vector3(...terrainColors.rim) };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vTerrainWorldPos;
         varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 tWp = modelMatrix * vec4(transformed, 1.0);
         vTerrainWorldPos = tWp.xyz;
         vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uSunDirW;
         uniform float uIsRockOnly;
         uniform float uBiomeMode;
         uniform vec3 uSandCol;
         uniform vec3 uScreeCol;
         uniform vec3 uRockLight;
         uniform vec3 uRockDark;
         uniform vec3 uCapCol;
         uniform vec3 uRimCol;
         varying vec3 vTerrainWorldPos;
         varying vec3 vTerrainWorldNormal;

         float canyonHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }
         float canyonNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(canyonHash(i), canyonHash(i + vec2(1.0, 0.0)), u.x),
             mix(canyonHash(i + vec2(0.0, 1.0)), canyonHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         vec3 _tN = normalize(vTerrainWorldNormal);
         float _slope = clamp(1.0 - max(0.0, _tN.y), 0.0, 1.0);
         float _h = vTerrainWorldPos.y;
         vec2 _wp = vTerrainWorldPos.xz;

         // Gentle warp only: strata stay horizontal.
         float _warp = canyonNoise(_wp * 0.015) * 1.35 + canyonNoise(_wp * 0.06) * 0.38;
         float _yStrata = _h + _warp;

         float _bandA = 0.5 + 0.5 * sin(_yStrata * 0.92);
         float _bandB = 0.5 + 0.5 * sin(_yStrata * 2.55 + 1.4);
         float _bandC = 0.5 + 0.5 * sin(_yStrata * 6.1 + 2.9);
         float _lamina = 0.5 + 0.5 * sin(_yStrata * 17.0 + canyonNoise(_wp * 0.35) * 2.0);

         float _fine = canyonNoise(vec2(_wp.x * 0.5 + _wp.y * 0.5, _yStrata * 1.7));
         float _grain = canyonNoise(_wp * 1.9);
         float _macro = canyonNoise(_wp * 0.022);
         float _micro = canyonNoise(_wp * 0.42);

         vec3 _strataCol = mix(uRockDark, uRockLight, _bandA * 0.5 + _bandB * 0.3 + _bandC * 0.2);
         _strataCol = mix(_strataCol, uCapCol, smoothstep(0.72, 0.96, _bandB) * 0.4);
         _strataCol *= 0.80 + _fine * 0.30 + _grain * 0.12;
         _strataCol *= 0.94 + _lamina * 0.12;

         // Vertical erosion gullies on steep cliff faces
         float _gullyN = abs(canyonNoise(vec2(_wp.x * 0.09 - _wp.y * 0.09, _h * 0.022)) * 2.0 - 1.0);
         float _gullyShade = mix(0.66, 1.06, smoothstep(0.06, 0.5, _gullyN));
         _strataCol *= mix(1.0, _gullyShade, smoothstep(0.2, 0.62, _slope));

         // Mineral staining on steepest walls (milder on snow/green cliffs)
         float _streakN = canyonNoise(vec2(_wp.x * 0.22 + _wp.y * 0.22, _h * 0.018));
         float _varnish = smoothstep(0.6, 0.88, _streakN) * smoothstep(0.3, 0.7, _slope);
         _strataCol = mix(_strataCol, uRockDark * 0.42, _varnish * (uBiomeMode < 0.5 ? 0.5 : 0.28));

         // Biome-specific ground surface texture blending
         vec3 _groundCol = uSandCol;
         if (uBiomeMode < 0.5) {
           // Desert / Canyon: wind-rippled sand + desert pebbles
           float _ripple = sin(_wp.x * 0.62 + _wp.y * 0.27 + canyonNoise(_wp * 0.09) * 4.0);
           _groundCol = uSandCol * (0.90 + _grain * 0.16 + _ripple * 0.035);
         } else if (uBiomeMode < 1.5) {
           // Lush Valley / Rural / Forest / Wasteland: meadow mottling, soil patches, moss & wildflowers
           float _moss = smoothstep(0.45, 0.78, _macro);
           float _dirt = smoothstep(0.70, 0.92, canyonNoise(_wp * 0.08 + 7.2)) * 0.55;
           vec3 _clover = uSandCol * vec3(0.84, 1.08, 0.78);
           vec3 _soil = uScreeCol * vec3(0.88, 0.78, 0.62);
           _groundCol = mix(uSandCol * (0.86 + _micro * 0.24), _clover, _moss * 0.55);
           _groundCol = mix(_groundCol, _soil, _dirt * 0.45);
           _groundCol *= 0.92 + _grain * 0.16;
         } else if (uBiomeMode < 2.5) {
           // Farmland: segmented agricultural crop fields with alternating plow furrow angles
           vec2 _plotId = floor(_wp * 0.0115);
           float _plotSeed = canyonHash(_plotId);
           vec2 _plotEdge = abs(fract(_wp * 0.0115) - 0.5);
           float _border = smoothstep(0.45, 0.495, max(_plotEdge.x, _plotEdge.y));
           float _angle = _plotSeed > 0.5 ? 1.5708 : 0.0;
           float _proj = _wp.x * cos(_angle) + _wp.y * sin(_angle);
           float _furrow = 0.5 + 0.5 * sin(_proj * 2.2 + _macro * 1.4);
           vec3 _wheatField = uSandCol * (0.86 + _furrow * 0.20);
           vec3 _plowedLoam = vec3(0.36, 0.26, 0.16) * (0.85 + _furrow * 0.25);
           vec3 _pasture = vec3(0.34, 0.52, 0.23) * (0.90 + _micro * 0.18);
           vec3 _plotCol = _plotSeed < 0.48 ? _wheatField : (_plotSeed < 0.76 ? _plowedLoam : _pasture);
           vec3 _hedgeGrass = vec3(0.28, 0.45, 0.21);
           _groundCol = mix(_plotCol, _hedgeGrass, _border * 0.78);
         } else if (uBiomeMode < 3.5) {
           // Alpine / Tundra / Mountain: wind-swept snowdrifts & ice crystal sparkle
           float _drift = sin(_wp.x * 0.18 - _wp.y * 0.12 + canyonNoise(_wp * 0.05) * 3.5);
           float _sparkle = pow(canyonHash(floor(_wp * 2.8)), 14.0) * 0.45;
           vec3 _snowShadow = uScreeCol * vec3(0.88, 0.94, 1.06);
           _groundCol = mix(uSandCol, _snowShadow, smoothstep(0.2, 0.85, 0.5 + 0.5 * _drift) * 0.24);
           _groundCol += vec3(_sparkle * 0.4, _sparkle * 0.55, _sparkle * 0.75);
         } else if (uBiomeMode < 4.5) {
           // Industrial / Urban: poured concrete bays, soot streaks & dark gravel aggregate
           vec2 _slab = abs(fract(_wp * 0.04) - 0.5);
           float _joint = smoothstep(0.47, 0.5, max(_slab.x, _slab.y));
           float _soot = smoothstep(0.54, 0.88, _macro);
           _groundCol = uSandCol * (0.86 + _grain * 0.22);
           _groundCol = mix(_groundCol, uRockDark, _soot * 0.42 + _joint * 0.32);
         } else {
           // Coastal / Harbor / Highway: sea-bleached sand, dark basaltic wet rocks near low elevation
           float _ripple = sin(_wp.x * 0.45 + _wp.y * 0.32 + _macro * 3.0);
           float _lowWet = smoothstep(2.4, -0.4, _h);
           vec3 _grassScrub = uCapCol * (0.85 + _micro * 0.25);
           _groundCol = uSandCol * (0.90 + _grain * 0.14 + _ripple * 0.03);
           _groundCol = mix(_groundCol, _grassScrub, smoothstep(2.0, 9.5, _h) * 0.52);
           _groundCol = mix(_groundCol, uRockDark * 0.65, _lowWet * 0.55);
         }

         float _rockMask = max(uIsRockOnly, smoothstep(0.16, 0.42, _slope) * 0.95 + smoothstep(8.0, 22.0, _h) * 0.45);
         _rockMask = clamp(_rockMask, 0.0, 1.0);
         float _screeMask = smoothstep(0.06, 0.19, _slope) * (1.0 - smoothstep(0.28, 0.46, _slope));

         vec3 _canyonCol = mix(_groundCol, uScreeCol * (0.9 + _grain * 0.18), _screeMask * 0.65);
         _canyonCol = mix(_canyonCol, _strataCol, _rockMask);

         // Cavity occlusion on steep wall bases
         float _cavity = smoothstep(0.45, 0.95, _slope) * 0.35;
         _canyonCol *= 1.0 - _cavity * 0.45;

         // Top surface cap (meadow grass / snow / desert plateau cap)
         float _topCap = smoothstep(0.16, 0.02, _slope) * smoothstep(8.0, 22.0, _h);
         _canyonCol = mix(_canyonCol, uCapCol * (0.92 + _micro * 0.16), _topCap * 0.46);

         diffuseColor.rgb = mix(diffuseColor.rgb * 0.34, _canyonCol, 0.9);`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 _vDirC = normalize(cameraPosition - vTerrainWorldPos);
         vec3 _nDirC = normalize(vTerrainWorldNormal);
         float _rimC = pow(1.0 - max(0.0, dot(_vDirC, _nDirC)), 3.8);
         gl_FragColor.rgb += uRimCol * _rimC * 0.22 * smoothstep(0.18, 0.6, 1.0 - _nDirC.y);
         #include <dithering_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `canyon_strata_${cacheTag}_${biomeMode}_${isRockOnly}`;
}

const trackFlatPointsCache = new WeakMap<TrackData, Float64Array>();

function getTrackFlatPoints(track: TrackData): Float64Array {
  let pts = trackFlatPointsCache.get(track);
  if (pts) return pts;
  const scLen = track.shortcut ? track.shortcut.samples.length : 0;
  pts = new Float64Array((track.samples.length + scLen) * 2);
  let k = 0;
  for (let i = 0; i < track.samples.length; i++) {
    pts[k++] = track.samples[i].x;
    pts[k++] = track.samples[i].z;
  }
  if (track.shortcut) {
    for (let i = 0; i < track.shortcut.samples.length; i++) {
      pts[k++] = track.shortcut.samples[i].x;
      pts[k++] = track.shortcut.samples[i].z;
    }
  }
  trackFlatPointsCache.set(track, pts);
  return pts;
}

function evalTerrainSample(
  track: TrackData,
  pts: Float64Array,
  wx: number,
  wz: number,
): { h: number; riverWetness: number; nDetail: number } {
  const cfg = track.mapConfig;
  const centerX = cfg.center.x;
  const centerZ = cfg.center.z;

  let minDistSq = Infinity;
  for (let k = 0; k < pts.length; k += 2) {
    const dx = wx - pts[k];
    const dz = wz - pts[k + 1];
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) minDistSq = dSq;
  }
  const dRoad = Math.sqrt(minDistSq);

  let riverFlatten = 0;
  let riverWetness = 0;
  for (const rv of track.rivers) {
    const rx = wx - rv.x;
    const rz = wz - rv.z;
    const along = Math.abs(rx * rv.tx + rz * rv.tz);
    const lat = Math.abs(rx * rv.nx + rz * rv.nz);
    if (lat < rv.riverSpan * 0.56) {
      const w = 1 - smoothstep(rv.riverWidth * 0.35, rv.riverWidth * 1.15, along);
      const spanW = 1 - smoothstep(rv.riverSpan * 0.34, rv.riverSpan * 0.56, lat);
      const m = w * spanW;
      if (m > riverFlatten) riverFlatten = m;
      const wet = (1 - smoothstep(rv.riverWidth * 0.45, rv.riverWidth * 1.05, along)) * spanW;
      if (wet > riverWetness) riverWetness = wet;
    }
  }

  // Generous flat road + shoulder apron so no mountain or dune diagonal vertex cuts onto asphalt
  const flatApprWidth = track.roadHalfWidth + 11.8;
  const roadClear = smoothstep(flatApprWidth, track.roadHalfWidth + 38, dRoad);
  const canyonWallMask = smoothstep(track.roadHalfWidth + 34, track.roadHalfWidth + 122, dRoad);
  const radialDist = Math.hypot(wx - centerX, wz - centerZ);
  const amphitheater = smoothstep(155, 395, radialDist);

  const sx = wx * 0.0082 + (cfg.seed % 17) * 0.4;
  const sz = wz * 0.0082 - (cfg.seed % 13) * 0.3;
  const nBase = fbm(sx, sz, 4);
  const nRidge = ridgedFbm(sx * 0.9 - 3.1, sz * 0.9 + 2.4, 4);
  const nDetail = fbm(wx * 0.032, wz * 0.032, 3);

  const prof = cfg.terrainProfile;
  const windDune =
    cfg.id === 'golden-dunes' || cfg.id === 'kalahari-desert'
      ? Math.pow(0.5 + 0.5 * Math.sin(wx * 0.022 + wz * 0.011 + nBase * 3.5), 1.45) * prof.duneAmp
      : (nBase - 0.32) * prof.duneAmp;

  const canyonH =
    terrace(
      Math.pow(Math.max(0, nRidge * 0.85 + nBase * 0.28), 1.35) * prof.canyonScale,
      prof.terraceStep,
      prof.terraceSharpness,
    ) * canyonWallMask;

  const mountainH = terrace(
    (Math.pow(nRidge, 1.15) * prof.mountainScale + nBase * 48) * amphitheater,
    11.5,
    prof.terraceSharpness * 0.85,
  );

  const infieldMask =
    smoothstep(track.roadHalfWidth + 22, track.roadHalfWidth + 56, dRoad) *
    (1 - smoothstep(170, 235, radialDist));
  const infieldButtes =
    terrace(Math.max(0, nRidge - 0.4) * (prof.canyonScale * 1.2), prof.terraceStep, 0.65) * infieldMask;

  // Eroded gully carving noise along canyon walls matching natural water runoff lines
  const gullyCarve = Math.abs(fbm(wx * 0.024 + 1.9, wz * 0.024 - 2.3, 3) * 2 - 1);
  const erosionFactor = 0.78 + 0.22 * smoothstep(0.05, 0.48, gullyCarve);
  let h = Math.max(
    0,
    windDune * roadClear + (canyonH + mountainH + infieldButtes) * erosionFactor + (nDetail - 0.5) * 1.9 * roadClear,
  );

  // Coastal bay drop-off on coastal maps so deep coves meet the ocean horizon cleanly
  if (cfg.hasOceanShelf) {
    const bayMask =
      smoothstep(centerX + 160, centerX + 245, wx) * smoothstep(track.roadHalfWidth + 14, track.roadHalfWidth + 32, dRoad);
    h = h * (1 - bayMask * 0.96) - bayMask * 3.2;
  }

  // Flatten terrain smoothly under every 360° circle drive-around roundabout
  let rbClear = 1.0;
  for (let i = 0; i < track.roundabouts.length; i++) {
    const rb = track.roundabouts[i];
    const rDist = Math.hypot(wx - rb.x, wz - rb.z);
    const localClear = smoothstep(rb.outerRadius + 4.5, rb.outerRadius + 24.0, rDist);
    if (localClear < rbClear) rbClear = localClear;
  }

  if (dRoad < flatApprWidth || rbClear <= 0.001) {
    h = -0.07;
  } else {
    const effClear = roadClear * rbClear;
    h = -0.07 * (1 - effClear) + h * effClear;
  }
  h *= 1 - riverFlatten * 0.96;

  return { h, riverWetness, nDetail };
}

/**
 * Deterministic terrain height query at any world XZ coordinate so trees,
 * buildings, fences, poles, and ponds sit flush with the ground geometry.
 */
export function sampleTerrainHeight(track: TrackData, x: number, z: number): number {
  const pts = getTrackFlatPoints(track);
  return evalTerrainSample(track, pts, x, z).h;
}

export function buildCanyonTerrain(
  track: TrackData,
  textures: GameTextures,
  sunDir: THREE.Vector3,
  isSoftwareGl: boolean,
): THREE.Mesh {
  const cfg = track.mapConfig;
  const segs = isSoftwareGl ? 104 : 136;
  const size = 980;
  const centerX = cfg.center.x;
  const centerZ = cfg.center.z;

  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const pts = getTrackFlatPoints(track);

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + centerX;
    const wz = pos.getZ(i) + centerZ;
    pos.setX(i, wx);
    pos.setZ(i, wz);

    const { h, riverWetness, nDetail } = evalTerrainSample(track, pts, wx, wz);

    pos.setY(i, h);
    uv.setXY(i, wx * 0.0026, wz * 0.0026);

    const aoBase = 0.72 + 0.28 * smoothstep(-2, 18, h) * (0.85 + 0.15 * nDetail);
    const wetDark = 1 - riverWetness * 0.42;
    const cVal = Math.max(0.32, Math.min(1.0, aoBase * wetDark));
    colors[i * 3] = cVal;
    colors[i * 3 + 1] = cVal * (1 - riverWetness * 0.05);
    colors[i * 3 + 2] = cVal * (1 - riverWetness * 0.08);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  optimizeGeometry(geo, { stripVertexColors: false, stripUnusedUv1: true, stripTangent: true, quantize: true });

  const biomeMode = resolveTerrainBiomeMode(cfg.id);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: textures.sand.map,
    normalMap: textures.sand.normalMap,
    normalScale: new THREE.Vector2(biomeMode === 0 ? 0.55 : 0.36, biomeMode === 0 ? 0.55 : 0.36),
    roughnessMap: textures.sand.roughnessMap,
    roughness: biomeMode === 3 ? 0.86 : 0.94,
    metalness: biomeMode === 4 ? 0.08 : 0.03,
  });
  applyCanyonStrataShader(mat, sunDir, cfg.terrainColors, {
    isRockOnly: false,
    cacheTag: cfg.id,
    biomeMode,
  });

  attachStaticBvh(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/**
 * Seamless outer mountain & valley ring extending from the 980x980 core terrain
 * out to 1420m radius so the world dissolves naturally into distant ranges & fog.
 */
export function buildHorizonSkirt(
  track: TrackData,
  textures: GameTextures,
  sunDir: THREE.Vector3,
  isSoftwareGl: boolean,
): THREE.Mesh {
  const cfg = track.mapConfig;
  const centerX = cfg.center.x;
  const centerZ = cfg.center.z;
  const pts = getTrackFlatPoints(track);

  const angSegs = isSoftwareGl ? 64 : 96;
  const radRings = isSoftwareGl ? 6 : 10;
  const halfCore = 486; // slightly tucked inside 490 core edge so there is zero gap
  const outerRadius = 1420;

  const vertCount = (radRings + 1) * (angSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let r = 0; r <= radRings; r++) {
    const t = r / radRings;
    const ridgeRamp = smoothstep(0.08, 0.92, t);
    for (let a = 0; a <= angSegs; a++) {
      const theta = (a / angSegs) * Math.PI * 2;
      const cosA = Math.cos(theta);
      const sinA = Math.sin(theta);

      // Exact Chebyshev projection onto core square boundary +/-halfCore
      const maxAbs = Math.max(Math.abs(cosA), Math.abs(sinA), 1e-4);
      const sqX = (cosA / maxAbs) * halfCore;
      const sqZ = (sinA / maxAbs) * halfCore;

      // Morph smoothly from the square perimeter into a wide 1420m mountain horizon circle
      const circX = cosA * outerRadius;
      const circZ = sinA * outerRadius;
      const wx = centerX + sqX * (1 - t) + circX * t;
      const wz = centerZ + sqZ * (1 - t) + circZ * t;

      const baseSample = evalTerrainSample(track, pts, wx, wz).h;
      const nMacro = fbm(wx * 0.0028 + cfg.seed * 0.001, wz * 0.0028, 4);
      const nRidge = ridgedFbm(wx * 0.0036 - 4.2, wz * 0.0036 + 1.7, 4);
      const farPeakAmp = Math.max(42, cfg.terrainProfile.mountainScale * 1.15);
      let farHeight = baseSample + ridgeRamp * (nRidge * farPeakAmp + nMacro * 38);

      if (cfg.hasOceanShelf) {
        const seaDrop = smoothstep(centerX + 200, centerX + 420, wx);
        farHeight = farHeight * (1 - seaDrop) - seaDrop * 3.4;
      }

      // Tuck inner lip slightly beneath core mesh boundary to eliminate any micro-seam
      if (r === 0) farHeight -= 0.35;

      const vIdx = r * (angSegs + 1) + a;
      positions[vIdx * 3] = wx;
      positions[vIdx * 3 + 1] = farHeight;
      positions[vIdx * 3 + 2] = wz;
      uvs[vIdx * 2] = wx * 0.0026;
      uvs[vIdx * 2 + 1] = wz * 0.0026;

      const c = 0.74 + 0.24 * smoothstep(0, 90, farHeight);
      colors[vIdx * 3] = c;
      colors[vIdx * 3 + 1] = c;
      colors[vIdx * 3 + 2] = c;
    }
  }

  for (let r = 0; r < radRings; r++) {
    for (let a = 0; a < angSegs; a++) {
      const i0 = r * (angSegs + 1) + a;
      const i1 = i0 + 1;
      const i2 = i0 + (angSegs + 1);
      const i3 = i2 + 1;
      indices.push(i0, i1, i2, i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  optimizeGeometry(geo, { stripVertexColors: false, stripUnusedUv1: true, stripTangent: true, quantize: true });

  const biomeMode = resolveTerrainBiomeMode(cfg.id);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: textures.sand.map,
    roughness: 0.96,
    metalness: 0.02,
  });
  applyCanyonStrataShader(mat, sunDir, cfg.terrainColors, {
    isRockOnly: false,
    cacheTag: `${cfg.id}_horizon`,
    biomeMode,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  return mesh;
}

function createSandstoneBoulderGeo(seed: number, detail = 2): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const n1 = fbm(x * 1.45 + seed * 3.1, z * 1.45 + y * 0.9, 3);
    const n2 = ridgedFbm(x * 2.1 - seed, y * 1.8 + z * 1.5, 2);
    const strata = 0.08 * Math.sin(y * 7.5 + seed + n1 * 2.2);
    const disp = 0.72 + n1 * 0.42 + n2 * 0.24 + strata;

    x *= disp;
    z *= disp * 0.94;
    y *= disp * (y < 0 ? 0.45 : 0.88);
    if (y < -0.25) y = -0.25;
    pos.setXYZ(i, x, y + 0.22, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSandstoneMesaGeo(seed: number, angularColumns = false, radialOverride?: number): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(1.42, 0.0),
    new THREE.Vector2(1.06, 0.16),
    new THREE.Vector2(0.84, 0.34),
    new THREE.Vector2(0.76, 0.56),
    new THREE.Vector2(0.8, 0.68),
    new THREE.Vector2(0.68, 0.86),
    new THREE.Vector2(0.62, 0.97),
    new THREE.Vector2(0.0, 1.0),
  ];
  const radialSegs = radialOverride ?? (angularColumns ? 10 : 22);
  const geo = new THREE.LatheGeometry(profile, radialSegs);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.001) continue;
    const ang = Math.atan2(z, x);
    const flute = angularColumns
      ? 0.14 * Math.cos(ang * 5 + seed)
      : 0.12 * Math.sin(ang * 7 + seed) + 0.08 * Math.cos(ang * 11 - seed * 1.4);
    const n = fbm(Math.cos(ang) * 1.6 + seed * 2.3, y * 3.2 + Math.sin(ang) * 1.6, 3);
    const strataLedge = 0.045 * Math.sin(y * 18 + n * 2.0);
    const scale = 0.84 + n * 0.36 + flute * (1 - y * 0.25) + strataLedge;
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
    if (y > 0.96) {
      pos.setY(i, y + (n - 0.5) * 0.05);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function nearestTrackDist(track: TrackData, x: number, z: number): number {
  let minSq = Infinity;
  for (let i = 0; i < track.samples.length; i++) {
    const dx = x - track.samples[i].x;
    const dz = z - track.samples[i].z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  if (track.shortcut) {
    for (let i = 0; i < track.shortcut.samples.length; i++) {
      const dx = x - track.shortcut.samples[i].x;
      const dz = z - track.shortcut.samples[i].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minSq) minSq = dSq;
    }
  }
  return Math.sqrt(minSq);
}

export interface ObstacleVisualHandle {
  x: number;
  z: number;
  setVisible: (visible: boolean) => void;
}

export function buildCanyonRockFormations(
  track: TrackData,
  textures: GameTextures,
  worldGroup: THREE.Group,
  sunDir: THREE.Vector3,
  isSoftwareGl: boolean,
  lodManager?: ChunkLodManager,
): Map<number, ObstacleVisualHandle> {
  const cfg = track.mapConfig;
  const obstacleHandles = new Map<number, ObstacleVisualHandle>();
  const isLegoTheme = cfg.landmarkStyle === 'lego' || cfg.landmarkStyle === 'toy';
  const isF1Theme =
    cfg.landmarkStyle === 'f1' || cfg.landmarkStyle === 'f1-tech' || cfg.landmarkStyle === 'f1-night';
  const rockMat = isLegoTheme
    ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.24,
        metalness: 0.04,
      })
    : isF1Theme
      ? new THREE.MeshStandardMaterial({
          color: cfg.landmarkStyle === 'f1-night' ? 0x3f4756 : 0xb9bec8,
          roughness: 0.62,
          metalness: 0.12,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: textures.rock.map,
          normalMap: textures.rock.normalMap,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: textures.rock.roughnessMap,
          roughness: 0.95,
          metalness: cfg.id === 'obsidian-coast' ? 0.14 : 0.04,
        });
  if (!isLegoTheme && !isF1Theme) {
    applyCanyonStrataShader(rockMat, sunDir, cfg.terrainColors, {
      isRockOnly: true,
      cacheTag: cfg.id,
    });
  }

  const isBasalt = cfg.id === 'obsidian-coast';
  const optOpts = { stripVertexColors: true, stripUnusedUv1: true, stripTangent: true, quantize: true };
  // 3-Level LOD Geometries (High / Medium / Low-poly silhouette)
  const makeBrickGeo = () => {
    const g = new THREE.BoxGeometry(1.75, 1.18, 1.75);
    g.translate(0, 0.59, 0);
    return optimizeGeometry(g, optOpts);
  };
  const makeBarrierGeo = () => {
    const g = new THREE.BoxGeometry(1.55, 0.95, 1.55);
    g.translate(0, 0.475, 0);
    return optimizeGeometry(g, optOpts);
  };
  const brickGeo = isLegoTheme ? makeBrickGeo() : null;
  const f1BlockGeo = isF1Theme ? makeBarrierGeo() : null;
  const boulderVariants = isLegoTheme && brickGeo
    ? [brickGeo, brickGeo, brickGeo]
    : isF1Theme && f1BlockGeo
      ? [f1BlockGeo, f1BlockGeo, f1BlockGeo]
      : [
          optimizeGeometry(createSandstoneBoulderGeo(1.1, isSoftwareGl ? 1 : 2), optOpts),
          optimizeGeometry(createSandstoneBoulderGeo(3.7, isSoftwareGl ? 1 : 2), optOpts),
          optimizeGeometry(createSandstoneBoulderGeo(7.3, isSoftwareGl ? 1 : 2), optOpts),
        ];
  const boulderLod1 = isLegoTheme || isF1Theme ? null : optimizeGeometry(createSandstoneBoulderGeo(2.3, 1), optOpts);
  const boulderLod2 = isLegoTheme || isF1Theme ? null : optimizeGeometry(createSandstoneBoulderGeo(5.1, 0), optOpts);

  const mesaVariants = isLegoTheme && brickGeo
    ? [brickGeo, brickGeo, brickGeo]
    : isF1Theme && f1BlockGeo
      ? [f1BlockGeo, f1BlockGeo, f1BlockGeo]
      : [
          optimizeGeometry(createSandstoneMesaGeo(0.9, isBasalt), optOpts),
          optimizeGeometry(createSandstoneMesaGeo(4.2, isBasalt), optOpts),
          optimizeGeometry(createSandstoneMesaGeo(8.5, isBasalt), optOpts),
        ];
  const mesaLod1 = isLegoTheme || isF1Theme ? null : optimizeGeometry(createSandstoneMesaGeo(2.1, isBasalt, 10), optOpts);
  const mesaLod2 = isLegoTheme || isF1Theme ? null : optimizeGeometry(createSandstoneMesaGeo(6.4, isBasalt, 6), optOpts);
  const legoPalette = [0xe63946, 0xffc300, 0x2563eb, 0x16a34a, 0xff6b00, 0x9333ea].map(
    (hex) => new THREE.Color(hex),
  );
  const f1Palette = [0xdc2626, 0xf1f5f9, 0x334155, 0xe2e8f0].map((hex) => new THREE.Color(hex));

  interface PlacedRock {
    id: number | null;
    x: number;
    y: number;
    z: number;
    rx: number;
    ry: number;
    rz: number;
    sx: number;
    sy: number;
    sz: number;
    castShadow: boolean;
  }

  const mesaBuckets: PlacedRock[][] = [[], [], []];
  const boulderBuckets: PlacedRock[][] = [[], [], []];

  for (let i = 0; i < track.obstacles.length; i++) {
    const ob: RockObstacle = track.obstacles[i];
    if (ob.kind === 'cliff') {
      mesaBuckets[i % mesaVariants.length].push({
        id: ob.id,
        x: ob.x,
        y: -0.35,
        z: ob.z,
        rx: 0,
        ry: ob.rotation,
        rz: 0,
        sx: ob.radius * 1.06,
        sy: ob.height * 1.42,
        sz: ob.radius * (0.9 + (i % 3) * 0.08),
        castShadow: !isSoftwareGl && ob.onEdge,
      });
    } else if (ob.kind === 'cone' && ob.radius >= 2.3) {
      mesaBuckets[(i + 1) % mesaVariants.length].push({
        id: ob.id,
        x: ob.x,
        y: -0.25,
        z: ob.z,
        rx: 0,
        ry: ob.rotation,
        rz: 0,
        sx: ob.radius * 0.9,
        sy: ob.height * 1.25,
        sz: ob.radius * 0.85,
        castShadow: !isSoftwareGl && ob.onEdge,
      });
    } else {
      boulderBuckets[i % boulderVariants.length].push({
        id: ob.id,
        x: ob.x,
        y: -0.15,
        z: ob.z,
        rx: (i % 5) * 0.08,
        ry: ob.rotation,
        rz: (i % 3) * 0.06,
        sx: ob.radius * 1.05,
        sy: ob.height * 0.85,
        sz: ob.radius * 0.98,
        castShadow: !isSoftwareGl && ob.onEdge,
      });
    }
  }

  // Hero monolith canyon spires around each biome perimeter — strictly verified clear of track!
  const sentinelSpecs: Array<[number, number, number, number, number]> = [
    [-72, -110, 22, 62, 0.5],
    [68, -115, 24, 72, 1.4],
    [-46, -215, 30, 86, 2.2],
    [138, -268, 36, 95, 0.8],
    [274, -185, 32, 88, 1.9],
    [306, -25, 34, 92, 0.3],
    [320, 120, 32, 78, 2.8],
    [140, 240, 40, 98, 1.2],
    [-44, 178, 28, 74, 0.6],
    [-86, 25, 28, 68, 2.5],
    [-48, -94, 16, 48, 0.9],
    [48, -98, 17, 52, 2.1],
    [-16, -225, 22, 66, 1.5],
  ];
  for (let i = 0; i < sentinelSpecs.length; i++) {
    if (isF1Theme) break;
    const [x, z, r, h, rot] = sentinelSpecs[i];
    if (nearestTrackDist(track, x, z) - r * 1.48 < track.roadHalfWidth + 5.5) {
      continue;
    }
    mesaBuckets[i % mesaVariants.length].push({
      id: null,
      x,
      y: isLegoTheme ? -0.4 : -1.5,
      z,
      rx: 0,
      ry: isLegoTheme ? Math.round(rot / (Math.PI * 0.5)) * (Math.PI * 0.5) : rot,
      rz: 0,
      sx: isLegoTheme ? r * 0.55 : r,
      sy: isLegoTheme ? h * 0.48 : h * (cfg.id === 'golden-dunes' ? 0.68 : 1.0),
      sz: isLegoTheme ? r * 0.5 : r * 0.88,
      castShadow: false,
    });
  }

  for (const rv of track.rivers) {
    for (const side of [-1, 1]) {
      for (let b = 0; b < 6; b++) {
        const lat = side * (track.roadHalfWidth + 5.5) + side * b * 4.8;
        const along = (b % 2 === 0 ? -1 : 1) * (rv.riverWidth * 0.48 + 1.4);
        const bx = rv.x + rv.nx * lat + rv.tx * along;
        const bz = rv.z + rv.nz * lat + rv.tz * along;
        const s = 1.6 + ((b * 17) % 10) * 0.22;
        if (nearestTrackDist(track, bx, bz) - s * 1.3 < track.roadHalfWidth + 2.4) {
          continue;
        }
        boulderBuckets[(b + rv.index) % boulderVariants.length].push({
          id: null,
          x: bx,
          y: -0.1,
          z: bz,
          rx: 0,
          ry: b * 1.3 + rv.index,
          rz: 0,
          sx: s * 1.25,
          sy: s * 0.82,
          sz: s * 1.05,
          castShadow: false,
        });
      }
    }
  }

  const dummy = new THREE.Object3D();
  const hiddenMat = new THREE.Matrix4().makeScale(0, 0, 0);

  const emitLodBucket = (
    geo0: THREE.BufferGeometry,
    geo1: THREE.BufferGeometry | null,
    geo2: THREE.BufferGeometry | null,
    items: PlacedRock[],
    chunkSize = 185,
  ) => {
    if (items.length === 0) return;

    // Partition into spatial chunks so off-camera zones are frustum-culled as units (Technique #5)
    const chunks = new Map<string, PlacedRock[]>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const key = `${Math.floor(it.x / chunkSize)},${Math.floor(it.z / chunkSize)}`;
      let arr = chunks.get(key);
      if (!arr) {
        arr = [];
        chunks.set(key, arr);
      }
      arr.push(it);
    }

    for (const chunkItems of chunks.values()) {
      const inst0 = new THREE.InstancedMesh(geo0, rockMat, chunkItems.length);
      inst0.castShadow = !isSoftwareGl && chunkItems.some((it) => it.castShadow);
      inst0.receiveShadow = true;
      inst0.frustumCulled = true;

      const inst1 = geo1 && lodManager ? new THREE.InstancedMesh(geo1, rockMat, chunkItems.length) : null;
      const inst2 = geo2 && lodManager ? new THREE.InstancedMesh(geo2, rockMat, chunkItems.length) : null;
      if (inst1) {
        inst1.castShadow = false;
        inst1.receiveShadow = true;
        inst1.frustumCulled = true;
      }
      if (inst2) {
        inst2.castShadow = false;
        inst2.receiveShadow = false;
        inst2.frustumCulled = true;
      }

      let cx = 0;
      let cy = 0;
      let cz = 0;

      for (let idx = 0; idx < chunkItems.length; idx++) {
        const it = chunkItems[idx];
        cx += it.x;
        cy += it.y;
        cz += it.z;
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(it.rx, isLegoTheme ? 0 : it.ry, it.rz);
        dummy.scale.set(it.sx, it.sy, it.sz);
        dummy.updateMatrix();
        inst0.setMatrixAt(idx, dummy.matrix);
        if (isLegoTheme) {
          inst0.setColorAt(idx, legoPalette[(it.id ?? idx) % legoPalette.length]);
        } else if (isF1Theme) {
          inst0.setColorAt(idx, f1Palette[(it.id ?? idx) % f1Palette.length]);
        }
        if (inst1) inst1.setMatrixAt(idx, dummy.matrix);
        if (inst2) inst2.setMatrixAt(idx, dummy.matrix);

        if (it.id !== null) {
          const originalMatrix = dummy.matrix.clone();
          const instanceIndex = idx;
          let curVisible = true;
          obstacleHandles.set(it.id, {
            x: it.x,
            z: it.z,
            setVisible: (visible: boolean) => {
              if (curVisible === visible) return;
              curVisible = visible;
              const nextMat = visible ? originalMatrix : hiddenMat;
              inst0.setMatrixAt(instanceIndex, nextMat);
              inst0.instanceMatrix.needsUpdate = true;
              if (inst1) {
                inst1.setMatrixAt(instanceIndex, nextMat);
                inst1.instanceMatrix.needsUpdate = true;
              }
              if (inst2) {
                inst2.setMatrixAt(instanceIndex, nextMat);
                inst2.instanceMatrix.needsUpdate = true;
              }
            },
          });
        }
      }

      inst0.instanceMatrix.needsUpdate = true;
      if (inst0.instanceColor) inst0.instanceColor.needsUpdate = true;
      inst0.computeBoundingBox();
      inst0.computeBoundingSphere();
      worldGroup.add(inst0);

      if (inst1 && inst2 && lodManager) {
        inst1.instanceMatrix.needsUpdate = true;
        inst1.computeBoundingBox();
        inst1.computeBoundingSphere();
        inst2.instanceMatrix.needsUpdate = true;
        inst2.computeBoundingBox();
        inst2.computeBoundingSphere();
        worldGroup.add(inst1, inst2);
        const inv = 1 / chunkItems.length;
        lodManager.register({
          center: new THREE.Vector3(cx * inv, cy * inv, cz * inv),
          lod0: [inst0],
          lod1: [inst1],
          lod2: [inst2],
          dist0to1: 115,
          dist1to2: 245,
          hysteresis: 16,
        });
      }
    }
  };

  for (let v = 0; v < mesaVariants.length; v++) emitLodBucket(mesaVariants[v], mesaLod1, mesaLod2, mesaBuckets[v]);
  for (let v = 0; v < boulderVariants.length; v++) emitLodBucket(boulderVariants[v], boulderLod1, boulderLod2, boulderBuckets[v]);

  // Scattered loose eroded scree stones hugging canyon shoulders & cliff bases (skipped on F1 and LEGO/toy themes)
  if (!isF1Theme && !isLegoTheme) {
    const screeGeo = optimizeGeometry(createSandstoneBoulderGeo(12.4, 0), optOpts);
    const screeEntries: Array<{ matrix: THREE.Matrix4 }> = [];
    for (let i = 0; i < track.samples.length; i += 3) {
      const sm = track.samples[i];
      for (const side of [-1, 1]) {
        const lat = track.roadHalfWidth + 6.8 + ((i * 19 + (side > 0 ? 7 : 3)) % 14) * 0.75;
        const sx = sm.x + sm.nx * side * lat;
        const sz = sm.z + sm.nz * side * lat;
        if (nearestTrackDist(track, sx, sz) < track.roadHalfWidth + 5.0) continue;
        const sc = 0.35 + ((i * 11) % 7) * 0.11;
        dummy.position.set(sx, -0.08, sz);
        dummy.rotation.set((i % 5) * 0.22, i * 1.7 + side, (i % 3) * 0.18);
        dummy.scale.set(sc * 1.25, sc * 0.58, sc * 0.95);
        dummy.updateMatrix();
        screeEntries.push({ matrix: dummy.matrix.clone() });
      }
    }
    const screeChunks = buildChunkedInstancedMeshes(screeGeo, rockMat, screeEntries, 165, {
      castShadow: false,
      receiveShadow: true,
      minChunkEntries: 20,
    });
    for (const m of screeChunks) worldGroup.add(m);
  }

  return obstacleHandles;
}
