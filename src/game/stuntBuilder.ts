import * as THREE from 'three';
import { attachStaticBvh } from './engine/bvhHelper';
import { mulberry32 } from './engine/rng';
import { TUNING } from './physics/tuning';
import {
  getStuntCrossSectionPoint,
  getStuntCrossSegments,
  type BoostPadData,
  type StuntPieceData,
} from './stunts';
import type { TrackData } from './track';

export interface StuntWorldHandles {
  group: THREE.Group;
  boostPadMaterials: THREE.MeshStandardMaterial[];
  speedGateMaterials: Array<{
    mat: THREE.MeshStandardMaterial;
    requiredSpeed: number;
    x: number;
    z: number;
    kind: StuntPieceData['kind'];
  }>;
  updateBoostPads: (timeSec: number, playerSpeed?: number) => void;
}

function buildRailStrip(
  piece: StuntPieceData,
  side: -1 | 1,
  halfWidthOffset: number,
  railHeight: number,
  skipGaps: boolean,
): THREE.BufferGeometry | null {
  const frames = piece.frames;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertCount = 0;

  // Offset half-pipe guardrails by pipeDepth along local up so rails sit flush on the lip
  const lipOffset = piece.kind === 'half-pipe' ? piece.pipeDepth : 0;

  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];
    if (skipGaps && (f0.isGap || f1.isGap)) continue;

    const w0 = (f0.halfWidth + halfWidthOffset) * side;
    const w1 = (f1.halfWidth + halfWidthOffset) * side;

    const b0x = f0.x + f0.rx * w0 + f0.ux * lipOffset;
    const b0y = f0.y + f0.ry * w0 + f0.uy * lipOffset;
    const b0z = f0.z + f0.rz * w0 + f0.uz * lipOffset;
    const t0x = b0x + f0.ux * railHeight;
    const t0y = b0y + f0.uy * railHeight;
    const t0z = b0z + f0.uz * railHeight;

    const b1x = f1.x + f1.rx * w1 + f1.ux * lipOffset;
    const b1y = f1.y + f1.ry * w1 + f1.uy * lipOffset;
    const b1z = f1.z + f1.rz * w1 + f1.uz * lipOffset;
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

/**
 * Builds smooth-shaded indexed deck geometry using the single-source cross-section
 * helper shared with Jolt WASM collision triangles.
 */
