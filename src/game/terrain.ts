import * as THREE from 'three';
import { MapConfig } from './maps';
import { GameTextures } from './textures';
import { RockObstacle, TrackData } from './track';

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
 * Injects world-space triplanar strata, basalt/varnish weathering,
 * slope-based rock/sand blending, and crevice shading customized per biome map.
 */
export function applyCanyonStrataShader(
  material: THREE.MeshStandardMaterial,
  sunDir: THREE.Vector3,
  terrainColors: MapConfig['terrainColors'],
  options?: { isRockOnly?: boolean; cacheTag?: string },
): void {
  const isRockOnly = options?.isRockOnly ? 1.0 : 0.0;
  const cacheTag = options?.cacheTag ?? 'default';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDirW = { value: sunDir.clone().normalize() };
    shader.uniforms.uIsRockOnly = { value: isRockOnly };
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

         // Gentle warp only: real strata stay horizontal, they do not swirl.
         float _warp = canyonNoise(_wp * 0.015) * 1.35 + canyonNoise(_wp * 0.06) * 0.38;
         float _yStrata = _h + _warp;

         float _bandA = 0.5 + 0.5 * sin(_yStrata * 0.92);
         float _bandB = 0.5 + 0.5 * sin(_yStrata * 2.55 + 1.4);
         float _bandC = 0.5 + 0.5 * sin(_yStrata * 6.1 + 2.9);
         float _lamina = 0.5 + 0.5 * sin(_yStrata * 17.0 + canyonNoise(_wp * 0.35) * 2.0);

         float _fine = canyonNoise(vec2(_wp.x * 0.5 + _wp.y * 0.5, _yStrata * 1.7));
         float _grain = canyonNoise(_wp * 1.9);

         vec3 _strataCol = mix(uRockDark, uRockLight, _bandA * 0.5 + _bandB * 0.3 + _bandC * 0.2);
         _strataCol = mix(_strataCol, uCapCol, smoothstep(0.72, 0.96, _bandB) * 0.4);
         _strataCol *= 0.80 + _fine * 0.30 + _grain * 0.12;
         _strataCol *= 0.94 + _lamina * 0.12;

         // Vertical erosion gullies: dark runoff streaks down steep faces
         float _gullyN = abs(canyonNoise(vec2(_wp.x * 0.09 - _wp.y * 0.09, _h * 0.022)) * 2.0 - 1.0);
         float _gullyShade = mix(0.66, 1.06, smoothstep(0.06, 0.5, _gullyN));
         _strataCol *= mix(1.0, _gullyShade, smoothstep(0.2, 0.62, _slope));

         // Desert varnish: dark mineral staining on the steepest walls
         float _streakN = canyonNoise(vec2(_wp.x * 0.22 + _wp.y * 0.22, _h * 0.018));
         float _varnish = smoothstep(0.6, 0.88, _streakN) * smoothstep(0.3, 0.7, _slope);
         _strataCol = mix(_strataCol, uRockDark * 0.42, _varnish * 0.5);

         // Wind-rippled sand
         float _ripple = sin(_wp.x * 0.62 + _wp.y * 0.27 + canyonNoise(_wp * 0.09) * 4.0);
         vec3 _sandCol = uSandCol * (0.9 + _grain * 0.16 + _ripple * 0.035);

         float _rockMask = max(uIsRockOnly, smoothstep(0.16, 0.4, _slope) * 0.95 + smoothstep(6.0, 16.0, _h) * 0.5);
         _rockMask = clamp(_rockMask, 0.0, 1.0);
         float _screeMask = smoothstep(0.05, 0.18, _slope) * (1.0 - smoothstep(0.28, 0.46, _slope));

         vec3 _canyonCol = mix(_sandCol, uScreeCol, _screeMask * 0.65);
         _canyonCol = mix(_canyonCol, _strataCol, _rockMask);

         // Cavity occlusion: concave crevices and the base of cliffs go darker
         float _cavity = smoothstep(0.45, 0.95, _slope) * 0.35 + smoothstep(0.0, 2.5, _h) * 0.0;
         _canyonCol *= 1.0 - _cavity * 0.45;

         // Sunlit dust on flat mesa tops
         float _topDust = smoothstep(0.16, 0.02, _slope) * smoothstep(8.0, 22.0, _h);
         _canyonCol = mix(_canyonCol, uCapCol, _topDust * 0.42);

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
  material.customProgramCacheKey = () => `canyon_strata_${cacheTag}_${isRockOnly}`;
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

  const trackPts: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < track.samples.length; i++) {
    trackPts.push({ x: track.samples[i].x, z: track.samples[i].z });
  }
  if (track.shortcut) {
    for (let i = 0; i < track.shortcut.samples.length; i++) {
      trackPts.push({ x: track.shortcut.samples[i].x, z: track.shortcut.samples[i].z });
    }
  }

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + centerX;
    const wz = pos.getZ(i) + centerZ;
    pos.setX(i, wx);
    pos.setZ(i, wz);

    let minDistSq = Infinity;
    for (let k = 0; k < trackPts.length; k++) {
      const dx = wx - trackPts[k].x;
      const dz = wz - trackPts[k].z;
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
    const amphitheater = smoothstep(155, 375, radialDist);

    const sx = wx * 0.0082 + (cfg.seed % 17) * 0.4;
    const sz = wz * 0.0082 - (cfg.seed % 13) * 0.3;
    const nBase = fbm(sx, sz, 4);
    const nRidge = ridgedFbm(sx * 0.9 - 3.1, sz * 0.9 + 2.4, 4);
    const nDetail = fbm(wx * 0.032, wz * 0.032, 3);

    const prof = cfg.terrainProfile;
    // Wind-carved sweeping Sahara dunes or rolling desert hills
    const windDune =
      cfg.id === 'golden-dunes'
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
    const infieldButtes = terrace(Math.max(0, nRidge - 0.4) * (prof.canyonScale * 1.2), prof.terraceStep, 0.65) * infieldMask;

    // Eroded gully carving noise along canyon walls matching natural water runoff lines
    const gullyCarve = Math.abs(fbm(wx * 0.024 + 1.9, wz * 0.024 - 2.3, 3) * 2 - 1);
    const erosionFactor = 0.78 + 0.22 * smoothstep(0.05, 0.48, gullyCarve);
    let h = Math.max(
      0,
      windDune * roadClear + (canyonH + mountainH + infieldButtes) * erosionFactor + (nDetail - 0.5) * 1.9 * roadClear,
    );

    // Coastal bay drop-off on Obsidian Coast so the deep volcanic cove shows crashing ocean water!
    if (cfg.hasOceanShelf) {
      const bayMask = smoothstep(centerX + 160, centerX + 245, wx) * smoothstep(track.roadHalfWidth + 14, track.roadHalfWidth + 32, dRoad);
      h = h * (1 - bayMask * 0.96) - bayMask * 3.2;
    }

    if (dRoad < flatApprWidth) {
      h = -0.07;
    } else {
      h = -0.07 * (1 - roadClear) + h * roadClear;
    }
    h *= 1 - riverFlatten * 0.96;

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

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: textures.sand.map,
    normalMap: textures.sand.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.sand.roughnessMap,
    roughness: 0.94,
    metalness: 0.03,
  });
  applyCanyonStrataShader(mat, sunDir, cfg.terrainColors, {
    isRockOnly: false,
    cacheTag: cfg.id,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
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

function createSandstoneMesaGeo(seed: number, angularColumns = false): THREE.BufferGeometry {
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
  const radialSegs = angularColumns ? 10 : 22;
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
): Map<number, ObstacleVisualHandle> {
  const cfg = track.mapConfig;
  const obstacleHandles = new Map<number, ObstacleVisualHandle>();
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: textures.rock.roughnessMap,
    roughness: 0.95,
    metalness: cfg.id === 'obsidian-coast' ? 0.14 : 0.04,
  });
  applyCanyonStrataShader(rockMat, sunDir, cfg.terrainColors, {
    isRockOnly: true,
    cacheTag: cfg.id,
  });

  const isBasalt = cfg.id === 'obsidian-coast';
  const boulderVariants = [
    createSandstoneBoulderGeo(1.1, isSoftwareGl ? 1 : 2),
    createSandstoneBoulderGeo(3.7, isSoftwareGl ? 1 : 2),
    createSandstoneBoulderGeo(7.3, isSoftwareGl ? 1 : 2),
  ];
  const mesaVariants = [
    createSandstoneMesaGeo(0.9, isBasalt),
    createSandstoneMesaGeo(4.2, isBasalt),
    createSandstoneMesaGeo(8.5, isBasalt),
  ];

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
    const [x, z, r, h, rot] = sentinelSpecs[i];
    if (nearestTrackDist(track, x, z) - r * 1.48 < track.roadHalfWidth + 5.5) {
      continue;
    }
    mesaBuckets[i % mesaVariants.length].push({
      id: null,
      x,
      y: -1.5,
      z,
      rx: 0,
      ry: rot,
      rz: 0,
      sx: r,
      sy: h * (cfg.id === 'golden-dunes' ? 0.68 : 1.0),
      sz: r * 0.88,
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

  const emitBucket = (geo: THREE.BufferGeometry, items: PlacedRock[]) => {
    if (items.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, rockMat, items.length);
    inst.castShadow = !isSoftwareGl && items.some((it) => it.castShadow);
    inst.receiveShadow = true;

    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx, it.ry, it.rz);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);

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
            inst.setMatrixAt(instanceIndex, visible ? originalMatrix : hiddenMat);
            inst.instanceMatrix.needsUpdate = true;
          },
        });
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    worldGroup.add(inst);
  };

  for (let v = 0; v < mesaVariants.length; v++) emitBucket(mesaVariants[v], mesaBuckets[v]);
  for (let v = 0; v < boulderVariants.length; v++) emitBucket(boulderVariants[v], boulderBuckets[v]);

  // Scattered loose eroded scree stones hugging canyon shoulders & cliff bases (Technique #2)
  const screeGeo = createSandstoneBoulderGeo(12.4, 0);
  const screeItems: PlacedRock[] = [];
  for (let i = 0; i < track.samples.length; i += 3) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      const lat = track.roadHalfWidth + 6.8 + ((i * 19 + (side > 0 ? 7 : 3)) % 14) * 0.75;
      const sx = sm.x + sm.nx * side * lat;
      const sz = sm.z + sm.nz * side * lat;
      if (nearestTrackDist(track, sx, sz) < track.roadHalfWidth + 5.0) continue;
      const sc = 0.35 + ((i * 11) % 7) * 0.11;
      screeItems.push({
        id: null,
        x: sx,
        y: -0.08,
        z: sz,
        rx: (i % 5) * 0.22,
        ry: i * 1.7 + side,
        rz: (i % 3) * 0.18,
        sx: sc * 1.25,
        sy: sc * 0.58,
        sz: sc * 0.95,
        castShadow: false,
      });
    }
  }
  emitBucket(screeGeo, screeItems);

  return obstacleHandles;
}
