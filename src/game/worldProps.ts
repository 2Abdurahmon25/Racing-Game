import * as THREE from 'three';
import { MapConfig } from './maps';
import { applyFresnelAndSSS } from './shaders';
import { applyCanyonStrataShader, nearestTrackDist } from './terrain';
import { GameTextures } from './textures';
import { TrackData, sampleTrackAt } from './track';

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

  ctx.font = '700 30px "Barlow Condensed", Arial, sans-serif';
  ctx.fillStyle = '#ff9c3a';
  ctx.fillText(`${cfg.name}  ·  ${cfg.subtitle.toUpperCase()}`, 512, 136);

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

  for (const p of track.props) {
    let obj: THREE.Group;
    if (cfg.id === 'alpine-circuit' || cfg.id === 'emerald-valley') {
      obj = buildAlpinePineTree(trunkMat, pineMat, cfg.id === 'emerald-valley' ? pineMat : frostMat, p.variant, !isSoftwareGl);
    } else {
      const usePalm = cfg.id === 'obsidian-coast' || cfg.id === 'neon-district' || cfg.id === 'jade-harbor'
        ? (p.variant !== 0 || p.kind === 'palm')
        : p.kind === 'palm';
      obj = usePalm
        ? buildRealisticPalmTree(trunkMat, frondMat, dateMat, frondGeo, p.variant, !isSoftwareGl)
        : buildRealisticSaguaro(cactusMat, flowerMat, saguaroTrunkGeo, p.variant, !isSoftwareGl);
    }
    obj.position.set(p.x, -0.05, p.z);
    obj.rotation.y = p.rotation;
    obj.scale.setScalar(p.scale);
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
      cfg.id === 'alpine-circuit'
        ? 0x7c8d9e
        : cfg.id === 'neon-district'
        ? 0x28434a
        : cfg.id === 'emerald-valley'
        ? 0x2e6f3b
        : cfg.id === 'jade-harbor'
        ? 0x2d6e5a
        : cfg.id === 'amber-mesa'
        ? 0x7a5b32
        : cfg.id === 'obsidian-coast'
        ? 0x3b5944
        : cfg.id === 'golden-dunes'
        ? 0x9b8c4e
        : 0x6b7048,
    roughness: 0.92,
    metalness: 0.0,
  });
  const reedMat = new THREE.MeshStandardMaterial({
    color: cfg.id === 'alpine-circuit' ? 0x6e8592 : cfg.id === 'emerald-valley' ? 0x357a38 : 0x4b7f36,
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

  const tileSize = 1.45;
  const cols = Math.floor((rw * 2) / tileSize);
  const blackTile = new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.56 });
  const whiteTile = new THREE.MeshStandardMaterial({ color: 0xcfcfd4, roughness: 0.56 });
  const tileGeo = new THREE.BoxGeometry(tileSize, 0.03, tileSize);
  const totalTiles = cols * 2;
  const whiteInst = new THREE.InstancedMesh(tileGeo, whiteTile, totalTiles);
  const blackInst = new THREE.InstancedMesh(tileGeo, blackTile, totalTiles);
  const dummy = new THREE.Object3D();
  let wi = 0;
  let bi = 0;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < cols; col++) {
      dummy.position.set(-rw + tileSize * (col + 0.5) + 0.55, 0.068, (row - 0.5) * tileSize);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      if ((row + col) % 2 === 0) whiteInst.setMatrixAt(wi++, dummy.matrix);
      else blackInst.setMatrixAt(bi++, dummy.matrix);
    }
  }
  whiteInst.count = wi;
  blackInst.count = bi;
  whiteInst.computeBoundingSphere();
  blackInst.computeBoundingSphere();
  g.add(whiteInst, blackInst);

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
    roughness: 0.42,
    metalness: 0.15,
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

function createChevronTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#ffaa00';
  ctx.beginPath();
  ctx.moveTo(22, 10);
  ctx.lineTo(74, 10);
  ctx.lineTo(116, 64);
  ctx.lineTo(74, 118);
  ctx.lineTo(22, 118);
  ctx.lineTo(64, 64);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.9, metalness: 0.04 });
  const chevronMat = new THREE.MeshStandardMaterial({
    map: createChevronTexture(),
    roughness: 0.45,
    metalness: 0.1,
  });
  const bollardGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffaa00,
    emissive: 0xff6200,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });
  extraBeacons.push(bollardGlowMat);

  const chevronPositions: Array<{ x: number; z: number; yaw: number }> = [];
  const tireStackPositions: Array<{ x: number; z: number; yaw: number }> = [];
  const fencePostPositions: Array<{ x: number; z: number; yaw: number }> = [];
  const bollardPositions: Array<{ x: number; z: number }> = [];

  for (let i = 0; i < n; i += 3) {
    const prev = track.samples[(i - 2 + n) % n];
    const sm = track.samples[i];
    const next = track.samples[(i + 2) % n];
    const cross = prev.tx * next.tz - prev.tz * next.tx; // turn sign + sharpness
    const curv = Math.abs(cross);
    const yaw = Math.atan2(-sm.tx, -sm.tz);

    if (curv > 0.065) {
      const outerSide = cross > 0 ? 1 : -1;
      // Place striped chevron boards & stacked tire barriers outside sharp bends
      if (i % 6 === 0) {
        chevronPositions.push({
          x: sm.x + sm.nx * outerSide * (rw + 2.45),
          z: sm.z + sm.nz * outerSide * (rw + 2.45),
          yaw: yaw + (outerSide > 0 ? Math.PI * 0.12 : -Math.PI * 0.12),
        });
      }
      tireStackPositions.push({
        x: sm.x + sm.nx * outerSide * (rw + 1.75),
        z: sm.z + sm.nz * outerSide * (rw + 1.75),
        yaw,
      });
      bollardPositions.push({
        x: sm.x - sm.nx * outerSide * (rw + 1.35),
        z: sm.z - sm.nz * outerSide * (rw + 1.35),
      });
    } else if (i % 9 === 0) {
      // Catch-fence posts flanking straights
      for (const side of [-1, 1]) {
        fencePostPositions.push({
          x: sm.x + sm.nx * side * (rw + 2.85),
          z: sm.z + sm.nz * side * (rw + 2.85),
          yaw,
        });
      }
    }
  }

  // Emit corner chevron boards + posts
  if (chevronPositions.length > 0) {
    const chGeo = new THREE.BoxGeometry(1.5, 1.3, 0.14);
    const pGeo = new THREE.CylinderGeometry(0.08, 0.09, 2.2, 6);
    const chInst = new THREE.InstancedMesh(chGeo, chevronMat, chevronPositions.length);
    const pInst = new THREE.InstancedMesh(pGeo, postMat, chevronPositions.length);
    chevronPositions.forEach((cp, idx) => {
      dummy.position.set(cp.x, 1.8, cp.z);
      dummy.rotation.set(0, cp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(cp.x, 1.0, cp.z);
      dummy.updateMatrix();
      pInst.setMatrixAt(idx, dummy.matrix);
    });
    chInst.computeBoundingSphere();
    pInst.computeBoundingSphere();
    worldGroup.add(chInst, pInst);
  }

  // Emit stacked rubber tire impact barriers (2-high stacks)
  if (tireStackPositions.length > 0) {
    const tireGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.44, 12);
    const tInst = new THREE.InstancedMesh(tireGeo, tireMat, tireStackPositions.length * 2);
    tInst.receiveShadow = true;
    tInst.castShadow = !isSoftwareGl;
    let ti = 0;
    for (const tp of tireStackPositions) {
      for (const layer of [0, 1]) {
        dummy.position.set(tp.x, 0.22 + layer * 0.46, tp.z);
        dummy.rotation.set(0, tp.yaw + layer * 0.4, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tInst.setMatrixAt(ti++, dummy.matrix);
      }
    }
    tInst.count = ti;
    tInst.computeBoundingSphere();
    worldGroup.add(tInst);
  }

  // Emit catch-fence steel posts & horizontal guardrail bars along straights
  if (fencePostPositions.length > 0) {
    const fPostGeo = new THREE.BoxGeometry(0.14, 2.35, 0.14);
    const fRailGeo = new THREE.BoxGeometry(0.12, 0.34, 4.4);
    const fPostInst = new THREE.InstancedMesh(fPostGeo, postMat, fencePostPositions.length);
    const fRailInst = new THREE.InstancedMesh(
      fRailGeo,
      new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.78, roughness: 0.36 }),
      fencePostPositions.length,
    );
    fencePostPositions.forEach((fp, idx) => {
      dummy.position.set(fp.x, 1.12, fp.z);
      dummy.rotation.set(0, fp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fPostInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(fp.x, 0.72, fp.z);
      dummy.updateMatrix();
      fRailInst.setMatrixAt(idx, dummy.matrix);
    });
    fPostInst.computeBoundingSphere();
    fRailInst.computeBoundingSphere();
    worldGroup.add(fPostInst, fRailInst);
  }

  // Emit emissive LED apex flare bollards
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

  // Mid-circuit overhead Sector 2 timing arch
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
    map: createSectorBannerTexture(`SECTOR 02  ·  ${track.mapConfig.name}`),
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
