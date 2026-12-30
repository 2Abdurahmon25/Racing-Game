import { getMapConfig, MapConfig, MapId, RiverBlueprint, ShortcutBlueprint } from './maps';
import { mulberry32 } from './engine/rng';
import type { RouteVariantInfo, RouteVariantMode } from './types';
import { BoostPadData, buildStuntPiecesAndPads, StuntPieceData } from './stunts';

export interface Vec2 {
  x: number;
  z: number;
}

export interface TrackSample {
  x: number;
  z: number;
  y?: number;     // optional road elevation (defaults to 0 / flat)
  grade?: number; // optional longitudinal slope dy/ds
  bank?: number;  // optional lateral camber/banking angle in radians
  tx: number; // unit forward tangent X
  tz: number; // unit forward tangent Z
  nx: number; // unit right normal X (cross(forward, up))
  nz: number; // unit right normal Z
  s: number;  // cumulative arc length from start line
}

export interface ShortcutSample extends TrackSample {
  mainS: number; // corresponding progress along main circuit loop
}

export interface TrackShortcut {
  entryS: number;
  exitS: number;
  roadHalfWidth: number;
  samples: ShortcutSample[];
  totalLength: number;
}

export interface RockObstacle {
  id: number;
  x: number;
  z: number;
  radius: number;
  height: number;
  kind: 'cone' | 'box' | 'cliff';
  rotation: number;
  color: number;
  onEdge: boolean;
}

export interface PropItem {
  x: number;
  z: number;
  scale: number;
  rotation: number;
  kind: 'palm' | 'cactus';
  variant: number;
}

export interface CloudItem {
  x: number;
  y: number;
  z: number;
  scale: number;
  speed: number;
  puffs: number;
}

export interface RiverBlockade {
  id: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
  halfDepth: number;
  riverIndex: number;
}

export interface RiverCrossing {
  index: number;
  s: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  riverWidth: number;
  riverSpan: number;
  gapCenterLat: number;
  gapHalfWidth: number;
  blockades: RiverBlockade[];
}

export type SolidColliderKind =
  | 'tree'
  | 'rock'
  | 'pole'
  | 'building'
  | 'island'
  | 'barrier'
  | 'brick';

export interface SolidCollider {
  id: number;
  x: number;
  z: number;
  radius: number;
  kind: SolidColliderKind;
}

export interface RoundaboutData {
  index: number;
  s: number;
  x: number;
  z: number;
  outerRadius: number;
  islandRadius: number;
  laneWidth: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  style: 'classic' | 'f1' | 'lego' | 'cartoon';
}

export interface TrackData {
  mapId: MapId;
  mapConfig: MapConfig;
  variant: RouteVariantInfo;
  samples: TrackSample[];
  totalLength: number;
  roadHalfWidth: number;
  shoulderHalfWidth: number;
  obstacles: RockObstacle[];
  props: PropItem[];
  clouds: CloudItem[];
  rivers: RiverCrossing[];
  shortcut: TrackShortcut | null;
  roundabouts: RoundaboutData[];
  solidColliders: SolidCollider[];
  stunts: StuntPieceData[];
  boostPads: BoostPadData[];
}

export function registerSolidCollider(
  track: TrackData,
  x: number,
  z: number,
  radius: number,
  kind: SolidColliderKind,
): void {
  if (!Number.isFinite(x) || !Number.isFinite(z) || radius <= 0.1) return;
  for (let i = 0; i < track.solidColliders.length; i++) {
    const c = track.solidColliders[i];
    const dx = c.x - x;
    const dz = c.z - z;
    if (dx * dx + dz * dz < 1.0 && Math.abs(c.radius - radius) < 0.8) {
      return;
    }
  }
  track.solidColliders.push({
    id: track.solidColliders.length + 1,
    x,
    z,
    radius,
    kind,
  });
}

export const ROAD_HALF_WIDTH = 12.2;
export const SHOULDER_HALF_WIDTH = 20.5;
export const SHORTCUT_HALF_WIDTH = 7.4;

// mulberry32 imported from ./engine/rng (Technique #10)

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

const ROCK_COLORS = [0x9a5b3a, 0xb26d46, 0x844b2f, 0xa8643f, 0x764128];

const VARIANT_MODES: RouteVariantMode[] = [
  'chicane',
  'sweeper',
  'reverse',
  'split',
];

let routeSeedSeq = mulberry32(0x5a17d351);

export function rollRouteSeed(explicitSeed?: number): number {
  if (explicitSeed !== undefined) {
    routeSeedSeq = mulberry32(explicitSeed ^ 0x5a17d351);
  }
  return Math.floor(100 + routeSeedSeq() * 899900);
}

