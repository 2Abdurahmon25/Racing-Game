import * as THREE from 'three';
import { attachStaticBvh } from './engine/bvhHelper';
import { mulberry32 } from './engine/rng';
import type { BoostPadData, StuntPieceData } from './stunts';
import type { TrackData } from './track';

export interface StuntWorldHandles {
  group: THREE.Group;
  boostPadMaterials: THREE.MeshStandardMaterial[];
  updateBoostPads: (timeSec: number) => void;
}

function buildRailStrip(
  frames: StuntPieceData['frames'],
  side: -1 | 1,
  halfWidthOffset: number,
  railHeight: number,
  skipGaps: boolean,
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertCount = 0;

  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];
    if (skipGaps && (f0.isGap || f1.isGap)) continue;

    const w0 = (f0.halfWidth + halfWidthOffset) * side;
    const w1 = (f1.halfWidth + halfWidthOffset) * side;

    const b0x = f0.x + f0.rx * w0;
    const b0y = f0.y + f0.ry * w0;
    const b0z = f0.z + f0.rz * w0;
    const t0x = b0x + f0.ux * railHeight;
    const t0y = b0y + f0.uy * railHeight;
    const t0z = b0z + f0.uz * railHeight;

    const b1x = f1.x + f1.rx * w1;
    const b1y = f1.y + f1.ry * w1;
    const b1z = f1.z + f1.rz * w1;
    const t1x = b1x + f1.ux * railHeight;
    const t1y = b1y + f1.uy * railHeight;
    const t1z = b1z + f1.uz * railHeight;

    positions.push(
      b0x, b0y, b0z,
      t0x, t0y, t0z,
      b1x, b1y, b1z,
      t1x, t1y, t1z,
    );
    uvs.push(f0.u * 12, 0, f0.u * 12, 1, f1.u * 12, 0, f1.u * 12, 1);

    indices.push(vertCount, vertCount + 1, vertCount + 2, vertCount + 1, vertCount + 3, vertCount + 2);
    vertCount += 4;
  }

  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildStuntDeckGeometry(piece: StuntPieceData): THREE.BufferGeometry | null {
  const frames = piece.frames;
  const crossSegs = piece.kind === 'half-pipe' ? 10 : 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];
    if (f0.isGap || f1.isGap) continue;

    for (let j = 0; j < crossSegs; j++) {
      const a0 = -1 + (j / crossSegs) * 2;
      const a1 = -1 + ((j + 1) / crossSegs) * 2;

      const d0l = piece.kind === 'half-pipe' ? a0 * a0 * piece.pipeDepth : 0;
      const d0r = piece.kind === 'half-pipe' ? a1 * a1 * piece.pipeDepth : 0;

      const p0lx = f0.x + f0.rx * a0 * f0.halfWidth + f0.ux * d0l;
      const p0ly = f0.y + f0.ry * a0 * f0.halfWidth + f0.uy * d0l;
      const p0lz = f0.z + f0.rz * a0 * f0.halfWidth + f0.uz * d0l;

      const p0rx = f0.x + f0.rx * a1 * f0.halfWidth + f0.ux * d0r;
      const p0ry = f0.y + f0.ry * a1 * f0.halfWidth + f0.uy * d0r;
      const p0rz = f0.z + f0.rz * a1 * f0.halfWidth + f0.uz * d0r;

      const p1lx = f1.x + f1.rx * a0 * f1.halfWidth + f1.ux * d0l;
      const p1ly = f1.y + f1.ry * a0 * f1.halfWidth + f1.uy * d0l;
      const p1lz = f1.z + f1.rz * a0 * f1.halfWidth + f1.uz * d0l;

      const p1rx = f1.x + f1.rx * a1 * f1.halfWidth + f1.ux * d0r;
      const p1ry = f1.y + f1.ry * a1 * f1.halfWidth + f1.uy * d0r;
      const p1rz = f1.z + f1.rz * a1 * f1.halfWidth + f1.uz * d0r;

      positions.push(
        p0lx, p0ly, p0lz,
        p0rx, p0ry, p0rz,
        p1lx, p1ly, p1lz,
        p1rx, p1ry, p1rz,
      );
      uvs.push(
        j / crossSegs, f0.u * 8,
        (j + 1) / crossSegs, f0.u * 8,
        j / crossSegs, f1.u * 8,
        (j + 1) / crossSegs, f1.u * 8,
      );
      indices.push(vertBase, vertBase + 1, vertBase + 2, vertBase + 1, vertBase + 3, vertBase + 2);
      vertBase += 4;
    }
  }

  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  attachStaticBvh(geo);
  return geo;
}

function createBoostChevronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#07131f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < 4; i++) {
      const y = i * 128 + 18;
      const grad = ctx.createLinearGradient(0, y, 0, y + 92);
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(0.55, '#fb923c');
      grad.addColorStop(1, '#fde047');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(24, y + 88);
      ctx.lineTo(128, y + 6);
      ctx.lineTo(232, y + 88);
      ctx.lineTo(192, y + 88);
      ctx.lineTo(128, y + 36);
      ctx.lineTo(64, y + 88);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds modular 3D stunt track meshes (Loop-de-Loop, Corkscrew, Banked Wall Ride,
 * Half-Pipe, Twisted Ribbon, Gap Jump), raised guardrails, support pylons,
 * and animated Boost Pad chevron strips. Deterministic via mulberry32.
 */
