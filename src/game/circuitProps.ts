import * as THREE from 'three';
import { MapConfig } from './maps';
import { TrackData, sampleTrackAt } from './track';

/**
 * Circuit furniture: grandstands with a living crowd, floodlight masts,
 * sponsor billboards and braking distance boards.
 *
 * Everything is either merged into a handful of geometries or drawn through
 * InstancedMesh, so a full circuit adds only ~10 draw calls.
 */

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

const SPONSORS = [
  'SALMON DRIFT',
  'APEX FUEL',
  'NITRO',
  'VULCAN TYRES',
  'REDLINE',
  'CANYON GP',
  'TURBO',
  'DRIFT KING',
];

function createBillboardTexture(label: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, 512, 160);
  g.addColorStop(0, '#10141d');
  g.addColorStop(1, '#1b2230');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 160);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillRect(0, 152, 512, 8);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 900 66px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.fillStyle = '#eef2f8';
  ctx.fillText(label, 256, 78);

  ctx.font = '700 22px "Barlow Condensed", Arial, sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText('OFFICIAL PARTNER', 256, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface StandSpec {
  s: number;
  side: number;
  length: number;
}

function buildGrandstand(
  cfg: MapConfig,
  rand: () => number,
  accent: string,
): { group: THREE.Group; crowdMatrices: THREE.Matrix4[]; crowdColors: Float32Array } {
  const group = new THREE.Group();
  const crowdMatrices: THREE.Matrix4[] = [];
  const crowdColors: number[] = [];

  const concrete = new THREE.MeshStandardMaterial({ color: 0x8d8f96, roughness: 0.88, metalness: 0.05 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a4150, roughness: 0.42, metalness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.55, metalness: 0.25 });

  const length = 26;
  const tiers = 7;
  const tierDepth = 1.15;
  const tierRise = 0.62;

  // Terraced seating deck
  for (let i = 0; i < tiers; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(length, tierRise, tierDepth), concrete);
    step.position.set(0, tierRise * 0.5 + i * tierRise, -i * tierDepth);
    step.castShadow = true;
    step.receiveShadow = true;
    group.add(step);

    // Crowd rows
    const seats = 26;
    for (let k = 0; k < seats; k++) {
      if (rand() < 0.24) continue;
      const x = -length * 0.46 + (k / (seats - 1)) * length * 0.92 + (rand() - 0.5) * 0.25;
      const m = new THREE.Matrix4().makeTranslation(
        x,
        tierRise + i * tierRise + 0.42,
        -i * tierDepth - 0.12,
      );
      crowdMatrices.push(m);
      const hue = rand();
      crowdColors.push(0.35 + hue * 0.6, 0.3 + rand() * 0.55, 0.3 + rand() * 0.6);
    }
  }

  // Back wall + roof
  const back = new THREE.Mesh(new THREE.BoxGeometry(length, tiers * tierRise + 1.4, 0.35), concrete);
  back.position.set(0, (tiers * tierRise) * 0.5, -tiers * tierDepth);
  back.castShadow = true;
  group.add(back);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 1.6, 0.3, tiers * tierDepth + 2.2), roofMat);
  roof.position.set(0, tiers * tierRise + 2.6, -(tiers * tierDepth) * 0.5 + 0.6);
  roof.castShadow = true;
  group.add(roof);

  for (const x of [-length * 0.44, length * 0.44]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, tiers * tierRise + 2.6, 8), steel);
    col.position.set(x, (tiers * tierRise + 2.6) * 0.5, -tiers * tierDepth + 0.5);
    col.castShadow = true;
    group.add(col);
  }

  // Front barrier with sponsor colour band
  const barrier = new THREE.Mesh(
    new THREE.BoxGeometry(length, 1.0, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x222833, roughness: 0.6, metalness: 0.3 }),
  );
  barrier.position.set(0, 0.5, 1.0);
  group.add(barrier);

  const band = new THREE.Mesh(
    new THREE.BoxGeometry(length, 0.26, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(accent),
      emissiveIntensity: 0.55,
      roughness: 0.4,
    }),
  );
  band.position.set(0, 0.86, 1.13);
  group.add(band);

  return { group, crowdMatrices, crowdColors: new Float32Array(crowdColors) };
}

