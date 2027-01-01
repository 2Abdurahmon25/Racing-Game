import { mulberry32 } from './engine/rng';
import type { BoostPadBlueprint, StuntPieceBlueprint, StuntPieceKind } from './types';

export interface StuntFrame {
  u: number;          // normalized progress 0..1 within piece
  s: number;          // corresponding circuit arc length
  x: number;
  y: number;
  z: number;
  tx: number;         // unit forward tangent
  ty: number;
  tz: number;
  rx: number;         // unit right vector
  ry: number;
  rz: number;
  ux: number;         // unit surface up/normal vector
  uy: number;
  uz: number;
  halfWidth: number;
  guardrailHeight: number;
  bankAngle: number;  // radians
  isGap: boolean;     // true inside open gap-jump span
  /** Per-frame concave depth for smooth half-pipe entry/exit blending */
  pipeDepth: number;
}

export interface StuntPieceData {
  id: number;
  kind: StuntPieceKind;
  startS: number;
  endS: number;
  length: number;
  /** True 3D polyline arc length across frames (used for loop physics coupling) */
  arcLength: number;
  halfWidth: number;
  guardrailHeight: number;
  frames: StuntFrame[];
  colorAccent: number;
  /** Peak lateral/elevation bounds in XZ for clearing conflicting props */
  centerX: number;
  centerZ: number;
  clearRadius: number;
  /** Peak height profile for half-pipe concave cross section */
  pipeDepth: number;
  /** Optional launch pitch speed factor for gap jumps */
  launchUpMult: number;
}

export interface BoostPadData {
  id: number;
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  lateral: number;
  halfWidth: number;
  halfLength: number;
  linkedStuntId: number | null;
}

export interface StuntSurfaceSample {
  onStunt: boolean;
  stuntId: number;
  kind: StuntPieceKind;
  u: number;
  s: number;
  x: number;
  y: number;
  z: number;
  lateral: number;
  halfWidth: number;
  guardrailHeight: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  ry: number;
  rz: number;
  nx: number;
  ny: number;
  nz: number;
  tiltAngleDeg: number;
  isGap: boolean;
  launchUpMult: number;
}

export interface TrackBaseSampler {
  totalLength: number;
  roadHalfWidth: number;
  sampleAt: (s: number) => {
    x: number;
    z: number;
    tx: number;
    tz: number;
    nx: number;
    nz: number;
    s: number;
  };
  wrapS: (s: number) => number;
}

const STUNT_ACCENT_BY_KIND: Record<StuntPieceKind, number> = {
  loop: 0x38bdf8,
  corkscrew: 0xf97316,
  'banked-wall': 0xfacc15,
  'half-pipe': 0x22d3ee,
  'twisted-ribbon': 0xc084fc,
  'gap-jump': 0xfb7185,
};

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Rotates vector (vx, vy, vz) around unit axis (ax, ay, az) using Rodrigues' formula.
 * Pure, allocation-free, and immune to Euler gimbal lock.
 */
