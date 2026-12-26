import * as THREE from 'three';
import { TrackData, sampleTrackAt } from './track';

/**
 * Additional curvature-aware road props:
 *  - Corner chevron arrow boards on tight bends (detected from local turn rate)
 *  - Red/white stacked tire barriers along outer corner apexes (InstancedMesh)
 *  - Roadside reflective delineator bollards along the entire loop
 *  - Mid-circuit sector timing arches (S1 & S2)
 *  - Low timber/steel guardrails along sharp sweeping sections
 *
 * All props stay outside the navigable road corridor and rivers.
 */

function createChevronTexture(accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 0, 192, 128);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 22;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  // Crisp double-chevron pointing right
  ctx.beginPath();
  ctx.moveTo(46, 20);
  ctx.lineTo(94, 64);
  ctx.lineTo(46, 108);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(106, 20);
  ctx.lineTo(154, 64);
  ctx.lineTo(106, 108);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  ctx.font = 'italic 900 48px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.fillText(label, 256, 48);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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

export function buildAdditionalRoadProps(
  track: TrackData,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
): THREE.MeshStandardMaterial[] {
  const cfg = track.mapConfig;
  const rw = track.roadHalfWidth;
  const n = track.samples.length;
  const accentHex =
    cfg.id === 'neon-district'
      ? '#ff3fd0'
      : cfg.id === 'alpine-circuit'
      ? '#38bdf8'
      : cfg.id === 'emerald-valley'
      ? '#4ade80'
      : cfg.id === 'jade-harbor'
      ? '#2dd4bf'
      : '#ffaa00';

  const beaconMats: THREE.MeshStandardMaterial[] = [];
  const dummy = new THREE.Object3D();

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3a4250, metalness: 0.78, roughness: 0.36 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x191b20, roughness: 0.88, metalness: 0.08 });
  const tireStripeMat = new THREE.MeshStandardMaterial({
    color: cfg.id === 'neon-district' ? 0x00e5ff : cfg.id === 'emerald-valley' ? 0x22c55e : 0xe6392e,
    roughness: 0.65,
    metalness: 0.05,
  });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xdedfe4, roughness: 0.65, metalness: 0.1 });
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  beaconMats.push(reflectorMat);

  // ---- 1. Reflective roadside delineator bollards along the full loop ----
  const bollardGeo = new THREE.CylinderGeometry(0.085, 0.105, 1.05, 8);
  bollardGeo.translate(0, 0.525, 0);
  const capGeo = new THREE.CylinderGeometry(0.092, 0.092, 0.22, 8);
  capGeo.translate(0, 0.9, 0);

  const bollardMatrices: THREE.Matrix4[] = [];
  const stepMeters = 28;
  const bollardSteps = Math.floor(track.totalLength / stepMeters);
  for (let i = 0; i < bollardSteps; i++) {
    const s = i * stepMeters + 10;
    const sm = sampleTrackAt(track, s);
    for (const side of [-1, 1]) {
      const px = sm.x + sm.nx * side * (rw + 2.15);
      const pz = sm.z + sm.nz * side * (rw + 2.15);
      if (isNearRiver(track, px, pz, 8) || isNearShortcut(track, px, pz, 4)) continue;
      dummy.position.set(px, 0, pz);
      dummy.rotation.set(0, 0, 0);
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

  // ---- 2. Curvature-detected Corner Chevron Boards & Outer Tire Barriers ----
  const chevronTex = createChevronTexture(accentHex);
  const chevronMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    emissiveMap: chevronTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.35,
    roughness: 0.48,
    metalness: 0.15,
  });

  const chevronGeo = new THREE.BoxGeometry(1.7, 1.1, 0.08);
  const chevPostGeo = new THREE.CylinderGeometry(0.06, 0.07, 1.5, 6);
  chevPostGeo.translate(0, 0.75, 0);
  const tireGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.36, 10);
  tireGeo.translate(0, 0.18, 0);

  const chevMatrices: THREE.Matrix4[] = [];
  const chevPostMatrices: THREE.Matrix4[] = [];
  const darkTireMatrices: THREE.Matrix4[] = [];
  const accentTireMatrices: THREE.Matrix4[] = [];
  const railMatrices: THREE.Matrix4[] = [];

  for (let i = 0; i < n; i += 6) {
    const prev = track.samples[(i - 6 + n) % n];
    const curr = track.samples[i];
    const next = track.samples[(i + 6) % n];
    // Signed turn angle (cross product of forward tangents)
    const turn = prev.tx * next.tz - prev.tz * next.tx;
    if (Math.abs(turn) < 0.22) continue;

    // Outer edge of the turn
    const outerSide = turn > 0 ? -1 : 1;
    const cx = curr.x + curr.nx * outerSide * (rw + 3.2);
    const cz = curr.z + curr.nz * outerSide * (rw + 3.2);
    if (isNearRiver(track, cx, cz, 12) || isNearShortcut(track, cx, cz, 6)) continue;

    // Chevron arrow board facing oncoming drivers
    const boardYaw = Math.atan2(-curr.tx, -curr.tz) + (outerSide > 0 ? -0.35 : 0.35);
    dummy.position.set(cx, 1.38, cz);
    dummy.rotation.set(0, boardYaw, 0);
    // Flip sign horizontally when turn direction reverses
    dummy.scale.set(turn > 0 ? 1 : -1, 1, 1);
    dummy.updateMatrix();
    chevMatrices.push(dummy.matrix.clone());

    dummy.position.set(cx, 0, cz);
    dummy.rotation.set(0, boardYaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chevPostMatrices.push(dummy.matrix.clone());

    // Stacked tire barrier behind the chevron on sharper corners
    if (Math.abs(turn) > 0.32 && i % 12 === 0) {
      const tx = curr.x + curr.nx * outerSide * (rw + 2.35);
      const tz = curr.z + curr.nz * outerSide * (rw + 2.35);
      if (!isNearRiver(track, tx, tz, 14) && !isNearShortcut(track, tx, tz, 7)) {
        for (const along of [-1.05, 0, 1.05]) {
          for (let h = 0; h < 2; h++) {
            dummy.position.set(
              tx + curr.tx * along,
              h * 0.37,
              tz + curr.tz * along,
            );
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

    // Steel W-beam guardrail section slightly outside sharp turns
    const rx = curr.x + curr.nx * outerSide * (rw + 4.2);
    const rz = curr.z + curr.nz * outerSide * (rw + 4.2);
    if (!isNearRiver(track, rx, rz, 14) && !isNearShortcut(track, rx, rz, 7)) {
      dummy.position.set(rx, 0.72, rz);
      dummy.rotation.set(0, Math.atan2(-curr.tx, -curr.tz), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      railMatrices.push(dummy.matrix.clone());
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
  if (railMatrices.length > 0) {
    const railGeo = new THREE.BoxGeometry(0.18, 0.42, 5.4);
    const railInst = new THREE.InstancedMesh(railGeo, steelMat, railMatrices.length);
    for (let i = 0; i < railMatrices.length; i++) railInst.setMatrixAt(i, railMatrices[i]);
    railInst.castShadow = !isSoftwareGl;
    railInst.receiveShadow = true;
    railInst.computeBoundingSphere();
    worldGroup.add(railInst);
  }

  // ---- 3. Sector Split Timing Gantries (S1 at 33%, S2 at 66%) ----
  const sectorSpecs = [
    { rel: 0.33, label: `SECTOR 1 · ${track.variant.label}` },
    { rel: 0.67, label: `SECTOR 2 · ${track.mapConfig.name}` },
  ];
  for (const sec of sectorSpecs) {
    const sm = sampleTrackAt(track, sec.rel * track.totalLength);
    if (isNearRiver(track, sm.x, sm.z, 18)) continue;

    const arch = new THREE.Group();
    arch.position.set(sm.x, 0, sm.z);
    arch.rotation.y = Math.atan2(-sm.tx, -sm.tz);

    const span = rw * 2 + 5.2;
    const h = 7.6;
    const legGeo = new THREE.CylinderGeometry(0.24, 0.3, h, 8);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(side * (span * 0.5), h * 0.5, 0);
      leg.castShadow = !isSoftwareGl;
      arch.add(leg);
    }

    const bannerTex = createSectorBannerTexture(sec.label, accentHex);
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissiveMap: bannerTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.3,
      roughness: 0.5,
      metalness: 0.15,
    });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(span + 0.4, 1.55, 0.6), bannerMat);
    banner.position.y = h - 0.15;
    banner.castShadow = !isSoftwareGl;
    arch.add(banner);

    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(span - 0.8, 0.16, 0.68), reflectorMat);
    ledStrip.position.y = h - 0.96;
    arch.add(ledStrip);

    worldGroup.add(arch);
  }

  return beaconMats;
}
