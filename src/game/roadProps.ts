import * as THREE from 'three';
import { getRoadProfile, GuardrailStyle } from './roadProfiles';
import { sampleTerrainHeight } from './terrain';
import { GameTextures } from './textures';
import { TrackData, sampleTrackAt } from './track';

/**
 * Salmon Drift v3.5 — Curvature-aware AAA road infrastructure & architectural structures:
 *  - Profiled extruded guardrails (corrugated steel W-beam, tapered concrete Jersey barrier,
 *    rural split-rail timber fence, dressed stone alpine parapet) with end terminals & reflectors
 *  - Recessed storm drain grates, embossed manhole covers, expansion joints & km markers
 *  - Biome-matched shoulder debris (loose gravel, sand drift tufts, leaf litter, snow slush)
 *  - Corner skid-mark arcs, tar repair seams & clustered roadwork cones
 *  - High-contrast 256px chevron boards, speed limit & sharp curve warning signs
 *  - Sector timing gantries & green overhead highway sign bridges
 *  - Arched barrel-vault tunnels with wing walls, ribbed rings, jet fans & clearance signs
 *  - Girder skybridges/overpasses with flared piers, footings, parapets, railings & lights
 */

function createChevronTexture(accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 28;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(58, 24);
  ctx.lineTo(124, 80);
  ctx.lineTo(58, 136);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(138, 24);
  ctx.lineTo(204, 80);
  ctx.lineTo(138, 136);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createHazardStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#f5b31a';
  for (let x = -64; x < 320; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 30, 64);
    ctx.lineTo(x + 58, 0);
    ctx.lineTo(x + 28, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = 4;
  return tex;
}

function createSectorBannerTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#111622';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillRect(0, 88, 512, 8);
  ctx.fillStyle = '#f2f5fa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 900 40px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.fillText(label, 256, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createKmMarkerTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#14532d';
  ctx.fillRect(0, 0, 96, 128);
  ctx.strokeStyle = '#e5ece8';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 86, 118);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('KM', 48, 36);
  ctx.font = '900 36px monospace';
  ctx.fillText(label, 48, 86);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function isNearRiver(track: TrackData, x: number, z: number, pad = 16): boolean {
  for (const rv of track.rivers) {
    const dx = x - rv.x;
    const dz = z - rv.z;
    const along = Math.abs(dx * rv.tx + dz * rv.tz);
    const lat = Math.abs(dx * rv.nx + dz * rv.nz);
    if (along < rv.riverWidth * 0.5 + pad && lat < track.roadHalfWidth + 16) return true;
  }
  return false;
}

function isNearShortcut(track: TrackData, x: number, z: number, pad = 10): boolean {
  const sc = track.shortcut;
  if (!sc) return false;
  const minSq = (sc.roadHalfWidth + pad) * (sc.roadHalfWidth + pad);
  for (const pt of sc.samples) {
    const dx = x - pt.x;
    const dz = z - pt.z;
    if (dx * dx + dz * dz < minSq) return true;
  }
  return false;
}

/**
 * Extruded corrugated steel W-beam cross-section along local Z axis.
 */