export function rotateAroundAxis(
  vx: number,
  vy: number,
  vz: number,
  ax: number,
  ay: number,
  az: number,
  angle: number,
): [number, number, number] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dot = ax * vx + ay * vy + az * vz;
  const cx = ay * vz - az * vy;
  const cy = az * vx - ax * vz;
  const cz = ax * vy - ay * vx;
  return [
    vx * cos + cx * sin + ax * dot * (1 - cos),
    vy * cos + cy * sin + ay * dot * (1 - cos),
    vz * cos + cz * sin + az * dot * (1 - cos),
  ];
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function cross3(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): [number, number, number] {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

function wrapDeltaS(a: number, b: number, totalLength: number): number {
  let d = a - b;
  const half = totalLength * 0.5;
  while (d > half) d -= totalLength;
  while (d < -half) d += totalLength;
  return d;
}

/**
 * Generates deterministic high-segment 3D frames for a single stunt piece
 * anchored cleanly onto the host track spline.
 */
export function buildStuntPieceFrames(
  bp: StuntPieceBlueprint,
  sampler: TrackBaseSampler,
  rng: () => number,
): StuntPieceData & { startS: number; endS: number } {
  const totalLen = sampler.totalLength;
  const startS = sampler.wrapS(bp.rel * totalLen);
  const length = Math.max(48, Math.min(totalLen * 0.28, bp.length));
  const endS = sampler.wrapS(startS + length);

  const defaultSegs: Record<StuntPieceKind, number> = {
    loop: 96,
    corkscrew: 96,
    'banked-wall': 64,
    'half-pipe': 60,
    'twisted-ribbon': 88,
    'gap-jump': 52,
  };
  const segCount = Math.max(24, bp.segments ?? defaultSegs[bp.kind]);
  const halfWidth = Math.max(9.0, sampler.roadHalfWidth * (bp.kind === 'half-pipe' ? 1.18 : 0.96));
  const guardrailHeight =
    bp.kind === 'loop' || bp.kind === 'corkscrew' || bp.kind === 'twisted-ribbon'
      ? 1.15
      : bp.kind === 'banked-wall'
      ? 1.35
      : bp.kind === 'half-pipe'
      ? 0.95
      : 0.85;

  // Deterministic subtle variation per piece via mulberry32
  const jitterSign = rng() < 0.5 ? 1 : -1;
  const loopRadius = bp.radius ?? 22.0;
  const loopOffset = bp.latOffset ?? 16.5 * jitterSign;
  const targetBankRad = ((bp.bankDeg ?? 92) * Math.PI) / 180;
  const pipeDepth = bp.kind === 'half-pipe' ? (bp.height ?? 5.0) : 0;
  const jumpHeight = bp.height ?? 8.2;
  const ROAD_Y = 0.042;

  const frames: StuntFrame[] = [];
  let sumX = 0;
  let sumZ = 0;

  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const baseS = sampler.wrapS(startS + u * length);
    const base = sampler.sampleAt(baseS);

    let px = base.x;
    let py = ROAD_Y;
    let pz = base.z;
    let tx = base.tx;
    let ty = 0;
    let tz = base.tz;
    let ux = 0;
    let uy = 1;
    let uz = 0;
    let bankAngle = 0;
    let isGap = false;
    let framePipeDepth = 0;
    // Smoothly taper guardrail height from 0 at entry/exit so no barrier wall pops out of the road
    const railEnv = smoothstep01(u / 0.12) * smoothstep01((1 - u) / 0.12);
    const frameRailH = guardrailHeight * (bp.kind === 'gap-jump' ? 0.6 + 0.4 * railEnv : railEnv);

    if (bp.kind === 'loop') {
      // Single continuous reference frame across entry (0..0.14), 360° circle (0.14..0.86),
      // and exit (0.86..1.0), seamlessly anchored onto exact road start/end points at u=0 and u=1.
      const midS = sampler.wrapS(startS + length * 0.5);
      const mid = sampler.sampleAt(midS);
      const startPt = sampler.sampleAt(startS);
      const endPt = sampler.sampleAt(endS);
      const loopCenterY = loopRadius + ROAD_Y + 0.48;
      const entrySpan = Math.max(18, loopRadius * 1.4);

      const evalLoopPos = (uu: number): [number, number, number] => {
        const lat = (smoothstep01(uu) - 0.5) * loopOffset;
        if (uu < 0.14) {
          const k = Math.max(0, uu / 0.14);
          const blend = smoothstep01(k);
          const fwd = -entrySpan * (1 - k);
          const loopAnchorX = mid.x + mid.tx * fwd + mid.nx * lat;
          const loopAnchorZ = mid.z + mid.tz * fwd + mid.nz * lat;
          // At k=0 sit flush on exact road centerline (startPt), smoothly blending into loop entry tangent
          const x = startPt.x + (loopAnchorX - startPt.x) * blend;
          const z = startPt.z + (loopAnchorZ - startPt.z) * blend;
          const y = ROAD_Y + 0.48 * blend;
          return [x, y, z];
        }
        if (uu <= 0.86) {
          const lu = (uu - 0.14) / 0.72;
          const theta = lu * Math.PI * 2;
          const fwd = Math.sin(theta) * loopRadius;
          const y = loopCenterY - Math.cos(theta) * loopRadius;
          return [mid.x + mid.tx * fwd + mid.nx * lat, y, mid.z + mid.tz * fwd + mid.nz * lat];
        }
        const k = Math.min(1, (uu - 0.86) / 0.14);
        const blend = smoothstep01(k);
        const fwd = entrySpan * k;
        const loopAnchorX = mid.x + mid.tx * fwd + mid.nx * lat;
        const loopAnchorZ = mid.z + mid.tz * fwd + mid.nz * lat;
        // Smoothly merge back onto exact road centerline (endPt) at k=1
        const x = loopAnchorX + (endPt.x - loopAnchorX) * blend;
        const z = loopAnchorZ + (endPt.z - loopAnchorZ) * blend;
        const y = ROAD_Y + 0.48 * (1 - blend);
        return [x, y, z];
      };

      [px, py, pz] = evalLoopPos(u);

      if (u >= 0.14 && u <= 0.86) {
        const lu = (u - 0.14) / 0.72;
        const theta = lu * Math.PI * 2;
        const dLatDu = 6 * u * (1 - u) * loopOffset;
        const dFwdDu = (Math.cos(theta) * loopRadius * Math.PI * 2) / 0.72;
        const dYDu = (Math.sin(theta) * loopRadius * Math.PI * 2) / 0.72;
        [tx, ty, tz] = normalize3(
          mid.tx * dFwdDu + mid.nx * dLatDu,
          dYDu,
          mid.tz * dFwdDu + mid.nz * dLatDu,
        );
        [ux, uy, uz] = normalize3(-Math.sin(theta) * mid.tx, Math.cos(theta), -Math.sin(theta) * mid.tz);
      } else {
        const eps = 1e-3;
        const pPrev = evalLoopPos(Math.max(0, u - eps));
        const pNext = evalLoopPos(Math.min(1, u + eps));
        [tx, ty, tz] = normalize3(pNext[0] - pPrev[0], pNext[1] - pPrev[1], pNext[2] - pPrev[2]);
        const [rxTmp, ryTmp, rzTmp] = normalize3(...cross3(tx, ty, tz, 0, 1, 0));
        [ux, uy, uz] = normalize3(...cross3(rxTmp, ryTmp, rzTmp, tx, ty, tz));
      }
    } else if (bp.kind === 'corkscrew') {
      // Helical 360° barrel roll with smooth flush ground entry & exit
      const rollEnv = smoothstep01(Math.min(1, u / 0.18)) * smoothstep01(Math.min(1, (1 - u) / 0.18));
      const rollRad = u * Math.PI * 2;
      const liftR = (bp.radius ?? 9.5) * rollEnv;
      py = ROAD_Y + (1 - Math.cos(rollRad)) * liftR * 0.62 + rollEnv * 1.4;
      px = base.x + base.nx * Math.sin(rollRad) * liftR * 0.35;
      pz = base.z + base.nz * Math.sin(rollRad) * liftR * 0.35;
      bankAngle = rollRad * (jitterSign > 0 ? 1 : -1) * smoothstep01(Math.min(1, u / 0.08)) * smoothstep01(Math.min(1, (1 - u) / 0.08));
      [ux, uy, uz] = rotateAroundAxis(0, 1, 0, base.tx, 0, base.tz, bankAngle);
      const slopeY = (Math.sin(rollRad) * (Math.PI * 2) * liftR * 0.62) / Math.max(1, length);
      [tx, ty, tz] = normalize3(base.tx, slopeY, base.tz);
    } else if (bp.kind === 'banked-wall') {
      // Steep wall ride (75°..110°) smoothly rising out of the flat road
      const env = smoothstep01(u / 0.24) * smoothstep01((1 - u) / 0.24);
      bankAngle = targetBankRad * env * jitterSign;
      py = ROAD_Y + env * 2.6;
      px = base.x + base.nx * env * jitterSign * 1.8;
      pz = base.z + base.nz * env * jitterSign * 1.8;
      [ux, uy, uz] = rotateAroundAxis(0, 1, 0, base.tx, 0, base.tz, bankAngle);
    } else if (bp.kind === 'half-pipe') {
      // Smoothly morphing U-trough: completely flat road at u=0 and u=1, full bowl in middle
      const env = smoothstep01(u / 0.22) * smoothstep01((1 - u) / 0.22);
      py = ROAD_Y;
      framePipeDepth = pipeDepth * env;
      ux = 0;
      uy = 1;
      uz = 0;
    } else if (bp.kind === 'twisted-ribbon') {
      // 180° roll to upside-down road and back to upright, flush at both ends
      const twist = smoothstep01(u / 0.34) * (1 - smoothstep01((u - 0.66) / 0.34));
      bankAngle = Math.PI * twist * jitterSign;
      py = ROAD_Y + twist * (bp.height ?? 13.5);
      [ux, uy, uz] = rotateAroundAxis(0, 1, 0, base.tx, 0, base.tz, bankAngle);
    } else if (bp.kind === 'gap-jump') {
      // Launch ramp (0..0.34), open airborne gap (0.34..0.64), forgiving landing ramp (0.64..1.0)
      if (u < 0.34) {
        const k = u / 0.34;
        py = ROAD_Y + Math.pow(k, 1.55) * jumpHeight;
        const slope = (1.55 * Math.pow(Math.max(0.01, k), 0.55) * jumpHeight) / (0.34 * length);
        [tx, ty, tz] = normalize3(base.tx, slope, base.tz);
        [ux, uy, uz] = normalize3(-base.tx * slope, 1, -base.tz * slope);
      } else if (u < 0.64) {
        isGap = true;
        const k = (u - 0.34) / 0.3;
        py = ROAD_Y + jumpHeight * (1 - k * 0.35);
      } else {
        const k = (u - 0.64) / 0.36;
        const landH = jumpHeight * 0.65;
        py = ROAD_Y + Math.pow(1 - k, 1.45) * landH;
        const slope = (-1.45 * Math.pow(Math.max(0.01, 1 - k), 0.45) * landH) / (0.36 * length);
        [tx, ty, tz] = normalize3(base.tx, slope, base.tz);
        [ux, uy, uz] = normalize3(-base.tx * slope, 1, -base.tz * slope);
      }
    }

    // Orthonormal right vector = normalize(cross(forward, up))
    let [rx, ry, rz] = cross3(tx, ty, tz, ux, uy, uz);
    if (Math.hypot(rx, ry, rz) < 0.001) {
      [rx, ry, rz] = [base.nx, 0, base.nz];
    } else {
      [rx, ry, rz] = normalize3(rx, ry, rz);
    }
    // Re-orthogonalize up = cross(right, forward)
    [ux, uy, uz] = normalize3(...cross3(rx, ry, rz, tx, ty, tz));

    sumX += px;
    sumZ += pz;
    frames.push({
      u,
      s: baseS,
      x: px,
      y: py,
      z: pz,
      tx,
      ty,
      tz,
      rx,
      ry,
      rz,
      ux,
      uy,
      uz,
      halfWidth,
      guardrailHeight: frameRailH,
      bankAngle,
      isGap,
      pipeDepth: framePipeDepth,
    });
  }

  const inv = 1 / frames.length;
  const centerX = sumX * inv;
  const centerZ = sumZ * inv;
  let maxDistSq = 0;
  let arcLength = 0;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const dx = f.x - centerX;
    const dz = f.z - centerZ;
    const dSq = dx * dx + dz * dz;
    if (dSq > maxDistSq) maxDistSq = dSq;
    if (i > 0) {
      const p = frames[i - 1];
      arcLength += Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z);
    }
  }

  return {
    id: 0,
    kind: bp.kind,
    startS,
    endS,
    length,
    arcLength: Math.max(length, arcLength),
    halfWidth,
    guardrailHeight,
    frames,
    colorAccent: STUNT_ACCENT_BY_KIND[bp.kind],
    centerX,
    centerZ,
    clearRadius: Math.sqrt(maxDistSq) + halfWidth + 6,
    pipeDepth,
    launchUpMult: bp.kind === 'gap-jump' ? 0.56 : 0,
  };
}

