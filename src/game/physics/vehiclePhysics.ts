import { CarSpec, EffectiveCarStats } from '../cars';
import { DrivingAssists, SurfaceType } from '../types';
import { TUNING } from './tuning';

/** Fuel floor at or below which boost cuts off and locks out. */
export const BOOST_CUTOFF_THRESHOLD = TUNING.nitro.cutoffThreshold;
/** Minimum charge required before a locked-out tank can boost again. */
export const BOOST_REARM_THRESHOLD = TUNING.nitro.rearmThreshold;

export interface SurfaceGripProfile {
  surface: SurfaceType;
  latGripMult: number;
  accelGripMult: number;
  rollingDrag: number;
  brakeMult: number;
  bumpAmplitude: number;
}

const SURFACE_PROFILES: Record<SurfaceType, SurfaceGripProfile> = {
  tarmac: {
    surface: 'tarmac',
    latGripMult: 1.04,
    accelGripMult: 1.02,
    rollingDrag: 1.28,
    brakeMult: 1.05,
    bumpAmplitude: 0.008,
  },
  'damp-asphalt': {
    surface: 'damp-asphalt',
    latGripMult: 0.9,
    accelGripMult: 0.94,
    rollingDrag: 1.38,
    brakeMult: 0.92,
    bumpAmplitude: 0.01,
  },
  hardpack: {
    surface: 'hardpack',
    latGripMult: 0.86,
    accelGripMult: 0.92,
    rollingDrag: 1.48,
    brakeMult: 0.88,
    bumpAmplitude: 0.018,
  },
  'alpine-ice': {
    surface: 'alpine-ice',
    latGripMult: 0.64,
    accelGripMult: 0.78,
    rollingDrag: 1.15,
    brakeMult: 0.68,
    bumpAmplitude: 0.014,
  },
  'neon-wet': {
    surface: 'neon-wet',
    latGripMult: 0.84,
    accelGripMult: 0.9,
    rollingDrag: 1.35,
    brakeMult: 0.86,
    bumpAmplitude: 0.009,
  },
  sand: {
    surface: 'sand',
    latGripMult: 0.68,
    accelGripMult: 0.76,
    rollingDrag: 2.35,
    brakeMult: 0.82,
    bumpAmplitude: 0.036,
  },
  water: {
    surface: 'water',
    latGripMult: 0.56,
    accelGripMult: 0.72,
    rollingDrag: 2.25,
    brakeMult: 0.72,
    bumpAmplitude: 0.024,
  },
};

export function getSurfaceProfile(surface: SurfaceType): SurfaceGripProfile {
  return SURFACE_PROFILES[surface] ?? SURFACE_PROFILES.tarmac;
}

export interface VehiclePhysicsInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  handbrake?: boolean;
  analogSteer?: number;    // -1..1 optional gamepad steering
  analogThrottle?: number; // 0..1 optional gamepad throttle
  analogBrake?: number;    // 0..1 optional gamepad brake
}

export interface VehiclePhysicsStepResult {
  fwdVel: number;
  latVel: number;
  yawDelta: number;
  targetPitch: number;
  targetRoll: number;
  targetHeave: number;
  weightTransfer: number; // -1 (heavy nose dive) .. +1 (heavy rear squat)
  isBoosting: boolean;
  boostFuel: number;
  boostLocked: boolean;
  boostSurge: number;
  steerInputSmoothed: number;
  isHydroplaning?: boolean;
}

/**
 * Pure hybrid arcade + sim vehicle dynamics step:
 * - Speed-sensitive rack steering & steering assist stability damping
 * - Longitudinal weight transfer (nose dive improves turn-in, rear squat increases RWD traction)
 * - Downforce aero grip scaling at high speed
 * - Surface-dependent tire friction, rolling resistance, and off-road vehicle resistance
 * - Traction Control (TCS) & Braking Assist (ABS)
 */
