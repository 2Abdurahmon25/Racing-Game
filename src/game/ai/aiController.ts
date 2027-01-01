import { getCarSpec } from '../cars';
import { TUNING } from '../physics/tuning';
import { getSurfaceProfile } from '../physics/vehiclePhysics';
import {
  findNearestShortcutPoint,
  findNearestTrackPoint,
  sampleTrackAt,
  TrackData,
  wrapDistance,
} from '../track';
import { AiPersonality, CarId, DifficultyLevel, SurfaceType } from '../types';

export interface AiDriverInput {
  id: string;
  carId: CarId;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  moveYaw: number;
  speed: number;
  driftAngle: number;
  steerAngle: number;
  bodyRoll: number;
  bodyPitch: number;
  boostFuel: number;
  isBoosting: boolean;
  boostLocked?: boolean;
  trackIndex: number;
  trackS: number;
  onShortcut?: boolean;
  progress: number;
  finished: boolean;
  eliminated: boolean;
  aiBaseSpeed: number;
  aiLaneOffset: number;
  aiLanePhase: number;
  aiTargetLane: number;
  aiSkill: number;
  aiPersonality: AiPersonality;
  aiStuckTimer: number;
  surface?: SurfaceType;
  onStuntKind?: string | null;
  stuntId?: number | null;
}

export interface AiPeerRacer {
  id: string;
  x: number;
  z: number;
  trackIndex: number;
  trackS: number;
  speed: number;
  eliminated: boolean;
  lateral?: number; // cached track lateral offset to avoid per-peer lookups
  isPlayer?: boolean;
}

function yawFromForward(tx: number, tz: number): number {
  return Math.atan2(-tx, -tz);
}