/**
 * Builds all stunt pieces and deterministic pre-stunt Boost Pads for a circuit.
 */
export function buildStuntPiecesAndPads(
  stuntBlueprints: readonly StuntPieceBlueprint[] | undefined,
  padBlueprints: readonly BoostPadBlueprint[] | undefined,
  sampler: TrackBaseSampler,
  seed: number,
): { stunts: StuntPieceData[]; boostPads: BoostPadData[] } {
  const rng = mulberry32(seed ^ 0x51a7b051);
  const stunts: StuntPieceData[] = [];
  const boostPads: BoostPadData[] = [];

  if (stuntBlueprints && stuntBlueprints.length > 0) {
    for (let i = 0; i < stuntBlueprints.length; i++) {
      const bp = stuntBlueprints[i];
      const piece = buildStuntPieceFrames(bp, sampler, rng);
      piece.id = i + 1;
      stunts.push(piece);

      const autoPad =
        bp.addBoostPad ??
        (bp.kind === 'loop' || bp.kind === 'corkscrew' || bp.kind === 'twisted-ribbon' || bp.kind === 'gap-jump');
      if (autoPad) {
        const padS = sampler.wrapS(piece.startS - 20);
        const sm = sampler.sampleAt(padS);
        boostPads.push({
          id: boostPads.length + 1,
          s: padS,
          x: sm.x,
          y: 0.08,
          z: sm.z,
          tx: sm.tx,
          tz: sm.tz,
          nx: sm.nx,
          nz: sm.nz,
          lateral: 0,
          halfWidth: 5.2,
          halfLength: 6.5,
          linkedStuntId: piece.id,
        });
      }
    }
  }

  if (padBlueprints && padBlueprints.length > 0) {
    for (const pb of padBlueprints) {
      const padS = sampler.wrapS(pb.rel * sampler.totalLength);
      const sm = sampler.sampleAt(padS);
      const lat = pb.lateral ?? 0;
      boostPads.push({
        id: boostPads.length + 1,
        s: padS,
        x: sm.x + sm.nx * lat,
        y: 0.08,
        z: sm.z + sm.nz * lat,
        tx: sm.tx,
        tz: sm.tz,
        nx: sm.nx,
        nz: sm.nz,
        lateral: lat,
        halfWidth: (pb.width ?? 10.0) * 0.5,
        halfLength: (pb.length ?? 12.0) * 0.5,
        linkedStuntId: null,
      });
    }
  }

  return { stunts, boostPads };
}