export function buildCircuitProps(
  track: TrackData,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
): void {
  const cfg = track.mapConfig;
  const rand = mulberry32(cfg.seed ^ 0x51ed270b);
  const accent =
    cfg.id === 'neon-district'
      ? '#ff3fd0'
      : cfg.id === 'emerald-valley' || cfg.id === 'redwood-canopy' || cfg.id === 'willow-countryside'
      ? '#22c55e'
      : cfg.id === 'jade-harbor' || cfg.id === 'pacific-highway'
      ? '#14b8a6'
      : cfg.id === 'frostveil-tundra' || cfg.id === 'cloudpeak-pass'
      ? '#38bdf8'
      : cfg.id === 'verdant-wasteland'
      ? '#84cc16'
      : cfg.id === 'amber-mesa' || cfg.id === 'golden-farmland' || cfg.id === 'kalahari-desert'
      ? '#f59e0b'
      : cfg.id === 'iron-foundry'
      ? '#f97316'
      : '#ff5a00';
  const rw = track.roadHalfWidth;

  const crowdGeo = new THREE.BoxGeometry(0.34, 0.72, 0.28);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.02 });
  const allCrowdMatrices: THREE.Matrix4[] = [];
  const allCrowdColors: number[] = [];

  // ---------------------------------------------------------------- grandstands
  const standSpecs: StandSpec[] = [
    { s: 26, side: -1, length: 26 },
    { s: track.totalLength * 0.34, side: 1, length: 26 },
    { s: track.totalLength * 0.62, side: -1, length: 26 },
    { s: track.totalLength * 0.85, side: 1, length: 26 },
  ];

  for (const spec of standSpecs) {
    const sm = sampleTrackAt(track, spec.s);
    const stand = buildGrandstand(cfg, rand, accent);
    const lat = spec.side * (rw + 26);
    stand.group.position.set(sm.x + sm.nx * lat, 0, sm.z + sm.nz * lat);
    // Face the track
    stand.group.rotation.y = Math.atan2(-sm.nx * spec.side, -sm.nz * spec.side);
    worldGroup.add(stand.group);

    const standMatrix = stand.group.matrixWorld.clone();
    stand.group.updateMatrixWorld(true);
    for (const m of stand.crowdMatrices) {
      const world = new THREE.Matrix4().multiplyMatrices(stand.group.matrixWorld, m);
      allCrowdMatrices.push(world);
    }
    for (let i = 0; i < stand.crowdColors.length; i += 3) {
      allCrowdColors.push(stand.crowdColors[i], stand.crowdColors[i + 1], stand.crowdColors[i + 2]);
    }
  }

  if (allCrowdMatrices.length > 0) {
    const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, allCrowdMatrices.length);
    for (let i = 0; i < allCrowdMatrices.length; i++) {
      crowd.setMatrixAt(i, allCrowdMatrices[i]);
      crowd.setColorAt(
        i,
        new THREE.Color(allCrowdColors[i * 3], allCrowdColors[i * 3 + 1], allCrowdColors[i * 3 + 2]),
      );
    }
    crowd.instanceMatrix.needsUpdate = true;
    if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
    crowd.castShadow = !isSoftwareGl;
    crowd.receiveShadow = true;
    crowd.computeBoundingSphere();
    worldGroup.add(crowd);
  }

  // ---------------------------------------------------------------- floodlights
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a5261, metalness: 0.8, roughness: 0.36 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff6d8,
    emissive: 0xfff0b8,
    emissiveIntensity: 3.2,
    roughness: 0.2,
  });

  const poleCount = 14;
  const poleGeo = new THREE.CylinderGeometry(0.16, 0.24, 15, 8);
  poleGeo.translate(0, 7.5, 0);
  const armGeo = new THREE.BoxGeometry(2.4, 0.16, 0.16);
  const headGeo = new THREE.BoxGeometry(1.5, 0.34, 0.7);

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
  const armInst = new THREE.InstancedMesh(armGeo, poleMat, poleCount);
  const headInst = new THREE.InstancedMesh(headGeo, lampMat, poleCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < poleCount; i++) {
    const s = (i / poleCount) * track.totalLength;
    const sm = sampleTrackAt(track, s);
    const side = i % 2 === 0 ? -1 : 1;
    const lat = side * (rw + 9.5);
    const yaw = Math.atan2(-sm.tx, -sm.tz);
    dummy.position.set(sm.x + sm.nx * lat, 0, sm.z + sm.nz * lat);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(
      sm.x + sm.nx * lat - sm.nx * side * 1.0,
      14.6,
      sm.z + sm.nz * lat - sm.nz * side * 1.0,
    );
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(
      sm.x + sm.nx * lat - sm.nx * side * 2.0,
      14.4,
      sm.z + sm.nz * lat - sm.nz * side * 2.0,
    );
    dummy.updateMatrix();
    headInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.castShadow = !isSoftwareGl;
  headInst.castShadow = false;
  poleInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  headInst.computeBoundingSphere();
  worldGroup.add(poleInst, armInst, headInst);

  // ---------------------------------------------------------------- billboards
  const boardFrameMat = new THREE.MeshStandardMaterial({ color: 0x2b313d, metalness: 0.6, roughness: 0.4 });
  const boardGeo = new THREE.BoxGeometry(11, 3.4, 0.24);
  const postGeo = new THREE.CylinderGeometry(0.12, 0.14, 4.4, 8);
  postGeo.translate(0, 2.2, 0);

  for (let i = 0; i < 8; i++) {
    const s = (i / 8) * track.totalLength + 40;
    const sm = sampleTrackAt(track, s);
    const side = i % 2 === 0 ? -1 : 1;
    const lat = side * (rw + 14);
    const yaw = Math.atan2(-sm.tx * side, -sm.tz * side);

    const tex = createBillboardTexture(SPONSORS[i % SPONSORS.length], accent);
    const boardMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.28,
      roughness: 0.62,
      metalness: 0.1,
    });

    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(sm.x + sm.nx * lat, 5.4, sm.z + sm.nz * lat);
    board.rotation.y = yaw;
    board.castShadow = !isSoftwareGl;
    worldGroup.add(board);

    for (const off of [-4.2, 4.2]) {
      const post = new THREE.Mesh(postGeo, boardFrameMat);
      post.position.set(
        sm.x + sm.nx * lat + sm.tx * off,
        0,
        sm.z + sm.nz * lat + sm.tz * off,
      );
      post.rotation.y = yaw;
      post.castShadow = !isSoftwareGl;
      worldGroup.add(post);
    }
  }

  // ---------------------------------------------------------------- brake boards
  const boardTexCache = new Map<number, THREE.CanvasTexture>();
  const getBoardTex = (n: number) => {
    let t = boardTexCache.get(n);
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f2f4f8';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#c0271c';
    ctx.fillRect(0, 0, 128, 18);
    ctx.fillRect(0, 110, 128, 18);
    ctx.fillStyle = '#101419';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 74px "Barlow Condensed", Arial, sans-serif';
    ctx.fillText(String(n), 64, 68);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    boardTexCache.set(n, t);
    return t;
  };

  const markerGeo = new THREE.BoxGeometry(1.2, 1.2, 0.1);
  for (const n of [100, 50]) {
    const mat = new THREE.MeshStandardMaterial({ map: getBoardTex(n), roughness: 0.6 });
    const count = 3;
    const inst = new THREE.InstancedMesh(markerGeo, mat, count);
    for (let i = 0; i < count; i++) {
      const s = track.totalLength * (0.15 + i * 0.28);
      const sm = sampleTrackAt(track, s - n * 0.5);
      const side = i % 2 === 0 ? -1 : 1;
      dummy.position.set(
        sm.x + sm.nx * side * (rw + 2.6),
        1.1,
        sm.z + sm.nz * side * (rw + 2.6),
      );
      dummy.rotation.set(0, Math.atan2(-sm.tx, -sm.tz), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    worldGroup.add(inst);
  }
}