export function describeRouteVariant(variantSeed?: number): RouteVariantInfo {
  if (!variantSeed || variantSeed <= 0) {
    return { seed: 0, mode: 'standard', label: 'CLASSIC' };
  }
  const cleanSeed = Math.floor(Math.abs(variantSeed));
  const rand = mulberry32(cleanSeed ^ 0x4b1d9f);
  const mode = VARIANT_MODES[Math.floor(rand() * VARIANT_MODES.length)];
  const code = String((cleanSeed % 899) + 100);
  const modeLabel =
    mode === 'chicane'
      ? 'CHICANE'
      : mode === 'sweeper'
      ? 'SWEEPER'
      : mode === 'reverse'
      ? 'REVERSE'
      : mode === 'hairpin'
      ? 'HAIRPIN'
      : mode === 'chaos'
      ? 'WILD CHAOS'
      : mode === 'switchback'
      ? 'SWITCHBACK'
      : 'ALT SPLIT';
  return {
    seed: cleanSeed,
    mode,
    label: `${modeLabel} #${code}`,
  };
}

function buildVariantControlPoints(
  baseCtrl: Vec2[],
  center: { x: number; z: number },
  variant: RouteVariantInfo,
  strength = 1.0,
): Vec2[] {
  if (variant.mode === 'standard' || variant.seed === 0) {
    return baseCtrl;
  }

  const rand = mulberry32(variant.seed ^ 0x2f6e2b1);
  const n = baseCtrl.length;

  // Global stretch / aspect variation so every random route has a genuinely fresh silhouette
  const scaleX = 1 + (0.91 + rand() * 0.2 - 1) * strength;
  const scaleZ = 1 + (0.91 + rand() * 0.2 - 1) * strength;
  const twistAmp = (rand() - 0.5) * 0.24 * strength;
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const freqA = 2 + Math.floor(rand() * 2);
  const freqB = 2 + Math.floor(rand() * 2);

  // Keep indices near start/finish (0, 1, n-1) anchored so the 6-car start grid stays crisp.
  const displaced: Vec2[] = baseCtrl.map((p, idx) => {
    if (idx <= 1 || idx >= n - 1) return { x: p.x, z: p.z };
    const frac = idx / n;
    const toCx = (p.x - center.x) * scaleX;
    const toCz = (p.z - center.z) * scaleZ;
    const rLen = Math.hypot(toCx, toCz) || 1;
    const baseR = Math.max(85, rLen);
    const rx = toCx / rLen;
    const rz = toCz / rLen;
    const tx = -rz;
    const tz = rx;

    let radialShift = 0;
    let tangShift = 0;
    if (variant.mode === 'sweeper') {
      const wave = Math.sin(frac * Math.PI * 2 * (freqA * 0.5) + phaseA);
      radialShift = wave * (22 + rand() * 20) + (rand() - 0.5) * 12;
      tangShift = (rand() - 0.5) * 14;
    } else if (variant.mode === 'chicane') {
      const sign = idx % 2 === 0 ? 1 : -1;
      radialShift = sign * (16 + rand() * 16) + Math.sin(frac * Math.PI * freqB + phaseB) * 12;
      tangShift = (rand() - 0.5) * 12;
    } else if (variant.mode === 'split') {
      const lobe = idx < n * 0.5 ? 1 : -1;
      radialShift = lobe * (18 + rand() * 22);
      tangShift = (rand() - 0.5) * 14;
    } else {
      // Reverse mode adds flowing fresh geometry so it feels crisp backwards
      radialShift = (rand() - 0.5) * 26 + Math.sin(frac * Math.PI * freqA + phaseA) * 18;
      tangShift = (rand() - 0.5) * 14;
    }

    radialShift *= strength;
    tangShift *= strength;

    // Clamp radial pull so loop never collapses inward or overlaps opposite straights
    const targetR = Math.max(84, Math.min(265, baseR + radialShift));
    const twistAngle = Math.sin(frac * Math.PI * 2) * twistAmp;
    const cosT = Math.cos(twistAngle);
    const sinT = Math.sin(twistAngle);
    const nx = rx * targetR + tx * tangShift;
    const nz = rz * targetR + tz * tangShift;
    return {
      x: center.x + nx * cosT - nz * sinT,
      z: center.z + nx * sinT + nz * cosT,
    };
  });

  if (variant.mode === 'reverse') {
    return displaced.reverse();
  }
  return displaced;
}

function sampleClosedCatmullRom(ctrl: Vec2[], sampleCount: number): Vec2[] {
  const n = ctrl.length;
  const raw: Vec2[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const u = (i / sampleCount) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p0 = ctrl[(seg - 1 + n) % n];
    const p1 = ctrl[seg];
    const p2 = ctrl[(seg + 1) % n];
    const p3 = ctrl[(seg + 2) % n];
    raw.push({
      x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
      z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
    });
  }
  return raw;
}

/**
 * Verifies a closed track spline has no self-intersections, overlapping parallel
 * corridors, or razor-sharp hairpin folds that cause guardrails/barriers to cut
 * across the drivable lane.
 */
