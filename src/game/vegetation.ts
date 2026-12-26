import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyFresnelAndSSS } from './shaders';
import { GameTextures } from './textures';
import { TrackData } from './track';

/**
 * Vegetation & ground clutter.
 *
 * Every species is authored once as merged geometry and then drawn with a single
 * InstancedMesh per variant. That keeps a full circuit of palms, cacti, pines,
 * grass tufts and scatter rocks at ~12 draw calls instead of several thousand,
 * and lets us spend the saved budget on higher-detail leaves and trunks.
 */

// --------------------------------------------------------------------------
// Procedural alpha-cut leaf atlas
// --------------------------------------------------------------------------

function createPalmFrondTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Solid feather silhouette: a long lens shape, widest just above the base.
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

  // Leaflet separations: dark notches radiating from the rachis to the margin.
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

  // Bright rachis running up the centre
  const rachisGrad = ctx.createLinearGradient(0, 256, 0, 0);
  rachisGrad.addColorStop(0, '#6f8f3c');
  rachisGrad.addColorStop(1, '#b9cf7d');
  ctx.strokeStyle = rachisGrad;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(128, 252);
  ctx.lineTo(128, 8);
  ctx.stroke();

  // Sun-bleached tips
  ctx.globalCompositeOperation = 'lighter';
  const tipGrad = ctx.createLinearGradient(0, 120, 0, 0);
  tipGrad.addColorStop(0, 'rgba(190,200,120,0)');
  tipGrad.addColorStop(1, 'rgba(208,216,146,0.42)');
  ctx.fillStyle = tipGrad;
  ctx.beginPath();
  ctx.ellipse(128, 40, 96, 52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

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

  for (let i = 0; i < 46; i++) {
    const x = 12 + Math.random() * 104;
    const h = 42 + Math.random() * 74;
    const bend = (Math.random() - 0.5) * 46;
    const w = 1.4 + Math.random() * 2.2;
    const shade = Math.random();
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
// Geometry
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

interface PalmParts {
  trunk: THREE.BufferGeometry;
  fronds: THREE.BufferGeometry;
}

function buildPalmParts(variant: number): PalmParts {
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
    // Ringed palm bark silhouette
    const ringBump = 1 + 0.085 * Math.sin(t * 62);
    const taper = (1.38 - 0.56 * t) * ringBump;
    tPos.setX(i, center.x + (tPos.getX(i) - center.x) * taper);
    tPos.setZ(i, center.z + (tPos.getZ(i) - center.z) * taper);
  }
  trunkGeo.computeVertexNormals();

  const crownPos = curve.getPoint(1);

  // Coconut cluster fused into the trunk mesh (shares the brown bark material)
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

interface CactusParts {
  body: THREE.BufferGeometry;
}

function buildSaguaroParts(variant: number): CactusParts {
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

interface PineParts {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
}

function buildPineParts(variant: number): PineParts {
  const hScale = 1.0 + (variant % 3) * 0.24;
  const trunk = new THREE.CylinderGeometry(0.22, 0.44, 5.2 * hScale, 9);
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
    const cone = new THREE.ConeGeometry(t.r, t.h, 10, 1);
    cone.translate(0, t.y * hScale, 0);
    cones.push(cone);

    const cap = new THREE.ConeGeometry(t.r * 0.7, t.h * 0.36, 10, 1);
    cap.translate(0, (t.y + t.h * 0.33) * hScale, 0);
    snowCaps.push(cap);
  }

  return {
    trunk,
    foliage: mergeGeometries([...cones, ...snowCaps], false)!,
  };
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
): void {
  const cfg = track.mapConfig;
  const castShadow = !isSoftwareGl;

  // ---- shared materials -------------------------------------------------
  const frondTex = createPalmFrondTexture();

  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x8a6440,
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.94,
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
    color: 0x1c4530,
    roughness: 0.8,
    metalness: 0.02,
  });
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xcfd9e4,
    roughness: 0.72,
    metalness: 0.02,
  });

  const grassMat = new THREE.MeshStandardMaterial({
    color:
      cfg.id === 'alpine-circuit'
        ? 0x93a3ad
        : cfg.id === 'emerald-valley'
        ? 0x4b8744
        : cfg.id === 'jade-harbor'
        ? 0x5c8f68
        : cfg.id === 'amber-mesa'
        ? 0xa87642
        : cfg.id === 'golden-dunes'
        ? 0xb9a463
        : 0x9a8f52,
    map: createGrassTuftTexture(),
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
  });

  const isAlpine = cfg.id === 'alpine-circuit' || cfg.id === 'emerald-valley';

  // ---- group props by species + variant so each becomes one InstancedMesh
  const buckets = new Map<string, { matrices: THREE.Matrix4[] }>();
  const dummy = new THREE.Object3D();
  const bucketFor = (key: string) => {
    let b = buckets.get(key);
    if (!b) {
      b = { matrices: [] };
      buckets.set(key, b);
    }
    return b;
  };

  for (const p of track.props) {
    const species = isAlpine ? 'pine' : p.kind === 'palm' ? 'palm' : 'cactus';
    const variant = p.variant % 3;
    const key = `${species}_${variant}`;
    dummy.position.set(p.x, -0.05, p.z);
    dummy.rotation.set(0, p.rotation, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    bucketFor(key).matrices.push(dummy.matrix.clone());
  }

  const addInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: THREE.Matrix4[],
    opts: { castShadow?: boolean; customDepth?: THREE.Material } = {},
  ) => {
    if (matrices.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) inst.setMatrixAt(i, matrices[i]);
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = opts.castShadow ?? false;
    inst.receiveShadow = true;
    if (opts.customDepth) inst.customDepthMaterial = opts.customDepth as THREE.Material;
    inst.computeBoundingSphere();
    worldGroup.add(inst);
  };

  const frondDepth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: frondTex,
    alphaTest: 0.42,
  });

  for (const [key, bucket] of buckets) {
    const [species, variantStr] = key.split('_');
    const variant = Number(variantStr);
    if (species === 'palm') {
      const parts = buildPalmParts(variant);
      addInstanced(parts.trunk, barkMat, bucket.matrices, { castShadow });
      addInstanced(parts.fronds, frondMat, bucket.matrices, {
        castShadow,
        customDepth: frondDepth,
      });
    } else if (species === 'cactus') {
      const parts = buildSaguaroParts(variant);
      addInstanced(parts.body, cactusMat, bucket.matrices, { castShadow });
    } else {
      const parts = buildPineParts(variant);
      addInstanced(parts.trunk, barkMat, bucket.matrices, { castShadow });
      addInstanced(parts.foliage, pineMat, bucket.matrices, { castShadow });
    }
  }

  // ---- dry grass tufts hugging the shoulders ---------------------------
  const tuftGeo = new THREE.PlaneGeometry(1.5, 1.0);
  tuftGeo.translate(0, 0.5, 0);
  const tuftCount = 1100;
  const tuftMatrices: THREE.Matrix4[] = [];
  const rand = mulberry32(cfg.seed ^ 0x9e3779b9);
  for (let i = 0; i < track.samples.length && tuftMatrices.length < tuftCount; i += 2) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      if (tuftMatrices.length >= tuftCount) break;
      if (rand() > 0.62) continue;
      const dist = track.roadHalfWidth + 1.2 + rand() * 9.5;
      dummy.position.set(
        sm.x + sm.nx * side * dist + (rand() - 0.5) * 1.6,
        -0.02,
        sm.z + sm.nz * side * dist + (rand() - 0.5) * 1.6,
      );
      dummy.rotation.set(0, rand() * Math.PI, 0);
      const sc = 0.55 + rand() * 0.85;
      dummy.scale.set(sc, sc * (0.7 + rand() * 0.7), sc);
      dummy.updateMatrix();
      tuftMatrices.push(dummy.matrix.clone());
    }
  }
  addInstanced(tuftGeo, grassMat, tuftMatrices);

  // ---- scattered rocks / pebbles ---------------------------------------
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

  const pebbleMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < track.samples.length && pebbleMatrices.length < 420; i += 3) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      if (pebbleMatrices.length >= 420) break;
      if (rand() > 0.55) continue;
      const dist = track.roadHalfWidth + 2.0 + rand() * 14;
      dummy.position.set(
        sm.x + sm.nx * side * dist,
        0.02,
        sm.z + sm.nz * side * dist,
      );
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      const sc = 0.4 + rand() * 1.5;
      dummy.scale.set(sc, sc * (0.6 + rand() * 0.5), sc);
      dummy.updateMatrix();
      pebbleMatrices.push(dummy.matrix.clone());
    }
  }
  addInstanced(pebbleGeo, pebbleMat, pebbleMatrices, { castShadow });

  // ---- reeds around river crossings ------------------------------------
  if (track.rivers.length > 0) {
    const reedGeo = new THREE.ConeGeometry(0.12, 1.9, 5);
    reedGeo.translate(0, 0.95, 0);
    const reedMat = new THREE.MeshStandardMaterial({
      color: isAlpine ? 0x6e8592 : 0x4b7f36,
      roughness: 0.82,
    });
    const reedMatrices: THREE.Matrix4[] = [];
    for (const rv of track.rivers) {
      for (const side of [-1, 1]) {
        for (let k = 0; k < 14; k++) {
          const lat = side * (track.roadHalfWidth + 2.6 + k * 2.1);
          const along = (k % 2 === 0 ? -1 : 1) * (rv.riverWidth * 0.44);
          dummy.position.set(
            rv.x + rv.nx * lat + rv.tx * along,
            0.0,
            rv.z + rv.nz * lat + rv.tz * along,
          );
          dummy.rotation.set(((k % 3) - 1) * 0.12, k * 1.1, ((k % 2) * 2 - 1) * 0.09);
          dummy.scale.set(1, 0.7 + (k % 4) * 0.2, 1);
          dummy.updateMatrix();
          reedMatrices.push(dummy.matrix.clone());
        }
      }
    }
    addInstanced(reedGeo, reedMat, reedMatrices);
  }

  // ---- low scrub bushes ------------------------------------------------
  const shrubGeo = new THREE.DodecahedronGeometry(0.62, 1);
  const sPos = shrubGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    sPos.setY(i, Math.max(0, sPos.getY(i) * 0.6));
  }
  shrubGeo.computeVertexNormals();

  const sageMat = new THREE.MeshStandardMaterial({
    color: isAlpine
      ? cfg.id === 'emerald-valley'
        ? 0x356f39
        : 0x7c8d9e
      : cfg.id === 'neon-district'
        ? 0x28434a
        : cfg.id === 'jade-harbor'
          ? 0x2e6f5c
          : cfg.id === 'amber-mesa'
            ? 0x7d582e
            : cfg.id === 'obsidian-coast'
              ? 0x3b5944
              : cfg.id === 'golden-dunes'
                ? 0x9b8c4e
                : 0x6b7048,
    roughness: 0.92,
    metalness: 0.0,
  });

  const shrubMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < track.samples.length && shrubMatrices.length < 260; i += 4) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      if (shrubMatrices.length >= 260) break;
      if (rand() > 0.6) continue;
      const dist = track.roadHalfWidth + 2.4 + rand() * 11;
      dummy.position.set(
        sm.x + sm.nx * side * dist,
        -0.02,
        sm.z + sm.nz * side * dist,
      );
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const sc = 0.65 + rand() * 0.95;
      dummy.scale.set(sc * 1.3, sc * 0.75, sc * 1.15);
      dummy.updateMatrix();
      shrubMatrices.push(dummy.matrix.clone());
    }
  }
  addInstanced(shrubGeo, sageMat, shrubMatrices, { castShadow });
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