function buildStuntDeckGeometry(piece: StuntPieceData): THREE.BufferGeometry | null {
  const frames = piece.frames;
  if (frames.length < 2) return null;
  const crossSegs = getStuntCrossSegments(piece);
  const stride = crossSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    for (let j = 0; j <= crossSegs; j++) {
      const a = -1 + (j / crossSegs) * 2;
      const pt = getStuntCrossSectionPoint(f, piece, a);
      positions.push(pt[0], pt[1], pt[2]);
      uvs.push(j / crossSegs, f.u * 8);
    }
  }

  for (let i = 0; i < frames.length - 1; i++) {
    if (frames[i].isGap || frames[i + 1].isGap) continue;
    for (let j = 0; j < crossSegs; j++) {
      const v00 = i * stride + j;
      const v01 = v00 + 1;
      const v10 = (i + 1) * stride + j;
      const v11 = v10 + 1;
      indices.push(v00, v01, v10, v01, v11, v10);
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
 * Half-Pipe, Twisted Ribbon, Gap Jump), flush raised guardrails, non-piercing support
 * pylons, animated Boost Pad chevron strips, and entry Speed Gates (amber -> green).
 */
export function buildStuntWorld(
  track: TrackData,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
): StuntWorldHandles {
  const group = new THREE.Group();
  group.name = 'stunt-world-group';
  const boostPadMaterials: THREE.MeshStandardMaterial[] = [];
  const speedGateMaterials: StuntWorldHandles['speedGateMaterials'] = [];

  if ((!track.stunts || track.stunts.length === 0) && (!track.boostPads || track.boostPads.length === 0)) {
    worldGroup.add(group);
    return { group, boostPadMaterials, speedGateMaterials, updateBoostPads: () => {} };
  }

  const rng = mulberry32(track.mapConfig.seed ^ 0x45d9f3b);
  const pylonGeo = new THREE.CylinderGeometry(0.65, 0.9, 1, 8);
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.52,
    metalness: 0.68,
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
        roughness: 0.38,
        metalness: 0.42,
        side: THREE.DoubleSide,
      });
      const deckMesh = new THREE.Mesh(deckGeo, deckMat);
      deckMesh.name = `stunt-deck-${piece.kind}-${piece.id}`;
      deckMesh.receiveShadow = true;
      deckMesh.castShadow = !isSoftwareGl;
      group.add(deckMesh);
    }

    // Raised glowing guardrails seated flush on the deck edges (including half-pipe lips)
    const railMat = new THREE.MeshStandardMaterial({
      color: piece.colorAccent,
      emissive: piece.colorAccent,
      emissiveIntensity: 0.62,
      roughness: 0.28,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    const edgeOffset = piece.kind === 'half-pipe' ? 0.12 : 0.05;
    for (const side of [-1, 1] as const) {
      const railGeo = buildRailStrip(piece, side, edgeOffset, piece.guardrailHeight, true);
      if (railGeo) {
        const railMesh = new THREE.Mesh(railGeo, railMat);
        railMesh.name = `stunt-rail-${piece.id}-${side}`;
        railMesh.castShadow = !isSoftwareGl;
        group.add(railMesh);
      }
    }

    // Skip pylons on loop & inverted frames (uy <= 0.15) so supports never pierce loops
    if (piece.kind !== 'loop') {
      const pylonStep = Math.max(8, Math.floor(piece.frames.length / 8));
      for (let i = 0; i < piece.frames.length; i += pylonStep) {
        const f = piece.frames[i];
        if (f.isGap || f.y < 2.2 || f.uy <= 0.15) continue;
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

    // Stunt entry Speed Gate arch (amber -> green when player speed meets threshold)
    if (
      piece.frames.length > 0 &&
      (piece.kind === 'loop' || piece.kind === 'corkscrew' || piece.kind === 'twisted-ribbon' || piece.kind === 'gap-jump')
    ) {
      const f0 = piece.frames[0];
      const gateMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.95,
        roughness: 0.22,
        metalness: 0.5,
      });
      const gateGroup = new THREE.Group();
      gateGroup.position.set(f0.x, f0.y, f0.z);
      gateGroup.rotation.y = Math.atan2(-f0.tx, -f0.tz);
      const span = f0.halfWidth + 0.9;
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.6, 0.45), pylonMat);
        post.position.set(sx * span, 3.8, 0);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 6.2, 0.56), gateMat);
        strip.position.set(sx * (span - 0.22), 3.6, 0);
        gateGroup.add(post, strip);
      }
      const header = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.5, 0.55, 0.55), gateMat);
      header.position.set(0, 7.3, 0);
      gateGroup.add(header);
      group.add(gateGroup);

      speedGateMaterials.push({
        mat: gateMat,
        requiredSpeed: piece.kind === 'gap-jump' ? 24 : TUNING.stunt.invertedStickSpeed,
        x: f0.x,
        z: f0.z,
        kind: piece.kind,
      });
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

  const chevronTex = track.boostPads.length > 0 ? createBoostChevronTexture() : null;
  for (const pad of track.boostPads) {
    buildBoostPadMesh(pad, chevronTex, group, boostPadMaterials);
  }

  worldGroup.add(group);
  return {
    group,
    boostPadMaterials,
    speedGateMaterials,
    updateBoostPads: (timeSec: number, playerSpeed = 0) => {
      if (chevronTex) {
        chevronTex.offset.y = -(timeSec * 1.9) % 1;
      }
      const pulse = 0.85 + Math.sin(timeSec * 8.0) * 0.25;
      for (let i = 0; i < boostPadMaterials.length; i++) {
        boostPadMaterials[i].emissiveIntensity = pulse;
      }
      for (let i = 0; i < speedGateMaterials.length; i++) {
        const g = speedGateMaterials[i];
        const safe = playerSpeed >= g.requiredSpeed;
        const hex = safe ? 0x22c55e : 0xf59e0b;
        g.mat.color.setHex(hex);
        g.mat.emissive.setHex(hex);
        g.mat.emissiveIntensity = safe ? 1.15 : 0.78 + Math.sin(timeSec * 6.5) * 0.22;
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
    roughness: 0.2,
    metalness: 0.35,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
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