function forwardFromYaw(yaw: number): { fx: number; fz: number } {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function getUpcomingRiver(
  s: number,
  track: TrackData,
): { gapCenterLat: number; dist: number; gapHalfWidth: number } | null {
  for (let i = 0; i < track.rivers.length; i++) {
    const rv = track.rivers[i];
    const dist = wrapDistance(rv.s - s, track.totalLength);
    if (dist > 0 && dist < 74) {
      return { gapCenterLat: rv.gapCenterLat, dist, gapHalfWidth: rv.gapHalfWidth };
    }
  }
  return null;
}

export function getDifficultyMultiplier(difficulty: DifficultyLevel): number {
  switch (difficulty) {
    case 'rookie':
      return 0.84;
    case 'pro':
      return 0.96;
    case 'ace':
      return 1.04;
    case 'legend':
      return 1.11;
  }
}

interface PersonalityProfile {
  apexWeight: number;
  cornerConfidence: number;
  nitroThreshold: number;
  passAggression: number;
  blockAggression: number;
  laneWander: number;
  speedBias: number;
}

export function getPersonalityProfile(p: AiPersonality): PersonalityProfile {
  switch (p) {
    case 'aggressive':
      return {
        apexWeight: 0.72,
        cornerConfidence: 1.06,
        nitroThreshold: 14,
        passAggression: 1.35,
        blockAggression: 0.4,
        laneWander: 1.4,
        speedBias: 1.03,
      };
    case 'defensive':
      return {
        apexWeight: 0.58,
        cornerConfidence: 0.96,
        nitroThreshold: 26,
        passAggression: 0.85,
        blockAggression: 1.35,
        laneWander: 0.55,
        speedBias: 0.99,
      };
    case 'technical':
      return {
        apexWeight: 0.92,
        cornerConfidence: 1.02,
        nitroThreshold: 22,
        passAggression: 1.05,
        blockAggression: 0.5,
        laneWander: 0.4,
        speedBias: 1.02,
      };
    case 'beginner':
      return {
        apexWeight: 0.35,
        cornerConfidence: 0.86,
        nitroThreshold: 40,
        passAggression: 0.65,
        blockAggression: 0.1,
        laneWander: 1.85,
        speedBias: 0.93,
      };
    case 'opportunist':
      return {
        apexWeight: 0.86,
        cornerConfidence: 1.04,
        nitroThreshold: 18,
        passAggression: 1.45,
        blockAggression: 0.9,
        laneWander: 0.65,
        speedBias: 1.025,
      };
    case 'balanced':
    default:
      return {
        apexWeight: 0.75,
        cornerConfidence: 0.99,
        nitroThreshold: 22,
        passAggression: 1.05,
        blockAggression: 0.65,
        laneWander: 0.95,
        speedBias: 1.0,
      };
  }
}

/**
 * Fair, multi-point AI racecraft planner:
 * - Zero cheat rubber-banding (uses real aerodynamic slipstream drafting instead)
 * - 6 distinct driver personalities (aggressive, defensive, technical, opportunist, balanced, beginner)
 * - Out-in-out corner racing line, dual-gap overtaking, side-by-side squeeze avoidance, strategic exit nitro
 * - Cached peer lateral offsets for zero redundant track searches per frame
 * - Automatic stuck / off-track recovery back onto centerline
 */
export function stepAiDriver(params: {
  racer: AiDriverInput;
  peers: AiPeerRacer[];
  track: TrackData;
  destroyedObstacleIds: Set<number>;
  difficulty: DifficultyLevel;
  elapsed: number;
  dt: number;
  weatherGripMult?: number;
}): void {
  const {
    racer: r,
    peers,
    track,
    destroyedObstacleIds,
    difficulty,
    elapsed,
    dt,
    weatherGripMult = 1.0,
  } = params;
  const maxLane = track.roadHalfWidth - 2.6;
  const nearSelf = findNearestTrackPoint(track, r.x, r.z, r.trackIndex);
  const prof = getPersonalityProfile(r.aiPersonality);
  const diffMult = getDifficultyMultiplier(difficulty);
  const surfGrip = getSurfaceProfile(r.surface ?? 'tarmac');
  const aiSurfaceMult = Math.max(0.76, Math.min(1.04, surfGrip.latGripMult * weatherGripMult));

  const nearSc = findNearestShortcutPoint(track, r.x, r.z);
  const scTotal = track.shortcut?.samples.length ?? 0;
  const currentlyOnShortcut = Boolean(
    nearSc &&
      nearSc.onShortcut &&
      track.shortcut &&
      nearSc.index < scTotal - 2,
  );

  // 1. Real displacement / heading stuck recovery (uses actual world velocity, not throttle scalar!)
  const { fx: rfxInit, fz: rfzInit } = forwardFromYaw(r.yaw);
  const actualWorldSpeed = Math.hypot(r.vx, r.vz);
  const roadAlignDot = rfxInit * nearSelf.tx + rfzInit * nearSelf.tz;

  const inLoopOrStunt = r.stuntId != null || r.onStuntKind === 'loop';
  if (!r.finished && !r.eliminated && elapsed > 1.8 && !inLoopOrStunt) {
    const offRoad = currentlyOnShortcut
      ? Math.abs(nearSc!.lateral) > (track.shortcut?.roadHalfWidth ?? 7.4) + 3.5
      : Math.abs(nearSelf.lateral) > track.roadHalfWidth + 4.5;
    const facingWrongWay = roadAlignDot < 0.25;
    if (actualWorldSpeed < 5.0 || offRoad || facingWrongWay) {
      r.aiStuckTimer += dt * (facingWrongWay ? 1.6 : 1.0);
    } else {
      r.aiStuckTimer = Math.max(0, r.aiStuckTimer - dt * 2.2);
    }

    if (r.aiStuckTimer > 0.95) {
      const roadYaw = yawFromForward(nearSelf.tx, nearSelf.tz);
      const safeLat = Math.max(-maxLane * 0.55, Math.min(maxLane * 0.55, nearSelf.lateral * 0.5));
      let recoverX = nearSelf.x + nearSelf.nx * safeLat;
      let recoverZ = nearSelf.z + nearSelf.nz * safeLat;
      // If recovery spot falls inside a roundabout central island, push safely into the ring lane
      for (let ri = 0; ri < track.roundabouts.length; ri++) {
        const rb = track.roundabouts[ri];
        const dxR = recoverX - rb.x;
        const dzR = recoverZ - rb.z;
        const dR = Math.hypot(dxR, dzR);
        const minSafeR = rb.islandRadius + 5.2;
        if (dR < minSafeR) {
          const outX = dR > 0.01 ? dxR / dR : rb.nx;
          const outZ = dR > 0.01 ? dzR / dR : rb.nz;
          recoverX = rb.x + outX * minSafeR;
          recoverZ = rb.z + outZ * minSafeR;
        }
      }
      r.x += (recoverX - r.x) * Math.min(1, dt * 6.5);
      r.z += (recoverZ - r.z) * Math.min(1, dt * 6.5);
      const yawDiff = normalizeAngle(roadYaw - r.yaw);
      r.yaw = normalizeAngle(r.yaw + yawDiff * 0.85);
      const { fx: recFx, fz: recFz } = forwardFromYaw(r.yaw);
      const launchSpd = Math.max(15, r.speed * 0.72);
      r.speed = launchSpd;
      r.vx = recFx * launchSpd;
      r.vz = recFz * launchSpd;
      // Keep stuck recovery active until actually back near safe centerline and aligned
      const distToSafe = Math.hypot(recoverX - r.x, recoverZ - r.z);
      if (distToSafe < 2.2 && Math.abs(yawDiff) < 0.35 && launchSpd >= 14) {
        r.aiStuckTimer = 0;
      } else {
        r.aiStuckTimer = Math.max(1.0, r.aiStuckTimer - dt * 0.5);
      }
    }
  } else if (inLoopOrStunt) {
    r.aiStuckTimer = 0;
  }

  // 2. Dual-horizon corner curvature lookahead + out-in-out racing line
  const smNear = sampleTrackAt(track, r.trackS + 18);
  const smMid = sampleTrackAt(track, r.trackS + 34);
  const smFar = sampleTrackAt(track, r.trackS + 52);
  const smDeep = sampleTrackAt(track, r.trackS + 82);
  const yawNear = yawFromForward(smNear.tx, smNear.tz);
  const yawMid = yawFromForward(smMid.tx, smMid.tz);
  const yawFar = yawFromForward(smFar.tx, smFar.tz);
  const yawDeep = yawFromForward(smDeep.tx, smDeep.tz);

  const immediateCurve = normalizeAngle(yawMid - yawNear);
  const turnCurvature = normalizeAngle(yawFar - yawNear);
  const deepCurvature = normalizeAngle(yawDeep - yawFar);

  // Out-in-out: widen to the outside before a sharp turn, cut deeply toward the apex inside
  const entryWidening =
    Math.abs(immediateCurve) < 0.16 && Math.abs(deepCurvature) > 0.28
      ? Math.sign(deepCurvature) * Math.min(maxLane * 0.58, Math.abs(deepCurvature) * 5.2 * prof.apexWeight)
      : 0;
  const apexBias = Math.max(
    -maxLane * 0.78,
    Math.min(maxLane * 0.78, -turnCurvature * 9.0 * prof.apexWeight + entryWidening),
  );

  const upcomingRiver = getUpcomingRiver(r.trackS, track);
  let targetLane = apexBias + Math.sin(elapsed * 0.32 + r.aiLanePhase) * prof.laneWander;

  // Check for drafting opportunity, clean lane passing, and anti-pileup traffic braking
  let slipstreamBonus = 0;
  let overtakeUrgency = 0;
  let blockedCapSpeed = Infinity;

  if (upcomingRiver) {
    const riverJitter = Math.sin(r.aiLanePhase) * Math.min(1.4, upcomingRiver.gapHalfWidth * 0.4);
    targetLane = upcomingRiver.gapCenterLat + riverJitter;
  } else {
    let trafficPush = 0;
    let blockPush = 0;
    let sideSafetyPush = 0;
    let bestLeftClear = maxLane - nearSelf.lateral;
    let bestRightClear = nearSelf.lateral + maxLane;
    const launchDamp = elapsed < 1.5 ? 0.35 + (elapsed / 1.5) * 0.65 : 1.0;

    const aheadCandidates: Array<{ aheadDist: number; latGap: number; otherLat: number }> = [];

    // Pass 1: gather full left/right lane clearance across ALL peers before choosing pass direction
    for (let i = 0; i < peers.length; i++) {
      const other = peers[i];
      if (other.id === r.id || other.eliminated) continue;
      const aheadDist = wrapDistance(other.trackS - r.trackS, track.totalLength);
      const behindDist = wrapDistance(r.trackS - other.trackS, track.totalLength);
      const otherLat =
        other.lateral !== undefined
          ? other.lateral
          : findNearestTrackPoint(track, other.x, other.z, other.trackIndex).lateral;

      if (aheadDist > 0.5 && aheadDist < 32) {
        const latGap = nearSelf.lateral - otherLat;
        if (otherLat > nearSelf.lateral - 1.5) {
          bestLeftClear = Math.min(bestLeftClear, Math.max(0, otherLat - nearSelf.lateral - 2.2));
        }
        if (otherLat < nearSelf.lateral + 1.5) {
          bestRightClear = Math.min(bestRightClear, Math.max(0, nearSelf.lateral - otherLat - 2.2));
        }
        if (Math.abs(latGap) < 3.4 && aheadDist < 22) {
          slipstreamBonus = Math.max(slipstreamBonus, (1 - aheadDist / 22) * 2.1);
          overtakeUrgency = Math.max(overtakeUrgency, other.isPlayer ? 1.0 : 0.72);
        }
        if (Math.abs(latGap) < 4.4) {
          aheadCandidates.push({ aheadDist, latGap, otherLat });
        }
        // Smooth longitudinal speed-matching if directly boxed behind a slower car
        if (aheadDist < 9.5 && Math.abs(latGap) < 2.9 && other.speed < r.speed + 2) {
          const distRatio = Math.max(0, (aheadDist - 3.2) / 6.3);
          const safeCap = Math.max(8, other.speed + distRatio * 6.5);
          blockedCapSpeed = Math.min(blockedCapSpeed, safeCap);
        }
      } else if (
        prof.blockAggression > 0.65 &&
        behindDist > 2.5 &&
        behindDist < 19 &&
        other.speed > r.speed - 2.2
      ) {
        const insideDir = Math.abs(turnCurvature) > 0.14 ? -Math.sign(turnCurvature) : Math.sign(otherLat - nearSelf.lateral);
        if (Math.abs(otherLat - nearSelf.lateral) < 6.4) {
          blockPush += insideDir * (1.6 * prof.blockAggression * (1 - behindDist / 22));
        }
      }

      // Side-by-side wheel-to-wheel awareness: give clean racing room
      const nearLongitudinal = aheadDist < 4.8 || behindDist < 4.8;
      if (nearLongitudinal) {
        const latDiff = nearSelf.lateral - otherLat;
        if (Math.abs(latDiff) < 3.9 && Math.abs(latDiff) > 0.05) {
          const squeezeWeight = other.isPlayer ? 3.8 : 2.9;
          sideSafetyPush += Math.sign(latDiff) * squeezeWeight * (1 - Math.abs(latDiff) / 4.2);
        }
      }
    }

    // Pass 2: pick overtaking direction using complete clearance info from all peers
    for (let i = 0; i < aheadCandidates.length; i++) {
      const c = aheadCandidates[i];
      const leftSpace = maxLane - c.otherLat + bestLeftClear * 0.65;
      const rightSpace = c.otherLat + maxLane + bestRightClear * 0.65;
      const passDir = leftSpace >= rightSpace ? 1 : -1;
      trafficPush += passDir * (4.8 * prof.passAggression * (1 - c.aheadDist / 34));
    }

    // Clamp summed pushes so pack clusters never produce violent lateral swerves
    trafficPush = Math.max(-5.4, Math.min(5.4, trafficPush));
    blockPush = Math.max(-2.6, Math.min(2.6, blockPush)) * launchDamp;
    sideSafetyPush = Math.max(-3.6, Math.min(3.6, sideSafetyPush)) * (0.6 + 0.4 * launchDamp);

    let rockPush = 0;
    const { fx: rfx, fz: rfz } = forwardFromYaw(r.yaw);
    for (let i = 0; i < track.obstacles.length; i++) {
      const ob = track.obstacles[i];
      if (!ob.onEdge || destroyedObstacleIds.has(ob.id)) continue;
      const dx = ob.x - r.x;
      const dz = ob.z - r.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 38 * 38) {
        const dotFwd = dx * rfx + dz * rfz;
        if (dotFwd > 0 && dotFwd < 36) {
          const obLat = findNearestTrackPoint(track, ob.x, ob.z, r.trackIndex).lateral;
          if (Math.abs(obLat - nearSelf.lateral) < ob.radius + 3.4) {
            rockPush += (obLat >= nearSelf.lateral ? -1 : 1) * 6.4;
          }
        }
      }
    }

    for (let i = 0; i < track.solidColliders.length; i++) {
      const col = track.solidColliders[i];
      if (col.kind === 'island') continue;
      const dx = col.x - r.x;
      const dz = col.z - r.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 32 * 32) {
        const dotFwd = dx * rfx + dz * rfz;
        if (dotFwd > 0 && dotFwd < 30) {
          const colLat = findNearestTrackPoint(track, col.x, col.z, r.trackIndex).lateral;
          if (Math.abs(colLat - nearSelf.lateral) < col.radius + 3.6) {
            rockPush += (colLat >= nearSelf.lateral ? -1 : 1) * 5.8;
          }
        }
      }
    }

    targetLane += trafficPush + blockPush + sideSafetyPush + Math.max(-6.4, Math.min(6.4, rockPush));
  }

  targetLane = Math.max(-maxLane, Math.min(maxLane, targetLane));
  r.aiTargetLane += (targetLane - r.aiTargetLane) * (1 - Math.exp(-6.2 * dt));

  const lookAhead = 15 + Math.max(0, r.speed) * 0.28;
  let tx: number;
  let tz: number;

  const sc = track.shortcut;
  const wantsShortcut =
    Boolean(sc) &&
    difficulty !== 'rookie' &&
    (r.aiPersonality === 'aggressive' ||
      r.aiPersonality === 'technical' ||
      r.aiPersonality === 'opportunist' ||
      difficulty === 'ace' ||
      difficulty === 'legend');
  const distToScEntry = sc ? wrapDistance(sc.entryS - r.trackS, track.totalLength) : Infinity;

  // Enter shortcut only from approach ahead of entry, and exit seamlessly onto main road once near sc.samples end
  const approachingShortcutEntry =
    !currentlyOnShortcut &&
    distToScEntry > 2 &&
    distToScEntry < 28 &&
    Math.abs(nearSelf.lateral) < track.roadHalfWidth + 1.5;

  if (sc && wantsShortcut && (currentlyOnShortcut || approachingShortcutEntry)) {
    const targetIdx =
      currentlyOnShortcut && nearSc
        ? Math.min(sc.samples.length - 1, nearSc.index + 3)
        : Math.min(sc.samples.length - 1, 5);
    const targetSampleSc = sc.samples[targetIdx];
    const scLaneOffset = Math.max(-2.6, Math.min(2.6, r.aiTargetLane * 0.4));
    tx = targetSampleSc.x + targetSampleSc.nx * scLaneOffset;
    tz = targetSampleSc.z + targetSampleSc.nz * scLaneOffset;
  } else {
    const targetSample = sampleTrackAt(track, r.trackS + lookAhead);
    tx = targetSample.x + targetSample.nx * r.aiTargetLane;
    tz = targetSample.z + targetSample.nz * r.aiTargetLane;
  }
  // 360° roundabout island avoidance: smoothly orbit tangentially around the solid center monument
  for (let i = 0; i < track.roundabouts.length; i++) {
    const rb = track.roundabouts[i];
    const carDx = r.x - rb.x;
    const carDz = r.z - rb.z;
    const distToRb = Math.hypot(carDx, carDz);
    if (distToRb < rb.outerRadius + 28) {
      const minSafeR = rb.islandRadius + 5.6;
      const segX = tx - r.x;
      const segZ = tz - r.z;
      const segLenSq = segX * segX + segZ * segZ || 1;
      const projT = Math.max(0, Math.min(1, ((rb.x - r.x) * segX + (rb.z - r.z) * segZ) / segLenSq));
      const nearX = r.x + segX * projT;
      const nearZ = r.z + segZ * projT;
      const lineClearance = Math.hypot(nearX - rb.x, nearZ - rb.z);
      if (lineClearance < minSafeR || distToRb < minSafeR + 1.5) {
        const sideSign = nearSelf.lateral >= -0.5 ? 1 : -1;
        const radX = distToRb > 0.1 ? carDx / distToRb : rb.nx * sideSign;
        const radZ = distToRb > 0.1 ? carDz / distToRb : rb.nz * sideSign;
        // Blend outward radial vector with forward track tangent for silky roundabout flow
        const goalX = rb.x + radX * minSafeR + rb.nx * sideSign * 4.5 + rb.tx * 8.0;
        const goalZ = rb.z + radZ * minSafeR + rb.nz * sideSign * 4.5 + rb.tz * 8.0;
        const gx = goalX - rb.x;
        const gz = goalZ - rb.z;
        const gLen = Math.hypot(gx, gz) || 1;
        const clampedR = Math.max(minSafeR, Math.min(rb.outerRadius - 4.0, gLen));
        tx = rb.x + (gx / gLen) * clampedR;
        tz = rb.z + (gz / gLen) * clampedR;
      }
    }
  }

  // Deterministic seeded micro-mistake wobble on sharp corners (applied to steering)
  const mistakeRate = TUNING.ai.mistakeRateByDifficulty[difficulty] ?? 0.03;
  const cornerSharpness = Math.max(Math.abs(turnCurvature), Math.abs(deepCurvature) * 0.72);
  const mistakeWave =
    cornerSharpness > 0.28
      ? Math.sin(elapsed * 2.1 + r.aiLanePhase * 3.7) * Math.min(0.08, mistakeRate * 1.4)
      : 0;

  const desiredYaw = yawFromForward(tx - r.x, tz - r.z) + mistakeWave;
  const yawDiff = normalizeAngle(desiredYaw - r.yaw);

  const turnRateScale = 0.92 + diffMult * 0.14;
  const maxTurn = (2.9 + r.aiSkill * 0.7) * turnRateScale * dt;
  r.yaw = normalizeAngle(r.yaw + Math.max(-maxTurn, Math.min(maxTurn, yawDiff)));
  r.steerAngle = Math.max(-0.4, Math.min(0.4, yawDiff * 1.4));
  r.bodyRoll += (-r.steerAngle * 0.1 - r.bodyRoll) * (1 - Math.exp(-7 * dt));

  // Corner braking & exit speed calculation scaled by surface & weather grip
  const combinedCurve = cornerSharpness;
  const sharpTurnPenalty = inLoopOrStunt
    ? 1.0
    : Math.max(
        0.62,
        1 - combinedCurve * (0.42 / (prof.cornerConfidence * aiSurfaceMult)) - Math.abs(yawDiff) * 0.25,
      );

  // Strategic corner-exit & overtake nitro deployment with single lockout hysteresis update
  const spec = getCarSpec(r.carId);
  const straightEnough = Math.abs(turnCurvature) < 0.26 && Math.abs(yawDiff) < 0.18;
  const exitingCorner = Math.abs(immediateCurve) > 0.16 && Math.abs(deepCurvature) < 0.16;
  const boostLocked = r.boostLocked ?? false;

  const strategicWindow =
    overtakeUrgency > 0.5 || exitingCorner || (Math.abs(deepCurvature) < 0.14 && r.boostFuel > 58);
  const wantNitro =
    !r.finished &&
    !boostLocked &&
    r.boostFuel > prof.nitroThreshold &&
    straightEnough &&
    upcomingRiver === null &&
    blockedCapSpeed > r.speed + 2 &&
    strategicWindow;

  if (wantNitro) {
    r.isBoosting = true;
    r.boostFuel = Math.max(0, r.boostFuel - spec.boostDrain * 0.85 * dt);
  } else {
    r.isBoosting = false;
    // Only passively recharge when moving so parked cars don't fill endlessly
    const regenScale = r.speed > 5 ? 1.0 : 0.35;
    r.boostFuel = Math.min(100, r.boostFuel + 10.5 * regenScale * dt);
  }
  if (r.boostFuel <= TUNING.nitro.cutoffThreshold) {
    r.boostLocked = true;
  } else if (boostLocked && r.boostFuel >= TUNING.nitro.rearmThreshold) {
    r.boostLocked = false;
  }

  // Ensure AI maintains healthy entry momentum through upcoming stunts & boost pads
  let stuntMinSpeed = 0;
  if (inLoopOrStunt) {
    stuntMinSpeed = Math.max(stuntMinSpeed, TUNING.stunt.invertedStickSpeed * 1.55);
  }
  if (track.stunts && track.stunts.length > 0) {
    for (let si = 0; si < track.stunts.length; si++) {
      const st = track.stunts[si];
      const distToStart = wrapDistance(st.startS - r.trackS, track.totalLength);
      const insideStunt = distToStart > track.totalLength - st.length;
      if (distToStart < 85 || insideStunt) {
        if (st.kind === 'loop' || st.kind === 'corkscrew' || st.kind === 'twisted-ribbon' || st.kind === 'gap-jump') {
          stuntMinSpeed = Math.max(stuntMinSpeed, TUNING.stunt.invertedStickSpeed * (st.kind === 'loop' ? 1.5 : 1.25));
        }
      }
    }
  }

  const boostBonus = r.isBoosting ? 11.4 : 0;
  const gripSpeedScale = 0.88 + 0.12 * Math.min(1.05, aiSurfaceMult);
  const maxAllowedSpeed = spec.boostMaxSpeed * (difficulty === 'legend' ? 0.99 : 0.95);
  const rawTargetSpeed = r.finished
    ? 10
    : Math.min(
        maxAllowedSpeed,
        r.aiBaseSpeed * prof.speedBias * diffMult * sharpTurnPenalty * gripSpeedScale + slipstreamBonus + boostBonus,
      );
  // Re-enforce stuntMinSpeed AFTER blockedCapSpeed so AI never stalls inside loops/inversions
  const targetSpeed = r.finished
    ? 10
    : Math.min(maxAllowedSpeed, Math.max(stuntMinSpeed, Math.min(rawTargetSpeed, blockedCapSpeed)));

  const accel = r.speed < targetSpeed ? (r.isBoosting || inLoopOrStunt ? 38 : 22 * diffMult * gripSpeedScale) : 28;
  if (r.speed < targetSpeed) r.speed = Math.min(targetSpeed, r.speed + accel * dt);
  else r.speed = Math.max(targetSpeed, r.speed - accel * dt);

  const { fx, fz } = forwardFromYaw(r.yaw);
  const aiGrip = 1 - Math.exp(-8.8 * dt);
  r.vx += (fx * r.speed - r.vx) * aiGrip;
  r.vz += (fz * r.speed - r.vz) * aiGrip;
  if (Math.hypot(r.vx, r.vz) > 2) {
    r.moveYaw = yawFromForward(r.vx, r.vz);
    r.driftAngle = normalizeAngle(r.yaw - r.moveYaw);
  } else {
    r.moveYaw = r.yaw;
    r.driftAngle = 0;
  }

  r.bodyPitch += ((r.isBoosting ? 0.036 : 0.008) - r.bodyPitch) * (1 - Math.exp(-7 * dt));
}