function hasCleanSplineGeometry(raw: Vec2[], minCenterClearance: number): boolean {
  const n = raw.length;
  const minClearSq = minCenterClearance * minCenterClearance;
  const minArcSkip = Math.max(24, Math.floor(n * 0.085));

  for (let i = 0; i < n; i++) {
    const p = raw[i];
    const prev = raw[(i - 2 + n) % n];
    const next = raw[(i + 2) % n];
    const v1x = p.x - prev.x;
    const v1z = p.z - prev.z;
    const v2x = next.x - p.x;
    const v2z = next.z - p.z;
    const l1 = Math.hypot(v1x, v1z);
    const l2 = Math.hypot(v2x, v2z);
    if (l1 > 1e-4 && l2 > 1e-4) {
      const cosTurn = (v1x * v2x + v1z * v2z) / (l1 * l2);
      if (cosTurn < 0.15) return false;
    }

    for (let j = i + minArcSkip; j < n; j++) {
      const arcDist = Math.min(j - i, n - (j - i));
      if (arcDist < minArcSkip) continue;
      const dx = p.x - raw[j].x;
      const dz = p.z - raw[j].z;
      if (dx * dx + dz * dz < minClearSq) return false;
    }
  }
  return true;
}

function buildVariantRivers(
  baseRivers: RiverBlueprint[],
  variant: RouteVariantInfo,
): RiverBlueprint[] {
  if (variant.mode === 'standard' || variant.seed === 0) return baseRivers;
  const rand = mulberry32(variant.seed ^ 0x7c31b5);
  return baseRivers.map((rv) => {
    const relShift = (rand() - 0.5) * 0.08;
    const rel = Math.max(0.14, Math.min(0.86, rv.rel + relShift));
    const gapCenterLat = Math.max(-5.2, Math.min(5.2, (rand() - 0.5) * 10.0));
    const riverWidth = Math.max(16, Math.min(22, rv.riverWidth + (rand() - 0.5) * 3.0));
    return {
      rel,
      riverWidth,
      gapCenterLat,
      gapHalfWidth: rv.gapHalfWidth,
    };
  });
}

function buildVariantShortcut(
  baseShortcut: ShortcutBlueprint | undefined,
  variant: RouteVariantInfo,
): ShortcutBlueprint | undefined {
  if (!baseShortcut || variant.mode === 'standard' || variant.seed === 0) return baseShortcut;
  const rand = mulberry32(variant.seed ^ 0x19d8f3);
  const shift = (rand() - 0.5) * 0.14;
  const entryRel = Math.max(0.28, Math.min(0.68, baseShortcut.entryRel + shift));
  const span = Math.max(0.08, Math.min(0.13, baseShortcut.exitRel - baseShortcut.entryRel));
  const exitRel = Math.min(0.84, entryRel + span);
  return {
    entryRel,
    exitRel,
    innerPull: Math.max(18, Math.min(28, baseShortcut.innerPull + (rand() - 0.5) * 6)),
  };
}

function buildShortcutSpline(
  samples: TrackSample[],
  totalLength: number,
  mapConfig: MapConfig,
  shortcutOverride?: ShortcutBlueprint,
): TrackShortcut | null {
  const bp = shortcutOverride ?? mapConfig.shortcut;
  if (!bp) return null;

  const entryS = wrapDistance(32 + bp.entryRel * totalLength, totalLength);
  const exitS = wrapDistance(32 + bp.exitRel * totalLength, totalLength);

  const sampleAtRaw = (s: number): TrackSample => {
    const wrapped = wrapDistance(s, totalLength);
    let lo = 0;
    let hi = samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].s <= wrapped) lo = mid;
      else hi = mid - 1;
    }
    const a = samples[lo];
    const b = samples[(lo + 1) % samples.length];
    const segLen = lo === samples.length - 1 ? totalLength - a.s : b.s - a.s;
    const t = segLen > 0.0001 ? (wrapped - a.s) / segLen : 0;
    const tx = a.tx + (b.tx - a.tx) * t;
    const tz = a.tz + (b.tz - a.tz) * t;
    const tLen = Math.hypot(tx, tz) || 1;
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      tx: tx / tLen,
      tz: tz / tLen,
      nx: -(tz / tLen),
      nz: tx / tLen,
      s: wrapped,
    };
  };

  const s0 = sampleAtRaw(entryS);
  const s3 = sampleAtRaw(exitS);
  const spanDist = wrapDistance(exitS - entryS, totalLength);
  const sMid = sampleAtRaw(entryS + spanDist * 0.5);

  // Pull midpoint toward circuit center to form an unmistakable inside shortcut chord
  const toCx = mapConfig.center.x - sMid.x;
  const toCz = mapConfig.center.z - sMid.z;
  const toLen = Math.hypot(toCx, toCz) || 1;
  const ux = toCx / toLen;
  const uz = toCz / toLen;

  const p0 = { x: s0.x, z: s0.z };
  const p1 = {
    x: s0.x + (sMid.x - s0.x) * 0.55 + ux * bp.innerPull * 0.72,
    z: s0.z + (sMid.z - s0.z) * 0.55 + uz * bp.innerPull * 0.72,
  };
  const p2 = {
    x: sMid.x + (s3.x - sMid.x) * 0.45 + ux * bp.innerPull * 0.72,
    z: sMid.z + (s3.z - sMid.z) * 0.45 + uz * bp.innerPull * 0.72,
  };
  const p3 = { x: s3.x, z: s3.z };

  const count = 28;
  const rawPts: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const omt = 1 - t;
    rawPts.push({
      x:
        omt * omt * omt * p0.x +
        3 * omt * omt * t * p1.x +
        3 * omt * t * t * p2.x +
        t * t * t * p3.x,
      z:
        omt * omt * omt * p0.z +
        3 * omt * omt * t * p1.z +
        3 * omt * t * t * p2.z +
        t * t * t * p3.z,
    });
  }

  const scSamples: ShortcutSample[] = [];
  let lenAcc = 0;
  for (let i = 0; i < count; i++) {
    const curr = rawPts[i];
    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(count - 1, i + 1)];
    if (i > 0) lenAcc += Math.hypot(curr.x - prev.x, curr.z - prev.z);
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const dLen = Math.hypot(dx, dz) || 1;
    const tx = dx / dLen;
    const tz = dz / dLen;
    const t = i / (count - 1);
    scSamples.push({
      x: curr.x,
      z: curr.z,
      tx,
      tz,
      nx: -tz,
      nz: tx,
      s: lenAcc,
      mainS: wrapDistance(entryS + spanDist * t, totalLength),
    });
  }

  return {
    entryS,
    exitS,
    roadHalfWidth: SHORTCUT_HALF_WIDTH,
    samples: scSamples,
    totalLength: lenAcc,
  };
}

