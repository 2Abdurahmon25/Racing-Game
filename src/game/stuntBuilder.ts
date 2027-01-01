import * as THREE from 'three';
import { attachStaticBvh } from './engine/bvhHelper';
import { mulberry32 } from './engine/rng';
import { TUNING } from './physics/tuning';
import { getRoadProfile } from './roadProfiles';
import {
  getStuntCrossSectionPoint,
  getStuntCrossSegments,
  type BoostPadData,
  type StuntPieceData,
} from './stunts';
import type { GameTextures } from './textures';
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

/**
 * Generates a high-contrast road-matched asphalt texture for stunt decks so every
 * stunt surface blends visually with the circuit road (matching tint, wear, center & edge lines).
 */
function createStuntAsphaltTexture(
  asphaltHex: number,
  centerLineHex: number,
  edgeLineHex: number,
  centerStyle: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const baseCol = new THREE.Color(asphaltHex);
    // Keep asphalt dark & readable across sunny/cartoon biomes
    const r = Math.max(24, Math.min(108, Math.round(baseCol.r * 255 * 0.72)));
    const g = Math.max(26, Math.min(114, Math.round(baseCol.g * 255 * 0.72)));
    const b = Math.max(30, Math.min(124, Math.round(baseCol.b * 255 * 0.72)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle aggregate grain + dark tire racing tracks
    const rng = mulberry32(asphaltHex ^ 0x9e3779b9);
    for (let i = 0; i < 4200; i++) {
      const gx = rng() * 512;
      const gy = rng() * 512;
      const v = Math.round((rng() - 0.5) * 26);
      ctx.fillStyle = `rgba(${Math.max(0, r + v)},${Math.max(0, g + v)},${Math.max(0, b + v)},0.32)`;
      ctx.fillRect(gx, gy, 2, 2);
    }
    for (const laneX of [140, 186, 326, 372]) {
      const grad = ctx.createLinearGradient(laneX - 24, 0, laneX + 24, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0.22)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(laneX - 24, 0, 48, 512);
    }

    // Outer white/edge lane lines matching roadSurface.ts inset
    const edgeCss = '#' + edgeLineHex.toString(16).padStart(6, '0');
    ctx.fillStyle = edgeCss;
    ctx.globalAlpha = 0.88;
    ctx.fillRect(24, 0, 10, 512);
    ctx.fillRect(478, 0, 10, 512);

    // Center line matching biome RoadProfile
    const centerCss = '#' + centerLineHex.toString(16).padStart(6, '0');
    ctx.fillStyle = centerCss;
    if (centerStyle === 'double-yellow' || centerStyle === 'double-white') {
      ctx.fillRect(244, 0, 8, 512);
      ctx.fillRect(260, 0, 8, 512);
    } else {
      ctx.fillRect(250, 24, 12, 180);
      ctx.fillRect(250, 280, 12, 180);
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds a low-profile concrete/steel guardrail barrier seated flush on the deck edge
 * (including exact per-frame half-pipe lip height) with smooth height tapering at entry/exit.
 */
function buildBarrierStrip(
  piece: StuntPieceData,
  side: -1 | 1,
  halfWidthOffset: number,
  heightScale: number,
  yBaseOffset: number,
  skipGaps: boolean,
): THREE.BufferGeometry | null {
  const frames = piece.frames;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertCount = 0;

  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];
    if (skipGaps && (f0.isGap || f1.isGap)) continue;

    const h0 = Math.max(0.02, f0.guardrailHeight * heightScale);
    const h1 = Math.max(0.02, f1.guardrailHeight * heightScale);
    if (h0 < 0.03 && h1 < 0.03) continue;

    const lip0 = piece.kind === 'half-pipe' ? f0.pipeDepth : 0;
    const lip1 = piece.kind === 'half-pipe' ? f1.pipeDepth : 0;

    const w0 = (f0.halfWidth + halfWidthOffset) * side;
    const w1 = (f1.halfWidth + halfWidthOffset) * side;

    const base0 = lip0 + yBaseOffset;
    const base1 = lip1 + yBaseOffset;

    const b0x = f0.x + f0.rx * w0 + f0.ux * base0;
    const b0y = f0.y + f0.ry * w0 + f0.uy * base0;
    const b0z = f0.z + f0.rz * w0 + f0.uz * base0;
    const t0x = b0x + f0.ux * h0;
    const t0y = b0y + f0.uy * h0;
    const t0z = b0z + f0.uz * h0;

    const b1x = f1.x + f1.rx * w1 + f1.ux * base1;
    const b1y = f1.y + f1.ry * w1 + f1.uy * base1;
    const b1z = f1.z + f1.rz * w1 + f1.uz * base1;
    const t1x = b1x + f1.ux * h1;
    const t1y = b1y + f1.uy * h1;
    const t1z = b1z + f1.uz * h1;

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
 * Builds smooth-shaded indexed top driving deck geometry using the single-source
 * cross-section helper shared with Jolt WASM collision triangles.
 */
function buildStuntDeckGeometry(piece: StuntPieceData): THREE.BufferGeometry | null {
  const frames = piece.frames;
  if (frames.length < 2) return null;
  const crossSegs = getStuntCrossSegments(piece);
  const stride = crossSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const repeatV = Math.max(4, Math.round(piece.arcLength / 18));

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    for (let j = 0; j <= crossSegs; j++) {
      const a = -1 + (j / crossSegs) * 2;
      const pt = getStuntCrossSectionPoint(f, piece, a);
      positions.push(pt[0], pt[1], pt[2]);
      uvs.push(j / crossSegs, f.u * repeatV);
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

/**
 * Builds a tapered concrete underside/skirt shell directly beneath the asphalt deck
 * so elevated loops, half-pipes, banked walls, and ribbons have solid realistic mass
 * while tapering flush to zero thickness at road entry/exit.
 */
function buildStuntDeckUndersideGeometry(piece: StuntPieceData): THREE.BufferGeometry | null {
  const frames = piece.frames;
  if (frames.length < 2) return null;
  const crossSegs = getStuntCrossSegments(piece);
  const stride = crossSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    // Taper deck thickness to 0.02 at u=0 and u=1 so entry/exit sit completely flush with road asphalt
    const env = Math.min(1, f.u / 0.1) * Math.min(1, (1 - f.u) / 0.1);
    const thick = 0.02 + env * 0.46;
    for (let j = 0; j <= crossSegs; j++) {
      const a = -1 + (j / crossSegs) * 2;
      const pt = getStuntCrossSectionPoint(f, piece, a, 0.22);
      positions.push(
        pt[0] - f.ux * thick,
        pt[1] - f.uy * thick,
        pt[2] - f.uz * thick,
      );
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
      indices.push(v00, v10, v01, v01, v10, v11);
    }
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
 * Builds closed side-edge concrete fascia walls connecting the top deck edge to its underside.
 */
function buildSideFasciaStrip(piece: StuntPieceData, side: -1 | 1): THREE.BufferGeometry | null {
  const frames = piece.frames;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vBase = 0;

  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];
    if (f0.isGap || f1.isGap) continue;

    const e0 = Math.min(1, f0.u / 0.1) * Math.min(1, (1 - f0.u) / 0.1);
    const e1 = Math.min(1, f1.u / 0.1) * Math.min(1, (1 - f1.u) / 0.1);
    const t0 = 0.02 + e0 * 0.46;
    const t1 = 0.02 + e1 * 0.46;

    const top0 = getStuntCrossSectionPoint(f0, piece, side, 0.02);
    const bot0 = getStuntCrossSectionPoint(f0, piece, side, 0.22);
    const top1 = getStuntCrossSectionPoint(f1, piece, side, 0.02);
    const bot1 = getStuntCrossSectionPoint(f1, piece, side, 0.22);

    positions.push(
      top0[0], top0[1], top0[2],
      bot0[0] - f0.ux * t0, bot0[1] - f0.uy * t0, bot0[2] - f0.uz * t0,
      top1[0], top1[1], top1[2],
      bot1[0] - f1.ux * t1, bot1[1] - f1.uy * t1, bot1[2] - f1.uz * t1,
    );
    uvs.push(f0.u * 10, 1, f0.u * 10, 0, f1.u * 10, 1, f1.u * 10, 0);
    indices.push(vBase, vBase + 1, vBase + 2, vBase + 1, vBase + 3, vBase + 2);
    vBase += 4;
  }

  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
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
 * Builds modular 3D stunt track meshes blended seamlessly into the circuit asphalt:
 * matching textured road decks, tapered concrete undersides & side fascia, low-profile
 * tapered concrete/steel guardrails with subtle painted accent trim, non-piercing support
 * pylons, animated Boost Pad chevron strips, and entry Speed Gates (amber -> green).
 */
export function buildStuntWorld(
  track: TrackData,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
  textures?: GameTextures,
): StuntWorldHandles {
  const group = new THREE.Group();
  group.name = 'stunt-world-group';
  const boostPadMaterials: THREE.MeshStandardMaterial[] = [];
  const speedGateMaterials: StuntWorldHandles['speedGateMaterials'] = [];

  if ((!track.stunts || track.stunts.length === 0) && (!track.boostPads || track.boostPads.length === 0)) {
    worldGroup.add(group);
    return { group, boostPadMaterials, speedGateMaterials, updateBoostPads: () => {} };
  }

  const profile = getRoadProfile(track.mapConfig.id);
  const stuntAsphaltTex = createStuntAsphaltTexture(
    profile.asphaltTint,
    profile.centerLineColor,
    profile.edgeLineColor,
    profile.centerLineStyle,
  );

  const deckMat = new THREE.MeshStandardMaterial({
    map: stuntAsphaltTex,
    normalMap: textures?.road.normalMap ?? undefined,
    normalScale: new THREE.Vector2(profile.aggregateStrength * 0.65, profile.aggregateStrength * 0.65),
    roughness: Math.min(0.86, profile.dryRoughness),
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x525d6b,
    map: textures?.concreteWeathered ?? undefined,
    roughness: 0.86,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });

  const barrierWallMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    map: textures?.concreteWeathered ?? undefined,
    roughness: 0.82,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });

  const rng = mulberry32(track.mapConfig.seed ^ 0x45d9f3b);
  const pylonGeo = new THREE.CylinderGeometry(0.65, 0.9, 1, 8);
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x3b4554,
    roughness: 0.62,
    metalness: 0.55,
  });

  const pylonMatrices: THREE.Matrix4[] = [];
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  for (const piece of track.stunts) {
    const deckGeo = buildStuntDeckGeometry(piece);
    if (deckGeo) {
      const deckMesh = new THREE.Mesh(deckGeo, deckMat);
      deckMesh.name = `stunt-deck-${piece.kind}-${piece.id}`;
      deckMesh.receiveShadow = true;
      deckMesh.castShadow = !isSoftwareGl;
      group.add(deckMesh);
    }

    const underGeo = buildStuntDeckUndersideGeometry(piece);
    if (underGeo) {
      const underMesh = new THREE.Mesh(underGeo, concreteMat);
      underMesh.name = `stunt-under-${piece.kind}-${piece.id}`;
      underMesh.receiveShadow = true;
      underMesh.castShadow = !isSoftwareGl;
      group.add(underMesh);
    }

    // Closed concrete side fascia connecting top deck to underside
    for (const side of [-1, 1] as const) {
      const fasciaGeo = buildSideFasciaStrip(piece, side);
      if (fasciaGeo) {
        const fasciaMesh = new THREE.Mesh(fasciaGeo, concreteMat);
        fasciaMesh.name = `stunt-fascia-${piece.id}-${side}`;
        fasciaMesh.receiveShadow = true;
        group.add(fasciaMesh);
      }
    }

    // Low-profile tapered concrete barrier wall + slim subtle painted accent top rail
    const trimMat = new THREE.MeshStandardMaterial({
      color: piece.colorAccent,
      emissive: piece.colorAccent,
      emissiveIntensity: 0.22,
      roughness: 0.42,
      metalness: 0.35,
      side: THREE.DoubleSide,
    });
    const edgeOffset = piece.kind === 'half-pipe' ? 0.08 : 0.04;
    for (const side of [-1, 1] as const) {
      const wallGeo = buildBarrierStrip(piece, side, edgeOffset, 0.82, 0, true);
      if (wallGeo) {
        const wallMesh = new THREE.Mesh(wallGeo, barrierWallMat);
        wallMesh.name = `stunt-rail-${piece.id}-${side}`;
        wallMesh.castShadow = !isSoftwareGl;
        wallMesh.receiveShadow = true;
        group.add(wallMesh);
      }
      const trimGeo = buildBarrierStrip(piece, side, edgeOffset, 0.18, piece.guardrailHeight * 0.72, true);
      if (trimGeo) {
        const trimMesh = new THREE.Mesh(trimGeo, trimMat);
        trimMesh.name = `stunt-trim-${piece.id}-${side}`;
        group.add(trimMesh);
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
          const h = Math.max(1.5, f.y - 0.35);
          tmpPos.set(sx, h * 0.5, sz);
          tmpQuat.identity();
          tmpScale.set(jitter, h, jitter);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          pylonMatrices.push(tmpMat.clone());
        }
      }
    }

    // Stunt entry Speed Gate arch (clean motorsport steel frame with subtle amber -> green light strips)
    if (
      piece.frames.length > 0 &&
      (piece.kind === 'loop' || piece.kind === 'corkscrew' || piece.kind === 'twisted-ribbon' || piece.kind === 'gap-jump')
    ) {
      const f0 = piece.frames[0];
      const gateMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.72,
        roughness: 0.28,
        metalness: 0.4,
      });
      const gateGroup = new THREE.Group();
      gateGroup.position.set(f0.x, f0.y, f0.z);
      gateGroup.rotation.y = Math.atan2(-f0.tx, -f0.tz);
      const span = f0.halfWidth + 0.85;
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 7.2, 0.42), pylonMat);
        post.position.set(sx * span, 3.6, 0);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.4, 0.48), gateMat);
        strip.position.set(sx * (span - 0.2), 3.4, 0);
        gateGroup.add(post, strip);
      }
      const header = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.45, 0.45, 0.45), pylonMat);
      header.position.set(0, 7.1, 0);
      const headerStrip = new THREE.Mesh(new THREE.BoxGeometry(span * 1.85, 0.18, 0.5), gateMat);
      headerStrip.position.set(0, 6.95, 0);
      gateGroup.add(header, headerStrip);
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
        g.mat.emissiveIntensity = safe ? 0.95 : 0.65 + Math.sin(timeSec * 6.5) * 0.2;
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
  mesh.position.set(pad.x, pad.y + 0.02, pad.z);
  mesh.rotation.y = Math.atan2(-pad.tx, -pad.tz);
  parent.add(mesh);
}
