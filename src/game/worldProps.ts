import * as THREE from 'three';
import { MapConfig } from './maps';
import { applyFresnelAndSSS } from './shaders';
import { applyCanyonStrataShader, nearestTrackDist } from './terrain';
import { GameTextures } from './textures';
import { TrackData, registerSolidCollider, sampleTrackAt } from './track';

function createGantryBannerTexture(cfg: MapConfig): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#0f131c';
  ctx.fillRect(0, 0, 1024, 192);

  const g = ctx.createLinearGradient(0, 0, 0, 192);
  g.addColorStop(0, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.5, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 192);

  const sq = 24;
  for (const xOff of [0, 1024 - sq * 4]) {
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#dce1ea' : '#141720';
        ctx.fillRect(xOff + col * sq, r * sq, sq, sq);
      }
    }
  }

  ctx.fillStyle = '#ff5a00';
  ctx.fillRect(96, 10, 832, 10);
  ctx.fillRect(96, 172, 832, 10);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 900 76px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.fillStyle = '#e2e6ef';
  ctx.fillText('SALMON DRIFT', 512, 80);

  ctx.font = '700 28px "Barlow Condensed", Arial, sans-serif';
  ctx.fillStyle = '#ff9c3a';
  ctx.fillText(`${cfg.name}  ·  ${cfg.subtitle.toUpperCase()}`, 512, 136, 800);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createArchedFrondGeometry(): THREE.BufferGeometry {
  const segs = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = t * 3.85;
    const archY = Math.sin(t * Math.PI * 0.85) * 0.72 - Math.pow(t, 2.2) * 1.38;
    const halfW = Math.sin(Math.pow(t, 0.55) * Math.PI) * 0.68 * (1 - t * 0.15);
    const droop = -0.14 * halfW - 0.18 * t * t;

    positions.push(-halfW, archY + droop, z);
    positions.push(0, archY + 0.08 * (1 - t * 0.5), z);
    positions.push(halfW, archY + droop, z);

    uvs.push(0, t, 0.5, t, 1, t);

    if (i < segs) {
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

function createRibbedCactusBodyGeo(radius: number, height: number, ribs = 14): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius * 0.94, radius * 1.04, height, ribs * 2, 6);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, z);
    if (r < 0.01) continue;
    const ang = Math.atan2(z, x);
    const pleat = 1 + 0.095 * Math.cos(ang * ribs);
    const topNorm = (y + height * 0.5) / height;
    const crownTaper = topNorm > 0.85 ? Math.cos(((topNorm - 0.85) / 0.15) * Math.PI * 0.42) : 1;
    pos.setX(i, x * pleat * crownTaper);
    pos.setZ(i, z * pleat * crownTaper);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildRealisticPalmTree(
  trunkMat: THREE.MeshStandardMaterial,
  frondMat: THREE.MeshStandardMaterial,
  dateMat: THREE.MeshStandardMaterial,
  frondGeo: THREE.BufferGeometry,
  variant: number,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const lean = 0.55 + (variant % 3) * 0.38;
  const h = 6.4 + (variant % 3) * 0.78;

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.1, 0),
    new THREE.Vector3(lean * 0.35, h * 0.34, 0.12),
    new THREE.Vector3(lean * 0.78, h * 0.68, -0.08),
    new THREE.Vector3(lean, h, 0.04),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 12, 0.28, 9, false);
  const tPos = trunkGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    const t = Math.max(0, Math.min(1, y / h));
    const center = curve.getPoint(t);
    const ringBump = 1 + 0.07 * Math.sin(t * 58);
    const taper = (1.32 - 0.52 * t) * ringBump;
    tPos.setX(i, center.x + (tPos.getX(i) - center.x) * taper);
    tPos.setZ(i, center.z + (tPos.getZ(i) - center.z) * taper);
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.castShadow = castShadow;
  trunk.receiveShadow = true;
  g.add(trunk);

  const crownPos = curve.getPoint(1);
  const crown = new THREE.Group();
  crown.position.copy(crownPos);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const dates = new THREE.Mesh(new THREE.SphereGeometry(0.28, 7, 6), dateMat);
    dates.scale.set(0.75, 1.35, 0.75);
    dates.position.set(Math.cos(a) * 0.42, -0.35, Math.sin(a) * 0.42);
    crown.add(dates);
  }

  for (let i = 0; i < 8; i++) {
    const f = new THREE.Mesh(frondGeo, frondMat);
    f.rotation.y = (i / 8) * Math.PI * 2;
    f.rotation.x = 0.24 + (i % 2) * 0.1;
    f.scale.setScalar(0.96 + (i % 3) * 0.06);
    crown.add(f);
  }
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Mesh(frondGeo, frondMat);
    f.rotation.y = (i / 6) * Math.PI * 2 + 0.26;
    f.rotation.x = -0.34;
    f.scale.setScalar(0.76);
    crown.add(f);
  }

  g.add(crown);
  return g;
}

function buildRealisticSaguaro(
  cactusMat: THREE.MeshStandardMaterial,
  flowerMat: THREE.MeshStandardMaterial,
  trunkGeo: THREE.BufferGeometry,
  variant: number,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(trunkGeo, cactusMat);
  trunk.position.y = 1.9;
  trunk.castShadow = castShadow;
  trunk.receiveShadow = true;
  g.add(trunk);

  const armLCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, 1.75, 0),
    new THREE.Vector3(-0.88, 1.72, 0.06),
    new THREE.Vector3(-1.02, 2.35, 0.08),
    new THREE.Vector3(-0.98, 3.05, 0.05),
  ]);
  const armL = new THREE.Mesh(new THREE.TubeGeometry(armLCurve, 10, 0.24, 10, false), cactusMat);
  armL.castShadow = castShadow;
  const armLCap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), cactusMat);
  armLCap.position.copy(armLCurve.getPoint(1));
  g.add(armL, armLCap);

  if (variant > 0) {
    const armRCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.2, 1.38, 0),
      new THREE.Vector3(0.84, 1.36, -0.06),
      new THREE.Vector3(0.98, 1.92, -0.06),
      new THREE.Vector3(0.95, 2.55, -0.04),
    ]);
    const armR = new THREE.Mesh(new THREE.TubeGeometry(armRCurve, 10, 0.22, 10, false), cactusMat);
    armR.castShadow = castShadow;
    const armRCap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), cactusMat);
    armRCap.position.copy(armRCurve.getPoint(1));
    g.add(armR, armRCap);
  }

  if (variant === 2) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), flowerMat);
      fl.position.set(Math.cos(a) * 0.16, 3.82, Math.sin(a) * 0.16);
      g.add(fl);
    }
  }
  return g;
}

function buildAlpinePineTree(
  trunkMat: THREE.MeshStandardMaterial,
  pineMat: THREE.MeshStandardMaterial,
  frostMat: THREE.MeshStandardMaterial,
  variant: number,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const hScale = 1.0 + (variant % 3) * 0.22;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 4.8 * hScale, 8), trunkMat);
  trunk.position.y = 2.4 * hScale;
  trunk.castShadow = castShadow;
  trunk.receiveShadow = true;
  g.add(trunk);

  const tiers = [
    { y: 3.1, r: 2.35, h: 2.9 },
    { y: 4.8, r: 1.9, h: 2.6 },
    { y: 6.3, r: 1.4, h: 2.2 },
    { y: 7.5, r: 0.9, h: 1.7 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 8), pineMat);
    cone.position.y = t.y * hScale;
    cone.rotation.y = i * 0.6;
    cone.castShadow = castShadow;
    cone.receiveShadow = true;
    g.add(cone);

    const snowCap = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.72, t.h * 0.42, 8), frostMat);
    snowCap.position.y = (t.y + t.h * 0.31) * hScale;
    snowCap.rotation.y = i * 0.6;
    g.add(snowCap);
  }
  return g;
}