function createWBeamGeometry(length: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Cross-section in XY (X = lateral depth, Y = height)
  s.moveTo(-0.04, -0.17);
  s.lineTo(0.06, -0.10);
  s.lineTo(-0.02, 0.0);
  s.lineTo(0.06, 0.10);
  s.lineTo(-0.04, 0.17);
  s.lineTo(-0.09, 0.15);
  s.lineTo(0.01, 0.09);
  s.lineTo(-0.07, 0.0);
  s.lineTo(0.01, -0.09);
  s.lineTo(-0.09, -0.15);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: length,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Extruded tapered concrete Jersey barrier cross-section along local Z axis.
 */
function createJerseyBarrierGeometry(length: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Classic F-shape safety barrier silhouette centered at X=0, base at Y=0
  s.moveTo(-0.34, 0.0);
  s.lineTo(0.34, 0.0);
  s.lineTo(0.34, 0.16);
  s.lineTo(0.18, 0.36);
  s.lineTo(0.11, 0.90);
  s.lineTo(0.07, 0.96);
  s.lineTo(-0.07, 0.96);
  s.lineTo(-0.11, 0.90);
  s.lineTo(-0.18, 0.36);
  s.lineTo(-0.34, 0.16);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: length,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Dressed alpine stone parapet wall cross-section along local Z axis.
 */
function createStoneParapetGeometry(length: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.32, 0.0);
  s.lineTo(0.32, 0.0);
  s.lineTo(0.28, 0.72);
  s.lineTo(0.35, 0.78);
  s.lineTo(0.33, 0.88);
  s.lineTo(0.0, 0.93);
  s.lineTo(-0.33, 0.88);
  s.lineTo(-0.35, 0.78);
  s.lineTo(-0.28, 0.72);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: length,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Swept arched concrete/masonry barrel-vault tunnel geometry.
 */
function createTunnelArchGeometry(
  clearHalfW: number,
  wallHeight: number,
  thickness: number,
  length: number,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const segs = 22;
  const rxIn = clearHalfW;
  const ryIn = wallHeight * 0.62;
  const springY = wallHeight * 0.44;
  const rxOut = rxIn + thickness;
  const ryOut = ryIn + thickness;

  // Outer perimeter (clockwise from bottom-left)
  s.moveTo(-rxOut, -0.4);
  s.lineTo(-rxOut, springY);
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI - (i / segs) * Math.PI;
    s.lineTo(Math.cos(a) * rxOut, springY + Math.sin(a) * ryOut);
  }
  s.lineTo(rxOut, -0.4);
  // Inner arch cutout (counter-clockwise back to bottom-left)
  s.lineTo(rxIn, -0.4);
  s.lineTo(rxIn, springY);
  for (let i = segs; i >= 0; i--) {
    const a = Math.PI - (i / segs) * Math.PI;
    s.lineTo(Math.cos(a) * rxIn, springY + Math.sin(a) * ryIn);
  }
  s.lineTo(-rxIn, -0.4);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: length,
    bevelEnabled: false,
    curveSegments: segs,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export function buildAdditionalRoadProps(
  track: TrackData,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
  textures?: GameTextures,
): THREE.MeshStandardMaterial[] {
  const cfg = track.mapConfig;
  const profile = getRoadProfile(cfg.id);
  const rw = track.roadHalfWidth;
  const n = track.samples.length;
  const accentHex =
    cfg.id === 'neon-district'
      ? '#ff3fd0'
      : cfg.id === 'alpine-circuit' || cfg.id === 'frostveil-tundra' || cfg.id === 'cloudpeak-pass'
      ? '#38bdf8'
      : cfg.id === 'emerald-valley' || cfg.id === 'redwood-canopy' || cfg.id === 'willow-countryside'
      ? '#4ade80'
      : cfg.id === 'verdant-wasteland'
      ? '#a3e635'
      : cfg.id === 'jade-harbor' || cfg.id === 'pacific-highway'
      ? '#2dd4bf'
      : '#f59e0b';

  const beaconMats: THREE.MeshStandardMaterial[] = [];
  const dummy = new THREE.Object3D();

  const steelMat = new THREE.MeshStandardMaterial({
    color: profile.guardrailStyle === 'w-beam' ? profile.guardrailColor : 0x454d5b,
    metalness: 0.78,
    roughness: 0.38,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: profile.guardrailStyle === 'timber-rail' ? profile.guardrailColor : 0x6b4b32,
    roughness: 0.91,
    metalness: 0.03,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: profile.guardrailStyle === 'jersey-barrier' ? profile.guardrailColor : 0x9aa0a6,
    map: textures?.concreteWeathered ?? null,
    roughness: 0.86,
    metalness: 0.05,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xaab0b6,
    map: textures?.stoneMasonry ?? null,
    roughness: 0.90,
    metalness: 0.03,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x191b20, roughness: 0.88, metalness: 0.08 });
  const tireStripeMat = new THREE.MeshStandardMaterial({
    color: profile.curbAccentColor,
    roughness: 0.65,
    metalness: 0.05,
  });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.64, metalness: 0.1 });
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: profile.reflectorColor,
    emissive: profile.reflectorColor,
    emissiveIntensity: profile.neonMarkings ? 1.85 : 1.15,
    roughness: 0.22,
  });
  beaconMats.push(reflectorMat);

  // ---- 0. Subtle Corner Skid-Mark Arcs, Storm Drains, Manholes & Shoulder Debris ----
  const skidMat = new THREE.MeshBasicMaterial({
    color: 0x0e1013,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const skidGeo = new THREE.PlaneGeometry(0.36, 4.8);
  skidGeo.rotateX(-Math.PI / 2);

  const skidMatrices: THREE.Matrix4[] = [];
  const repairConeSites: Array<{ x: number; z: number; tx: number; tz: number; nx: number; nz: number; side: number }> = [];

  for (let i = 0; i < n; i += 3) {
    const sm = track.samples[i];
    if (isNearRiver(track, sm.x, sm.z, 12)) continue;
    const prev = track.samples[(i - 4 + n) % n];
    const next = track.samples[(i + 4) % n];
    const turn = prev.tx * next.tz - prev.tz * next.tx;

    if (Math.abs(turn) > 0.14) {
      const outerLat = (turn > 0 ? -1 : 1) * (rw * 0.44);
      const yaw = Math.atan2(-sm.tx, -sm.tz) - turn * 0.20;
      for (const tireOff of [-0.88, 0.88]) {
        dummy.position.set(
          sm.x + sm.nx * (outerLat + tireOff),
          0.053,
          sm.z + sm.nz * (outerLat + tireOff),
        );
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1.15);
        dummy.updateMatrix();
        skidMatrices.push(dummy.matrix.clone());
      }
    }

    // Sparse realistic roadside maintenance cone clusters (2-3 spots per circuit)
    if (i > 40 && i % 120 === 21 && Math.abs(turn) < 0.14) {
      repairConeSites.push({
        x: sm.x,
        z: sm.z,
        tx: sm.tx,
        tz: sm.tz,
        nx: sm.nx,
        nz: sm.nz,
        side: i % 240 === 21 ? 1 : -1,
      });
    }
  }
  if (skidMatrices.length > 0) {
    const sInst = new THREE.InstancedMesh(skidGeo, skidMat, skidMatrices.length);
    for (let i = 0; i < skidMatrices.length; i++) sInst.setMatrixAt(i, skidMatrices[i]);
    sInst.computeBoundingSphere();
    worldGroup.add(sInst);
  }

  // Maintenance orange cones with white reflective collars
  if (repairConeSites.length > 0) {
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf95c16, roughness: 0.46 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.34, emissive: 0x333333 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.9 });
    const coneGeo = new THREE.ConeGeometry(0.19, 0.68, 8);
    coneGeo.translate(0, 0.38, 0);
    const collarGeo = new THREE.CylinderGeometry(0.095, 0.125, 0.14, 8);
    collarGeo.translate(0, 0.46, 0);
    const baseGeo = new THREE.BoxGeometry(0.46, 0.06, 0.46);
    baseGeo.translate(0, 0.03, 0);

    const coneMats: THREE.Matrix4[] = [];
    for (const site of repairConeSites) {
      for (let c = 0; c < 4; c++) {
        const cx = site.x + site.nx * site.side * (rw - 0.1 + 1.0) + site.tx * (c * 3.4);
        const cz = site.z + site.nz * site.side * (rw - 0.1 + 1.0) + site.tz * (c * 3.4);
        if (isNearRiver(track, cx, cz, 8) || isNearShortcut(track, cx, cz, 4)) continue;
        dummy.position.set(cx, 0.02, cz);
        dummy.rotation.set(0, c * 0.4, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        coneMats.push(dummy.matrix.clone());
      }
    }
    if (coneMats.length > 0) {
      const cInst = new THREE.InstancedMesh(coneGeo, coneMat, coneMats.length);
      const rInst = new THREE.InstancedMesh(collarGeo, collarMat, coneMats.length);
      const bInst = new THREE.InstancedMesh(baseGeo, baseMat, coneMats.length);
      for (let i = 0; i < coneMats.length; i++) {
        cInst.setMatrixAt(i, coneMats[i]);
        rInst.setMatrixAt(i, coneMats[i]);
        bInst.setMatrixAt(i, coneMats[i]);
      }
      cInst.castShadow = !isSoftwareGl;
      cInst.computeBoundingSphere();
      rInst.computeBoundingSphere();
      bInst.computeBoundingSphere();
      worldGroup.add(cInst, rInst, bInst);
    }
  }

  // Slotted Cast-Iron Storm Drain Grates + Concrete Inlet Collars
  if (profile.hasStormDrains && textures) {
    const drainGeo = new THREE.PlaneGeometry(0.84, 1.38);
    drainGeo.rotateX(-Math.PI / 2);
    const drainMat = new THREE.MeshStandardMaterial({
      map: textures.stormGrate,
      metalness: 0.65,
      roughness: 0.48,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const drainMatrices: THREE.Matrix4[] = [];
    for (let i = 6; i < n; i += 14) {
      const sm = track.samples[i];
      if (isNearRiver(track, sm.x, sm.z, 10)) continue;
      for (const side of [-1, 1]) {
        dummy.position.set(
          sm.x + sm.nx * side * (rw - 0.56),
          0.052,
          sm.z + sm.nz * side * (rw - 0.56),
        );
        dummy.rotation.set(0, Math.atan2(-sm.tx, -sm.tz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        drainMatrices.push(dummy.matrix.clone());
      }
    }
    if (drainMatrices.length > 0) {
      const dInst = new THREE.InstancedMesh(drainGeo, drainMat, drainMatrices.length);
      for (let i = 0; i < drainMatrices.length; i++) dInst.setMatrixAt(i, drainMatrices[i]);
      dInst.computeBoundingSphere();
      worldGroup.add(dInst);
    }
  }

  // Embossed Cast-Iron Municipal Manhole Covers on Urban/Harbor/Industrial Roads
  if (profile.hasManholes && textures) {
    const mhGeo = new THREE.CircleGeometry(0.46, 16);
    mhGeo.rotateX(-Math.PI / 2);
    const mhMat = new THREE.MeshStandardMaterial({
      map: textures.manhole,
      transparent: true,
      metalness: 0.72,
      roughness: 0.42,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mhMats: THREE.Matrix4[] = [];
    for (let i = 14; i < n; i += 24) {
      const sm = track.samples[i];
      if (isNearRiver(track, sm.x, sm.z, 8)) continue;
      const laneLat = (i % 48 === 14 ? -1 : 1) * (rw * 0.36);
      dummy.position.set(sm.x + sm.nx * laneLat, 0.051, sm.z + sm.nz * laneLat);
      dummy.rotation.set(0, (i * 1.1) % Math.PI, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mhMats.push(dummy.matrix.clone());
    }
    if (mhMats.length > 0) {
      const mInst = new THREE.InstancedMesh(mhGeo, mhMat, mhMats.length);
      for (let i = 0; i < mhMats.length; i++) mInst.setMatrixAt(i, mhMats[i]);
      mInst.computeBoundingSphere();
      worldGroup.add(mInst);
    }
  }

  // Biome-Authentic Loose Roadside Debris along outer shoulders (gravel/sand/leaves/snow)
  const debrisGeo =
    profile.debrisKind === 'sand-drift' || profile.debrisKind === 'snow-slush'
      ? new THREE.DodecahedronGeometry(0.62, 1)
      : new THREE.DodecahedronGeometry(0.28, 0);
  if (profile.debrisKind === 'sand-drift' || profile.debrisKind === 'snow-slush') {
    debrisGeo.scale(1.8, 0.24, 1.3);
  } else {
    debrisGeo.scale(1.2, 0.46, 0.95);
  }
  const debrisMat = new THREE.MeshStandardMaterial({
    color: profile.debrisColor,
    roughness: profile.debrisKind === 'snow-slush' ? 0.72 : 0.94,
    metalness: 0.02,
  });
  const debrisMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < n; i += 3) {
    const sm = track.samples[i];
    for (const side of [-1, 1]) {
      const jitter = ((i * 29 + (side > 0 ? 11 : 3)) % 17) / 17;
      const lat = side * (rw + (profile.hasSidewalk ? 3.2 : 1.5) + jitter * 3.4);
      const dx = sm.x + sm.nx * lat;
      const dz = sm.z + sm.nz * lat;
      if (isNearRiver(track, dx, dz, 8) || isNearShortcut(track, dx, dz, 4)) continue;
      dummy.position.set(dx, -0.02, dz);
      dummy.rotation.set(jitter * 0.2, i * 1.7 + side, (jitter - 0.5) * 0.2);
      const sc = 0.65 + jitter * 0.95;
      dummy.scale.set(sc, sc * 0.8, sc * 1.15);
      dummy.updateMatrix();
      debrisMatrices.push(dummy.matrix.clone());
    }
  }
  if (debrisMatrices.length > 0) {
    const debInst = new THREE.InstancedMesh(debrisGeo, debrisMat, debrisMatrices.length);
    for (let i = 0; i < debrisMatrices.length; i++) debInst.setMatrixAt(i, debrisMatrices[i]);
    debInst.receiveShadow = true;
    debInst.computeBoundingSphere();
    worldGroup.add(debInst);
  }

  // ---- 1. Reflective roadside delineator bollards along the full loop ----
  const bollardGeo = new THREE.BoxGeometry(0.11, 0.96, 0.07);
  bollardGeo.translate(0, 0.48, 0);
  const capGeo = new THREE.BoxGeometry(0.115, 0.16, 0.078);
  capGeo.translate(0, 0.82, 0);

  const bollardMatrices: THREE.Matrix4[] = [];
  const stepMeters = 28;
  const bollardSteps = Math.floor(track.totalLength / stepMeters);
  const bollardLatOffset = profile.hasSidewalk ? rw + 2.85 : rw + 2.05;
  for (let i = 0; i < bollardSteps; i++) {
    const s = i * stepMeters + 10;
    const sm = sampleTrackAt(track, s);
    const yaw = Math.atan2(-sm.tx, -sm.tz);
    for (const side of [-1, 1]) {
      const px = sm.x + sm.nx * side * bollardLatOffset;
      const pz = sm.z + sm.nz * side * bollardLatOffset;
      if (isNearRiver(track, px, pz, 8) || isNearShortcut(track, px, pz, 4)) continue;
      dummy.position.set(px, 0, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardMatrices.push(dummy.matrix.clone());
    }
  }
  if (bollardMatrices.length > 0) {
    const bInst = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardMatrices.length);
    const cInst = new THREE.InstancedMesh(capGeo, reflectorMat, bollardMatrices.length);
    for (let i = 0; i < bollardMatrices.length; i++) {
      bInst.setMatrixAt(i, bollardMatrices[i]);
      cInst.setMatrixAt(i, bollardMatrices[i]);
    }
    bInst.castShadow = !isSoftwareGl;
    bInst.computeBoundingSphere();
    cInst.computeBoundingSphere();
    worldGroup.add(bInst, cInst);
  }

  // Kilometer Distance Marker Posts every ~200m
  const kmCount = Math.floor(track.totalLength / 200);
  const kmPostGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.35, 6);
  kmPostGeo.translate(0, 0.675, 0);
  for (let k = 1; k <= kmCount; k++) {
    const sm = sampleTrackAt(track, k * 200);
    const kx = sm.x + sm.nx * (bollardLatOffset + 0.75);
    const kz = sm.z + sm.nz * (bollardLatOffset + 0.75);
    if (isNearRiver(track, kx, kz, 10) || isNearShortcut(track, kx, kz, 5)) continue;
    const kmTex = createKmMarkerTexture((k * 0.2).toFixed(1));
    const kmMat = new THREE.MeshStandardMaterial({ map: kmTex, roughness: 0.45, metalness: 0.1 });
    const grp = new THREE.Group();
    grp.position.set(kx, 0, kz);
    grp.rotation.y = Math.atan2(-sm.tx, -sm.tz);
    const post = new THREE.Mesh(kmPostGeo, steelMat);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.76, 0.05), kmMat);
    sign.position.y = 1.38;
    grp.add(post, sign);
    worldGroup.add(grp);
  }

  // ---- 2. Profiled Extruded Guardrails, Chevron Boards, Tire Stacks & Signage ----
  const chevronTex = createChevronTexture(accentHex);
  const chevronMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    emissiveMap: chevronTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.35,
    roughness: 0.48,
    metalness: 0.15,
  });

  const chevronGeo = new THREE.BoxGeometry(1.75, 1.12, 0.08);
  const chevPostGeo = new THREE.CylinderGeometry(0.055, 0.068, 1.55, 6);
  chevPostGeo.translate(0, 0.775, 0);
  const tireGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 10);
  tireGeo.translate(0, 0.175, 0);

  const chevMatrices: THREE.Matrix4[] = [];
  const chevPostMatrices: THREE.Matrix4[] = [];
  const darkTireMatrices: THREE.Matrix4[] = [];
  const accentTireMatrices: THREE.Matrix4[] = [];
  const railMatrices: THREE.Matrix4[] = [];
  const railPostMatrices: THREE.Matrix4[] = [];
  const railReflectorMatrices: THREE.Matrix4[] = [];
  const speedSignMatrices: THREE.Matrix4[] = [];
  const curveSignMatrices: THREE.Matrix4[] = [];
  const signPostMatrices: THREE.Matrix4[] = [];

  const guardStyle: GuardrailStyle = profile.guardrailStyle;
  const railLatDist = profile.hasSidewalk ? rw + 2.95 : rw + 2.65;

  // Track continuous segment placement for seamless guardrail runs
  const railStride = 4; // closely spaced so extruded segments overlap seamlessly along curves!
  for (let i = 0; i < n; i += railStride) {
    const prev = track.samples[(i - 5 + n) % n];
    const curr = track.samples[i];
    const next = track.samples[(i + 5) % n];
    const turn = prev.tx * next.tz - prev.tz * next.tx;
    const yaw = Math.atan2(-curr.tx, -curr.tz);

    // Measure actual arc length to next stride sample for zero-gap overlap
    const nextS = track.samples[(i + railStride) % n];
    const segLen = Math.hypot(nextS.x - curr.x, nextS.z - curr.z);
    const scaleZ = Math.max(0.75, Math.min(1.85, (segLen + 0.35) / 5.4));

    if (guardStyle === 'timber-rail' && Math.abs(turn) < 0.28) {
      // Rural split-rail timber fence along both scenic sides
      for (const side of [-1, 1]) {
        const fx = curr.x + curr.nx * side * (rw + 4.4);
        const fz = curr.z + curr.nz * side * (rw + 4.4);
        if (isNearRiver(track, fx, fz, 12) || isNearShortcut(track, fx, fz, 6)) continue;
        dummy.rotation.set(0, yaw, 0);
        for (const railY of [0.44, 0.84]) {
          dummy.position.set(fx, railY, fz);
          dummy.scale.set(1, 1, scaleZ);
          dummy.updateMatrix();
          railMatrices.push(dummy.matrix.clone());
        }
        dummy.position.set(fx, 0, fz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        railPostMatrices.push(dummy.matrix.clone());
      }
    } else if (guardStyle !== 'timber-rail' && Math.abs(turn) > 0.14) {
      // Continuous curved extruded W-beam / Jersey barrier / stone parapet protecting outer bends
      const outerSide = turn > 0 ? -1 : 1;
      const rx = curr.x + curr.nx * outerSide * railLatDist;
      const rz = curr.z + curr.nz * outerSide * railLatDist;
      if (!isNearRiver(track, rx, rz, 12) && !isNearShortcut(track, rx, rz, 6)) {
        const railY = guardStyle === 'w-beam' ? 0.66 : 0.0;
        dummy.position.set(rx, railY, rz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(outerSide > 0 ? 1 : -1, 1, scaleZ);
        dummy.updateMatrix();
        railMatrices.push(dummy.matrix.clone());

        if (guardStyle === 'w-beam') {
          dummy.position.set(rx + curr.nx * outerSide * 0.14, 0, rz + curr.nz * outerSide * 0.14);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          railPostMatrices.push(dummy.matrix.clone());
        }
        // Delineator reflector tab on every guardrail segment
        dummy.position.set(
          rx - curr.nx * outerSide * (guardStyle === 'w-beam' ? 0.06 : 0.0),
          guardStyle === 'w-beam' ? 0.72 : 1.02,
          rz - curr.nz * outerSide * (guardStyle === 'w-beam' ? 0.06 : 0.0),
        );
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        railReflectorMatrices.push(dummy.matrix.clone());
      }
    }

    // Periodic roadside speed limit signs along straight stretches
    if (i % 48 === 16 && Math.abs(turn) < 0.14) {
      const sx = curr.x + curr.nx * (bollardLatOffset + 0.9);
      const sz = curr.z + curr.nz * (bollardLatOffset + 0.9);
      if (!isNearRiver(track, sx, sz, 12) && !isNearShortcut(track, sx, sz, 6)) {
        dummy.position.set(sx, 2.38, sz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        speedSignMatrices.push(dummy.matrix.clone());
        dummy.position.set(sx, 0, sz);
        dummy.updateMatrix();
        signPostMatrices.push(dummy.matrix.clone());
      }
    }

    if (Math.abs(turn) < 0.22 || i % 8 !== 0) continue;

    const outerSide = turn > 0 ? -1 : 1;
    const cx = curr.x + curr.nx * outerSide * (railLatDist + 0.95);
    const cz = curr.z + curr.nz * outerSide * (railLatDist + 0.95);
    if (isNearRiver(track, cx, cz, 12) || isNearShortcut(track, cx, cz, 6)) continue;

    const boardYaw = yaw + (outerSide > 0 ? -0.34 : 0.34);
    dummy.position.set(cx, 1.44, cz);
    dummy.rotation.set(0, boardYaw, 0);
    dummy.scale.set(turn > 0 ? 1 : -1, 1, 1);
    dummy.updateMatrix();
    chevMatrices.push(dummy.matrix.clone());

    dummy.position.set(cx, 0, cz);
    dummy.rotation.set(0, boardYaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chevPostMatrices.push(dummy.matrix.clone());

    // Advance sharp curve warning diamond ahead of corner
    if (Math.abs(turn) > 0.30 && i % 24 === 0) {
      const warn = track.samples[(i - 12 + n) % n];
      const wx = warn.x + warn.nx * outerSide * (bollardLatOffset + 0.85);
      const wz = warn.z + warn.nz * outerSide * (bollardLatOffset + 0.85);
      if (!isNearRiver(track, wx, wz, 12) && !isNearShortcut(track, wx, wz, 6)) {
        const wyaw = Math.atan2(-warn.tx, -warn.tz);
        dummy.position.set(wx, 2.48, wz);
        dummy.rotation.set(0, wyaw, Math.PI / 4);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        curveSignMatrices.push(dummy.matrix.clone());
        dummy.position.set(wx, 0, wz);
        dummy.rotation.set(0, wyaw, 0);
        dummy.updateMatrix();
        signPostMatrices.push(dummy.matrix.clone());
      }
    }

    // Stacked tire barrier tucked behind chevron on sharpest hairpins
    if (Math.abs(turn) > 0.34 && i % 16 === 0) {
      const tx = curr.x + curr.nx * outerSide * (rw + 2.05);
      const tz = curr.z + curr.nz * outerSide * (rw + 2.05);
      if (!isNearRiver(track, tx, tz, 14) && !isNearShortcut(track, tx, tz, 7)) {
        for (const along of [-1.02, 0, 1.02]) {
          for (let h = 0; h < 2; h++) {
            dummy.position.set(tx + curr.tx * along, h * 0.36, tz + curr.tz * along);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            if ((h + Math.abs(Math.round(along))) % 2 === 0) {
              darkTireMatrices.push(dummy.matrix.clone());
            } else {
              accentTireMatrices.push(dummy.matrix.clone());
            }
          }
        }
      }
    }
  }

  // Emit extruded guardrails / Jersey barriers / stone parapets / timber split-rails
  if (railMatrices.length > 0) {
    let railGeo: THREE.BufferGeometry;
    let railMat: THREE.Material;
    if (guardStyle === 'w-beam') {
      railGeo = createWBeamGeometry(5.4);
      railMat = steelMat;
    } else if (guardStyle === 'jersey-barrier') {
      railGeo = createJerseyBarrierGeometry(5.4);
      railMat = concreteMat;
    } else if (guardStyle === 'stone-parapet') {
      railGeo = createStoneParapetGeometry(5.4);
      railMat = stoneMat;
    } else {
      railGeo = new THREE.BoxGeometry(0.11, 0.13, 5.4);
      railMat = timberMat;
    }
    const railInst = new THREE.InstancedMesh(railGeo, railMat, railMatrices.length);
    for (let i = 0; i < railMatrices.length; i++) railInst.setMatrixAt(i, railMatrices[i]);
    railInst.castShadow = !isSoftwareGl;
    railInst.receiveShadow = true;
    railInst.computeBoundingSphere();
    worldGroup.add(railInst);

    if (railPostMatrices.length > 0 && (guardStyle === 'w-beam' || guardStyle === 'timber-rail')) {
      const pGeo =
        guardStyle === 'timber-rail'
          ? new THREE.BoxGeometry(0.18, 1.08, 0.18)
          : new THREE.BoxGeometry(0.12, 0.94, 0.16);
      pGeo.translate(0, guardStyle === 'timber-rail' ? 0.54 : 0.47, 0);
      const pInst = new THREE.InstancedMesh(
        pGeo,
        guardStyle === 'timber-rail' ? timberMat : steelMat,
        railPostMatrices.length,
      );
      for (let i = 0; i < railPostMatrices.length; i++) pInst.setMatrixAt(i, railPostMatrices[i]);
      pInst.castShadow = !isSoftwareGl;
      pInst.computeBoundingSphere();
      worldGroup.add(pInst);
    }

    if (railReflectorMatrices.length > 0) {
      const refGeo = new THREE.BoxGeometry(0.10, 0.16, 0.16);
      const refInst = new THREE.InstancedMesh(refGeo, reflectorMat, railReflectorMatrices.length);
      for (let i = 0; i < railReflectorMatrices.length; i++) {
        refInst.setMatrixAt(i, railReflectorMatrices[i]);
      }
      refInst.computeBoundingSphere();
      worldGroup.add(refInst);
    }
  }

  if (chevMatrices.length > 0) {
    const chInst = new THREE.InstancedMesh(chevronGeo, chevronMat, chevMatrices.length);
    const cpInst = new THREE.InstancedMesh(chevPostGeo, steelMat, chevPostMatrices.length);
    for (let i = 0; i < chevMatrices.length; i++) {
      chInst.setMatrixAt(i, chevMatrices[i]);
      cpInst.setMatrixAt(i, chevPostMatrices[i]);
    }
    chInst.castShadow = !isSoftwareGl;
    chInst.computeBoundingSphere();
    cpInst.computeBoundingSphere();
    worldGroup.add(chInst, cpInst);
  }

  if (darkTireMatrices.length > 0) {
    const dtInst = new THREE.InstancedMesh(tireGeo, tireMat, darkTireMatrices.length);
    for (let i = 0; i < darkTireMatrices.length; i++) dtInst.setMatrixAt(i, darkTireMatrices[i]);
    dtInst.castShadow = !isSoftwareGl;
    dtInst.receiveShadow = true;
    dtInst.computeBoundingSphere();
    worldGroup.add(dtInst);
  }
  if (accentTireMatrices.length > 0) {
    const atInst = new THREE.InstancedMesh(tireGeo, tireStripeMat, accentTireMatrices.length);
    for (let i = 0; i < accentTireMatrices.length; i++) atInst.setMatrixAt(i, accentTireMatrices[i]);
    atInst.castShadow = !isSoftwareGl;
    atInst.receiveShadow = true;
    atInst.computeBoundingSphere();
    worldGroup.add(atInst);
  }

  // Render crisp 256px speed-limit & sharp-curve warning signs
  if (textures && (speedSignMatrices.length > 0 || curveSignMatrices.length > 0)) {
    const postGeo = new THREE.CylinderGeometry(0.055, 0.068, 2.38, 6);
    postGeo.translate(0, 1.19, 0);
    if (signPostMatrices.length > 0) {
      const spInst = new THREE.InstancedMesh(postGeo, steelMat, signPostMatrices.length);
      for (let i = 0; i < signPostMatrices.length; i++) spInst.setMatrixAt(i, signPostMatrices[i]);
      spInst.castShadow = !isSoftwareGl;
      spInst.computeBoundingSphere();
      worldGroup.add(spInst);
    }
    if (speedSignMatrices.length > 0) {
      const spFaceGeo = new THREE.BoxGeometry(1.18, 1.18, 0.07);
      const spFaceMat = new THREE.MeshStandardMaterial({
        map: textures.signs.speed,
        roughness: 0.38,
        metalness: 0.14,
      });
      const inst = new THREE.InstancedMesh(spFaceGeo, spFaceMat, speedSignMatrices.length);
      for (let i = 0; i < speedSignMatrices.length; i++) inst.setMatrixAt(i, speedSignMatrices[i]);
      inst.castShadow = !isSoftwareGl;
      inst.computeBoundingSphere();
      worldGroup.add(inst);
    }
    if (curveSignMatrices.length > 0) {
      const cvFaceGeo = new THREE.BoxGeometry(1.08, 1.08, 0.07);
      const cvFaceMat = new THREE.MeshStandardMaterial({
        map: textures.signs.curve,
        roughness: 0.40,
        metalness: 0.12,
      });
      const inst = new THREE.InstancedMesh(cvFaceGeo, cvFaceMat, curveSignMatrices.length);
      for (let i = 0; i < curveSignMatrices.length; i++) inst.setMatrixAt(i, curveSignMatrices[i]);
      inst.castShadow = !isSoftwareGl;
      inst.computeBoundingSphere();
      worldGroup.add(inst);
    }
  }

  // ---- 3. Sector Split Timing Gantries & Overhead Highway Sign Bridges ----
  const sectorSpecs = [
    { rel: 0.33, label: `SECTOR 1 · ${track.variant.label}`, highwayBoard: false },
    { rel: 0.67, label: `SECTOR 2 · ${track.mapConfig.name}`, highwayBoard: false },
  ];
  if (
    cfg.landmarkStyle === 'highway' ||
    cfg.landmarkStyle === 'neon' ||
    cfg.landmarkStyle === 'industrial' ||
    cfg.landmarkStyle === 'desert'
  ) {
    sectorSpecs.push({ rel: 0.15, label: 'HIGHWAY OVERPASS', highwayBoard: true });
  }
  for (const sec of sectorSpecs) {
    const sm = sampleTrackAt(track, sec.rel * track.totalLength);
    if (isNearRiver(track, sm.x, sm.z, 18)) continue;

    const arch = new THREE.Group();
    arch.position.set(sm.x, 0, sm.z);
    arch.rotation.y = Math.atan2(-sm.tx, -sm.tz);

    const span = rw * 2 + 5.8;
    const h = 8.4;
    const legGeo = new THREE.CylinderGeometry(0.24, 0.32, h, 8);
    const footingGeo = new THREE.BoxGeometry(1.25, 0.65, 1.25);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(side * (span * 0.5), h * 0.5, 0);
      leg.castShadow = !isSoftwareGl;
      const footing = new THREE.Mesh(footingGeo, concreteMat);
      footing.position.set(side * (span * 0.5), 0.25, 0);
      footing.receiveShadow = true;
      arch.add(leg, footing);
    }

    if (sec.highwayBoard && textures) {
      for (const oy of [h - 0.35, h + 0.35]) {
        const chord = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.22, 0.45), steelMat);
        chord.position.y = oy;
        arch.add(chord);
      }
      const signMat = new THREE.MeshStandardMaterial({
        map: textures.signs.highway,
        roughness: 0.44,
        metalness: 0.1,
      });
      for (const offset of [-3.6, 3.6]) {
        const board = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.25, 0.26), signMat);
        board.position.set(offset, h - 0.1, 0.34);
        board.castShadow = !isSoftwareGl;
        arch.add(board);
      }
    } else {
      const bannerTex = createSectorBannerTexture(sec.label, accentHex);
      const bannerMat = new THREE.MeshStandardMaterial({
        map: bannerTex,
        emissiveMap: bannerTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.32,
        roughness: 0.48,
        metalness: 0.15,
      });
      const banner = new THREE.Mesh(new THREE.BoxGeometry(span + 0.4, 1.55, 0.62), bannerMat);
      banner.position.y = h - 0.15;
      banner.castShadow = !isSoftwareGl;
      arch.add(banner);
      const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(span - 0.8, 0.16, 0.70), reflectorMat);
      ledStrip.position.y = h - 0.96;
      arch.add(ledStrip);
    }
    worldGroup.add(arch);
  }

  // ---- 4. Architectural Roadway Structures: Arched Tunnels & Girder Skybridges ----
  const hazardTex = createHazardStripeTexture();
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.55, metalness: 0.08 });

  const hasTunnel =
    cfg.landmarkStyle === 'mountain' ||
    cfg.landmarkStyle === 'alpine' ||
    cfg.landmarkStyle === 'gorge' ||
    cfg.landmarkStyle === 'arches' ||
    cfg.landmarkStyle === 'redwood';
  const hasSkybridge =
    cfg.landmarkStyle === 'highway' ||
    cfg.landmarkStyle === 'neon' ||
    cfg.landmarkStyle === 'industrial' ||
    cfg.landmarkStyle === 'harbor' ||
    cfg.landmarkStyle === 'coast';

  if (hasTunnel) {
    const sm = sampleTrackAt(track, 0.12 * track.totalLength);
    if (!isNearRiver(track, sm.x, sm.z, 26) && !isNearShortcut(track, sm.x, sm.z, 12)) {
      const tunnel = new THREE.Group();
      tunnel.position.set(sm.x, 0, sm.z);
      tunnel.rotation.y = Math.atan2(-sm.tx, -sm.tz);

      const clearHalfW = rw + 2.6;
      const wallH = 8.4;
      const length = 36;
      const tunnelMat =
        profile.tunnelStyle === 'stone-masonry'
          ? stoneMat
          : profile.tunnelStyle === 'steel-ribbed'
          ? steelMat
          : concreteMat;
      const tunnelLightMat = new THREE.MeshStandardMaterial({
        color: profile.neonMarkings ? 0xaef6ff : 0xffd788,
        emissive: profile.neonMarkings ? 0x3ef8ff : 0xffa634,
        emissiveIntensity: 1.85,
        roughness: 0.25,
      });
      beaconMats.push(tunnelLightMat);

      // Swept arched barrel vault shell
      const barrelGeo = createTunnelArchGeometry(clearHalfW, wallH, 1.85, length);
      const barrel = new THREE.Mesh(barrelGeo, tunnelMat);
      barrel.castShadow = !isSoftwareGl;
      barrel.receiveShadow = true;
      tunnel.add(barrel);

      // Ribbed interior structural concrete arch rings
      const ribGeo = createTunnelArchGeometry(clearHalfW - 0.18, wallH - 0.18, 0.42, 0.72);
      for (let z = -length * 0.42; z <= length * 0.42; z += 7.2) {
        const rib = new THREE.Mesh(ribGeo, steelMat);
        rib.position.z = z;
        tunnel.add(rib);
      }

      // Sculpted portal headwalls, chamfered fascia, wing walls & clearance signs at both ends
      for (const dir of [-1, 1]) {
        const pz = dir * (length * 0.5 + 0.35);
        // Overhead fascia lintel with hazard chevron bar
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(clearHalfW * 2 + 5.6, 1.15, 0.9), concreteMat);
        lintel.position.set(0, wallH + 1.05, pz);
        lintel.castShadow = !isSoftwareGl;
        tunnel.add(lintel);

        const stripe = new THREE.Mesh(new THREE.BoxGeometry(clearHalfW * 2 + 3.2, 0.56, 0.25), hazardMat);
        stripe.position.set(0, wallH - 0.1, pz + dir * 0.42);
        tunnel.add(stripe);

        if (textures) {
          const clSign = new THREE.Mesh(
            new THREE.BoxGeometry(1.9, 1.9, 0.14),
            new THREE.MeshStandardMaterial({ map: textures.signs.clearance, roughness: 0.4 }),
          );
          clSign.position.set(0, wallH + 1.15, pz + dir * 0.52);
          if (dir < 0) clSign.rotation.y = Math.PI;
          tunnel.add(clSign);
        }

        // Angled retaining wing walls flaring into terrain flanks
        for (const side of [-1, 1]) {
          const wing = new THREE.Mesh(new THREE.BoxGeometry(1.2, 6.2, 7.6), tunnelMat);
          wing.position.set(side * (clearHalfW + 3.2), 2.8, pz + dir * 2.8);
          wing.rotation.y = side * dir * 0.42;
          wing.castShadow = !isSoftwareGl;
          wing.receiveShadow = true;
          tunnel.add(wing);
        }
      }

      // Raised interior maintenance walkways + emergency amber/red marker lights
      for (const side of [-1, 1]) {
        const walk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, length), concreteMat);
        walk.position.set(side * (clearHalfW - 0.58), 0.17, 0);
        walk.receiveShadow = true;
        tunnel.add(walk);

        for (let z = -length * 0.42; z <= length * 0.42; z += 5.2) {
          const marker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.42), reflectorMat);
          marker.position.set(side * (clearHalfW - 0.12), 1.35, z);
          tunnel.add(marker);
        }
      }

      // Ceiling recessed luminaire strips + twin axial jet ventilation fans
      for (let z = -length * 0.40; z <= length * 0.40; z += 6.0) {
        for (const lx of [-2.8, 2.8]) {
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 2.6), tunnelLightMat);
          lamp.position.set(lx, wallH + 0.18, z);
          tunnel.add(lamp);
        }
      }
      for (const fx of [-2.6, 2.6]) {
        const fanHousing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.58, 0.58, 1.9, 12).rotateX(Math.PI / 2),
          steelMat,
        );
        fanHousing.position.set(fx, wallH - 0.55, 0);
        tunnel.add(fanHousing);
      }

      // Ground rock buttresses hugging terrain seamlessly around tunnel flanks
      for (const side of [-1, 1]) {
        const bx = sm.x + sm.nx * side * (clearHalfW + 7.2);
        const bz = sm.z + sm.nz * side * (clearHalfW + 7.2);
        const ty = sampleTerrainHeight(track, bx, bz);
        const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(7.2, 1), tunnelMat);
        mound.position.set(side * (clearHalfW + 6.8), Math.max(0, ty) + 2.6, 0);
        mound.scale.set(1.25, 1.32, 3.0);
        tunnel.add(mound);
      }

      worldGroup.add(tunnel);
    }
  } else if (hasSkybridge) {
    const sm = sampleTrackAt(track, 0.86 * track.totalLength);
    if (!isNearRiver(track, sm.x, sm.z, 22) && !isNearShortcut(track, sm.x, sm.z, 10)) {
      const bridge = new THREE.Group();
      bridge.position.set(sm.x, 0, sm.z);
      bridge.rotation.y = Math.atan2(-sm.tx, -sm.tz);

      const deckY = 8.9;
      const span = rw * 2 + 18;
      const girderDepth = 1.25;

      // Deep tapered steel/concrete box girder soffit + top deck slab
      const girder = new THREE.Mesh(new THREE.BoxGeometry(span, girderDepth, 3.6), steelMat);
      girder.position.y = deckY - girderDepth * 0.45;
      girder.castShadow = !isSoftwareGl;
      const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.42, 4.8), concreteMat);
      deckSlab.position.y = deckY + 0.25;
      deckSlab.castShadow = !isSoftwareGl;
      deckSlab.receiveShadow = true;
      bridge.add(girder, deckSlab);

      // Expansion joint steel strips along roadway underpass shadow line
      const jointMat = new THREE.MeshStandardMaterial({ color: 0x262b33, metalness: 0.82, roughness: 0.36 });
      const expJoint = new THREE.Mesh(new THREE.BoxGeometry(rw * 2, 0.03, 0.38), jointMat);
      expJoint.position.set(0, 0.056, 0);
      bridge.add(expJoint);

      // Concrete parapet walls + tubular steel safety railings
      for (const zOff of [-2.2, 2.2]) {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(span + 0.4, 0.88, 0.34), concreteMat);
        parapet.position.set(0, deckY + 0.88, zOff);
        bridge.add(parapet);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(span + 0.4, 0.14, 0.18), steelMat);
        topRail.position.set(0, deckY + 1.62, zOff);
        bridge.add(topRail);
      }

      // Clearance hazard stripe & sign facing both approach directions
      for (const dir of [-1, 1]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(rw * 2 + 1.5, 0.46, 0.18), hazardMat);
        stripe.position.set(0, deckY - girderDepth * 0.72, dir * 1.92);
        bridge.add(stripe);
        if (textures) {
          const cl = new THREE.Mesh(
            new THREE.BoxGeometry(1.7, 1.7, 0.12),
            new THREE.MeshStandardMaterial({ map: textures.signs.clearance, roughness: 0.4 }),
          );
          cl.position.set(0, deckY + 0.25, dir * 2.52);
          if (dir < 0) cl.rotation.y = Math.PI;
          bridge.add(cl);
        }
      }

      // Chamfered twin pier columns + flared capital heads + stepped footings + abutment walls
      for (const side of [-1, 1]) {
        const px = side * (rw + 5.6);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.95, 5.2), concreteMat);
        cap.position.set(px, deckY - 1.15, 0);
        const footing = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 5.6), concreteMat);
        footing.position.set(px, 0.35, 0);
        footing.receiveShadow = true;
        bridge.add(cap, footing);

        for (const zOff of [-1.45, 1.45]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.76, deckY - 1.0, 8), concreteMat);
          col.position.set(px, (deckY - 1.0) * 0.5, zOff);
          col.castShadow = !isSoftwareGl;
          bridge.add(col);
        }
        // Horizontal cross-beam strut bracing the pier pair
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 3.2), steelMat);
        brace.position.set(px, deckY * 0.46, 0);
        bridge.add(brace);

        // Winged concrete abutment retaining wall behind pier
        const abut = new THREE.Mesh(new THREE.BoxGeometry(2.4, deckY + 1.8, 6.2), concreteMat);
        abut.position.set(side * (rw + 9.2), (deckY + 1.8) * 0.5, 0);
        abut.castShadow = !isSoftwareGl;
        bridge.add(abut);
      }

      worldGroup.add(bridge);
    }
  }

  return beaconMats;
}
