import { CarSpec, EffectiveCarStats } from '../cars';
import { DrivingAssists, SurfaceType } from '../types';

/** Fuel floor at or below which boost cuts off and locks out. */
export const BOOST_CUTOFF_THRESHOLD = 3;
/** Minimum charge required before a locked-out tank can boost again. */
export const BOOST_REARM_THRESHOLD = 30;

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
      boostSurge = Math.min(1, 0.72 + Math.min(0.28, boostFuel / 160));
    } else {
      boostSurge = Math.max(0, boostSurge - dt * 2.1);
    }
    boostFuel = Math.max(0, boostFuel - stats.boostDrain * dt);
    if (boostFuel <= BOOST_CUTOFF_THRESHOLD) boostLocked = true;
  } else {
    boostSurge = Math.max(0, boostSurge - dt * 5.0);
    boostFuel = Math.min(100, boostFuel + 16.5 * dt);
    if (boostLocked && boostFuel >= BOOST_REARM_THRESHOLD) boostLocked = false;
  }

  // Progressive steering rack (with optional analog axis)
  const rawSteer = input.analogSteer !== undefined && Math.abs(input.analogSteer) > 0.05
    ? Math.max(-1, Math.min(1, -input.analogSteer)) // note +1 is left in engine coords
    : (input.left ? 1 : 0) - (input.right ? 1 : 0);

  // High-speed steering sensitivity taper prevents twitchy oscillations at 150+ mph
  const highSpeedSteerDamp = 1 - Math.min(0.24, Math.max(0, (speedMag - 24) / 60));
  const rackRate = rawSteer === 0 ? 11.8 : 8.4;
  const targetRack = rawSteer * highSpeedSteerDamp;
  const steerInputSmoothed =
    params.steerInputSmoothed +
    (targetRack - params.steerInputSmoothed) * (1 - Math.exp(-rackRate * dt));

  // Steering assist gently helps stabilize excessive oversteer and aligns slightly with road direction
  let assistYawCorrection = 0;
  if (assists.steeringAssist && speedMag > 10) {
    if (Math.abs(driftAngle) > 0.22 && Math.abs(rawSteer) < 0.2) {
      assistYawCorrection = -driftAngle * 1.4 * dt;
    } else if (Math.abs(rawSteer) < 0.1 && Math.abs(trackYawOffset) < 0.45) {
      assistYawCorrection = trackYawOffset * 0.45 * dt;
    }
  }

  // Weight transfer estimation: braking shifts load forward (+turn-in bite), throttle shifts rear (+traction)
  let weightTransfer = 0;
  if (wantBoost) weightTransfer = 0.95;
  else if (throttleAmt > 0.1) weightTransfer = 0.55 * throttleAmt;
  else if (brakeAmt > 0.1 && prevFwdVel > 1) weightTransfer = -0.85 * brakeAmt;

  // Aero downforce builds quadratically with speed, adding lateral grip & high-speed stability
  const speedNorm = Math.min(1.5, speedMag / 37);
  const aeroDownforceGrip = 1 + speedNorm * speedNorm * stats.downforceCoef * 0.34;

  // Front axle turn-in bite benefits slightly from braking nose-load (trail braking!)
  const trailBrakeBite = weightTransfer < -0.1 ? 1 + Math.min(0.18, -weightTransfer * 0.18) : 1;
  const speedFactor = Math.min(1, Math.max(speedMag, Math.abs(fallbackSpeed)) / 10);
  const turnDir = prevFwdVel >= -0.25 ? 1 : -1;
  const surfTurnMult = surface === 'water' ? 0.84 : surface === 'alpine-ice' ? 0.78 : surface === 'sand' ? 0.9 : 1.0;

  const highSpeedDriftBonus =
    speedMag > 16 ? 1 + Math.min(0.26, (speedMag - 16) * 0.014) : 1;
  const turnRate =
    stats.turnRate *
    speedFactor *
    turnDir *
    surfTurnMult *
    trailBrakeBite *
    highSpeedDriftBonus;

  const yawDelta = steerInputSmoothed * turnRate * dt + assistYawCorrection;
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
      : Math.max(0.76, 1 - Math.max(0, Math.abs(driftAngle) - 0.18) * 0.55);

  const surgeKick = wantBoost ? 1 + boostSurge * 0.24 : 1;
  const accelRate =
    (wantBoost ? stats.boostAccel * surgeKick : stats.accel * throttleAmt) *
    offroadRetention *
    awdTractionBonus *
    effectiveWeatherGrip *
    slipPenalty;

  if (throttleAmt > 0.05 || wantBoost) {
    const headRoom = Math.max(0.18, 1 - Math.pow(Math.max(0, fwdVel) / Math.max(1, effectiveMaxSpd), 2.4));
    fwdVel = Math.min(effectiveMaxSpd, fwdVel + accelRate * (wantBoost ? 1.0 : 0.45 + 0.55 * headRoom) * dt);
  } else if (brakeAmt > 0.05) {
    const absBonus = assists.brakingAssist ? 1.12 : 1.0;
    const brakeRate =
      fwdVel > 0
        ? stats.brakingPower * surf.brakeMult * effectiveWeatherGrip * absBonus * brakeAmt
        : 19 * brakeAmt;
    fwdVel = Math.max(-12, fwdVel - brakeRate * dt);
  } else {
    const drag = surf.rollingDrag + speedNorm * 0.35;
    fwdVel *= Math.exp(-drag * dt);
    if (Math.abs(fwdVel) < 0.15) fwdVel = 0;
  }

  // Additional off-road drag when not using rally vehicle / boost
  if (isOffroad && !wantBoost) {
    const resistDrag = 1.05 * (1 - stats.offroadPenaltyResist * 0.65);
    fwdVel *= Math.exp(-resistDrag * dt);
  }

  // Lateral tire friction with smooth Pacejka-inspired slip peak & progressive breakaway
  const steeringEffort = Math.abs(steerInputSmoothed);
  const absDrift = Math.abs(driftAngle);
  const brakingSlide = assists.brakingAssist ? 0.52 : 0.85;
  const driftTrigger =
    speedMag > 14 && (steeringEffort > 0.3 || brakeAmt > 0.2)
      ? Math.min(1, (speedMag - 14) / 22) * Math.max(steeringEffort, brakeAmt * brakingSlide)
      : 0;

  // Tires peak around ~0.16 rad slip then gracefully fall off so slides feel controllable
  const slipNorm = Math.min(1.6, absDrift / 0.16);
  const pacejkaFactor = slipNorm <= 1.0 ? 0.94 + slipNorm * 0.12 : Math.max(0.66, 1.06 - (slipNorm - 1.0) * 0.58);

  const tcsGripBoost = assists.tractionControl ? 1.12 : 1.0;
  const baseLatGrip =
    stats.driftGrip * 2.38 * surf.latGripMult * effectiveWeatherGrip * aeroDownforceGrip * tcsGripBoost * pacejkaFactor;
  const slipLatGrip =
    stats.driftGrip * 0.7 * surf.latGripMult * effectiveWeatherGrip * (assists.tractionControl ? 1.12 : 0.94);
  const activeLatGrip = baseLatGrip + (slipLatGrip - baseLatGrip) * driftTrigger;

  latVel *= Math.exp(-activeLatGrip * dt);

  // Suspension pitch, roll, and terrain/curb heave micro-oscillation
  const targetPitch =
    (wantBoost ? 0.048 + boostSurge * 0.024 : throttleAmt > 0.1 ? 0.022 * throttleAmt : brakeAmt > 0.1 && fwdVel > 1 ? -0.045 * brakeAmt : 0) *
    (0.85 + stats.suspensionTravel * 0.2) +
    (surface === 'water' && fwdVel > 10 ? 0.032 : 0);

  const lateralG = (latVel * 0.013 + steerInputSmoothed * 0.058) * speedFactor * (0.88 + stats.suspensionTravel * 0.18);
  const targetRoll = Math.max(-0.088, Math.min(0.088, -lateralG));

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
  };
}