/**
 * Evaluates whether a racer at track arc-length `sHint` is on an active stunt piece,
 * returning the exact interpolated 3D deck pose, normal, tilt angle, and gap state.
 * Disambiguates overlapping XZ loops/corkscrews using `sHint` continuity.
 */
export function sampleStuntSurface(
  stunts: readonly StuntPieceData[],
  totalLength: number,
  sHint: number,
  x: number,
  y: number,
  z: number,
): StuntSurfaceSample | null {
  if (!stunts || stunts.length === 0) return null;

  let bestPiece: StuntPieceData | null = null;
  let bestU = 0;

  for (let i = 0; i < stunts.length; i++) {
    const st = stunts[i];
    const relS = wrapDeltaS(sHint, st.startS, totalLength);
    if (relS >= -1.5 && relS <= st.length + 1.5) {
      const uCand = Math.max(0, Math.min(1, relS / st.length));
      const fIdxCand = Math.min(st.frames.length - 1, Math.round(uCand * (st.frames.length - 1)));
      const fc = st.frames[fIdxCand];
      // Vertical proximity / detach guard so a car on the ground (y=0) inside a loop
      // does not stay snapped to the elevated/overhead inverted deck.
      const vertGap = Math.abs(y - fc.y);
      const maxAttachGap = fc.isGap ? 18 : st.kind === 'half-pipe' ? 9.5 + st.pipeDepth : 7.5;
      if (vertGap > maxAttachGap && fc.y > 4.5 && y < 2.2) {
        continue;
      }
      bestPiece = st;
      bestU = uCand;
      break;
    }
  }

  if (!bestPiece || bestPiece.frames.length < 2) return null;

  const frames = bestPiece.frames;
  const fIdx = bestU * (frames.length - 1);
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(frames.length - 1, i0 + 1);
  const t = fIdx - i0;
  const a = frames[i0];
  const b = frames[i1];

  const fx = a.x + (b.x - a.x) * t;
  const fy = a.y + (b.y - a.y) * t;
  const fz = a.z + (b.z - a.z) * t;

  const [tx, ty, tz] = normalize3(
    a.tx + (b.tx - a.tx) * t,
    a.ty + (b.ty - a.ty) * t,
    a.tz + (b.tz - a.tz) * t,
  );
  const [rx, ry, rz] = normalize3(
    a.rx + (b.rx - a.rx) * t,
    a.ry + (b.ry - a.ry) * t,
    a.rz + (b.rz - a.rz) * t,
  );
  let [nx, ny, nz] = normalize3(
    a.ux + (b.ux - a.ux) * t,
    a.uy + (b.uy - a.uy) * t,
    a.uz + (b.uz - a.uz) * t,
  );

  // Project car position onto local right axis for lateral offset & half-pipe curvature
  const dx = x - fx;
  const dy = y - fy;
  const dz = z - fz;
  const lateral = dx * rx + dy * ry + dz * rz;
  const halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;

  let surfY = fy;
  const activePipeDepth = a.pipeDepth + (b.pipeDepth - a.pipeDepth) * t;
  if (bestPiece.kind === 'half-pipe' && activePipeDepth > 0.001) {
    const normLat = Math.max(-1, Math.min(1, lateral / halfWidth));
    surfY += normLat * normLat * activePipeDepth;
    // Tilt normal inward along parabolic U-ramp walls
    const slopeLat = (2 * normLat * activePipeDepth) / halfWidth;
    [nx, ny, nz] = normalize3(-rx * slopeLat, 1, -rz * slopeLat);
  }

  const clampedDot = Math.max(-1, Math.min(1, ny));
  const tiltAngleDeg = (Math.acos(clampedDot) * 180) / Math.PI;
  const isGap = a.isGap || b.isGap;

  return {
    onStunt: true,
    stuntId: bestPiece.id,
    kind: bestPiece.kind,
    u: bestU,
    s: sHint,
    x: fx,
    y: surfY,
    z: fz,
    lateral,
    halfWidth,
    guardrailHeight: a.guardrailHeight + (b.guardrailHeight - a.guardrailHeight) * t,
    tx,
    ty,
    tz,
    rx,
    ry,
    rz,
    nx,
    ny,
    nz,
    tiltAngleDeg,
    isGap,
    launchUpMult: bestPiece.launchUpMult,
  };
}