export function buildRealisticFoliageAndScrub(
  track: TrackData,
  textures: GameTextures,
  worldGroup: THREE.Group,
  sunDir: THREE.Vector3,
  isSoftwareGl: boolean,
): void {
  const cfg = track.mapConfig;
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x7d5133,
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.92,
  });

  const frondMat = new THREE.MeshStandardMaterial({
    color: cfg.propDensity.foliageTint,
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  applyFresnelAndSSS(frondMat, {
    rimColor: 0xa2ed68,
    rimPower: 3.0,
    rimStrength: 0.24,
    sssColor: 0x74cf38,
    sssStrength: 0.3,
    sunDir,
  });

  const dateMat = new THREE.MeshStandardMaterial({
    color: 0xc97b1e,
    roughness: 0.55,
  });

  const cactusMat = new THREE.MeshStandardMaterial({
    color: 0x2d6e3f,
    roughness: 0.74,
    metalness: 0.02,
  });
  applyFresnelAndSSS(cactusMat, {
    rimColor: 0x8de072,
    rimPower: 3.2,
    rimStrength: 0.18,
    sssColor: 0x5ab83f,
    sssStrength: 0.2,
    sunDir,
  });

  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xff7da8,
    emissive: 0xff4c84,
    emissiveIntensity: 0.28,
    roughness: 0.45,
  });

  const pineMat = new THREE.MeshStandardMaterial({
    color: 0x1d4b34,
    roughness: 0.78,
    metalness: 0.02,
  });
  const frostMat = new THREE.MeshStandardMaterial({
    color: 0xb9c5d2,
    roughness: 0.75,
    metalness: 0.02,
  });

  const frondGeo = createArchedFrondGeometry();
  const saguaroTrunkGeo = createRibbedCactusBodyGeo(0.36, 3.85, 14);

  const pineMaps = new Set([
    'alpine-circuit',
    'emerald-valley',
    'cloudpeak-pass',
    'redwood-canopy',
    'frostveil-tundra',
    'verdant-wasteland',
    'golden-farmland',
    'willow-countryside',
  ]);
  const frostedPineMaps = new Set(['alpine-circuit', 'frostveil-tundra']);
  const palmMaps = new Set(['obsidian-coast', 'neon-district', 'jade-harbor', 'pacific-highway']);

  for (const p of track.props) {
    let obj: THREE.Group;
    if (pineMaps.has(cfg.id)) {
      const capMat = frostedPineMaps.has(cfg.id) ? frostMat : pineMat;
      obj = buildAlpinePineTree(trunkMat, pineMat, capMat, p.variant, !isSoftwareGl);
      if (cfg.id === 'redwood-canopy') {
        obj.scale.set(p.scale * 1.35, p.scale * 1.85, p.scale * 1.35);
      }
    } else {
      const usePalm = palmMaps.has(cfg.id)
        ? (p.variant !== 0 || p.kind === 'palm')
        : p.kind === 'palm';
      obj = usePalm
        ? buildRealisticPalmTree(trunkMat, frondMat, dateMat, frondGeo, p.variant, !isSoftwareGl)
        : buildRealisticSaguaro(cactusMat, flowerMat, saguaroTrunkGeo, p.variant, !isSoftwareGl);
    }
    obj.position.set(p.x, -0.05, p.z);
    obj.rotation.y = p.rotation;
    if (cfg.id !== 'redwood-canopy') {
      obj.scale.setScalar(p.scale);
    }
    worldGroup.add(obj);
  }

  const shrubGeo = new THREE.DodecahedronGeometry(0.65, 1);
  const sPos = shrubGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    sPos.setY(i, Math.max(0, sPos.getY(i) * 0.62));
  }
  shrubGeo.computeVertexNormals();

  const sageMat = new THREE.MeshStandardMaterial({
    color:
      cfg.id === 'alpine-circuit' || cfg.id === 'frostveil-tundra'
        ? 0x7c8d9e
        : cfg.id === 'neon-district'
        ? 0x28434a
        : cfg.id === 'emerald-valley' || cfg.id === 'willow-countryside'
        ? 0x2e6f3b
        : cfg.id === 'redwood-canopy'
        ? 0x1e4d28
        : cfg.id === 'verdant-wasteland'
        ? 0x3b5832
        : cfg.id === 'golden-farmland'
        ? 0x8b7e34
        : cfg.id === 'jade-harbor' || cfg.id === 'pacific-highway'
        ? 0x2d6e5a
        : cfg.id === 'amber-mesa' || cfg.id === 'vermilion-gorge'
        ? 0x7a5230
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
  const reedMat = new THREE.MeshStandardMaterial({
    color: frostedPineMaps.has(cfg.id)
      ? 0x6e8592
      : cfg.id === 'emerald-valley' || cfg.id === 'willow-countryside' || cfg.id === 'redwood-canopy'
      ? 0x357a38
      : cfg.id === 'golden-farmland'
      ? 0x9c8b38
      : 0x4b7f36,
    roughness: 0.8,
  });

  const scrubCount = 128;
  const scrubInst = new THREE.InstancedMesh(shrubGeo, sageMat, scrubCount);
  const dummy = new THREE.Object3D();
  let placed = 0;
  for (let i = 0; i < track.samples.length && placed < scrubCount; i += 6) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      if (placed >= scrubCount) break;
      const dist = track.roadHalfWidth + 1.9 + ((i * 13 + (side > 0 ? 5 : 1)) % 10) * 0.68;
      dummy.position.set(sm.x + sm.nx * side * dist, -0.05, sm.z + sm.nz * side * dist);
      const s = 0.72 + ((i * 7) % 10) * 0.09;
      dummy.scale.set(s * 1.25, s * 0.78, s * 1.15);
      dummy.rotation.y = i * 0.9;
      dummy.updateMatrix();
      scrubInst.setMatrixAt(placed++, dummy.matrix);
    }
  }
  scrubInst.count = placed;
  scrubInst.computeBoundingSphere();
  worldGroup.add(scrubInst);

  const reedGeo = new THREE.ConeGeometry(0.14, 1.85, 5);
  const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, track.rivers.length * 24);
  let ri = 0;
  for (const rv of track.rivers) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 12; k++) {
        const lat = side * (track.roadHalfWidth + 2.8 + k * 2.4);
        const along = (k % 2 === 0 ? -1 : 1) * (rv.riverWidth * 0.44);
        dummy.position.set(rv.x + rv.nx * lat + rv.tx * along, 0.72, rv.z + rv.nz * lat + rv.tz * along);
        dummy.rotation.set(((k % 3) - 1) * 0.14, k * 1.1, ((k % 2) * 2 - 1) * 0.1);
        dummy.scale.set(1, 0.75 + (k % 4) * 0.18, 1);
        dummy.updateMatrix();
        reedInst.setMatrixAt(ri++, dummy.matrix);
      }
    }
  }
  reedInst.count = ri;
  reedInst.computeBoundingSphere();
  worldGroup.add(reedInst);
}

/**
 * Builds signature hand-crafted architectural & geological landmarks unique to each circuit:
 * - Red Canyon GP: Sculpted natural Monument Sandstone Arches spanning canyonside curves
 * - Obsidian Coast: Suspension bridge towers + twilight coastal lighthouse with beacon lantern
 * - Sahara Dunes: Ancient weathered sandstone temple colonnades & golden-capped obelisks
 */