export function buildTrack(
  mapId: MapId = 'red-canyon',
  sampleCount = 380,
  variantSeed = 0,
): TrackData {
  const mapConfig = getMapConfig(mapId);
  const variant = describeRouteVariant(variantSeed);
  const minClearance = ROAD_HALF_WIDTH * 3.1;
  let raw: Vec2[] = [];
  if (variant.mode === 'standard' || variant.seed === 0) {
    raw = sampleClosedCatmullRom(mapConfig.controlPoints, sampleCount);
  } else {
    const dampingSteps = [1.0, 0.72, 0.45, 0.22, 0.0];
    for (const s of dampingSteps) {
      const ctrl = buildVariantControlPoints(mapConfig.controlPoints, mapConfig.center, variant, s);
      const candidate = sampleClosedCatmullRom(ctrl, sampleCount);
      if (s === 0 || hasCleanSplineGeometry(candidate, minClearance)) {
        raw = candidate;
        break;
      }
    }
  }

  let startIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < sampleCount; i++) {
    const d = raw[i].x * raw[i].x + raw[i].z * raw[i].z;
    if (d < bestDist) {
      bestDist = d;
      startIdx = i;
    }
  }

  const ordered: Vec2[] = [];
  for (let i = 0; i < sampleCount; i++) {
    ordered.push(raw[(startIdx + i) % sampleCount]);
  }

  const samples: TrackSample[] = [];
  let cumulative = 0;

  for (let i = 0; i < sampleCount; i++) {
    const curr = ordered[i];
    const prev = ordered[(i - 1 + sampleCount) % sampleCount];
    const next = ordered[(i + 1) % sampleCount];

    if (i > 0) {
      cumulative += Math.hypot(curr.x - prev.x, curr.z - prev.z);
    }

    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;

    samples.push({ x: curr.x, z: curr.z, tx, tz, nx, nz, s: cumulative });
  }

  const last = ordered[sampleCount - 1];
  const first = ordered[0];
  const totalLength = cumulative + Math.hypot(first.x - last.x, first.z - last.z);

  const effectiveShortcut = buildVariantShortcut(mapConfig.shortcut, variant);
  const shortcut = buildShortcutSpline(samples, totalLength, mapConfig, effectiveShortcut);

  const rand = mulberry32(mapConfig.seed ^ (variant.seed * 2654435761));
  const obstacles: RockObstacle[] = [];
  const props: PropItem[] = [];
  let obsId = 1;

  const isClearOfRoad = (x: number, z: number, minDist: number): boolean => {
    const minSq = minDist * minDist;
    for (let i = 0; i < sampleCount; i++) {
      const dx = x - samples[i].x;
      const dz = z - samples[i].z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    if (shortcut) {
      const scMinSq = (minDist * 0.72) * (minDist * 0.72);
      for (let i = 0; i < shortcut.samples.length; i++) {
        const dx = x - shortcut.samples[i].x;
        const dz = z - shortcut.samples[i].z;
        if (dx * dx + dz * dz < scMinSq) return false;
      }
    }
    return true;
  };

  for (let i = 0; i < sampleCount; i += 4) {
    const sm = samples[i];
    for (const side of [-1, 1]) {
      if (mapId === 'obsidian-coast' && side === -1 && i > 85 && i < 205 && rand() < 0.65) {
        continue;
      }

      const r = rand();
      const kind: RockObstacle['kind'] = r < 0.44 ? 'cliff' : r < 0.74 ? 'cone' : 'box';
      const radius =
        kind === 'cliff' ? 4.8 + rand() * 4.2 : kind === 'cone' ? 2.6 + rand() * 2.2 : 2.2 + rand() * 2.0;
      const height =
        kind === 'cliff' ? 8.5 + rand() * 11.0 : kind === 'cone' ? 3.5 + rand() * 4.8 : 2.2 + rand() * 3.4;

      const skirtFactor = kind === 'cliff' ? 1.58 : kind === 'cone' ? 1.44 : 1.2;
      const dist = SHOULDER_HALF_WIDTH + 2.8 + radius * (skirtFactor * 0.55) + rand() * 5.8;
      const rx = sm.x + sm.nx * side * dist;
      const rz = sm.z + sm.nz * side * dist;

      if (!isClearOfRoad(rx, rz, ROAD_HALF_WIDTH + 4.4 + radius * skirtFactor)) continue;

      obstacles.push({
        id: obsId++,
        x: rx,
        z: rz,
        radius,
        height,
        kind,
        rotation: rand() * Math.PI * 2,
        color: ROCK_COLORS[Math.floor(rand() * ROCK_COLORS.length)],
        onEdge: true,
      });

      if (i % 8 === 0 && rand() < 0.65) {
        const farRadius = 8.5 + rand() * 8.5;
        const farDist = dist + 18 + rand() * 20;
        const fx = sm.x + sm.nx * side * farDist;
        const fz = sm.z + sm.nz * side * farDist;
        if (isClearOfRoad(fx, fz, ROAD_HALF_WIDTH + 7.5 + farRadius * 1.6)) {
          obstacles.push({
            id: obsId++,
            x: fx,
            z: fz,
            radius: farRadius,
            height: 16 + rand() * 18,
            kind: rand() < 0.6 ? 'cliff' : 'cone',
            rotation: rand() * Math.PI * 2,
            color: ROCK_COLORS[Math.floor(rand() * ROCK_COLORS.length)],
            onEdge: false,
          });
        }
      }
    }
  }

  const hazardIndices = [64, 114, 160, 208, 256, 302, 340];
  hazardIndices.forEach((idx, k) => {
    const sm = samples[idx % sampleCount];
    const side = k % 2 === 0 ? -1 : 1;
    const offset = side * (6.2 + (k % 3) * 1.2);
    const hx = sm.x + sm.nx * offset;
    const hz = sm.z + sm.nz * offset;
    if (shortcut) {
      let blocksShortcut = false;
      for (let i = 0; i < shortcut.samples.length; i++) {
        const dx = hx - shortcut.samples[i].x;
        const dz = hz - shortcut.samples[i].z;
        if (dx * dx + dz * dz < 4.8 * 4.8) {
          blocksShortcut = true;
          break;
        }
      }
      if (blocksShortcut) return;
    }
    obstacles.push({
      id: obsId++,
      x: hx,
      z: hz,
      radius: 1.9,
      height: 2.4 + (k % 2) * 0.85,
      kind: k % 2 === 0 ? 'cone' : 'box',
      rotation: rand() * Math.PI * 2,
      color: 0x8f4e30,
      onEdge: true,
    });
  });

  for (let i = 0; i < sampleCount; i += 5) {
    const sm = samples[i];
    for (const side of [-1, 1]) {
      if (rand() < 0.32) continue;
      const dist = ROAD_HALF_WIDTH + 3.4 + rand() * 12.5;
      const px = sm.x + sm.nx * side * dist;
      const pz = sm.z + sm.nz * side * dist;
      if (!isClearOfRoad(px, pz, ROAD_HALF_WIDTH + 2.8)) continue;

      let blocked = false;
      for (let j = 0; j < obstacles.length; j++) {
        const ob = obstacles[j];
        const minGap = ob.radius + 1.5;
        const dx = px - ob.x;
        const dz = pz - ob.z;
        if (dx * dx + dz * dz < minGap * minGap) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      props.push({
        x: px,
        z: pz,
        scale: 0.9 + rand() * 0.5,
        rotation: rand() * Math.PI * 2,
        kind: rand() < mapConfig.propDensity.palmRatio ? 'palm' : 'cactus',
        variant: Math.floor(rand() * 3),
      });
    }
  }

  const heroProps: PropItem[] = [
    { x: -17.5, z: -22, scale: 1.4, rotation: 0.4, kind: 'palm', variant: 0 },
    { x: 17.8, z: -20, scale: 1.35, rotation: -2.4, kind: 'palm', variant: 1 },
    { x: -16.5, z: -52, scale: 1.3, rotation: 0.9, kind: 'palm', variant: 2 },
    { x: 17.0, z: -60, scale: 1.2, rotation: 1.2, kind: mapId === 'obsidian-coast' ? 'palm' : 'cactus', variant: 2 },
    { x: -15.5, z: -8, scale: 1.15, rotation: -0.3, kind: mapId === 'obsidian-coast' ? 'palm' : 'cactus', variant: 1 },
  ];
  for (const hp of heroProps) {
    if (isClearOfRoad(hp.x, hp.z, ROAD_HALF_WIDTH + 3.2)) {
      props.push(hp);
    }
  }

  const clouds: CloudItem[] = [];
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const dist = 120 + rand() * 230;
    clouds.push({
      x: mapConfig.center.x + Math.cos(angle) * dist + (rand() - 0.5) * 60,
      y: 54 + rand() * 30,
      z: mapConfig.center.z + Math.sin(angle) * dist + (rand() - 0.5) * 60,
      scale: 0.9 + rand() * 1.15,
      speed: 1.5 + rand() * 2.5,
      puffs: 3 + (i % 2),
    });
  }

  const rivers: RiverCrossing[] = [];
  let blockadeId = 1;

  const riverBlueprints = buildVariantRivers(mapConfig.rivers, variant);
  riverBlueprints.forEach((cfg, rIdx) => {
    const s = 32 + cfg.rel * totalLength;
    const sm = sampleTrackAt(
      {
        mapId,
        mapConfig,
        variant,
        samples,
        totalLength,
        roadHalfWidth: ROAD_HALF_WIDTH,
        shoulderHalfWidth: SHOULDER_HALF_WIDTH,
        obstacles,
        props,
        clouds,
        rivers: [],
        shortcut: null,
        roundabouts: [],
        solidColliders: [],
        stunts: [],
        boostPads: [],
      },
      s,
    );

    const blockades: RiverBlockade[] = [];
    const gapMin = cfg.gapCenterLat - cfg.gapHalfWidth;
    const gapMax = cfg.gapCenterLat + cfg.gapHalfWidth;
    const edgeSpan = ROAD_HALF_WIDTH + 1.8;

    if (gapMin - -edgeSpan > 1.8) {
      const segMin = -edgeSpan;
      const segMax = gapMin;
      const segCenter = (segMin + segMax) * 0.5;
      const halfWidth = (segMax - segMin) * 0.5;
      blockades.push({
        id: blockadeId++,
        x: sm.x + sm.nx * segCenter,
        z: sm.z + sm.nz * segCenter,
        tx: sm.tx,
        tz: sm.tz,
        nx: sm.nx,
        nz: sm.nz,
        halfWidth,
        halfDepth: 1.1,
        riverIndex: rIdx,
      });
    }

    if (edgeSpan - gapMax > 1.8) {
      const segMin = gapMax;
      const segMax = edgeSpan;
      const segCenter = (segMin + segMax) * 0.5;
      const halfWidth = (segMax - segMin) * 0.5;
      blockades.push({
        id: blockadeId++,
        x: sm.x + sm.nx * segCenter,
        z: sm.z + sm.nz * segCenter,
        tx: sm.tx,
        tz: sm.tz,
        nx: sm.nx,
        nz: sm.nz,
        halfWidth,
        halfDepth: 1.1,
        riverIndex: rIdx,
      });
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const ob = obstacles[i];
      const dx = ob.x - sm.x;
      const dz = ob.z - sm.z;
      const along = Math.abs(dx * sm.tx + dz * sm.tz);
      const lat = Math.abs(dx * sm.nx + dz * sm.nz);
      if (along < cfg.riverWidth * 0.65 && lat < SHOULDER_HALF_WIDTH + 4) {
        obstacles.splice(i, 1);
      }
    }

    rivers.push({
      index: rIdx,
      s: sm.s,
      x: sm.x,
      z: sm.z,
      tx: sm.tx,
      tz: sm.tz,
      nx: sm.nx,
      nz: sm.nz,
      riverWidth: cfg.riverWidth,
      riverSpan: 98,
      gapCenterLat: cfg.gapCenterLat,
      gapHalfWidth: cfg.gapHalfWidth,
      blockades,
    });
  });

  // -------------------------------------------------------------------------
  // v3.6: 360° Circle Drive-Arounds (Roundabouts / Carousel Loops) on EVERY map
  // -------------------------------------------------------------------------
  const lm = mapConfig.landmarkStyle;
  const roundaboutStyle: RoundaboutData['style'] =
    lm === 'f1' || lm === 'f1-tech' || lm === 'f1-night'
      ? 'f1'
      : lm === 'lego' || lm === 'toy'
      ? 'lego'
      : lm === 'cartoon'
      ? 'cartoon'
      : 'classic';

  const baseTrackForSample: TrackData = {
    mapId,
    mapConfig,
    variant,
    samples,
    totalLength,
    roadHalfWidth: ROAD_HALF_WIDTH,
    shoulderHalfWidth: SHOULDER_HALF_WIDTH,
    obstacles,
    props,
    clouds,
    rivers,
    shortcut,
    roundabouts: [],
    solidColliders: [],
    stunts: [],
    boostPads: [],
  };

  const rawRoundabouts =
    mapConfig.roundabouts && mapConfig.roundabouts.length > 0
      ? mapConfig.roundabouts
      : [{ rel: 0.36 + (rand() - 0.5) * 0.08, outerRadius: 29, islandRadius: 8.8 }];

  const roundabouts: RoundaboutData[] = [];
  for (let i = 0; i < rawRoundabouts.length; i++) {
    const bp = rawRoundabouts[i];
    const relShift = variant.mode === 'standard' ? 0 : (rand() - 0.5) * 0.08;
    let rel = Math.max(0.14, Math.min(0.86, bp.rel + relShift));
    // Nudge roundabout away from rivers and shortcut entry/exit so neither overlaps the circle
    for (let tries = 0; tries < 10; tries++) {
      const sCand = wrapDistance(32 + rel * totalLength, totalLength);
      const tooCloseToRiver = rivers.some((rv) => {
        const d = Math.min(
          wrapDistance(rv.s - sCand, totalLength),
          wrapDistance(sCand - rv.s, totalLength),
        );
        return d < bp.outerRadius + rv.riverWidth * 0.7 + 12;
      });
      const tooCloseToShortcut = shortcut
        ? Math.min(
            wrapDistance(shortcut.entryS - sCand, totalLength),
            wrapDistance(sCand - shortcut.entryS, totalLength),
            wrapDistance(shortcut.exitS - sCand, totalLength),
            wrapDistance(sCand - shortcut.exitS, totalLength),
          ) < bp.outerRadius + 16
        : false;
      if (!tooCloseToRiver && !tooCloseToShortcut) break;
      rel = ((rel + 0.085) % 0.72) + 0.14;
    }
    const sPos = wrapDistance(32 + rel * totalLength, totalLength);
    const sm = sampleTrackAt(baseTrackForSample, sPos);
    const outerRadius =
      variant.mode === 'standard'
        ? bp.outerRadius
        : Math.max(26, Math.min(40, bp.outerRadius + (rand() - 0.5) * 5));
    const islandRadius = Math.max(7.2, Math.min(outerRadius - 14.5, bp.islandRadius));
    roundabouts.push({
      index: i,
      s: sPos,
      x: sm.x,
      z: sm.z,
      outerRadius,
      islandRadius,
      laneWidth: outerRadius - islandRadius,
      tx: sm.tx,
      tz: sm.tz,
      nx: sm.nx,
      nz: sm.nz,
      style: roundaboutStyle,
    });
  }

  // Clear obstacles & props that sit inside any roundabout's drivable circular asphalt
  for (const rb of roundabouts) {
    const clearSq = (rb.outerRadius + 2.6) * (rb.outerRadius + 2.6);
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const ob = obstacles[i];
      const dx = ob.x - rb.x;
      const dz = ob.z - rb.z;
      if (dx * dx + dz * dz < clearSq) obstacles.splice(i, 1);
    }
    for (let i = props.length - 1; i >= 0; i--) {
      const pr = props[i];
      const dx = pr.x - rb.x;
      const dz = pr.z - rb.z;
      if (dx * dx + dz * dz < clearSq) props.splice(i, 1);
    }
  }

  // -------------------------------------------------------------------------
  // v3.6: Populate solidColliders so map objects are NEVER passable!
  // -------------------------------------------------------------------------
  const solidColliders: SolidCollider[] = [];
  let colId = 1;

  // 1) Central island monument of every 360° roundabout
  for (const rb of roundabouts) {
    solidColliders.push({
      id: colId++,
      x: rb.x,
      z: rb.z,
      radius: rb.islandRadius,
      kind: 'island',
    });
  }

  // 2) ALL roadside trees / palms / cacti / brick trees (previously had ZERO collision!)
  for (const pr of props) {
    const trunkR = pr.kind === 'palm' ? 0.92 * pr.scale : 0.85 * pr.scale;
    solidColliders.push({
      id: colId++,
      x: pr.x,
      z: pr.z,
      radius: Math.max(0.75, Math.min(1.65, trunkR)),
      kind: roundaboutStyle === 'lego' ? 'brick' : 'tree',
    });
  }

  // 3) ALL non-edge boulders & cliffs (previously skipped by `!ob.onEdge`!)
  for (const ob of obstacles) {
    if (ob.onEdge) continue;
    solidColliders.push({
      id: colId++,
      x: ob.x,
      z: ob.z,
      radius: Math.max(1.2, ob.radius * 0.88),
      kind: roundaboutStyle === 'lego' ? 'brick' : 'rock',
    });
  }

  const { stunts, boostPads } = buildStuntPiecesAndPads(
    mapConfig.stunts,
    mapConfig.boostPads,
    {
      totalLength,
      roadHalfWidth: ROAD_HALF_WIDTH,
      sampleAt: (s) => sampleTrackAt(baseTrackForSample, s),
      wrapS: (s) => wrapDistance(s, totalLength),
    },
    mapConfig.seed ^ variant.seed,
  );

  // Clear scenery obstacles/props intersecting elevated stunt decks & boost pads
  for (const st of stunts) {
    const clearSq = st.clearRadius * st.clearRadius;
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const ob = obstacles[i];
      const dx = ob.x - st.centerX;
      const dz = ob.z - st.centerZ;
      if (dx * dx + dz * dz < clearSq) obstacles.splice(i, 1);
    }
    for (let i = props.length - 1; i >= 0; i--) {
      const pr = props[i];
      const dx = pr.x - st.centerX;
      const dz = pr.z - st.centerZ;
      if (dx * dx + dz * dz < clearSq) props.splice(i, 1);
    }
  }
  // Remove solidColliders that would overlap newly cleared stunt footprints
  const filteredColliders = solidColliders.filter((col) => {
    if (col.kind === 'island') return true;
    for (const st of stunts) {
      const dx = col.x - st.centerX;
      const dz = col.z - st.centerZ;
      if (dx * dx + dz * dz < (st.clearRadius - 4) * (st.clearRadius - 4)) return false;
    }
    return true;
  });

  return {
    mapId,
    mapConfig,
    variant,
    samples,
    totalLength,
    roadHalfWidth: ROAD_HALF_WIDTH,
    shoulderHalfWidth: SHOULDER_HALF_WIDTH,
    obstacles,
    props,
    clouds,
    rivers,
    shortcut,
    roundabouts,
    solidColliders: filteredColliders,
    stunts,
    boostPads,
  };
}