/**
 * Checks whether a car XZ/Y position overlaps any deterministic Boost Pad trigger zone.
 */
export function findNearestBoostPad(
  pads: readonly BoostPadData[],
  x: number,
  z: number,
  y = 0,
): BoostPadData | null {
  if (!pads || pads.length === 0 || Math.abs(y) > 4.5) return null;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const along = Math.abs(dx * p.tx + dz * p.tz);
    const across = Math.abs(dx * p.nx + dz * p.nz);
    if (along <= p.halfLength && across <= p.halfWidth) {
      return p;
    }
  }
  return null;
}

/**
 * Interpolates a stunt piece's exact 3D frame at normalized parameter u in [0, 1].
 */
export function sampleStuntFrameAtU(piece: StuntPieceData, uRaw: number): StuntFrame {
  const frames = piece.frames;
  const u = Math.max(0, Math.min(1, uRaw));
  const fIdx = u * (frames.length - 1);
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(frames.length - 1, i0 + 1);
  const t = fIdx - i0;
  const a = frames[i0];
  const b = frames[i1];
  const [tx, ty, tz] = normalize3(
    a.tx + (b.tx - a.tx) * t,
    a.ty + (b.ty - a.ty) * t,
    a.tz + (b.tz - a.tz) * t,
  );
  const [rx, ry, rz] = normalize3(
    a.rx + (b.rx - a.rx) * t,
    a.ry + (b.ry - a.ry) * t,
    a.rz + (b.rz - a.rz) * t,
  );
  const [ux, uy, uz] = normalize3(
    a.ux + (b.ux - a.ux) * t,
    a.uy + (b.uy - a.uy) * t,
    a.uz + (b.uz - a.uz) * t,
  );
  return {
    u,
    s: a.s + (b.s - a.s) * t,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    tx,
    ty,
    tz,
    rx,
    ry,
    rz,
    ux,
    uy,
    uz,
    halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * t,
    guardrailHeight: a.guardrailHeight + (b.guardrailHeight - a.guardrailHeight) * t,
    bankAngle: a.bankAngle + (b.bankAngle - a.bankAngle) * t,
    isGap: a.isGap || b.isGap,
    pipeDepth: a.pipeDepth + (b.pipeDepth - a.pipeDepth) * t,
  };
}