export function computeVehicleDynamicsStep(params: {
  spec: CarSpec;
  stats: EffectiveCarStats;
  surface: SurfaceType;
  assists: DrivingAssists;
  weatherGripMult: number;
  vx: number;
  vz: number;
  yaw: number;
  fallbackSpeed: number;
  steerInputSmoothed: number;
  boostFuel: number;
  boostLocked?: boolean;
  wasBoosting?: boolean;
  boostSurge?: number;
  driftAngle: number;
  trackYawOffset: number; // signed angle between car yaw and road tangent
  timeSec: number;
  input: VehiclePhysicsInput;
  dt: number;
}): VehiclePhysicsStepResult {
  const {
    spec,
    stats,
    surface,
    assists,
    weatherGripMult,
    vx,
    vz,
    yaw,
    fallbackSpeed,
    driftAngle,
    trackYawOffset,
    timeSec,
    input,
    dt,
  } = params;

  const surf = getSurfaceProfile(surface);
  const isOffroad = surface === 'sand' || surface === 'water';

  // AWD + rally suspension strongly resists offroad drag and low-grip loss
  const offroadRetention = isOffroad
    ? 1 - (1 - surf.accelGripMult) * (1 - stats.offroadPenaltyResist * 0.72)
    : surf.accelGripMult;
  const awdTractionBonus = spec.drivetrain === 'AWD' ? 1.07 : 1.0;
  const effectiveWeatherGrip = weatherGripMult;

  const throttleAmt = input.analogThrottle !== undefined
    ? input.analogThrottle
    : input.forward ? 1 : 0;
  const brakeAmt = input.analogBrake !== undefined
    ? input.analogBrake
    : input.backward ? 1 : 0;

  const prevFx = -Math.sin(yaw);
  const prevFz = -Math.cos(yaw);
  const prevFwdVel = vx * prevFx + vz * prevFz;
  const speedMag = Math.hypot(vx, vz);

  // --- Nitro hysteresis -------------------------------------------------
  // Lock out as soon as fuel hits the low cutoff threshold and stay locked
  // until the tank recharges to the rearm threshold (even if Space is held
  // or tapped again), preventing the tank from stuttering near empty.
  let boostLocked = params.boostLocked ?? false;
  if (params.boostFuel <= BOOST_CUTOFF_THRESHOLD) boostLocked = true;
  if (boostLocked && params.boostFuel >= BOOST_REARM_THRESHOLD) boostLocked = false;

  const wantBoost =
    input.boost &&
    !boostLocked &&
    params.boostFuel > BOOST_CUTOFF_THRESHOLD &&
    (throttleAmt > 0.1 || prevFwdVel > 4 || fallbackSpeed > 4);
  let boostFuel = params.boostFuel;
  let boostSurge = params.boostSurge ?? 0;
  const wasBoosting = params.wasBoosting ?? false;
  if (wantBoost) {
    if (!wasBoosting) {
      // Explosive ignition kick when firing a fresh nitro charge
      boostSurge = Math.min(1, TUNING.longitudinal.boostIgnitionBase + Math.min(0.28, boostFuel / 160));
    } else {
      boostSurge = Math.max(0, boostSurge - dt * TUNING.longitudinal.boostSurgeDecay);
    }
    boostFuel = Math.max(0, boostFuel - stats.boostDrain * dt);
    if (boostFuel <= BOOST_CUTOFF_THRESHOLD) boostLocked = true;
  } else {
    boostSurge = Math.max(0, boostSurge - dt * TUNING.longitudinal.boostSurgeOffDecay);
    const driftEarn =
      Math.abs(driftAngle) > 0.14 && speedMag > 10
        ? TUNING.nitro.driftEarnPerSecBase * Math.min(2.2, Math.abs(driftAngle) / 0.22)
        : 0;
    boostFuel = Math.min(100, boostFuel + (TUNING.nitro.passiveRechargePerSec + driftEarn) * dt);
    if (boostLocked && boostFuel >= BOOST_REARM_THRESHOLD) boostLocked = false;
  }

  // Progressive steering rack (with optional analog axis)
  const rawSteer = input.analogSteer !== undefined && Math.abs(input.analogSteer) > 0.05
    ? Math.max(-1, Math.min(1, -input.analogSteer)) // note +1 is left in engine coords
    : (input.left ? 1 : 0) - (input.right ? 1 : 0);

  // High-speed steering sensitivity taper prevents twitchy oscillations at 150+ mph
  const highSpeedSteerDamp =
    1 -
    Math.min(
      TUNING.steering.highSpeedDampMax,
      Math.max(0, (speedMag - TUNING.steering.highSpeedDampStart) / TUNING.steering.highSpeedDampSpan),
    );
  const rackRate = rawSteer === 0 ? TUNING.steering.rackReturnRate : TUNING.steering.rackTurnRate;
  const targetRack = rawSteer * highSpeedSteerDamp;
  const steerInputSmoothed =
    params.steerInputSmoothed +
    (targetRack - params.steerInputSmoothed) * (1 - Math.exp(-rackRate * dt));

  // Steering assist gently helps stabilize excessive oversteer and aligns slightly with road direction
  let assistYawCorrection = 0;
  if (assists.steeringAssist && speedMag > 10 && !input.handbrake) {
    if (Math.abs(driftAngle) > 0.22 && Math.abs(rawSteer) < 0.2) {
      assistYawCorrection = -driftAngle * 1.4 * dt;
    } else if (Math.abs(rawSteer) < 0.1 && Math.abs(trackYawOffset) < 0.45) {
      assistYawCorrection = trackYawOffset * 0.45 * dt;
    }
  }

  // Weight transfer estimation: braking shifts load forward (+turn-in bite, looser tail), throttle squats rear (+traction)
  let weightTransfer = 0;
  if (wantBoost) weightTransfer = 1.0;
  else if (throttleAmt > 0.1) weightTransfer = 0.62 * throttleAmt;
  else if ((brakeAmt > 0.1 || input.handbrake) && prevFwdVel > 1) weightTransfer = -0.92 * Math.max(brakeAmt, input.handbrake ? 0.85 : 0);
  else if (prevFwdVel > 12) weightTransfer = -0.22; // subtle lift-off nose tuck helps hairpin rotation

  // Hydroplaning on deep water crossings above threshold speed
  const isHydroplaning = surface === 'water' && speedMag > TUNING.grip.hydroplaneSpeedThreshold;

  // Aero downforce builds quadratically with speed, planting high-speed F1/hypercars firmly
  const speedNorm = Math.min(1.6, speedMag / 37);
  const aeroDownforceGrip = 1 + speedNorm * speedNorm * stats.downforceCoef * 0.44;
  // Slightly tighter steering rack ratio at low speeds for crisp 360° roundabout carving
  const lowSpeedAgility = speedMag < 24 ? 1 + (1 - speedMag / 24) * 0.16 : 1.0;

  // Front axle turn-in bite benefits from braking/lift-off nose load (trail braking!)
  const trailBrakeBite = weightTransfer < -0.1 ? 1 + Math.min(0.24, -weightTransfer * 0.24) : 1;
  const speedFactor = Math.min(1, Math.max(speedMag, Math.abs(fallbackSpeed)) / TUNING.steering.speedFactorRef);
  const turnDir = prevFwdVel >= -0.25 ? 1 : -1;
  const surfTurnMult =
    surface === 'water'
      ? (isHydroplaning ? TUNING.grip.hydroplaneSteerMult : 0.84)
      : surface === 'alpine-ice'
        ? 0.78
        : surface === 'sand'
          ? 0.9
          : 1.0;

  const highSpeedDriftBonus =
    speedMag > 15 ? 1 + Math.min(0.28, (speedMag - 15) * 0.015) : 1;
  const turnRate =
    stats.turnRate *
    speedFactor *
    turnDir *
    surfTurnMult *
    trailBrakeBite *
    lowSpeedAgility *
    highSpeedDriftBonus;

  const handbrakeYaw =
    input.handbrake && speedMag > 6
      ? steerInputSmoothed * TUNING.steering.handbrakeYawImpulse * speedFactor * dt
      : 0;
  const yawDelta = steerInputSmoothed * turnRate * dt + handbrakeYaw + assistYawCorrection;
  const nextYaw = yaw + yawDelta;

  // Decompose world velocity into UPDATED vehicle frame so turning creates true lateral slip!
  const fx = -Math.sin(nextYaw);
  const fz = -Math.cos(nextYaw);
  const rx = -fz;
  const rz = fx;
  let fwdVel = vx * fx + vz * fz;
  let latVel = vx * rx + vz * rz;

  // Longitudinal acceleration & braking
  const maxSpd = wantBoost ? stats.boostMaxSpeed : stats.maxSpeed;
  const effectiveMaxSpd = isOffroad
    ? maxSpd * (0.76 + stats.offroadPenaltyResist * 0.24)
    : maxSpd;

  // Traction control stops wheelspin power loss on slick/icy surfaces when accelerating in a slide
  const slipPenalty =
    assists.tractionControl
      ? 1.0
      : Math.max(0.78, 1 - Math.max(0, Math.abs(driftAngle) - 0.19) * 0.52);

  // Rear squat boosts longitudinal bite slightly out of corners & 360° carousel exits
  const squatTractionBonus = weightTransfer > 0.25 ? 1 + weightTransfer * 0.08 : 1.0;
  const surgeKick = wantBoost ? 1 + boostSurge * 0.26 : 1;
  const accelRate =
    (wantBoost ? stats.boostAccel * surgeKick : stats.accel * throttleAmt) *
    offroadRetention *
    awdTractionBonus *
    squatTractionBonus *
    effectiveWeatherGrip *
    slipPenalty;

  if (throttleAmt > 0.05 || wantBoost) {
    const headRoom = Math.max(0.2, 1 - Math.pow(Math.max(0, fwdVel) / Math.max(1, effectiveMaxSpd), 2.35));
    fwdVel = Math.min(effectiveMaxSpd, fwdVel + accelRate * (wantBoost ? 1.0 : 0.48 + 0.52 * headRoom) * dt);
  } else if (brakeAmt > 0.05) {
    const absBonus = assists.brakingAssist ? 1.16 : 1.0;
    const brakeRate =
      fwdVel > 0
        ? stats.brakingPower * 1.1 * surf.brakeMult * effectiveWeatherGrip * absBonus * brakeAmt
        : 20 * brakeAmt;
    fwdVel = Math.max(TUNING.longitudinal.reverseMaxSpeed, fwdVel - brakeRate * dt);
  } else {
    const aeroDrag = speedNorm * speedNorm * TUNING.longitudinal.aeroDragCoef;
    const drag = surf.rollingDrag + aeroDrag;
    fwdVel *= Math.exp(-drag * dt);
    if (Math.abs(fwdVel) < TUNING.longitudinal.stopDeadband) fwdVel = 0;
  }

  // Handbrake scrubs modest forward speed to pitch the tail cleanly into hairpins
  if (input.handbrake && fwdVel > 4) {
    fwdVel *= Math.exp(-1.15 * dt);
  }

  // Additional off-road drag when not using rally vehicle / boost
  if (isOffroad && !wantBoost) {
    const resistDrag = 1.05 * (1 - stats.offroadPenaltyResist * 0.65);
    fwdVel *= Math.exp(-resistDrag * dt);
  }

  // Lateral tire friction with dual-zone Pacejka slip curve & silky counter-steer recovery
  const steeringEffort = Math.abs(steerInputSmoothed);
  const absDrift = Math.abs(driftAngle);
  const isCounterSteering =
    absDrift > 0.08 && Math.sign(steerInputSmoothed) === Math.sign(driftAngle);
  const brakingSlide = assists.brakingAssist ? 0.54 : 0.88;
  const driftTrigger =
    input.handbrake && speedMag > 6
      ? 1.0
      : speedMag > 13 && (steeringEffort > 0.28 || brakeAmt > 0.18)
        ? Math.min(1, (speedMag - 13) / 20) * Math.max(steeringEffort, brakeAmt * brakingSlide)
        : 0;

  // Tires peak around ~0.18 rad slip then decay smoothly so sustained 360° carousel drifts feel buttery
  const slipNorm = Math.min(1.65, absDrift / 0.18);
  const pacejkaFactor =
    slipNorm <= 1.0
      ? 0.96 + slipNorm * 0.14
      : Math.max(0.68, 1.10 - (slipNorm - 1.0) * 0.54);

  // Counter-steering naturally restores rear lateral stability so you can catch slides effortlessly
  const counterSteerRecover = isCounterSteering ? TUNING.grip.counterSteerRecover : 1.0;
  // Sustained cornering scrub prevents excessive uncommanded sliding out of circles
  const tcsGripBoost = assists.tractionControl ? TUNING.grip.tcsGripBoost : 1.0;
  const handbrakeGrip = input.handbrake ? TUNING.steering.handbrakeGripMult : 1.0;
  const hydroplaneGrip = isHydroplaning ? TUNING.grip.hydroplaneGripMult : 1.0;
  const baseLatGrip =
    stats.driftGrip *
    TUNING.grip.baseLatGripMult *
    surf.latGripMult *
    effectiveWeatherGrip *
    aeroDownforceGrip *
    tcsGripBoost *
    pacejkaFactor *
    counterSteerRecover *
    handbrakeGrip *
    hydroplaneGrip;
  const slipLatGrip =
    stats.driftGrip *
    TUNING.grip.slipLatGripMult *
    surf.latGripMult *
    effectiveWeatherGrip *
    (assists.tractionControl ? TUNING.grip.tcsGripBoost : 0.96) *
    counterSteerRecover *
    handbrakeGrip *
    hydroplaneGrip;
  const activeLatGrip = baseLatGrip + (slipLatGrip - baseLatGrip) * driftTrigger;

  latVel *= Math.exp(-activeLatGrip * dt);

  // Subtle cornering scrub only at extreme slip so tight 360° circles hold exhilarating momentum
  if (absDrift > 0.26 && fwdVel > 12) {
    fwdVel *= Math.exp(-(absDrift - 0.26) * 0.42 * dt);
  }

  // Suspension pitch, roll, and terrain/curb heave micro-oscillation
  const targetPitch =
    (wantBoost ? 0.052 + boostSurge * 0.025 : throttleAmt > 0.1 ? 0.024 * throttleAmt : brakeAmt > 0.1 && fwdVel > 1 ? -0.052 * brakeAmt : 0) *
    (0.85 + stats.suspensionTravel * 0.2) +
    (surface === 'water' && fwdVel > 10 ? 0.032 : 0);

  const lateralG = (latVel * 0.015 + steerInputSmoothed * 0.064) * speedFactor * (0.86 + stats.suspensionTravel * 0.2);
  const targetRoll = Math.max(-0.095, Math.min(0.095, -lateralG));

  const targetHeave =
    speedMag > 4
      ? Math.sin(timeSec * (16 + speedMag * 0.45)) *
        surf.bumpAmplitude *
        Math.min(1, speedMag / 22) *
        stats.suspensionTravel
      : 0;

  return {
    fwdVel,
    latVel,
    yawDelta,
    targetPitch,
    targetRoll,
    targetHeave,
    weightTransfer,
    isBoosting: wantBoost,
    boostFuel,
    boostLocked,
    boostSurge,
    steerInputSmoothed,
    isHydroplaning,
  };
}

