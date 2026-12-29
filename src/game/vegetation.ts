import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyFresnelAndSSS } from './shaders';
import { nearestTrackDist, sampleTerrainHeight } from './terrain';
import { GameTextures } from './textures';
import { TrackData } from './track';
import { mulberry32 } from './engine/rng';
import { optimizeGeometry } from './engine/geometryOpt';
import { buildChunkedInstancedMeshes, ChunkLodManager } from './engine/chunkCuller';

/**
 * Multi-species vegetation, ground flora, agricultural crops, distant hillside forests,
 * and GPU wind animation.
 *
 * Every species is authored as merged BufferGeometry and drawn via InstancedMesh with
 * per-instance tint variation (`setColorAt`) and vertex-shader wind sway (`vegetationWindUniform`),
 * keeping high density at minimal draw calls.
 */

export const vegetationWindUniform = { value: 0 };

export function applyVegetationWind(
  material: THREE.MeshStandardMaterial,
  swayAmp: number,
  heightRef: number,
  tag: string,
): void {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.() ?? '';
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile(shader, renderer);
    }
    shader.uniforms.uWindTime = vegetationWindUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vec2 _wOrig = instanceMatrix[3].xz;
           float _wPhase = _wOrig.x * 0.11 + _wOrig.y * 0.15;
         #else
           float _wPhase = 0.0;
         #endif
         float _wH = pow(clamp(transformed.y / ${heightRef.toFixed(2)}, 0.0, 1.5), 1.35);
         float _wWave = sin(uWindTime * 1.85 + _wPhase) * 0.65 + cos(uWindTime * 3.1 + _wPhase * 1.7) * 0.35;
         transformed.x += _wWave * ${swayAmp.toFixed(3)} * _wH;
         transformed.z += sin(uWindTime * 1.45 + _wPhase * 0.85) * ${(swayAmp * 0.7).toFixed(3)} * _wH;`,
      );
  };
  material.customProgramCacheKey = () => `${prevKey}_wind_${tag}_${swayAmp.toFixed(2)}`;
}

// --------------------------------------------------------------------------
// Procedural alpha-cut leaf & grass textures
// --------------------------------------------------------------------------

function createPalmFrondTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, '#3c5a22');
  grad.addColorStop(0.35, '#4f7a2c');
  grad.addColorStop(0.75, '#6f9a3c');
  grad.addColorStop(1, '#93b455');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(128, 252);
  ctx.bezierCurveTo(58, 232, 18, 168, 30, 96);
  ctx.bezierCurveTo(40, 44, 84, 14, 128, 6);
  ctx.bezierCurveTo(172, 14, 216, 44, 226, 96);
  ctx.bezierCurveTo(238, 168, 198, 232, 128, 252);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(24,44,16,0.55)';
  ctx.lineCap = 'round';
  const rows = 34;
  for (let i = 0; i < rows; i++) {
    const t = i / rows;
    const y = 246 - t * 232;
    const halfW =
      96 *
      Math.sin(Math.min(1, Math.pow(t, 0.72)) * Math.PI * 0.94 + 0.06) *
      (1 - t * 0.28);
    ctx.lineWidth = 2.4 + t * 1.6;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(
        128 + dir * halfW * 0.55,
        y - 5,
        128 + dir * halfW,
        y - 13 - t * 9,
      );
      ctx.stroke();
    }
  }

  const rachisGrad = ctx.createLinearGradient(0, 256, 0, 0);
  rachisGrad.addColorStop(0, '#6f8f3c');
  rachisGrad.addColorStop(1, '#b9cf7d');
  ctx.strokeStyle = rachisGrad;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(128, 252);
  ctx.lineTo(128, 8);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createGrassTuftTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  const rand = mulberry32(4177);

  for (let i = 0; i < 48; i++) {
    const x = 10 + rand() * 108;
    const h = 44 + rand() * 76;
    const bend = (rand() - 0.5) * 46;
    const w = 1.4 + rand() * 2.2;
    const shade = rand();
    const r = Math.round(120 + shade * 60);
    const g = Math.round(108 + shade * 52);
    const b = Math.round(52 + shade * 30);
    ctx.strokeStyle = `rgba(${r},${g},${b},0.95)`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.quadraticCurveTo(x + bend * 0.35, 128 - h * 0.62, x + bend, 128 - h);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// --------------------------------------------------------------------------
// Geometry builders per tree species
// --------------------------------------------------------------------------

function createFrondGeometry(segments = 12): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = t * 4.9;
    const archY = Math.sin(t * Math.PI * 0.9) * 0.95 - Math.pow(t, 2.6) * 1.12;
    const halfW = Math.sin(Math.pow(t, 0.55) * Math.PI) * 0.58 * (1 - t * 0.1);
    const droop = -0.18 * halfW - 0.12 * t * t;

    positions.push(-halfW, archY + droop, z);
    positions.push(0, archY + 0.09 * (1 - t * 0.5), z);
    positions.push(halfW, archY + droop, z);
    uvs.push(0, t, 0.5, t, 1, t);

    if (i < segments) {
      const r0 = i * 3;
      const r1 = (i + 1) * 3;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createRibbedCactusBody(radius: number, height: number, ribs = 16): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius * 0.9, radius * 1.06, height, ribs * 2, 10);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, z);
    if (r < 0.01) continue;
    const ang = Math.atan2(z, x);
    const pleat = 1 + 0.085 * Math.cos(ang * ribs);
    const topNorm = (y + height * 0.5) / height;
    const crownTaper = topNorm > 0.82 ? Math.cos(((topNorm - 0.82) / 0.18) * Math.PI * 0.46) : 1;
    pos.setX(i, x * pleat * crownTaper);
    pos.setZ(i, z * pleat * crownTaper);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildPalmParts(variant: number) {
  const lean = 0.55 + (variant % 3) * 0.4;
  const h = 6.6 + (variant % 3) * 0.85;

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.2, 0),
    new THREE.Vector3(lean * 0.32, h * 0.33, 0.14),
    new THREE.Vector3(lean * 0.76, h * 0.67, -0.1),
    new THREE.Vector3(lean, h, 0.06),
  ]);

  const trunkGeo = new THREE.TubeGeometry(curve, 18, 0.3, 12, false);
  const tPos = trunkGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    const t = Math.max(0, Math.min(1, y / h));
    const center = curve.getPoint(t);
    const ringBump = 1 + 0.085 * Math.sin(t * 62);
    const taper = (1.38 - 0.56 * t) * ringBump;
    tPos.setX(i, center.x + (tPos.getX(i) - center.x) * taper);
    tPos.setZ(i, center.z + (tPos.getZ(i) - center.z) * taper);
  }
  trunkGeo.computeVertexNormals();

  const crownPos = curve.getPoint(1);
  const nutGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const nut = new THREE.SphereGeometry(0.26, 8, 6);
    nut.scale(0.82, 1.15, 0.82);
    nut.translate(crownPos.x + Math.cos(a) * 0.46, crownPos.y - 0.42, crownPos.z + Math.sin(a) * 0.46);
    nutGeos.push(nut);
  }
  const trunkMerged = mergeGeometries([trunkGeo, ...nutGeos], false)!;
  trunkGeo.dispose();
  nutGeos.forEach((g) => g.dispose());

  const frondBase = createFrondGeometry(12);
  const frondGeos: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();

  const layers = [
    { count: 10, tilt: 0.34, scale: 1.0, phase: 0.0 },
    { count: 8, tilt: -0.22, scale: 0.86, phase: 0.35 },
    { count: 6, tilt: 0.86, scale: 0.62, phase: 0.8 },
  ];
  for (const layer of layers) {
    for (let i = 0; i < layer.count; i++) {
      const g = frondBase.clone();
      e.set(layer.tilt + (i % 2) * 0.12, (i / layer.count) * Math.PI * 2 + layer.phase, 0, 'YXZ');
      q.setFromEuler(e);
      const sc = layer.scale * (0.94 + (i % 3) * 0.05);
      s.set(sc, sc, sc);
      p.copy(crownPos);
      m.compose(p, q, s);
      g.applyMatrix4(m);
      frondGeos.push(g);
    }
  }
  frondBase.dispose();
  const fronds = mergeGeometries(frondGeos, false)!;
  frondGeos.forEach((g) => g.dispose());
  return { trunk: trunkMerged, fronds };
}

function buildSaguaroParts(variant: number) {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = createRibbedCactusBody(0.33, 4.4, 16);
  trunk.translate(0, 2.2, 0);
  parts.push(trunk);

  const arms: Array<{ side: number; y: number; reach: number; top: number; r: number }> = [
    { side: -1, y: 2.05, reach: 1.15, top: 3.5, r: 0.19 },
  ];
  if (variant > 0) arms.push({ side: 1, y: 1.62, reach: 1.05, top: 3.05, r: 0.18 });
  if (variant > 1) arms.push({ side: -1, y: 2.7, reach: 0.8, top: 3.85, r: 0.15 });

  for (const arm of arms) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(arm.side * 0.2, arm.y, 0),
      new THREE.Vector3(arm.side * arm.reach * 0.86, arm.y + 0.02, 0.06),
      new THREE.Vector3(arm.side * arm.reach, arm.y + 0.55, 0.08),
      new THREE.Vector3(arm.side * arm.reach * 0.97, arm.top, 0.05),
    ]);
    const tube = new THREE.TubeGeometry(curve, 12, arm.r, 10, false);
    parts.push(tube);
    const cap = new THREE.SphereGeometry(arm.r, 10, 8);
    const end = curve.getPoint(1);
    cap.translate(end.x, end.y, end.z);
    parts.push(cap);
  }

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((g) => g.dispose());
  return { body: merged };
}

function buildPineParts(variant: number, hasSnowCaps: boolean) {
  const hScale = 1.0 + (variant % 3) * 0.24;
  const trunk = new THREE.CylinderGeometry(0.22, 0.44, 5.2 * hScale, 8);
  trunk.translate(0, 2.6 * hScale, 0);

  const tiers = [
    { y: 3.2, r: 2.5, h: 3.1 },
    { y: 5.0, r: 2.0, h: 2.8 },
    { y: 6.6, r: 1.5, h: 2.4 },
    { y: 7.9, r: 0.95, h: 1.8 },
  ];

  const cones: THREE.BufferGeometry[] = [];
  const snowCaps: THREE.BufferGeometry[] = [];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const cone = new THREE.ConeGeometry(t.r, t.h, 9, 1);
    cone.translate(0, t.y * hScale, 0);
    cones.push(cone);
    if (hasSnowCaps) {
      const cap = new THREE.ConeGeometry(t.r * 0.72, t.h * 0.36, 9, 1);
      cap.translate(0, (t.y + t.h * 0.34) * hScale, 0);
      snowCaps.push(cap);
    }
  }

  return {
    trunk,
    foliage: mergeGeometries(cones, false)!,
    snow: snowCaps.length > 0 ? mergeGeometries(snowCaps, false)! : null,
  };
}

function buildBroadleafOakParts(variant: number) {
  const lean = (variant % 3 - 1) * 0.25;
  const trunkParts: THREE.BufferGeometry[] = [];
  const main = new THREE.CylinderGeometry(0.28, 0.56, 4.4, 8);
  main.translate(0, 2.2, 0);
  trunkParts.push(main);

  // Forked boughs
  for (let b = 0; b < 3; b++) {
    const ang = (b / 3) * Math.PI * 2 + variant * 0.7;
    const limb = new THREE.CylinderGeometry(0.11, 0.24, 2.8, 6);
    limb.translate(0, 1.4, 0);
    limb.rotateZ(0.45);
    limb.rotateY(ang);
    limb.translate(lean * 0.3, 3.6, 0);
    trunkParts.push(limb);
  }
  const trunk = mergeGeometries(trunkParts, false)!;
  trunkParts.forEach((g) => g.dispose());

  // Full layered leaf crown using bumpy canopy spheres + crossed leaf cards
  const crownParts: THREE.BufferGeometry[] = [];
  const blobs = [
    [0, 5.8, 0, 2.35, 1.75],
    [-1.4, 5.1, 0.8, 1.65, 1.4],
    [1.45, 5.2, -0.7, 1.7, 1.45],
    [0.2, 6.7, -0.3, 1.55, 1.35],
    [-0.6, 5.4, -1.2, 1.45, 1.25],
  ];
  for (const [bx, by, bz, r, sy] of blobs) {
    const sp = new THREE.DodecahedronGeometry(r, 1);
    sp.scale(1.0, sy / r, 1.0);
    sp.translate(bx + lean, by, bz);
    crownParts.push(sp);
  }
  const crown = mergeGeometries(crownParts, false)!;
  crownParts.forEach((g) => g.dispose());
  return { trunk, crown };
}

function buildRedwoodParts(variant: number) {
  const hScale = 1.25 + (variant % 3) * 0.28;
  const trunk = new THREE.CylinderGeometry(0.42, 1.15, 15.5 * hScale, 10);
  trunk.translate(0, 7.75 * hScale, 0);

  const boughs: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 9.2, r: 3.4, h: 4.2 },
    { y: 11.8, r: 3.0, h: 3.8 },
    { y: 14.2, r: 2.5, h: 3.4 },
    { y: 16.4, r: 1.9, h: 3.0 },
    { y: 18.2, r: 1.2, h: 2.6 },
  ];
  for (const t of tiers) {
    const cone = new THREE.ConeGeometry(t.r, t.h, 9, 1);
    cone.translate(0, t.y * hScale, 0);
    boughs.push(cone);
  }
  const foliage = mergeGeometries(boughs, false)!;
  boughs.forEach((g) => g.dispose());
  return { trunk, foliage };
}

function buildWillowParts(variant: number) {
  const trunk = new THREE.CylinderGeometry(0.32, 0.62, 4.0, 8);
  trunk.translate(0, 2.0, 0);

  const leafParts: THREE.BufferGeometry[] = [];
  const rawTop = new THREE.DodecahedronGeometry(2.4, 1);
  rawTop.scale(1.15, 0.78, 1.15);
  rawTop.translate(0, 4.9, 0);
  const top = rawTop.index ? rawTop.toNonIndexed() : rawTop;
  if (top !== rawTop) rawTop.dispose();
  if (!top.getAttribute('normal')) top.computeVertexNormals();
  leafParts.push(top);

  // Drooping vertical willow foliage curtains
  const curtainCount = 12;
  for (let i = 0; i < curtainCount; i++) {
    const ang = (i / curtainCount) * Math.PI * 2 + variant * 0.4;
    const rad = 1.65 + (i % 2) * 0.65;
    const drapeH = 2.6 + (i % 3) * 0.55;
    const rawPlane = new THREE.PlaneGeometry(1.15, drapeH);
    rawPlane.rotateY(ang + Math.PI * 0.5);
    rawPlane.translate(Math.cos(ang) * rad, 4.5 - drapeH * 0.45, Math.sin(ang) * rad);
    const plane = rawPlane.index ? rawPlane.toNonIndexed() : rawPlane;
    if (plane !== rawPlane) rawPlane.dispose();
    if (!plane.getAttribute('normal')) plane.computeVertexNormals();
    leafParts.push(plane);
  }

  const crown = mergeGeometries(leafParts, false)!;
  leafParts.forEach((g) => g.dispose());
  return { trunk, crown };
}

function buildCypressParts(variant: number) {
  const hScale = 1.0 + (variant % 3) * 0.22;
  const trunk = new THREE.CylinderGeometry(0.14, 0.26, 2.2, 6);
  trunk.translate(0, 1.1, 0);
  const cone = new THREE.ConeGeometry(1.05, 8.2 * hScale, 9, 2);
  cone.translate(0, 5.2 * hScale, 0);
  return { trunk, foliage: cone };
}

function buildDeadwoodGeo(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new THREE.CylinderGeometry(0.12, 0.36, 4.8 + (variant % 2) * 1.1, 7);
  main.translate(0, 2.4, 0);
  main.rotateZ((variant % 3 - 1) * 0.14);
  parts.push(main);

  for (let b = 0; b < 3; b++) {
    const br = new THREE.CylinderGeometry(0.04, 0.14, 2.1, 5);
    br.translate(0, 1.0, 0);
    br.rotateZ(0.65 * (b % 2 === 0 ? 1 : -1));
    br.rotateY(b * 2.1 + variant);
    br.translate(0, 2.3 + b * 0.7, 0);
    parts.push(br);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((g) => g.dispose());
  return merged;
}

// --------------------------------------------------------------------------
// Public entry point
// --------------------------------------------------------------------------

export function buildFoliageAndScrub(
  track: TrackData,
  textures: GameTextures,
  worldGroup: THREE.Group,
  sunDir: THREE.Vector3,
  isSoftwareGl: boolean,
  lodManager?: ChunkLodManager,
): void {
  const cfg = track.mapConfig;
  const castShadow = !isSoftwareGl;
  const rand = mulberry32(cfg.seed ^ 0x9e3779b9);

  // ---- Shared biome materials with GPU wind animation -------------------
  const frondTex = createPalmFrondTexture();

  const barkMat = new THREE.MeshStandardMaterial({
    color: cfg.id === 'redwood-canopy' ? 0x7e462b : 0x8a6544,
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.92,
    metalness: 0.0,
  });

  const frondMat = new THREE.MeshStandardMaterial({
    color: cfg.propDensity.foliageTint,
    map: frondTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.68,
    metalness: 0.0,
  });
  applyFresnelAndSSS(frondMat, {
    rimColor: 0xb6f07a,
    rimPower: 2.6,
    rimStrength: 0.3,
    sssColor: 0x7fd444,
    sssStrength: 0.42,
    sunDir,
  });
  applyVegetationWind(frondMat, 0.24, 7.0, 'palm');

  const cactusMat = new THREE.MeshStandardMaterial({
    color: 0x4a7350,
    roughness: 0.62,
    metalness: 0.02,
  });
  applyFresnelAndSSS(cactusMat, {
    rimColor: 0x9be88a,
    rimPower: 2.8,
    rimStrength: 0.26,
    sssColor: 0x63c04a,
    sssStrength: 0.3,
    sunDir,
  });

  const pineMat = new THREE.MeshStandardMaterial({
    color: cfg.id === 'redwood-canopy' ? 0x245839 : 0x2c6344,
    roughness: 0.8,
    metalness: 0.02,
  });
  applyVegetationWind(pineMat, 0.16, 8.5, 'pine');

  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xd8e2ec,
    roughness: 0.72,
    metalness: 0.02,
  });
  applyVegetationWind(snowMat, 0.16, 8.5, 'pine_snow');

  const oakLeafMat = new THREE.MeshStandardMaterial({
    color:
      cfg.id === 'golden-farmland'
        ? 0x7fa33c
        : cfg.id === 'verdant-wasteland'
        ? 0x527a3f
        : cfg.id === 'willow-countryside'
        ? 0x559d48
        : 0x488c42,
    roughness: 0.76,
    metalness: 0.02,
  });
  applyVegetationWind(oakLeafMat, 0.18, 6.5, 'oak');

  const willowLeafMat = new THREE.MeshStandardMaterial({
    color: cfg.id === 'verdant-wasteland' ? 0x4f7841 : 0x5c9c46,
    map: textures.broadleaf,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.74,
  });
  applyVegetationWind(willowLeafMat, 0.26, 5.2, 'willow');

  const deadwoodMat = new THREE.MeshStandardMaterial({
    color: 0x6f6860,
    roughness: 0.95,
    metalness: 0.0,
  });

  const grassMat = new THREE.MeshStandardMaterial({
    color:
      cfg.id === 'alpine-circuit' || cfg.id === 'frostveil-tundra'
        ? 0x93a3ad
        : cfg.id === 'emerald-valley' || cfg.id === 'willow-countryside'
        ? 0x4b8744
        : cfg.id === 'redwood-canopy'
        ? 0x2f5e36
        : cfg.id === 'verdant-wasteland'
        ? 0x4e6c42
        : cfg.id === 'golden-farmland'
        ? 0xb49f4c
        : cfg.id === 'jade-harbor' || cfg.id === 'pacific-highway'
        ? 0x5c8f68
        : cfg.id === 'amber-mesa' || cfg.id === 'vermilion-gorge'
        ? 0xa87642
        : cfg.id === 'iron-foundry'
        ? 0x565c58
        : cfg.id === 'golden-dunes' || cfg.id === 'kalahari-desert'
        ? 0xb9a463
        : 0x9a8f52,
    map: createGrassTuftTexture(),
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
  });
  applyVegetationWind(grassMat, 0.14, 1.0, 'grass');

  const isSnowyPine =
    cfg.id === 'alpine-circuit' || cfg.id === 'frostveil-tundra' || cfg.id === 'cloudpeak-pass';
  const isForestHeavy =
    cfg.id === 'emerald-valley' ||
    cfg.id === 'redwood-canopy' ||
    cfg.id === 'willow-countryside' ||
    cfg.id === 'golden-farmland' ||
    cfg.id === 'verdant-wasteland' ||
    cfg.id === 'pacific-highway' ||
    isSnowyPine;

  // ---- Helper for instancing with color jitter --------------------------
  const dummy = new THREE.Object3D();
  type BucketEntry = { matrix: THREE.Matrix4; tint: THREE.Color };
  const buckets = new Map<string, BucketEntry[]>();
  const pushBucket = (key: string, matrix: THREE.Matrix4, tint: THREE.Color) => {
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
    }
    arr.push({ matrix, tint });
  };

  const selectBiomeSpecies = (idx: number, propKind: string): string => {
    if (cfg.id === 'redwood-canopy') return idx % 4 === 0 ? 'pine' : 'redwood';
    if (cfg.id === 'willow-countryside') return idx % 3 === 0 ? 'willow' : idx % 3 === 1 ? 'oak' : 'cypress';
    if (cfg.id === 'emerald-valley') return idx % 3 === 0 ? 'pine' : idx % 3 === 1 ? 'oak' : 'willow';
    if (cfg.id === 'golden-farmland') return idx % 3 === 0 ? 'cypress' : 'oak';
    if (cfg.id === 'verdant-wasteland') return idx % 4 === 0 ? 'deadwood' : idx % 2 === 0 ? 'oak' : 'pine';
    if (cfg.id === 'pacific-highway') return idx % 3 === 0 ? 'palm' : idx % 3 === 1 ? 'cypress' : 'oak';
    if (cfg.id === 'iron-foundry') return idx % 3 === 0 ? 'cypress' : idx % 3 === 1 ? 'deadwood' : 'pine';
    if (cfg.id === 'neon-district') return idx % 3 === 0 ? 'palm' : idx % 3 === 1 ? 'cypress' : 'oak';
    if (cfg.id === 'jade-harbor') return idx % 3 === 0 ? 'palm' : idx % 3 === 1 ? 'cypress' : 'pine';
    if (cfg.id === 'obsidian-coast') return idx % 3 === 0 ? 'pine' : idx % 3 === 1 ? 'cypress' : 'deadwood';
    if (cfg.id === 'vermilion-gorge') {
      return idx % 2 === 0 ? 'deadwood' : propKind === 'palm' ? 'palm' : 'cactus';
    }
    if (cfg.landmarkStyle === 'lego' || cfg.landmarkStyle === 'toy') {
      return idx % 3 === 0 ? 'pine' : 'oak';
    }
    if (cfg.landmarkStyle === 'cartoon') {
      return cfg.id === 'toon-sunshine-island'
        ? idx % 2 === 0
          ? 'palm'
          : 'oak'
        : idx % 3 === 0
          ? 'pine'
          : 'oak';
    }
    if (cfg.landmarkStyle === 'f1' || cfg.landmarkStyle === 'f1-tech' || cfg.landmarkStyle === 'f1-night') {
      return idx % 3 === 0 ? 'cypress' : idx % 3 === 1 ? 'oak' : 'pine';
    }
    if (isSnowyPine) return 'pine';
    return propKind === 'palm' ? 'palm' : 'cactus';
  };

  // ---- 1. Trackside trees grounded to terrain height --------------------
  for (let i = 0; i < track.props.length; i++) {
    const p = track.props[i];
    const species = selectBiomeSpecies(i, p.kind);
    const variant = p.variant % 3;
    const key = `${species}_${variant}`;
    const ty = sampleTerrainHeight(track, p.x, p.z);
    dummy.position.set(p.x, ty - 0.12, p.z);
    dummy.rotation.set(0, p.rotation, 0);
    dummy.scale.setScalar(p.scale * (species === 'redwood' ? 1.15 : 1.0));
    dummy.updateMatrix();
    const shade = 0.84 + rand() * 0.32;
    const tint = new THREE.Color(shade, shade * (0.94 + rand() * 0.12), shade * (0.9 + rand() * 0.1));
    pushBucket(key, dummy.matrix.clone(), tint);
  }

  // ---- 2. Dense Distant Woodland & Hillside Forests ---------------------
  const rw = track.roadHalfWidth;
  const hillsideTreeCount = isSoftwareGl
    ? isForestHeavy
      ? 210
      : 70
    : isForestHeavy
    ? 360
    : 110;
  const centerX = cfg.center.x;
  const centerZ = cfg.center.z;

  for (let i = 0; i < hillsideTreeCount; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 45 + rand() * 365;
    const wx = centerX + Math.cos(ang) * rad;
    const wz = centerZ + Math.sin(ang) * rad;

    const dRoad = nearestTrackDist(track, wx, wz);
    if (dRoad < rw + 20) continue;
    const ty = sampleTerrainHeight(track, wx, wz);
    if (ty < 0.2 && cfg.hasOceanShelf && wx > centerX + 150) continue; // don't spawn underwater in ocean
    if (ty > 78) continue; // stay below barren extreme cliffs

    const species = selectBiomeSpecies(i + 7, rand() < cfg.propDensity.palmRatio ? 'palm' : 'cactus');
    const variant = i % 3;
    const sc = (0.85 + rand() * 0.65) * (species === 'redwood' ? 1.18 : 1.0);
    dummy.position.set(wx, ty - 0.15, wz);
    dummy.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    const shade = 0.8 + rand() * 0.34;
    const tint = new THREE.Color(shade, shade * (0.94 + rand() * 0.12), shade * (0.88 + rand() * 0.14));
    pushBucket(`${species}_${variant}`, dummy.matrix.clone(), tint);
  }

  const vegOptOpts = { stripVertexColors: true, stripUnusedUv1: true, stripTangent: true, quantize: true };

  const addInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    entries: BucketEntry[],
    opts: { castShadow?: boolean; customDepth?: THREE.Material; chunkSize?: number } = {},
  ) => {
    if (entries.length === 0) return;
    optimizeGeometry(geo, vegOptOpts);
    const meshes = buildChunkedInstancedMeshes(geo, mat, entries, opts.chunkSize ?? 175, {
      castShadow: opts.castShadow ?? false,
      receiveShadow: true,
      customDepthMaterial: opts.customDepth,
      minChunkEntries: 18,
    });
    for (const m of meshes) worldGroup.add(m);
  };

  // Helper to emit a 3-level LOD tree group per spatial chunk with hysteresis
  const addLodTreeChunks = (
    layers: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; cast?: boolean; customDepth?: THREE.Material }>,
    lod1Geo: THREE.BufferGeometry,
    lod1Mat: THREE.Material,
    lod2Geo: THREE.BufferGeometry,
    lod2Mat: THREE.Material,
    entries: BucketEntry[],
  ) => {
    if (entries.length === 0) return;
    for (const l of layers) optimizeGeometry(l.geo, vegOptOpts);
    optimizeGeometry(lod1Geo, vegOptOpts);
    optimizeGeometry(lod2Geo, vegOptOpts);

    if (!lodManager) {
      for (const l of layers) addInstanced(l.geo, l.mat, entries, { castShadow: l.cast, customDepth: l.customDepth });
      return;
    }

    const chunkSize = 165;
    const chunks = new Map<string, BucketEntry[]>();
    const tmpP = new THREE.Vector3();
    for (let i = 0; i < entries.length; i++) {
      tmpP.setFromMatrixPosition(entries[i].matrix);
      const key = `${Math.floor(tmpP.x / chunkSize)},${Math.floor(tmpP.z / chunkSize)}`;
      let arr = chunks.get(key);
      if (!arr) {
        arr = [];
        chunks.set(key, arr);
      }
      arr.push(entries[i]);
    }

    for (const list of chunks.values()) {
      const lod0Meshes: THREE.Object3D[] = [];
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let i = 0; i < list.length; i++) {
        tmpP.setFromMatrixPosition(list[i].matrix);
        cx += tmpP.x;
        cy += tmpP.y;
        cz += tmpP.z;
      }
      const inv = 1 / list.length;

      for (const l of layers) {
        const inst = new THREE.InstancedMesh(l.geo, l.mat, list.length);
        for (let i = 0; i < list.length; i++) {
          inst.setMatrixAt(i, list[i].matrix);
          inst.setColorAt(i, list[i].tint);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.castShadow = Boolean(l.cast);
        inst.receiveShadow = true;
        inst.frustumCulled = true;
        if (l.customDepth) inst.customDepthMaterial = l.customDepth;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        worldGroup.add(inst);
        lod0Meshes.push(inst);
      }

      const m1 = new THREE.InstancedMesh(lod1Geo, lod1Mat, list.length);
      const m2 = new THREE.InstancedMesh(lod2Geo, lod2Mat, list.length);
      for (let i = 0; i < list.length; i++) {
        m1.setMatrixAt(i, list[i].matrix);
        m1.setColorAt(i, list[i].tint);
        m2.setMatrixAt(i, list[i].matrix);
        m2.setColorAt(i, list[i].tint);
      }
      m1.instanceMatrix.needsUpdate = true;
      if (m1.instanceColor) m1.instanceColor.needsUpdate = true;
      m1.castShadow = false;
      m1.receiveShadow = true;
      m1.frustumCulled = true;
      m1.computeBoundingBox();
      m1.computeBoundingSphere();

      m2.instanceMatrix.needsUpdate = true;
      if (m2.instanceColor) m2.instanceColor.needsUpdate = true;
      m2.castShadow = false;
      m2.receiveShadow = false;
      m2.frustumCulled = true;
      m2.computeBoundingBox();
      m2.computeBoundingSphere();

      worldGroup.add(m1, m2);
      lodManager.register({
        center: new THREE.Vector3(cx * inv, cy * inv, cz * inv),
        lod0: lod0Meshes,
        lod1: [m1],
        lod2: [m2],
        dist0to1: 110,
        dist1to2: 225,
        hysteresis: 14,
      });
    }
  };

  // Shared ultra-lightweight LOD1 & LOD2 silhouette geometries
  const pineLod1Geo = new THREE.ConeGeometry(2.3, 8.6, 5);
  pineLod1Geo.translate(0, 5.2, 0);
  const pineLod2Geo = new THREE.ConeGeometry(2.4, 8.8, 3);
  pineLod2Geo.translate(0, 5.2, 0);

  const broadleafLod1Geo = new THREE.DodecahedronGeometry(2.7, 0);
  broadleafLod1Geo.scale(1.15, 0.9, 1.15);
  broadleafLod1Geo.translate(0, 5.4, 0);
  const broadleafLod2Geo = new THREE.OctahedronGeometry(2.6, 0);
  broadleafLod2Geo.scale(1.15, 0.95, 1.15);
  broadleafLod2Geo.translate(0, 5.4, 0);

  const redwoodLod1Geo = new THREE.ConeGeometry(3.5, 18.0, 5);
  redwoodLod1Geo.translate(0, 12.5, 0);
  const redwoodLod2Geo = new THREE.ConeGeometry(3.6, 18.2, 3);
  redwoodLod2Geo.translate(0, 12.5, 0);

  const palmLod1Geo = new THREE.ConeGeometry(3.2, 2.2, 6);
  palmLod1Geo.translate(0.5, 6.8, 0);
  const palmLod2Geo = new THREE.OctahedronGeometry(2.6, 0);
  palmLod2Geo.scale(1.2, 0.5, 1.2);
  palmLod2Geo.translate(0.5, 6.8, 0);

  const cactusLod1Geo = new THREE.CylinderGeometry(0.32, 0.36, 4.4, 5);
  cactusLod1Geo.translate(0, 2.2, 0);
  const cactusLod2Geo = new THREE.BoxGeometry(0.58, 4.4, 0.58);
  cactusLod2Geo.translate(0, 2.2, 0);

  const frondDepth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: frondTex,
    alphaTest: 0.42,
  });

  for (const [key, entries] of buckets) {
    const [species, variantStr] = key.split('_');
    const variant = Number(variantStr);
    if (species === 'palm') {
      const parts = buildPalmParts(variant);
      addLodTreeChunks(
        [
          { geo: parts.trunk, mat: barkMat, cast: castShadow },
          { geo: parts.fronds, mat: frondMat, cast: castShadow, customDepth: frondDepth },
        ],
        palmLod1Geo,
        oakLeafMat,
        palmLod2Geo,
        oakLeafMat,
        entries,
      );
    } else if (species === 'cactus') {
      const parts = buildSaguaroParts(variant);
      addLodTreeChunks([{ geo: parts.body, mat: cactusMat, cast: castShadow }], cactusLod1Geo, cactusMat, cactusLod2Geo, cactusMat, entries);
    } else if (species === 'pine') {
      const parts = buildPineParts(variant, isSnowyPine);
      const layers: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; cast?: boolean }> = [
        { geo: parts.trunk, mat: barkMat, cast: castShadow },
        { geo: parts.foliage, mat: pineMat, cast: castShadow },
      ];
      if (parts.snow) layers.push({ geo: parts.snow, mat: snowMat, cast: false });
      addLodTreeChunks(layers, pineLod1Geo, pineMat, pineLod2Geo, pineMat, entries);
    } else if (species === 'oak') {
      const parts = buildBroadleafOakParts(variant);
      addLodTreeChunks(
        [
          { geo: parts.trunk, mat: barkMat, cast: castShadow },
          { geo: parts.crown, mat: oakLeafMat, cast: castShadow },
        ],
        broadleafLod1Geo,
        oakLeafMat,
        broadleafLod2Geo,
        oakLeafMat,
        entries,
      );
    } else if (species === 'redwood') {
      const parts = buildRedwoodParts(variant);
      addLodTreeChunks(
        [
          { geo: parts.trunk, mat: barkMat, cast: castShadow },
          { geo: parts.foliage, mat: pineMat, cast: castShadow },
        ],
        redwoodLod1Geo,
        pineMat,
        redwoodLod2Geo,
        pineMat,
        entries,
      );
    } else if (species === 'willow') {
      const parts = buildWillowParts(variant);
      addLodTreeChunks(
        [
          { geo: parts.trunk, mat: barkMat, cast: castShadow },
          { geo: parts.crown, mat: willowLeafMat, cast: castShadow },
        ],
        broadleafLod1Geo,
        willowLeafMat,
        broadleafLod2Geo,
        willowLeafMat,
        entries,
      );
    } else if (species === 'cypress') {
      const parts = buildCypressParts(variant);
      addLodTreeChunks(
        [
          { geo: parts.trunk, mat: barkMat, cast: castShadow },
          { geo: parts.foliage, mat: oakLeafMat, cast: castShadow },
        ],
        pineLod1Geo,
        oakLeafMat,
        pineLod2Geo,
        oakLeafMat,
        entries,
      );
    } else {
      const geo = buildDeadwoodGeo(variant);
      addLodTreeChunks([{ geo, mat: deadwoodMat, cast: castShadow }], cactusLod1Geo, deadwoodMat, cactusLod2Geo, deadwoodMat, entries);
    }
  }

  // ---- 3. Crossed Ground Flora: Grass Tufts, Wildflowers & Wheat Crops ---
  const createCrossCardGeo = (w: number, h: number) => {
    const p1 = new THREE.PlaneGeometry(w, h);
    p1.translate(0, h * 0.5, 0);
    const p2 = p1.clone();
    p2.rotateY(Math.PI * 0.5);
    const merged = mergeGeometries([p1, p2], false)!;
    p1.dispose();
    p2.dispose();
    return merged;
  };

  const tuftGeo = createCrossCardGeo(1.5, 1.0);
  const tuftEntries: BucketEntry[] = [];
  const tuftTarget = isSoftwareGl ? 680 : 1050;
  for (let i = 0; i < track.samples.length && tuftEntries.length < tuftTarget; i += 2) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      if (tuftEntries.length >= tuftTarget) break;
      if (rand() > 0.62) continue;
      const dist = rw + 1.4 + rand() * 11;
      const gx = sm.x + sm.nx * side * dist + (rand() - 0.5) * 1.6;
      const gz = sm.z + sm.nz * side * dist + (rand() - 0.5) * 1.6;
      const ty = sampleTerrainHeight(track, gx, gz);
      dummy.position.set(gx, ty - 0.04, gz);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      const sc = 0.6 + rand() * 0.85;
      dummy.scale.set(sc, sc * (0.7 + rand() * 0.7), sc);
      dummy.updateMatrix();
      const s = 0.85 + rand() * 0.3;
      tuftEntries.push({ matrix: dummy.matrix.clone(), tint: new THREE.Color(s, s, s) });
    }
  }
  addInstanced(tuftGeo, grassMat, tuftEntries);

  // Wildflowers on rural / valley / wasteland / highway / farmland verges
  if (
    cfg.id === 'willow-countryside' ||
    cfg.id === 'emerald-valley' ||
    cfg.id === 'verdant-wasteland' ||
    cfg.id === 'pacific-highway' ||
    cfg.id === 'golden-farmland'
  ) {
    const wfGeo = createCrossCardGeo(1.4, 0.95);
    const wfMat = new THREE.MeshStandardMaterial({
      map: textures.wildflower,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.82,
    });
    applyVegetationWind(wfMat, 0.16, 0.95, 'wildflower');
    const wfEntries: BucketEntry[] = [];
    for (let i = 0; i < track.samples.length && wfEntries.length < 480; i += 2) {
      const sm = track.samples[i];
      for (const side of [-1, 1]) {
        if (rand() > 0.52) continue;
        const dist = rw + 3.2 + rand() * 14;
        const fx = sm.x + sm.nx * side * dist;
        const fz = sm.z + sm.nz * side * dist;
        if (nearestTrackDist(track, fx, fz) < rw + 2.5) continue;
        const ty = sampleTerrainHeight(track, fx, fz);
        dummy.position.set(fx, ty - 0.04, fz);
        dummy.rotation.set(0, rand() * Math.PI, 0);
        const sc = 0.75 + rand() * 0.7;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        wfEntries.push({ matrix: dummy.matrix.clone(), tint: new THREE.Color(1, 1, 1) });
      }
    }
    addInstanced(wfGeo, wfMat, wfEntries);
  }

  // Golden wheat crop fields on Golden Farmland
  if (cfg.id === 'golden-farmland') {
    const wheatGeo = createCrossCardGeo(2.3, 1.55);
    const wheatMat = new THREE.MeshStandardMaterial({
      map: textures.wheatCrop,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.86,
    });
    applyVegetationWind(wheatMat, 0.24, 1.55, 'wheat');
    const wheatEntries: BucketEntry[] = [];
    for (let i = 0; i < 650; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = 35 + rand() * 260;
      const wx = centerX + Math.cos(ang) * rad;
      const wz = centerZ + Math.sin(ang) * rad;
      if (nearestTrackDist(track, wx, wz) < rw + 13) continue;
      const ty = sampleTerrainHeight(track, wx, wz);
      if (ty > 10) continue;
      dummy.position.set(wx, ty - 0.05, wz);
      dummy.rotation.set(0, rand() * Math.PI * 0.5, 0);
      const sc = 0.85 + rand() * 0.55;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      const s = 0.9 + rand() * 0.2;
      wheatEntries.push({ matrix: dummy.matrix.clone(), tint: new THREE.Color(s, s * 0.98, s * 0.92) });
    }
    addInstanced(wheatGeo, wheatMat, wheatEntries);
  }

  // ---- 4. Scattered rocks & pebbles grounded to terrain ----------------
  const pebbleGeo = new THREE.DodecahedronGeometry(0.42, 0);
  const pPos = pebbleGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pPos.count; i++) {
    pPos.setY(i, pPos.getY(i) * 0.72);
  }
  pebbleGeo.computeVertexNormals();
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: 0x9a7250,
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    roughness: 0.95,
    metalness: 0.0,
  });
  const pebbleEntries: BucketEntry[] = [];
  for (let i = 0; i < track.samples.length && pebbleEntries.length < 420; i += 3) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      if (pebbleEntries.length >= 420) break;
      if (rand() > 0.55) continue;
      const dist = rw + 2.0 + rand() * 14;
      const px = sm.x + sm.nx * side * dist;
      const pz = sm.z + sm.nz * side * dist;
      const ty = sampleTerrainHeight(track, px, pz);
      dummy.position.set(px, ty + 0.02, pz);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      const sc = 0.4 + rand() * 1.5;
      dummy.scale.set(sc, sc * (0.6 + rand() * 0.5), sc);
      dummy.updateMatrix();
      pebbleEntries.push({ matrix: dummy.matrix.clone(), tint: new THREE.Color(0.9 + rand() * 0.2, 0.9, 0.9) });
    }
  }
  // Tiny roadside pebbles skip shadow casting to cut shadow-pass triangles with zero visible loss
  addInstanced(pebbleGeo, pebbleMat, pebbleEntries, { castShadow: false });

  // ---- 5. Reeds around river crossings ---------------------------------
  if (track.rivers.length > 0) {
    const reedGeo = new THREE.ConeGeometry(0.12, 1.9, 5);
    reedGeo.translate(0, 0.95, 0);
    const reedMat = new THREE.MeshStandardMaterial({
      color: isSnowyPine ? 0x6e8592 : 0x4b7f36,
      roughness: 0.82,
    });
    applyVegetationWind(reedMat, 0.18, 1.9, 'reed');
    const reedEntries: BucketEntry[] = [];
    for (const rv of track.rivers) {
      for (const side of [-1, 1]) {
        for (let k = 0; k < 16; k++) {
          const lat = side * (rw + 2.6 + k * 2.3);
          const along = (k % 2 === 0 ? -1 : 1) * (rv.riverWidth * 0.44);
          const rx = rv.x + rv.nx * lat + rv.tx * along;
          const rz = rv.z + rv.nz * lat + rv.tz * along;
          const ty = sampleTerrainHeight(track, rx, rz);
          dummy.position.set(rx, ty, rz);
          dummy.rotation.set(((k % 3) - 1) * 0.12, k * 1.1, ((k % 2) * 2 - 1) * 0.09);
          dummy.scale.set(1, 0.7 + (k % 4) * 0.2, 1);
          dummy.updateMatrix();
          reedEntries.push({ matrix: dummy.matrix.clone(), tint: new THREE.Color(1, 1, 1) });
        }
      }
    }
    addInstanced(reedGeo, reedMat, reedEntries);
  }

  // ---- 6. Low scrub bushes ---------------------------------------------
  const shrubGeo = new THREE.DodecahedronGeometry(0.62, 1);
  const sPos = shrubGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    sPos.setY(i, Math.max(0, sPos.getY(i) * 0.6));
  }
  shrubGeo.computeVertexNormals();
  const sageMat = new THREE.MeshStandardMaterial({
    color:
      cfg.id === 'alpine-circuit' || cfg.id === 'frostveil-tundra'
        ? 0x7c8d9e
        : cfg.id === 'emerald-valley' || cfg.id === 'willow-countryside'
        ? 0x356f39
        : cfg.id === 'redwood-canopy'
        ? 0x1e4d28
        : cfg.id === 'verdant-wasteland'
        ? 0x3e5e34
        : cfg.id === 'golden-farmland'
        ? 0x8f8236
        : cfg.id === 'neon-district'
        ? 0x28434a
        : cfg.id === 'jade-harbor' || cfg.id === 'pacific-highway'
        ? 0x2e6f5c
        : cfg.id === 'amber-mesa' || cfg.id === 'vermilion-gorge'
        ? 0x7d582e
        : cfg.id === 'iron-foundry'
        ? 0x454a46
        : cfg.id === 'obsidian-coast'
        ? 0x3b5944
        : cfg.id === 'golden-dunes' || cfg.id === 'kalahari-desert'
        ? 0x9b8c4e
        : 0x6b7048,
    roughness: 0.92,
    metalness: 0.0,
  });

  const shrubEntries: BucketEntry[] = [];
  for (let i = 0; i < track.samples.length && shrubEntries.length < 320; i += 3) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      if (shrubEntries.length >= 320) break;
      if (rand() > 0.6) continue;
      const dist = rw + 2.4 + rand() * 13;
      const sx = sm.x + sm.nx * side * dist;
      const sz = sm.z + sm.nz * side * dist;
      const ty = sampleTerrainHeight(track, sx, sz);
      dummy.position.set(sx, ty - 0.04, sz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const sc = 0.65 + rand() * 0.95;
      dummy.scale.set(sc * 1.3, sc * 0.75, sc * 1.15);
      dummy.updateMatrix();
      shrubEntries.push({
        matrix: dummy.matrix.clone(),
        tint: new THREE.Color(0.86 + rand() * 0.28, 0.9 + rand() * 0.2, 0.86 + rand() * 0.24),
      });
    }
  }
  // Low scrub bushes skip shadow casting to preserve crisp hero shadows cheaply
  addInstanced(shrubGeo, sageMat, shrubEntries, { castShadow: false });

  // ---- 7. Off-Track Scenic Lakes / Ponds in Valley, Rural & Mountain Maps ---
  const hasScenicPonds =
    cfg.id === 'emerald-valley' ||
    cfg.id === 'willow-countryside' ||
    cfg.id === 'redwood-canopy' ||
    cfg.id === 'cloudpeak-pass' ||
    cfg.id === 'frostveil-tundra' ||
    cfg.id === 'golden-farmland';

  if (hasScenicPonds) {
    const pondMat = new THREE.MeshStandardMaterial({
      color: cfg.waterShallowColor,
      roughness: 0.14,
      metalness: 0.55,
      transparent: true,
      opacity: 0.88,
    });
    const bankRimMat = new THREE.MeshStandardMaterial({
      color: 0x5c5b4f,
      roughness: 0.9,
    });
    for (let attempt = 0; attempt < 18; attempt++) {
      const ang = (attempt / 18) * Math.PI * 2 + (cfg.seed % 7) * 0.5;
      const dist = 80 + (attempt % 3) * 55;
      const px = centerX + Math.cos(ang) * dist;
      const pz = centerZ + Math.sin(ang) * dist;
      if (nearestTrackDist(track, px, pz) < rw + 36) continue;
      const ty = sampleTerrainHeight(track, px, pz);
      if (ty > 8.5) continue;

      const pondR = 14 + (attempt % 3) * 5;
      const pond = new THREE.Mesh(new THREE.CircleGeometry(pondR, 24), pondMat);
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(px, ty + 0.16, pz);
      pond.receiveShadow = true;
      worldGroup.add(pond);

      // Subtle boulder rim around the pond
      const rimRing = new THREE.Mesh(new THREE.TorusGeometry(pondR, 0.75, 6, 20), bankRimMat);
      rimRing.rotation.x = Math.PI / 2;
      rimRing.position.set(px, ty + 0.08, pz);
      worldGroup.add(rimRing);
      break; // 1 clean picturesque lake per qualifying circuit infield/margin
    }
  }
}

// mulberry32 imported from ./engine/rng (Technique #10)
