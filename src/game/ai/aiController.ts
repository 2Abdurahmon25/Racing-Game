import { getCarSpec } from '../cars';
import {
  findNearestShortcutPoint,
  findNearestTrackPoint,
  sampleTrackAt,
  TrackData,
  wrapDistance,
} from '../track';
import { AiPersonality, CarId, DifficultyLevel } from '../types';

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
}

export interface AiPeerRacer {
  id: string;
  x: number;
  z: number;
  trackIndex: number;
  trackS: number;
  speed: number;
  eliminated: boolean;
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
 * - 5 distinct driver personalities (aggressive, defensive, technical, balanced, beginner)
 * - Dual-horizon corner speed planning, river ford threading, rock & traffic avoidance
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
}): void {
  const { racer: r, peers, track, destroyedObstacleIds, difficulty, elapsed, dt } = params;
  const maxLane = track.roadHalfWidth - 2.6;
  const nearSelf = findNearestTrackPoint(track, r.x, r.z, r.trackIndex);
  const prof = getPersonalityProfile(r.aiPersonality);
  const diffMult = getDifficultyMultiplier(difficulty);

  const nearSc = findNearestShortcutPoint(track, r.x, r.z);
  const currentlyOnShortcut = Boolean(nearSc && nearSc.onShortcut && track.shortcut);

  // 1. Stuck / off-track recovery check
  if (!r.finished && !r.eliminated && elapsed > 2.2) {
    const offRoad = currentlyOnShortcut
      ? Math.abs(nearSc!.lateral) > (track.shortcut?.roadHalfWidth ?? 7.4) + 3.5
      : Math.abs(nearSelf.lateral) > track.roadHalfWidth + 4.5;
    if (Math.abs(r.speed) < 4.5 || offRoad) {
      r.aiStuckTimer += dt;
    } else {
      r.aiStuckTimer = Math.max(0, r.aiStuckTimer - dt * 2.0);
    }

    if (r.aiStuckTimer > 1.35) {
      const roadYaw = yawFromForward(nearSelf.tx, nearSelf.tz);
      const recoverX = nearSelf.x + nearSelf.nx * Math.max(-maxLane * 0.5, Math.min(maxLane * 0.5, nearSelf.lateral * 0.55));
      const recoverZ = nearSelf.z + nearSelf.nz * Math.max(-maxLane * 0.5, Math.min(maxLane * 0.5, nearSelf.lateral * 0.55));
      r.x += (recoverX - r.x) * Math.min(1, dt * 4.5);
      r.z += (recoverZ - r.z) * Math.min(1, dt * 4.5);
      r.yaw = yawFromForward(
        nearSelf.tx * Math.cos(0) - 0,
        nearSelf.tz,
      );
      const yawDiff = normalizeAngle(roadYaw - r.yaw);
      r.yaw = normalizeAngle(r.yaw + yawDiff * 0.6);
      r.speed = Math.max(12, r.speed);
      r.aiStuckTimer = 0;
    }
  }

  // 2. Dual-horizon corner curvature lookahead
  const smNear = sampleTrackAt(track, r.trackS + 19);
  const smFar = sampleTrackAt(track, r.trackS + 48);
  const smDeep = sampleTrackAt(track, r.trackS + 78);
  const turnCurvature = normalizeAngle(
    yawFromForward(smFar.tx, smFar.tz) - yawFromForward(smNear.tx, smNear.tz),
  );
  const deepCurvature = normalizeAngle(
    yawFromForward(smDeep.tx, smDeep.tz) - yawFromForward(smFar.tx, smFar.tz),
  );

  const apexBias = Math.max(
    -maxLane * 0.72,
    Math.min(maxLane * 0.72, -turnCurvature * 8.4 * prof.apexWeight),
  );

  const upcomingRiver = getUpcomingRiver(r.trackS, track);
  let targetLane = apexBias + Math.sin(elapsed * 0.35 + r.aiLanePhase) * prof.laneWander;

  // Check for drafting opportunity + traffic passing / defensive blocking
  let slipstreamBonus = 0;

  if (upcomingRiver) {
    const riverJitter = Math.sin(r.aiLanePhase) * Math.min(1.5, upcomingRiver.gapHalfWidth * 0.42);
    targetLane = upcomingRiver.gapCenterLat + riverJitter;
  } else {
    let trafficPush = 0;
    let blockPush = 0;

    for (let i = 0; i < peers.length; i++) {
      const other = peers[i];
      if (other.id === r.id || other.eliminated) continue;
      const aheadDist = wrapDistance(other.trackS - r.trackS, track.totalLength);
      const behindDist = wrapDistance(r.trackS - other.trackS, track.totalLength);

      if (aheadDist > 2 && aheadDist < 28) {
        const otherLat = findNearestTrackPoint(track, other.x, other.z, other.trackIndex).lateral;
        const latGap = nearSelf.lateral - otherLat;
        if (Math.abs(latGap) < 3.6 && aheadDist < 20) {
          // Real aerodynamic slipstream draft before pulling out to overtake
          slipstreamBonus = Math.max(slipstreamBonus, (1 - aheadDist / 20) * 1.85);
        }
        if (Math.abs(latGap) < 4.1) {
          const passDir = otherLat >= 0 ? -1 : 1;
          trafficPush += passDir * (5.2 * prof.passAggression * (1 - aheadDist / 30));
        }
      } else if (
        prof.blockAggression > 0.7 &&
        behindDist > 3 &&
        behindDist < 15 &&
        other.speed > r.speed - 1
      ) {
        const otherLat = findNearestTrackPoint(track, other.x, other.z, other.trackIndex).lateral;
        if (Math.abs(otherLat - nearSelf.lateral) < 5.5) {
          blockPush += Math.sign(otherLat - nearSelf.lateral) * 1.6 * prof.blockAggression;
        }
      }
    }

    let rockPush = 0;
    for (let i = 0; i < track.obstacles.length; i++) {
      const ob = track.obstacles[i];
      if (!ob.onEdge || destroyedObstacleIds.has(ob.id)) continue;
      const dx = ob.x - r.x;
      const dz = ob.z - r.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 36 * 36) {
        const { fx, fz } = forwardFromYaw(r.yaw);
        const dotFwd = dx * fx + dz * fz;
        if (dotFwd > 0 && dotFwd < 34) {
          const obLat = findNearestTrackPoint(track, ob.x, ob.z, r.trackIndex).lateral;
          if (Math.abs(obLat - nearSelf.lateral) < ob.radius + 3.2) {
            rockPush += (obLat >= nearSelf.lateral ? -1 : 1) * 5.8;
          }
        }
      }
    }

    targetLane += trafficPush + blockPush + rockPush;
  }

  targetLane = Math.max(-maxLane, Math.min(maxLane, targetLane));
  r.aiTargetLane += (targetLane - r.aiTargetLane) * (1 - Math.exp(-5.8 * dt));

  const lookAhead = 15 + Math.max(0, r.speed) * 0.28;
  let tx: number;
  let tz: number;

  const sc = track.shortcut;
  const wantsShortcut =
    Boolean(sc) &&
    difficulty !== 'rookie' &&
    (r.aiPersonality === 'aggressive' || r.aiPersonality === 'technical' || difficulty === 'ace' || difficulty === 'legend');
  const distToScEntry = sc ? wrapDistance(sc.entryS - r.trackS, track.totalLength) : Infinity;

  if (sc && wantsShortcut && (currentlyOnShortcut || (distToScEntry >= 0 && distToScEntry < 28))) {
    // Pick a target sample further along the shortcut spline (or exit back onto main road)
    let targetSampleSc = sc.samples[sc.samples.length - 1];
    if (currentlyOnShortcut && nearSc) {
      const idx = sc.samples.findIndex((s) => s.mainS >= nearSc.mainS + 14);
      targetSampleSc = idx >= 0 ? sc.samples[idx] : sc.samples[sc.samples.length - 1];
    } else {
      targetSampleSc = sc.samples[Math.min(sc.samples.length - 1, 5)];
    }
    tx = targetSampleSc.x;
    tz = targetSampleSc.z;
  } else {
    const targetSample = sampleTrackAt(track, r.trackS + lookAhead);
    tx = targetSample.x + targetSample.nx * r.aiTargetLane;
    tz = targetSample.z + targetSample.nz * r.aiTargetLane;
  }
  const desiredYaw = yawFromForward(tx - r.x, tz - r.z);
  const yawDiff = normalizeAngle(desiredYaw - r.yaw);

  const turnRateScale = 0.9 + diffMult * 0.14;
  const maxTurn = (2.85 + r.aiSkill * 0.68) * turnRateScale * dt;
  r.yaw = normalizeAngle(r.yaw + Math.max(-maxTurn, Math.min(maxTurn, yawDiff)));
  r.steerAngle = Math.max(-0.4, Math.min(0.4, yawDiff * 1.4));
  r.bodyRoll += (-r.steerAngle * 0.1 - r.bodyRoll) * (1 - Math.exp(-7 * dt));

  // Corner braking & exit speed calculation (no cheat rubberbanding!)
  const combinedCurve = Math.max(Math.abs(turnCurvature), Math.abs(deepCurvature) * 0.7);
  const sharpTurnPenalty = Math.max(
    0.66,
    1 - combinedCurve * (0.44 / prof.cornerConfidence) - Math.abs(yawDiff) * 0.26,
  );

  const spec = getCarSpec(r.carId);
  const straightEnough = Math.abs(turnCurvature) < 0.26 && Math.abs(yawDiff) < 0.18;
  const wantNitro =
    !r.finished &&
    r.boostFuel > prof.nitroThreshold &&
    straightEnough &&
    upcomingRiver === null &&
    Math.sin(elapsed * 0.95 + r.aiLanePhase) > (difficulty === 'legend' ? -0.1 : 0.22);

  if (wantNitro) {
    r.isBoosting = true;
    r.boostFuel = Math.max(0, r.boostFuel - spec.boostDrain * 0.85 * dt);
  } else {
    r.isBoosting = false;
    r.boostFuel = Math.min(100, r.boostFuel + 15 * dt);
  }

  const boostBonus = r.isBoosting ? 11.2 : 0;
  const targetSpeed = r.finished
    ? 10
    : Math.min(
        spec.boostMaxSpeed * (difficulty === 'legend' ? 0.98 : 0.94),
        r.aiBaseSpeed * prof.speedBias * diffMult * sharpTurnPenalty + slipstreamBonus + boostBonus,
      );

  const accel = r.speed < targetSpeed ? (r.isBoosting ? 36 : 22 * diffMult) : 28;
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