/**
 * Checks whether circuit arc length `s` falls inside any stunt piece footprint
 * (optionally restricted to grounded stunts like half-pipe / gap-jump).
 */
export function isArcInStuntZone(
  stunts: readonly StuntPieceData[] | undefined,
  totalLength: number,
  s: number,
  margin = 0,
  kinds?: readonly StuntPieceKind[],
): boolean {
  if (!stunts || stunts.length === 0) return false;
  for (let i = 0; i < stunts.length; i++) {
    const st = stunts[i];
    if (kinds && !kinds.includes(st.kind)) continue;
    const rel = wrapDeltaS(s, st.startS, totalLength);
    if (rel >= -margin && rel <= st.length + margin) return true;
  }
  return false;
}

/**
 * Single-source cross-section point evaluator shared between rendered Three.js deck
 * meshes and Jolt WASM collision triangles so curved half-pipes match exactly.
 */
export function getStuntCrossSectionPoint(
  frame: StuntFrame,
  piece: Pick<StuntPieceData, 'kind' | 'pipeDepth'>,
  sNorm: number,
  extraOffset = 0,
): [number, number, number] {
  const activeDepth = piece.kind === 'half-pipe' ? frame.pipeDepth : 0;
  const depth = sNorm * sNorm * activeDepth;
  const lat = sNorm * (frame.halfWidth + extraOffset);
  return [
    frame.x + frame.rx * lat + frame.ux * depth,
    frame.y + frame.ry * lat + frame.uy * depth,
    frame.z + frame.rz * lat + frame.uz * depth,
  ];
}