export function wrapDistance(s: number, totalLength: number): number {
  const m = s % totalLength;
  return m < 0 ? m + totalLength : m;
}

export function sampleTrackAt(track: TrackData, s: number): TrackSample {
  const wrapped = wrapDistance(s, track.totalLength);
  const { samples } = track;
  const n = samples.length;

  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }

  const a = samples[lo];
  const b = samples[(lo + 1) % n];
  const segLen = lo === n - 1 ? track.totalLength - a.s : b.s - a.s;
  const t = segLen > 0.0001 ? (wrapped - a.s) / segLen : 0;

  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tLen = Math.hypot(tx, tz) || 1;
  const utx = tx / tLen;
  const utz = tz / tLen;

  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    tx: utx,
    tz: utz,
    nx: -utz,
    nz: utx,
    s: wrapped,
  };
}

export interface NearestTrackPoint {
  index: number;
  s: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  lateral: number;
  distSq: number;
}

export function findNearestTrackPoint(
  track: TrackData,
  x: number,
  z: number,
  hintIndex?: number,
): NearestTrackPoint {
  const { samples } = track;
  const n = samples.length;

  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined) {
    const window = 26;
    for (let offset = -window; offset <= window; offset++) {
      const i = (hintIndex + offset + n) % n;
      const dx = x - samples[i].x;
      const dz = z - samples[i].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  if (hintIndex === undefined || bestDistSq > 55 * 55) {
    for (let i = 0; i < n; i++) {
      const dx = x - samples[i].x;
      const dz = z - samples[i].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const sm = samples[bestIdx];
  const dx = x - sm.x;
  const dz = z - sm.z;
  const lateral = dx * sm.nx + dz * sm.nz;
  const along = dx * sm.tx + dz * sm.tz;
  const s = wrapDistance(sm.s + along, track.totalLength);

  return {
    index: bestIdx,
    s,
    x: sm.x,
    z: sm.z,
    tx: sm.tx,
    tz: sm.tz,
    nx: sm.nx,
    nz: sm.nz,
    lateral,
    distSq: bestDistSq,
  };
}

export interface NearestShortcutPoint {
  onShortcut: boolean;
  index: number;
  scS: number;
  mainS: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  lateral: number;
  distSq: number;
}

export function findNearestShortcutPoint(
  track: TrackData,
  x: number,
  z: number,
): NearestShortcutPoint | null {
  const sc = track.shortcut;
  if (!sc || sc.samples.length === 0) return null;

  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < sc.samples.length; i++) {
    const dx = x - sc.samples[i].x;
    const dz = z - sc.samples[i].z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }

  const sm = sc.samples[bestIdx];
  const dx = x - sm.x;
  const dz = z - sm.z;
  const lateral = dx * sm.nx + dz * sm.nz;
  const maxCorridor = sc.roadHalfWidth + 3.2;

  return {
    onShortcut: Math.abs(lateral) <= maxCorridor && bestDistSq <= (maxCorridor + 6) * (maxCorridor + 6),
    index: bestIdx,
    scS: sm.s,
    mainS: sm.mainS,
    x: sm.x,
    z: sm.z,
    tx: sm.tx,
    tz: sm.tz,
    nx: sm.nx,
    nz: sm.nz,
    lateral,
    distSq: bestDistSq,
  };
}