export interface SurfaceRelativePhysicsInput {
  speed: number;
  surfaceNormal: { x: number; y: number; z: number };
  isGap: boolean;
  boostPadActive: boolean;
  dt: number;
}

export interface SurfaceRelativePhysicsResult {
  staysGlued: boolean;
  normalAccel: number;
  gravityAlongUp: number;
  gripMult: number;
  tiltAngleDeg: number;
  effectiveMaxSpeedMult: number;
  detachedDueToLowSpeed: boolean;
}

/**
 * Computes surface-relative artificial downforce, steep-bank/inversion grip scaling,
 * and low-speed gravity detachment along the active track surface normal (-up).
 *
 * - On flat or gentle slopes (<= 45°), gravity naturally holds the car down.
 * - On banked walls (75°–110°), corkscrews, loops, and 180° twisted ribbons,
 *   speed-scaled artificial local downforce keeps the car glued when fast, while
 *   dropping below the minimum threshold lets gravity pull it off naturally.
 */
export function computeSurfaceRelativePhysics(
  input: SurfaceRelativePhysicsInput,
): SurfaceRelativePhysicsResult {
  const { gravity, downforceStartAngleDeg, minLoopStickSpeed, invertedStickSpeed, wallRideGripMult, maxArtificialDownforce, boostPadMaxSpeedMult } =
    TUNING.stunt;
  const nLen = Math.hypot(input.surfaceNormal.x, input.surfaceNormal.y, input.surfaceNormal.z) || 1;
  const ny = Math.max(-1, Math.min(1, input.surfaceNormal.y / nLen));
  const tiltAngleDeg = (Math.acos(ny) * 180) / Math.PI;

  // Component of world gravity (0, -g, 0) projected along surface normal (negative means pulling away)
  const gravityAlongUp = -gravity * ny;
  const speedAbs = Math.abs(input.speed);
  const effectiveMaxSpeedMult = input.boostPadActive ? boostPadMaxSpeedMult : 1.0;

  if (input.isGap) {
    return {
      staysGlued: false,
      normalAccel: -gravity,
      gravityAlongUp: -gravity,
      gripMult: 1.0,
      tiltAngleDeg,
      effectiveMaxSpeedMult,
      detachedDueToLowSpeed: false,
    };
  }

  if (tiltAngleDeg <= downforceStartAngleDeg) {
    return {
      staysGlued: true,
      normalAccel: Math.max(0, gravity * ny),
      gravityAlongUp,
      gripMult: 1.0,
      tiltAngleDeg,
      effectiveMaxSpeedMult,
      detachedDueToLowSpeed: false,
    };
  }

  const isInverted = tiltAngleDeg >= 115;
  const requiredSpeed = isInverted ? invertedStickSpeed : minLoopStickSpeed;
  const speedFactor = speedAbs / Math.max(1, requiredSpeed);
  const artificialDownforce = Math.min(
    maxArtificialDownforce,
    speedFactor * speedFactor * (isInverted ? gravity * 1.45 : gravity * 1.15),
  );
  const netClampAccel = artificialDownforce + gravity * ny;
  const staysGlued = speedAbs >= requiredSpeed * 0.96 || (input.boostPadActive && speedAbs >= requiredSpeed * 0.72);
  const gripMult = staysGlued ? wallRideGripMult : 0.78;

  return {
    staysGlued,
    normalAccel: staysGlued ? Math.max(0, netClampAccel) : -gravity,
    gravityAlongUp,
    gripMult,
    tiltAngleDeg,
    effectiveMaxSpeedMult,
    detachedDueToLowSpeed: !staysGlued,
  };
}