export function buildMapLandmarks(
  track: TrackData,
  textures: GameTextures,
  worldGroup: THREE.Group,
  sunDir: THREE.Vector3,
  isSoftwareGl: boolean,
): THREE.MeshStandardMaterial[] {
  const cfg = track.mapConfig;
  const beaconMats: THREE.MeshStandardMaterial[] = [];

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: textures.rock.roughnessMap,
    roughness: 0.92,
    metalness: 0.05,
  });
  applyCanyonStrataShader(rockMat, sunDir, cfg.terrainColors, {
    isRockOnly: true,
    cacheTag: `lm_${cfg.id}`,
  });

  if (cfg.landmarkStyle === 'arches') {
    // 3 Grand Natural Sandstone Arches positioned safely outside road shoulders
    const archSpecs: Array<{ x: number; z: number; rot: number; span: number; height: number }> = [
      { x: -46, z: -72, rot: 0.35, span: 28, height: 26 },
      { x: 138, z: -182, rot: 1.4, span: 34, height: 32 },
      { x: 190, z: 95, rot: -0.7, span: 32, height: 28 },
    ];
    for (const a of archSpecs) {
      if (nearestTrackDist(track, a.x, a.z) < track.roadHalfWidth + 16) continue;
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-a.span * 0.55, -2, 0),
        new THREE.Vector3(-a.span * 0.42, a.height * 0.58, 1.2),
        new THREE.Vector3(0, a.height, -0.5),
        new THREE.Vector3(a.span * 0.42, a.height * 0.58, 1.2),
        new THREE.Vector3(a.span * 0.55, -2, 0),
      ]);
      const archGeo = new THREE.TubeGeometry(archCurve, 22, 3.6, 9, false);
      const pos = archGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        const hNorm = Math.max(0, Math.min(1, py / a.height));
        const crag = 0.85 + 0.32 * Math.sin(pos.getX(i) * 0.65 + py * 0.45);
        const taper = 1.45 - 0.55 * hNorm;
        pos.setZ(i, pos.getZ(i) * (0.9 + 0.3 * crag));
        pos.setX(i, pos.getX(i) + Math.sin(py * 0.35) * 0.65 * taper);
      }
      archGeo.computeVertexNormals();
      const archMesh = new THREE.Mesh(archGeo, rockMat);
      archMesh.position.set(a.x, 0, a.z);
      archMesh.rotation.y = a.rot;
      archMesh.castShadow = !isSoftwareGl;
      archMesh.receiveShadow = true;
      worldGroup.add(archMesh);
    }
  } else if (cfg.landmarkStyle === 'coast') {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4558, metalness: 0.78, roughness: 0.32 });
    const beaconWhiteMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f8, roughness: 0.45 });
    const beaconRedMat = new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.48 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffefb0,
      emissive: 0xffcc44,
      emissiveIntensity: 3.4,
      roughness: 0.15,
    });
    beaconMats.push(lanternMat);

    // Coastal Headland Lighthouse overlooking the eastern surf bay
    const lhX = 278;
    const lhZ = -140;
    if (nearestTrackDist(track, lhX, lhZ) > track.roadHalfWidth + 14) {
      const lh = new THREE.Group();
      lh.position.set(lhX, 0, lhZ);
      const baseRock = new THREE.Mesh(new THREE.DodecahedronGeometry(9.5, 1), rockMat);
      baseRock.scale.set(1.2, 0.58, 1.15);
      baseRock.position.y = 2.0;
      const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.0, 9.5, 14), beaconWhiteMat);
      tier1.position.y = 9.0;
      const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.2, 7.5, 14), beaconRedMat);
      tier2.position.y = 17.5;
      const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.1, 1.1, 14), steelMat);
      gallery.position.y = 21.8;
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 12), lanternMat);
      lantern.position.y = 23.6;
      const dome = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.1, 12), steelMat);
      dome.position.y = 25.8;
      lh.add(baseRock, tier1, tier2, gallery, lantern, dome);
      worldGroup.add(lh);
    }

    // Dramatic coastal cable-stayed bridge pylons standing in the surf shelf
    for (const bx of [375, 375]) {
      const bz = bx === 375 ? -55 : 40;
      void bz;
    }
    const pylonZList = [-75, 45];
    for (const bz of pylonZList) {
      const bx = 378;
      if (nearestTrackDist(track, bx, bz) < track.roadHalfWidth + 16) continue;
      const pGroup = new THREE.Group();
      pGroup.position.set(bx, -2.5, bz);
      for (const side of [-5.5, 5.5]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(2.2, 46, 2.2), steelMat);
        leg.position.set(side, 22, 0);
        pGroup.add(leg);
      }
      const crossTop = new THREE.Mesh(new THREE.BoxGeometry(13.5, 2.4, 2.4), steelMat);
      crossTop.position.set(0, 40, 0);
      const crossMid = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.8, 2.0), steelMat);
      crossMid.position.set(0, 24, 0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(15, 1.4, 120), steelMat);
      deck.position.set(0, 14, 0);
      const navLight = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), lanternMat);
      navLight.position.set(0, 42.2, 0);
      pGroup.add(crossTop, crossMid, deck, navLight);
      worldGroup.add(pGroup);
    }
  } else if (cfg.landmarkStyle === 'ruins') {
    // Ancient weathered sandstone colonnades + monumental Sahara obelisks
    const ruinMat = new THREE.MeshStandardMaterial({
      color: 0xd9a86c,
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.86,
      metalness: 0.04,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf6c445,
      emissive: 0x704806,
      emissiveIntensity: 0.25,
      metalness: 0.92,
      roughness: 0.22,
    });

    // Twin Desert Obelisks flanking early canyon vista
    const obeliskSpots: Array<[number, number, number]> = [
      [-42, -96, 28],
      [44, -98, 28],
      [148, -112, 34],
    ];
    for (const [ox, oz, oh] of obeliskSpots) {
      if (nearestTrackDist(track, ox, oz) < track.roadHalfWidth + 10) continue;
      const ob = new THREE.Group();
      ob.position.set(ox, -0.3, oz);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 6.8), ruinMat);
      plinth.position.y = 1.1;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.35, oh, 4), ruinMat);
      shaft.rotation.y = Math.PI * 0.25;
      shaft.position.y = oh * 0.5 + 2.0;
      const pyramid = new THREE.Mesh(new THREE.ConeGeometry(1.62, 3.6, 4), goldMat);
      pyramid.rotation.y = Math.PI * 0.25;
      pyramid.position.y = oh + 3.8;
      ob.add(plinth, shaft, pyramid);
      worldGroup.add(ob);
    }

    // Ancient Sandstone Temple Colonnade Gallery
    const templeSpots: Array<{ x: number; z: number; rot: number }> = [
      { x: 146, z: -205, rot: 0.4 },
      { x: 192, z: 72, rot: -0.95 },
    ];
    for (const t of templeSpots) {
      if (nearestTrackDist(track, t.x, t.z) < track.roadHalfWidth + 16) continue;
      const tg = new THREE.Group();
      tg.position.set(t.x, -0.2, t.z);
      tg.rotation.y = t.rot;
      const base = new THREE.Mesh(new THREE.BoxGeometry(30, 1.4, 12), ruinMat);
      base.position.y = 0.7;
      tg.add(base);
      for (let c = -2; c <= 2; c++) {
        for (const zRow of [-3.6, 3.6]) {
          const broken = c === 1 && zRow > 0;
          const colH = broken ? 6.5 : 13.5;
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.12, colH, 12), ruinMat);
          col.position.set(c * 5.6, colH * 0.5 + 1.4, zRow);
          col.castShadow = !isSoftwareGl;
          col.receiveShadow = true;
          tg.add(col);
        }
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(27, 2.2, 9.8), ruinMat);
      lintel.position.set(-1.8, 15.6, 0);
      tg.add(lintel);
      worldGroup.add(tg);
    }
  } else if (cfg.landmarkStyle === 'alpine') {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x687280,
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.9,
    });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.85 });
    const snowRoofMat = new THREE.MeshStandardMaterial({ color: 0xb6c3d1, roughness: 0.78 });
    const warmBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xffd07a,
      emissive: 0xff9f2e,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    });
    beaconMats.push(warmBeaconMat);

    // Alpine Summit Chalet Watchtowers + Stone Viaduct Arches
    const viaductSpots: Array<{ x: number; z: number; rot: number }> = [
      { x: 140, z: -175, rot: 0.35 },
      { x: 205, z: 76, rot: -0.85 },
    ];
    for (const v of viaductSpots) {
      if (nearestTrackDist(track, v.x, v.z) < track.roadHalfWidth + 16) continue;
      const vg = new THREE.Group();
      vg.position.set(v.x, -0.4, v.z);
      vg.rotation.y = v.rot;
      for (const px of [-11, 0, 11]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(4.2, 18, 4.6), stoneMat);
        pier.position.set(px, 9, 0);
        pier.castShadow = !isSoftwareGl;
        pier.receiveShadow = true;
        vg.add(pier);
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(30, 2.6, 5.4), stoneMat);
      deck.position.set(0, 18.6, 0);
      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(30.4, 0.75, 5.6), snowRoofMat);
      snowCap.position.set(0, 20.1, 0);
      vg.add(deck, snowCap);
      worldGroup.add(vg);
    }

    const lodgeSpots: Array<[number, number]> = [
      [-40, -90],
      [44, -95],
    ];
    for (const [lx, lz] of lodgeSpots) {
      if (nearestTrackDist(track, lx, lz) < track.roadHalfWidth + 11) continue;
      const lg = new THREE.Group();
      lg.position.set(lx, -0.2, lz);
      const base = new THREE.Mesh(new THREE.BoxGeometry(8.5, 6.0, 8.5), stoneMat);
      base.position.y = 3.0;
      const upper = new THREE.Mesh(new THREE.BoxGeometry(7.2, 6.5, 7.2), timberMat);
      upper.position.y = 9.2;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(6.6, 4.8, 4), snowRoofMat);
      roof.rotation.y = Math.PI * 0.25;
      roof.position.y = 14.8;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), warmBeaconMat);
      lamp.position.y = 10.2;
      lg.add(base, upper, roof, lamp);
      worldGroup.add(lg);
    }
  } else if (cfg.landmarkStyle === 'neon') {
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x161b28, metalness: 0.85, roughness: 0.3 });
    const cyanNeon = new THREE.MeshStandardMaterial({
      color: 0x3ef8ff,
      emissive: 0x14d9f5,
      emissiveIntensity: 2.3,
      roughness: 0.2,
    });
    const magentaNeon = new THREE.MeshStandardMaterial({
      color: 0xff52c8,
      emissive: 0xe62ea8,
      emissiveIntensity: 2.1,
      roughness: 0.2,
    });
    beaconMats.push(cyanNeon, magentaNeon);

    // Trackside illuminated neon expressway street pylons every ~38 samples
    for (let i = 14; i < track.samples.length; i += 24) {
      const sm = track.samples[i];
      for (const side of [-1, 1]) {
        const px = sm.x + sm.nx * side * (track.roadHalfWidth + 2.4);
        const pz = sm.z + sm.nz * side * (track.roadHalfWidth + 2.4);
        const pole = new THREE.Group();
        pole.position.set(px, 0, pz);
        pole.rotation.y = Math.atan2(-sm.tx, -sm.tz);
        const mast = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.6, 0.32), darkSteel);
        mast.position.y = 3.8;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 0.28), darkSteel);
        arm.position.set(-side * 1.1, 7.5, 0);
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(1.9, 0.14, 0.2),
          (i / 24) % 2 === 0 ? cyanNeon : magentaNeon,
        );
        strip.position.set(-side * 1.2, 7.34, 0);
        pole.add(mast, arm, strip);
        worldGroup.add(pole);
      }
    }

    // Futuristic Cyber Skyline Monoliths in infield / canyon ridges
    const cyberTowers: Array<[number, number, number]> = [
      [-48, -96, 34],
      [48, -104, 38],
      [142, -168, 46],
      [194, 78, 42],
      [130, 128, 36],
    ];
    for (let idx = 0; idx < cyberTowers.length; idx++) {
      const [tx, tz, th] = cyberTowers[idx];
      if (nearestTrackDist(track, tx, tz) < track.roadHalfWidth + 14) continue;
      const tg = new THREE.Group();
      tg.position.set(tx, -0.4, tz);
      const body = new THREE.Mesh(new THREE.BoxGeometry(10, th, 10), darkSteel);
      body.position.y = th * 0.5;
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(10.3, 0.9, 10.3),
        idx % 2 === 0 ? cyanNeon : magentaNeon,
      );
      trim.position.y = th * 0.86;
      const vertStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, th * 0.82, 10.25),
        idx % 2 === 0 ? magentaNeon : cyanNeon,
      );
      vertStrip.position.y = th * 0.45;
      tg.add(body, trim, vertStrip);
      worldGroup.add(tg);
    }
  } else if (cfg.landmarkStyle === 'valley') {
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.82 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x2c4c38, roughness: 0.72 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6e736c, roughness: 0.88 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffdf99,
      emissive: 0xffa82e,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });
    beaconMats.push(lanternMat);

    // Timber ranger towers & highland stone cairns flanking the valley floor
    const towerSpots: Array<[number, number, number]> = [
      [-46, -88, 16],
      [58, -116, 18],
      [148, -148, 22],
      [190, 86, 17],
      [118, 128, 16],
    ];
    for (const [lx, lz, lh] of towerSpots) {
      if (nearestTrackDist(track, lx, lz) < track.roadHalfWidth + 12) continue;
      const g = new THREE.Group();
      g.position.set(lx, -0.2, lz);
      const base = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 6.8), stoneMat);
      base.position.y = 1.6;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.0, 5.6), timberMat);
      deck.position.y = lh - 3.6;
      for (const sx of [-2.1, 2.1]) {
        for (const sz of [-2.1, 2.1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, lh - 3.2, 0.45), timberMat);
          post.position.set(sx, (lh - 3.2) * 0.5, sz);
          g.add(post);
        }
      }
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.2, 4.6), timberMat);
      cabin.position.y = lh - 1.5;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 3.2, 4), roofMat);
      roof.rotation.y = Math.PI * 0.25;
      roof.position.y = lh + 1.6;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), lanternMat);
      lamp.position.y = lh - 1.4;
      g.add(base, deck, cabin, roof, lamp);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'mesa') {
    const ochreMat = new THREE.MeshStandardMaterial({
      color: 0xa65a2c,
      map: textures.rock.map,
      roughness: 0.9,
      metalness: 0.04,
    });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xc87f44, roughness: 0.85 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, metalness: 0.72, roughness: 0.44 });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xffd27d,
      emissive: 0xff8c1a,
      emissiveIntensity: 1.5,
      roughness: 0.28,
    });
    beaconMats.push(beaconMat);

    // Flat-top stepped badlands buttes & relay masts
    const butteSpots: Array<[number, number, number, number]> = [
      [-56, -108, 16, 26],
      [68, -142, 18, 30],
      [158, -124, 22, 34],
      [182, 82, 19, 28],
      [98, 122, 15, 24],
    ];
    for (const [bx, bz, rad, h] of butteSpots) {
      if (nearestTrackDist(track, bx, bz) < track.roadHalfWidth + rad + 6) continue;
      const bg = new THREE.Group();
      bg.position.set(bx, -0.4, bz);
      const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.82, rad, h * 0.48, 8), ochreMat);
      tier1.position.y = h * 0.24;
      const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.62, rad * 0.78, h * 0.36, 8), ochreMat);
      tier2.position.y = h * 0.66;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.56, rad * 0.62, h * 0.16, 8), capMat);
      cap.position.y = h * 0.92;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 8, 6), steelMat);
      mast.position.y = h + 4;
      const topLight = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), beaconMat);
      topLight.position.y = h + 8.1;
      bg.add(tier1, tier2, cap, mast, topLight);
      worldGroup.add(bg);
    }
  } else if (cfg.landmarkStyle === 'harbor') {
    const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xe6ecea, roughness: 0.68 });
    const tealRoofMat = new THREE.MeshStandardMaterial({ color: 0x0d7b82, roughness: 0.48, metalness: 0.18 });
    const timberPierMat = new THREE.MeshStandardMaterial({ color: 0x6e543a, roughness: 0.84 });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xbafff4,
      emissive: 0x2ce0c8,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    beaconMats.push(beaconMat);

    // Coastal harbor lighthouse + boardwalk pavilions
    const lighthouseSpots: Array<[number, number, number]> = [
      [-52, -96, 28],
      [152, -138, 30],
      [174, 86, 26],
    ];
    for (const [hx, hz, hh] of lighthouseSpots) {
      if (nearestTrackDist(track, hx, hz) < track.roadHalfWidth + 12) continue;
      const hg = new THREE.Group();
      hg.position.set(hx, -0.3, hz);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 7.2, 2.2, 12), timberPierMat);
      base.position.y = 1.1;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, hh, 12), whiteWallMat);
      shaft.position.y = 2.2 + hh * 0.5;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.65, hh * 0.22, 12), tealRoofMat);
      band.position.y = 2.2 + hh * 0.52;
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.4, 10), beaconMat);
      lantern.position.y = 2.2 + hh + 1.6;
      const dome = new THREE.Mesh(new THREE.ConeGeometry(2.8, 3.0, 10), tealRoofMat);
      dome.position.y = 2.2 + hh + 4.8;
      hg.add(base, shaft, band, lantern, dome);
      worldGroup.add(hg);
    }
  } else if (cfg.landmarkStyle === 'desert') {
    const sandRockMat = new THREE.MeshStandardMaterial({ color: 0xc28a52, roughness: 0.92 });
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0x8a5b32, roughness: 0.86 });
    const spots: Array<[number, number, number]> = [[120, -90, 26], [245, -135, 34], [210, 95, 22], [-48, -110, 28]];
    for (const [x, z, h] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 14) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.5, z);
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 8.5, h, 8), sandRockMat);
      spire.position.y = h * 0.5;
      const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 11.2, h * 0.42, 7), shadeMat);
      shoulder.position.set(5.5, h * 0.21, 3.2);
      g.add(spire, shoulder);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'wasteland') {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x5c6658, roughness: 0.94 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f6132, roughness: 0.9 });
    const spots: Array<[number, number, number]> = [[110, -70, 24], [208, 72, 28], [-55, -85, 22]];
    for (const [x, z, h] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 14) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.4, z);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 9.2, h, 14), concreteMat);
      tower.position.y = h * 0.5;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 6.8, 3.2, 14), mossMat);
      collar.position.y = h - 1.2;
      g.add(tower, collar);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'farmland') {
    const barnMat = new THREE.MeshStandardMaterial({ color: 0xa43428, roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x423a36, roughness: 0.86 });
    const siloMat = new THREE.MeshStandardMaterial({ color: 0xbec6cc, metalness: 0.65, roughness: 0.36 });
    const spots: Array<[number, number]> = [[142, -96], [190, 96], [-56, -78]];
    for (const [x, z] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 14) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.2, z);
      const barn = new THREE.Mesh(new THREE.BoxGeometry(16, 10, 24), barnMat);
      barn.position.y = 5;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(14.5, 6.8, 4), roofMat);
      roof.position.y = 13.4;
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(0.95, 1, 1.38);
      const silo = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 22, 12), siloMat);
      silo.position.set(11.5, 11, -5);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(3.8, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), siloMat);
      dome.position.set(11.5, 22, -5);
      g.add(barn, roof, silo, dome);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'mountain') {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6c7580, roughness: 0.82 });
    const domeMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.42, metalness: 0.25 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xffd080, emissive: 0xff9a2e, emissiveIntensity: 2.0 });
    beaconMats.push(beaconMat);
    const spots: Array<[number, number, number]> = [[96, -112, 26], [238, -28, 32], [176, 124, 24]];
    for (const [x, z, h] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 14) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.3, z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 7.8, h, 8), stoneMat);
      base.position.y = h * 0.5;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(5.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
      dome.position.y = h;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 14, 6), stoneMat);
      mast.position.set(0, h + 10, 0);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6), beaconMat);
      lamp.position.set(0, h + 17.2, 0);
      g.add(base, dome, mast, lamp);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'highway') {
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xd8dee4, roughness: 0.55, metalness: 0.2 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc24838, roughness: 0.55 });
    const spots: Array<[number, number, number]> = [[-60, -108, 32], [190, -148, 38], [218, 92, 30]];
    for (const [x, z, h] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 14) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.4, z);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 4.2, h, 10), pylonMat);
      shaft.position.y = h * 0.5;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(3.2, 4.2, 10), redMat);
      cap.position.y = h + 2.1;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.4, h * 0.16, 10), redMat);
      band.position.y = h * 0.62;
      g.add(shaft, band, cap);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'redwood') {
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x4f3022, roughness: 0.96 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1e4d2d, roughness: 0.9 });
    const spots: Array<[number, number, number]> = [[98, -110, 56], [134, 88, 62], [228, -56, 52], [-48, -94, 58]];
    for (const [x, z, h] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 12) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.6, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 4.8, h, 10), barkMat);
      trunk.position.y = h * 0.5;
      const crown1 = new THREE.Mesh(new THREE.ConeGeometry(11, 20, 9), canopyMat);
      crown1.position.y = h * 0.72;
      const crown2 = new THREE.Mesh(new THREE.ConeGeometry(8.5, 18, 9), canopyMat);
      crown2.position.y = h * 0.92;
      g.add(trunk, crown1, crown2);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'gorge') {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x9c462e, roughness: 0.92 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xbd603e, roughness: 0.88 });
    const spots: Array<[number, number, number]> = [[116, -98, 42], [202, 76, 38], [-58, -120, 44]];
    for (const [x, z, h] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 14) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.6, z);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 8.8, h, 7), rockMat);
      pillar.position.y = h * 0.5;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 4.5, 4.5, 7), capMat);
      cap.position.y = h + 1.5;
      g.add(pillar, cap);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'tundra') {
    const iceMat = new THREE.MeshPhysicalMaterial({ color: 0x9bd6f4, roughness: 0.16, metalness: 0.1, transmission: 0.0 });
    const domeMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.5 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0x80ecff, emissive: 0x22c8ff, emissiveIntensity: 2.2 });
    beaconMats.push(beaconMat);
    const spots: Array<[number, number, number]> = [[140, -104, 34], [242, 72, 28], [-54, -84, 30]];
    for (const [x, z, h] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 14) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.4, z);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(7.2, h, 6), iceMat);
      spire.position.y = h * 0.5;
      const pod = new THREE.Mesh(new THREE.SphereGeometry(5.5, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
      pod.position.set(10, 0, 4);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6), beaconMat);
      lamp.position.set(10, 6.2, 4);
      g.add(spire, pod, lamp);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'industrial') {
    const stackMat = new THREE.MeshStandardMaterial({ color: 0x52565c, roughness: 0.85, metalness: 0.3 });
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.62 });
    const hangarMat = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.72, metalness: 0.45 });
    const spots: Array<[number, number]> = [[120, -102], [116, 86], [-52, -92]];
    for (const [x, z] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 14) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.2, z);
      const hangar = new THREE.Mesh(new THREE.BoxGeometry(22, 12, 16), hangarMat);
      hangar.position.y = 6;
      const s1 = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.8, 36, 10), stackMat);
      s1.position.set(-7, 18, -10);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.2, 3.8, 10), hazardMat);
      band.position.set(-7, 30, -10);
      const s2 = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.6, 30, 10), stackMat);
      s2.position.set(3, 15, -10);
      g.add(hangar, s1, band, s2);
      worldGroup.add(g);
    }
  } else if (cfg.landmarkStyle === 'rural') {
    const plasterMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.86 });
    const thatchMat = new THREE.MeshStandardMaterial({ color: 0x7a5c3c, roughness: 0.92 });
    const spots: Array<[number, number]> = [[124, -84], [192, 84], [-48, -76]];
    for (const [x, z] of spots) {
      if (nearestTrackDist(track, x, z) < track.roadHalfWidth + 12) continue;
      const g = new THREE.Group();
      g.position.set(x, -0.2, z);
      const mill = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.6, 20, 10), plasterMat);
      mill.position.y = 10;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(3.4, 4.6, 10), thatchMat);
      cap.position.y = 22.3;
      const cottage = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 8), plasterMat);
      cottage.position.set(9.5, 3, 2);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(7.8, 4.2, 4), thatchMat);
      roof.position.set(9.5, 8.1, 2);
      roof.rotation.y = Math.PI / 4;
      g.add(mill, cap, cottage, roof);
      worldGroup.add(g);
      registerSolidCollider(track, x, z, 5.2, 'building');
    }
  } else if (cfg.landmarkStyle === 'lego' || cfg.landmarkStyle === 'toy') {
    // ---------------------------------------------------------------------
    // v3.6 LEGO / TOY-BLOCK WORLD — Colorful studded plastic bricks, towers & arches
    // ---------------------------------------------------------------------
    const isTown = cfg.landmarkStyle === 'lego';
    const legoPalette = isTown
      ? [0xe62222, 0xfacc15, 0x2563eb, 0x16a34a, 0xf97316, 0xffffff]
      : [0xfacc15, 0xef4444, 0x2563eb, 0x22c55e, 0xf97316, 0xa855f7];
    const plasticMats = legoPalette.map(
      (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.28, metalness: 0.04 }),
    );
    const studGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.42, 10);
    const studTransforms: Array<{ x: number; y: number; z: number; matIdx: number }> = [];

    const addBrickBlock = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      matIdx: number,
      colsX = 2,
      colsZ = 2,
      parent: THREE.Object3D = worldGroup,
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasticMats[matIdx % plasticMats.length]);
      m.position.set(x, y, z);
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = true;
      parent.add(m);
      for (let ix = 0; ix < colsX; ix++) {
        for (let iz = 0; iz < colsZ; iz++) {
          const sx = x + ((ix + 0.5) / colsX - 0.5) * w * 0.82;
          const sz = z + ((iz + 0.5) / colsZ - 0.5) * d * 0.82;
          studTransforms.push({ x: sx, y: y + h * 0.5 + 0.21, z: sz, matIdx: matIdx % plasticMats.length });
        }
      }
    };

    // Place bright brick buildings/mesas all around the track perimeter
    for (let i = 0; i < track.samples.length; i += 14) {
      const sm = track.samples[i];
      for (const side of [-1, 1]) {
        const dist = track.roadHalfWidth + 24 + ((i * 7 + (side > 0 ? 11 : 3)) % 22);
        const bx = sm.x + sm.nx * side * dist;
        const bz = sm.z + sm.nz * side * dist;
        if (nearestTrackDist(track, bx, bz) < track.roadHalfWidth + 16) continue;
        // Clear roundabout zones
        if (track.roundabouts.some((rb) => Math.hypot(bx - rb.x, bz - rb.z) < rb.outerRadius + 10)) continue;

        const stories = 1 + ((i + (side > 0 ? 1 : 2)) % (isTown ? 4 : 3));
        let curY = 0;
        const baseW = 7.5 + ((i * 3) % 5);
        const baseD = 7.5 + ((i * 5) % 4);
        for (let s = 0; s < stories; s++) {
          const bh = 4.2 + (isTown ? 1.0 : 1.8);
          const shrink = 1 - s * 0.1;
          const colorIdx = (i + s * 2 + (side > 0 ? 1 : 0)) % legoPalette.length;
          addBrickBlock(bx, curY + bh * 0.5, bz, baseW * shrink, bh, baseD * shrink, colorIdx, 2, 2);
          curY += bh;
        }
        registerSolidCollider(track, bx, bz, Math.max(baseW, baseD) * 0.52, 'brick');
      }
    }

    // Giant studded brick archways straddling straightaway sectors (pillars registered as solid!)
    for (const rel of [0.16, 0.78]) {
      const am = sampleTrackAt(track, rel * track.totalLength);
      if (track.roundabouts.some((rb) => Math.hypot(am.x - rb.x, am.z - rb.z) < rb.outerRadius + 18)) continue;
      const archG = new THREE.Group();
      archG.position.set(am.x, 0, am.z);
      archG.rotation.y = Math.atan2(-am.tx, -am.tz);
      const span = track.roadHalfWidth + 3.2;
      const pMat = plasticMats[rel < 0.5 ? 0 : 2];
      const topMat = plasticMats[1];
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 11.5, 3.2), pMat);
        pillar.position.set(side * span, 5.75, 0);
        pillar.castShadow = !isSoftwareGl;
        archG.add(pillar);
        registerSolidCollider(
          track,
          am.x + am.nx * side * span,
          am.z + am.nz * side * span,
          2.1,
          'brick',
        );
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 4.2, 2.8, 3.6), topMat);
      beam.position.y = 12.2;
      archG.add(beam);
      // Giant studs on top of the brick arch beam
      for (let sx = -span; sx <= span; sx += 3.2) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.9, 10), plasticMats[0]);
        st.position.set(sx, 14.0, 0);
        archG.add(st);
      }
      worldGroup.add(archG);
    }

    // Batch ALL tiny decorative studs into 1 InstancedMesh per color (zero extra draw-call bloat!)
    const buckets: THREE.Matrix4[][] = legoPalette.map(() => []);
    const sDummy = new THREE.Object3D();
    for (const st of studTransforms) {
      sDummy.position.set(st.x, st.y, st.z);
      sDummy.rotation.set(0, 0, 0);
      sDummy.scale.set(1, 1, 1);
      sDummy.updateMatrix();
      buckets[st.matIdx].push(sDummy.matrix.clone());
    }
    buckets.forEach((mats, idx) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(studGeo, plasticMats[idx], mats.length);
      inst.castShadow = false;
      for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]);
      inst.computeBoundingSphere();
      worldGroup.add(inst);
    });
  } else if (cfg.landmarkStyle === 'cartoon') {
    // ---------------------------------------------------------------------
    // v3.6 TOON ISLAND — Cheerful stylized cottages, giant striped beach umbrellas & lighthouse
    // ---------------------------------------------------------------------
    const colors = [0xff595e, 0xffca3a, 0x1982c4, 0x8ac926, 0xff924c];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    for (let i = 0; i < track.samples.length; i += 18) {
      const sm = track.samples[i];
      for (const side of [-1, 1]) {
        const dist = track.roadHalfWidth + 19 + ((i * 5) % 16);
        const ux = sm.x + sm.nx * side * dist;
        const uz = sm.z + sm.nz * side * dist;
        if (nearestTrackDist(track, ux, uz) < track.roadHalfWidth + 14) continue;
        if (track.roundabouts.some((rb) => Math.hypot(ux - rb.x, uz - rb.z) < rb.outerRadius + 8)) continue;

        if (i % 36 === 0) {
          // Cute cartoon coastal cottage
          const houseG = new THREE.Group();
          houseG.position.set(ux, 0, uz);
          houseG.rotation.y = (i * 0.7) % (Math.PI * 2);
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(7.2, 5.2, 6.2),
            new THREE.MeshStandardMaterial({ color: 0xfff8e7, roughness: 0.62 }),
          );
          body.position.y = 2.6;
          const roof = new THREE.Mesh(
            new THREE.ConeGeometry(5.8, 3.8, 4),
            new THREE.MeshStandardMaterial({ color: colors[(i + side + 10) % colors.length], roughness: 0.45 }),
          );
          roof.position.y = 7.0;
          roof.rotation.y = Math.PI / 4;
          houseG.add(body, roof);
          worldGroup.add(houseG);
          registerSolidCollider(track, ux, uz, 4.2, 'building');
        } else {
          // Giant colorful cartoon beach umbrella
          const umbG = new THREE.Group();
          umbG.position.set(ux, 0, uz);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 7.2, 8), poleMat);
          pole.position.y = 3.6;
          const canopy = new THREE.Mesh(
            new THREE.ConeGeometry(5.0, 2.2, 8),
            new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.38 }),
          );
          canopy.position.y = 6.9;
          const finial = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), whiteMat);
          finial.position.y = 8.1;
          umbG.add(pole, canopy, finial);
          worldGroup.add(umbG);
          registerSolidCollider(track, ux, uz, 1.0, 'pole');
        }
      }
    }
  } else if (
    cfg.landmarkStyle === 'f1' ||
    cfg.landmarkStyle === 'f1-tech' ||
    cfg.landmarkStyle === 'f1-night'
  ) {
    // ---------------------------------------------------------------------
    // v3.6 F1 GRAND PRIX CIRCUITS — Grandstands, floodlights, paddock & DRS arches
    // ---------------------------------------------------------------------
    const isNight = cfg.landmarkStyle === 'f1-night';
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: isNight ? 0x0f172a : cfg.landmarkStyle === 'f1' ? 0xdc2626 : 0x1e293b,
      roughness: 0.42,
      metalness: 0.35,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.32 });
    const seatRedMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.65 });
    const seatBlueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65 });
    const floodMat = new THREE.MeshStandardMaterial({
      color: 0xf0f9ff,
      emissive: isNight ? 0x38bdf8 : 0xfff8dc,
      emissiveIntensity: isNight ? 3.2 : 0.7,
      roughness: 0.15,
    });
    beaconMats.push(floodMat);

    // Towering spectator grandstands facing the main straight & key sweeping sectors
    const standSpots = [
      { sRel: 0.01, side: 1, len: 46 },
      { sRel: 0.01, side: -1, len: 42 },
      { sRel: 0.45, side: 1, len: 38 },
      { sRel: 0.82, side: -1, len: 38 },
    ];
    for (const sp of standSpots) {
      const sm = sampleTrackAt(track, sp.sRel * track.totalLength);
      const dist = track.roadHalfWidth + 16.5;
      const gx = sm.x + sm.nx * sp.side * dist;
      const gz = sm.z + sm.nz * sp.side * dist;
      if (track.roundabouts.some((rb) => Math.hypot(gx - rb.x, gz - rb.z) < rb.outerRadius + 12)) continue;
      const g = new THREE.Group();
      g.position.set(gx, 0, gz);
      g.rotation.y = Math.atan2(-sm.tx, -sm.tz) + (sp.side > 0 ? 0 : Math.PI);
      const base = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.2, sp.len), concreteMat);
      base.position.y = 1.1;
      const tier1 = new THREE.Mesh(new THREE.BoxGeometry(8.5, 3.0, sp.len - 2), seatRedMat);
      tier1.position.set(1.0, 3.5, 0);
      const tier2 = new THREE.Mesh(new THREE.BoxGeometry(6.5, 3.2, sp.len - 2), seatBlueMat);
      tier2.position.set(2.4, 6.2, 0);
      const tier3 = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.4, sp.len - 2), seatRedMat);
      tier3.position.set(3.6, 8.9, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.75, sp.len + 1.5), canopyMat);
      roof.position.set(0.2, 12.6, 0);
      roof.castShadow = !isSoftwareGl;
      g.add(base, tier1, tier2, tier3, roof);
      worldGroup.add(g);
      registerSolidCollider(track, gx, gz, 8.2, 'building');
    }

    // Stadium floodlight towers framing F1 night/day circuits & around every 360° carousel
    const poleGeo = new THREE.CylinderGeometry(0.32, 0.52, 18.5, 8);
    const headGeo = new THREE.BoxGeometry(4.2, 1.4, 0.6);
    const poleMats: THREE.Matrix4[] = [];
    const headMats: THREE.Matrix4[] = [];
    const fDummy = new THREE.Object3D();
    for (const rb of track.roundabouts) {
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const px = rb.x + Math.cos(ang) * (rb.outerRadius + 4.2);
        const pz = rb.z + Math.sin(ang) * (rb.outerRadius + 4.2);
        // Don't drop a pole right in the middle of the entry/exit road!
        if (nearestTrackDist(track, px, pz) < track.roadHalfWidth + 1.8) continue;
        fDummy.position.set(px, 9.25, pz);
        fDummy.rotation.set(0, -ang + Math.PI / 2, 0);
        fDummy.scale.set(1, 1, 1);
        fDummy.updateMatrix();
        poleMats.push(fDummy.matrix.clone());
        fDummy.position.set(px, 18.8, pz);
        fDummy.updateMatrix();
        headMats.push(fDummy.matrix.clone());
        registerSolidCollider(track, px, pz, 0.9, 'pole');
      }
    }
    if (poleMats.length > 0) {
      const pInst = new THREE.InstancedMesh(poleGeo, steelMat, poleMats.length);
      const hInst = new THREE.InstancedMesh(headGeo, floodMat, headMats.length);
      for (let i = 0; i < poleMats.length; i++) {
        pInst.setMatrixAt(i, poleMats[i]);
        hInst.setMatrixAt(i, headMats[i]);
      }
      pInst.computeBoundingSphere();
      hInst.computeBoundingSphere();
      worldGroup.add(pInst, hInst);
    }

    // Illuminated Marina skyline towers for Marina Night F1
    if (isNight) {
      const towerMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.72 });
      const glowCyan = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 2.2,
      });
      beaconMats.push(glowCyan);
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        const dist = 210 + (i % 3) * 45;
        const tx = cfg.center.x + Math.cos(ang) * dist;
        const tz = cfg.center.z + Math.sin(ang) * dist;
        if (nearestTrackDist(track, tx, tz) < track.roadHalfWidth + 24) continue;
        const th = 38 + (i % 4) * 20;
        const tw = 16 + (i % 3) * 7;
        const b = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw), towerMat);
        b.position.set(tx, th * 0.5, tz);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.3, 1.4, tw + 0.3), glowCyan);
        strip.position.set(tx, th * 0.82, tz);
        worldGroup.add(b, strip);
      }
    }
  }

  // -------------------------------------------------------------------------
  // v3.6: HERO CENTRAL MONUMENT inside EVERY map's 360° roundabout island!
  // -------------------------------------------------------------------------
  for (const rb of track.roundabouts) {
    const mg = new THREE.Group();
    mg.position.set(rb.x, 0.44, rb.z);
    if (rb.style === 'lego') {
      // Colorful interlocking studded LEGO castle tower monument
      const redM = new THREE.MeshStandardMaterial({ color: 0xe62222, roughness: 0.28 });
      const yelM = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28 });
      const bluM = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.28 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(rb.islandRadius * 0.9, 3.2, rb.islandRadius * 0.9), bluM);
      base.position.y = 1.6;
      const mid = new THREE.Mesh(new THREE.BoxGeometry(rb.islandRadius * 0.62, 4.4, rb.islandRadius * 0.62), yelM);
      mid.position.y = 5.4;
      const top = new THREE.Mesh(new THREE.BoxGeometry(rb.islandRadius * 0.38, 3.6, rb.islandRadius * 0.38), redM);
      top.position.y = 9.4;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(rb.islandRadius * 0.34, 4.2, 4), redM);
      spire.position.y = 13.2;
      spire.rotation.y = Math.PI / 4;
      mg.add(base, mid, top, spire);
    } else if (rb.style === 'cartoon') {
      // Bold striped cartoon lighthouse monument
      const rMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.38 });
      const wMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38 });
      const gMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.9 });
      beaconMats.push(gMat);
      for (let tier = 0; tier < 4; tier++) {
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(2.6 - tier * 0.32, 3.0 - tier * 0.32, 2.8, 12),
          tier % 2 === 0 ? rMat : wMat,
        );
        cyl.position.y = 1.4 + tier * 2.8;
        mg.add(cyl);
      }
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.65, 12, 10), gMat);
      lamp.position.y = 12.6;
      mg.add(lamp);
    } else if (rb.style === 'f1') {
      // Sleek Grand Prix sculpted chrome halo torus + red FIA apex plinth
      const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.16 });
      const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.25 });
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(rb.islandRadius * 0.56, rb.islandRadius * 0.68, 1.8, 24), redMat);
      plinth.position.y = 0.9;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rb.islandRadius * 0.42, 0.72, 12, 28), chromeMat);
      ring.position.y = 6.2;
      ring.rotation.x = Math.PI * 0.18;
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 0), redMat);
      core.position.y = 6.2;
      mg.add(plinth, ring, core);
    } else {
      // Classic sculpted stone plaza fountain / obelisk monument
      const stoneM = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.82 });
      const accentM = new THREE.MeshStandardMaterial({ color: cfg.waterShallowColor, roughness: 0.22, metalness: 0.35 });
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(rb.islandRadius * 0.52, rb.islandRadius * 0.58, 1.2, 16), stoneM);
      basin.position.y = 0.6;
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(rb.islandRadius * 0.42, rb.islandRadius * 0.42, 1.32, 16), accentM);
      pool.position.y = 0.64;
      const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 1.35, 8.2, 4), stoneM);
      obelisk.position.y = 5.0;
      obelisk.rotation.y = Math.PI / 4;
      mg.add(basin, pool, obelisk);
    }
    worldGroup.add(mg);
  }

  return beaconMats;
}