export function getStuntCrossSegments(piece: Pick<StuntPieceData, 'kind'>): number {
  return piece.kind === 'half-pipe' ? 10 : 1;
}

/**
 * Extracts flattened static collision triangles [ax,ay,az, bx,by,bz, cx,cy,cz, ...]
 * for Jolt WASM rigid-body mesh registration using the shared cross-section helper.
 */
export function buildStuntCollisionTriangles(stunts: readonly StuntPieceData[]): Float32Array {
  const tris: number[] = [];
  for (const st of stunts) {
    const frames = st.frames;
    const crossSegs = getStuntCrossSegments(st);
    for (let i = 0; i < frames.length - 1; i++) {
      const f0 = frames[i];
      const f1 = frames[i + 1];
      if (f0.isGap || f1.isGap) continue;
      for (let j = 0; j < crossSegs; j++) {
        const a0 = -1 + (j / crossSegs) * 2;
        const a1 = -1 + ((j + 1) / crossSegs) * 2;
        const p0l = getStuntCrossSectionPoint(f0, st, a0);
        const p0r = getStuntCrossSectionPoint(f0, st, a1);
        const p1l = getStuntCrossSectionPoint(f1, st, a0);
        const p1r = getStuntCrossSectionPoint(f1, st, a1);
        tris.push(p0l[0], p0l[1], p0l[2], p0r[0], p0r[1], p0r[2], p1l[0], p1l[1], p1l[2]);
        tris.push(p0r[0], p0r[1], p0r[2], p1r[0], p1r[1], p1r[2], p1l[0], p1l[1], p1l[2]);
      }
    }
  }
  return new Float32Array(tris);
}