export function buildStuntWorld(
  track: TrackData,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
): StuntWorldHandles {
  const group = new THREE.Group();
  group.name = 'stunt-world-group';
  const boostPadMaterials: THREE.MeshStandardMaterial[] = [];

  if ((!track.stunts || track.stunts.length === 0) && (!track.boostPads || track.boostPads.length === 0)) {
    worldGroup.add(group);
    return { group, boostPadMaterials, updateBoostPads: () => {} };
  }

  const rng = mulberry32(track.mapConfig.seed ^ 0x45d9f3b);
  const pylonGeo = new THREE.CylinderGeometry(0.65, 0.9, 1, 8);
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.6,
  });

  const pylonMatrices: THREE.Matrix4[] = [];
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  for (const piece of track.stunts) {
    const deckGeo = buildStuntDeckGeometry(piece);
    if (deckGeo) {
      const deckMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.42,
        metalness: 0.35,
        side: THREE.DoubleSide,
      });
      const deckMesh = new THREE.Mesh(deckGeo, deckMat);
      deckMesh.name = `stunt-deck-${piece.kind}-${piece.id}`;
      deckMesh.receiveShadow = true;
      deckMesh.castShadow = !isSoftwareGl;
      group.add(deckMesh);
    }

    // Raised glowing guardrails on both edges so cars stay framed and readable upside-down
    const railMat = new THREE.MeshStandardMaterial({
      color: piece.colorAccent,
      emissive: piece.colorAccent,
      emissiveIntensity: 0.55,
      roughness: 0.3,
      metalness: 0.4,
      side: THREE.DoubleSide,
    });
    const edgeOffset = piece.kind === 'half-pipe' ? 0.12 : 0.05;
    for (const side of [-1, 1] as const) {
      const railGeo = buildRailStrip(piece.frames, side, edgeOffset, piece.guardrailHeight, true);
      if (railGeo) {
        const railMesh = new THREE.Mesh(railGeo, railMat);
        railMesh.name = `stunt-rail-${piece.id}-${side}`;
        railMesh.castShadow = !isSoftwareGl;
        group.add(railMesh);
      }
    }

    // Deterministic structural support pylons under elevated segments
    const pylonStep = Math.max(8, Math.floor(piece.frames.length / 8));
    for (let i = 0; i < piece.frames.length; i += pylonStep) {
      const f = piece.frames[i];
      if (f.isGap || f.y < 2.2) continue;
      const jitter = 0.94 + rng() * 0.12;
      for (const side of [-1, 1] as const) {
        const sx = f.x + f.rx * side * (f.halfWidth * 0.86);
        const sz = f.z + f.rz * side * (f.halfWidth * 0.86);
        const h = Math.max(1.5, f.y - 0.1);
        tmpPos.set(sx, h * 0.5, sz);
        tmpQuat.identity();
        tmpScale.set(jitter, h, jitter);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        pylonMatrices.push(tmpMat.clone());
      }
    }
  }

  if (pylonMatrices.length > 0) {
    const pylons = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonMatrices.length);
    pylons.name = 'stunt-pylons';
    for (let i = 0; i < pylonMatrices.length; i++) {
      pylons.setMatrixAt(i, pylonMatrices[i]);
    }
    pylons.instanceMatrix.needsUpdate = true;
    pylons.castShadow = !isSoftwareGl;
    pylons.receiveShadow = true;
    group.add(pylons);
  } else {
    pylonGeo.dispose();
    pylonMat.dispose();
  }

  // Boost Pad glowing animated chevron strips
  const chevronTex =
    track.boostPads.length > 0 ? createBoostChevronTexture() : null;
  for (const pad of track.boostPads) {
    buildBoostPadMesh(pad, chevronTex, group, boostPadMaterials);
  }

  worldGroup.add(group);
  return {
    group,
    boostPadMaterials,
    updateBoostPads: (timeSec: number) => {
      if (chevronTex) {
        chevronTex.offset.y = -(timeSec * 1.9) % 1;
      }
      const pulse = 0.85 + Math.sin(timeSec * 8.0) * 0.25;
      for (let i = 0; i < boostPadMaterials.length; i++) {
        boostPadMaterials[i].emissiveIntensity = pulse;
      }
    },
  };
}

function buildBoostPadMesh(
  pad: BoostPadData,
  tex: THREE.CanvasTexture | null,
  parent: THREE.Group,
  matsOut: THREE.MeshStandardMaterial[],
): void {
  const geo = new THREE.PlaneGeometry(pad.halfWidth * 2, pad.halfLength * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex ?? undefined,
    emissive: 0x38bdf8,
    emissiveMap: tex ?? undefined,
    emissiveIntensity: 0.95,
    roughness: 0.22,
    metalness: 0.3,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  matsOut.push(mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `boost-pad-${pad.id}`;
  mesh.position.set(pad.x, pad.y + 0.05, pad.z);
  mesh.rotation.y = Math.atan2(-pad.tx, -pad.tz);
  parent.add(mesh);
}