export function buildMotorsportGantry(
  track: TrackData,
  isSoftwareGl: boolean,
): THREE.Group {
  const finish = sampleTrackAt(track, 28);
  const rw = track.roadHalfWidth;
  const g = new THREE.Group();
  g.position.set(finish.x, 0, finish.z);
  g.rotation.y = Math.atan2(-finish.tx, -finish.tz);

  // Flush checkered start/finish line is rendered directly on the asphalt in roadSurface.ts at s=28.

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x242a36, metalness: 0.88, roughness: 0.28 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.88 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xff5a00, metalness: 0.35, roughness: 0.35 });

  const towerH = 9.8;
  const postGeo = new THREE.CylinderGeometry(0.12, 0.12, towerH, 8);
  const hBarGeo = new THREE.BoxGeometry(1.15, 0.1, 0.1);
  const strutGeo = new THREE.BoxGeometry(0.1, 0.1, 1.55);
  const legInst = new THREE.InstancedMesh(postGeo, steelMat, 8);
  const hBarInst = new THREE.InstancedMesh(hBarGeo, steelMat, 20);
  const strutInst = new THREE.InstancedMesh(strutGeo, steelMat, 20);
  legInst.castShadow = !isSoftwareGl;
  const dummy = new THREE.Object3D();
  let li = 0;
  let hi = 0;
  let si = 0;

  for (const side of [-1, 1]) {
    const cx = side * (rw + 1.65);
    const footing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 2.2), concreteMat);
    footing.position.set(cx, 0.4, 0);
    footing.receiveShadow = true;
    g.add(footing);

    for (const ox of [-0.55, 0.55]) {
      for (const oz of [-0.55, 0.55]) {
        dummy.position.set(cx + ox, towerH * 0.5 + 0.6, oz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        legInst.setMatrixAt(li++, dummy.matrix);
      }
    }

    for (let y = 1.6; y <= 9.2; y += 1.9) {
      for (const oz of [-0.55, 0.55]) {
        dummy.position.set(cx, y, oz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        hBarInst.setMatrixAt(hi++, dummy.matrix);

        dummy.position.set(cx, y - 0.85, oz);
        dummy.rotation.set(0, 0, 0.62 * (y % 3.8 > 1 ? 1 : -1));
        dummy.updateMatrix();
        strutInst.setMatrixAt(si++, dummy.matrix);
      }
    }
  }
  legInst.count = li;
  hBarInst.count = hi;
  strutInst.count = si;
  legInst.computeBoundingSphere();
  hBarInst.computeBoundingSphere();
  strutInst.computeBoundingSphere();
  g.add(legInst, hBarInst, strutInst);

  const spanLen = rw * 2 + 4.6;
  for (const oy of [7.8, 10.0]) {
    for (const oz of [-0.6, 0.6]) {
      const chord = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, spanLen, 8).rotateZ(Math.PI / 2), steelMat);
      chord.position.set(0, oy, oz);
      g.add(chord);
    }
  }

  const bannerTex = createGantryBannerTexture(track.mapConfig);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    emissiveMap: bannerTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.52,
    roughness: 0.42,
    metalness: 0.12,
  });
  const bannerBox = new THREE.Mesh(
    new THREE.BoxGeometry(rw * 2 + 2.4, 2.15, 0.96),
    [steelMat, steelMat, orangeMat, steelMat, bannerMat, bannerMat],
  );
  bannerBox.position.set(0, 8.9, 0);
  bannerBox.castShadow = !isSoftwareGl;
  g.add(bannerBox);

  const podMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff1e00,
    emissiveIntensity: 3.0,
    roughness: 0.15,
  });
  const housing = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.72, 0.56), steelMat);
  housing.position.set(0, 7.35, 0.35);
  g.add(housing);
  for (let i = -2; i <= 2; i++) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 12).rotateX(Math.PI / 2), podMat);
    lamp.position.set(i * 1.05, 7.35, 0.64);
    g.add(lamp);
  }

  const floodMat = new THREE.MeshStandardMaterial({
    color: 0xe3dacb,
    emissive: 0xead8be,
    emissiveIntensity: 1.35,
  });
  for (const fx of [-7.5, -2.5, 2.5, 7.5]) {
    const lampHead = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 0.55), steelMat);
    lampHead.position.set(fx, 10.45, 0.45);
    lampHead.rotation.x = 0.45;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.24), floodMat);
    face.position.set(fx, 10.38, 0.72);
    face.rotation.x = 0.45;
    g.add(lampHead, face);
  }

  return g;
}

function createSectorBannerTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#111520';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#ff5a00';
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillRect(0, 88, 512, 8);
  ctx.fillStyle = '#e2e6ef';
  ctx.font = 'italic 900 44px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Adds instanced motorsport track dressing along curves, straights & river approaches:
 * - Corner chevron boards on high-curvature turns
 * - Stacked rubber tire barriers along outer corner apexes
 * - Trackside catch-fence posts & rails
 * - 150m / 100m / 50m river crossing approach markers
 * - Glowing LED apex bollards
 * - Mid-circuit sector timing arch
 */
export function buildRoadsideMotorsportProps(
  track: TrackData,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
): THREE.MeshStandardMaterial[] {
  const extraBeacons: THREE.MeshStandardMaterial[] = [];
  const rw = track.roadHalfWidth;
  const n = track.samples.length;
  const dummy = new THREE.Object3D();

  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b4354, metalness: 0.72, roughness: 0.42 });
  const bollardGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffaa00,
    emissive: 0xff6200,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });
  extraBeacons.push(bollardGlowMat);

  const bollardPositions: Array<{ x: number; z: number }> = [];

  for (let i = 0; i < n; i += 4) {
    const prev = track.samples[(i - 2 + n) % n];
    const sm = track.samples[i];
    const next = track.samples[(i + 2) % n];
    const cross = prev.tx * next.tz - prev.tz * next.tx; // turn sign + sharpness
    const curv = Math.abs(cross);

    if (curv > 0.085) {
      const outerSide = cross > 0 ? 1 : -1;
      bollardPositions.push({
        x: sm.x - sm.nx * outerSide * (rw + 1.35),
        z: sm.z - sm.nz * outerSide * (rw + 1.35),
      });
    }
  }

  // Emit emissive LED apex flare bollards along inner apexes
  if (bollardPositions.length > 0) {
    const bStemGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.9, 8);
    const bTipGeo = new THREE.SphereGeometry(0.16, 8, 6);
    const stemInst = new THREE.InstancedMesh(bStemGeo, postMat, bollardPositions.length);
    const tipInst = new THREE.InstancedMesh(bTipGeo, bollardGlowMat, bollardPositions.length);
    bollardPositions.forEach((bp, idx) => {
      dummy.position.set(bp.x, 0.45, bp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stemInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(bp.x, 0.98, bp.z);
      dummy.updateMatrix();
      tipInst.setMatrixAt(idx, dummy.matrix);
    });
    stemInst.computeBoundingSphere();
    tipInst.computeBoundingSphere();
    worldGroup.add(stemInst, tipInst);
  }

  // River approach warning marker boards (150m / 100m / 50m style)
  for (const rv of track.rivers) {
    for (const dBack of [22, 40, 58]) {
      const mS = (rv.s - dBack + track.totalLength) % track.totalLength;
      const ms = sampleTrackAt(track, mS);
      const yaw = Math.atan2(-ms.tx, -ms.tz);
      for (const side of [-1, 1]) {
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 1.35, 0.92),
          new THREE.MeshStandardMaterial({
            color: dBack === 22 ? 0xff3b30 : dBack === 40 ? 0xffaa00 : 0x38bdf8,
            emissive: dBack === 22 ? 0x66120a : dBack === 40 ? 0x664000 : 0x0b3a54,
            emissiveIntensity: 0.45,
            roughness: 0.42,
          }),
        );
        board.position.set(
          ms.x + ms.nx * side * (rw + 2.2),
          1.35,
          ms.z + ms.nz * side * (rw + 2.2),
        );
        board.rotation.y = yaw;
        worldGroup.add(board);
      }
    }
  }

  // Halfway overhead timing gantry
  const mid = sampleTrackAt(track, track.totalLength * 0.5);
  const arch = new THREE.Group();
  arch.position.set(mid.x, 0, mid.z);
  arch.rotation.y = Math.atan2(-mid.tx, -mid.tz);
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x202633, metalness: 0.85, roughness: 0.32 });
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 9.2, 0.85), steelMat);
    leg.position.set(side * (rw + 1.9), 4.6, 0);
    leg.castShadow = !isSoftwareGl;
    arch.add(leg);
  }
  const sBannerMat = new THREE.MeshStandardMaterial({
    map: createSectorBannerTexture(`HALFWAY  ·  ${track.mapConfig.name}`),
    roughness: 0.42,
  });
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(rw * 2 + 4.4, 1.85, 0.82),
    [steelMat, steelMat, steelMat, steelMat, sBannerMat, sBannerMat],
  );
  beam.position.y = 8.4;
  arch.add(beam);
  worldGroup.add(arch);

  return extraBeacons;
}
