/**
 * Centralized, named tuning table for vehicle physics, surfaces, weather,
 * collisions, AI, and camera parameters (P3-T1).
 */
export const TUNING = Object.freeze({
  steering: {
    highSpeedDampMax: 0.24,       // max fraction of steer damped at high speed
    highSpeedDampStart: 24,       // units/s where high-speed damping begins
    highSpeedDampSpan: 60,        // units/s span to full damping
    rackReturnRate: 11.8,         // 1/s steering centering speed
    rackTurnRate: 8.4,            // 1/s steering turn-in speed
    speedFactorRef: 9.2,          // units/s for full low-speed steering authority
    handbrakeYawImpulse: 0.72,    // rad/s extra turn-in yaw impulse under handbrake
    handbrakeGripMult: 0.35,      // rear lateral grip multiplier while handbrake held
  },
  longitudinal: {
    reverseMaxSpeed: -13,         // units/s max reverse speed
    boostIgnitionBase: 0.72,      // 0..1 initial nitro surge pulse
    boostSurgeDecay: 2.1,         // 1/s surge decay while boosting
    boostSurgeOffDecay: 5.0,      // 1/s surge decay after release
    aeroDragCoef: 0.28,           // quadratic speed aero drag
    stopDeadband: 0.15,           // units/s snap-to-zero threshold
  },
  grip: {
    baseLatGripMult: 2.52,        // gripping lateral damping multiplier
    slipLatGripMult: 0.76,        // drifting lateral damping multiplier
    tcsGripBoost: 1.14,           // traction control grip bonus
    counterSteerRecover: 1.24,    // counter-steer rear stability recovery
    hydroplaneSpeedThreshold: 30, // units/s above which water hydroplaning triggers
    hydroplaneGripMult: 0.42,     // lateral grip factor while hydroplaning
    hydroplaneSteerMult: 0.52,    // steering authority factor while hydroplaning
  },
  nitro: {
    cutoffThreshold: 3,           // % fuel lock-out cutoff (invariant)
    rearmThreshold: 30,           // % fuel lock-out rearm (invariant)
    passiveRechargePerSec: 12.0,  // %/s passive recharge while not boosting
    driftEarnPerSecBase: 5.0,     // %/s extra charge earned per multiplier while drifting
    slipstreamBonusPerSec: 2.0,   // %/s earned while drafting
  },
  collision: {
    buggyRadius: 1.98,            // collision circle radius (units)
    carRestitution: 0.55,         // car-to-car bounce coefficient (<= 1.0)
    wallBounceFactor: 1.08,       // glancing corridor wall bounce (energy-safe)
    wallSpeedRetain: 0.88,        // speed retained on wall scrape
    islandRestitution: 1.0,       // roundabout central island restitution (<= 1.0)
    solidRestitution: 1.0,        // solid scenery restitution (<= 1.0)
    cooldownSec: 0.28,            // minimum seconds between impact effects
  },
  camera: {
    fovMin: 56,
    fovMax: 86,
    shakeMin: 0,
    shakeMax: 1.5,
    smoothMin: 0.5,
    smoothMax: 1.6,
  },
  ai: {
    mistakeRateByDifficulty: {
      rookie: 0.06,
      pro: 0.035,
      ace: 0.02,
      legend: 0.012,
    },
    catchupMaxBoost: 0.06,        // bounded ±6% catch-up multiplier
    catchupGapThresholdSec: 4.0,  // seconds gap before full catch-up
  },
  stunt: {
    gravity: 28.0,                // downward acceleration in world units/s^2
    downforceStartAngleDeg: 45,   // bank/inversion angle where artificial local downforce engages
    minLoopStickSpeed: 21.0,      // minimum speed to stay glued through loops & corkscrews
    invertedStickSpeed: 24.0,     // minimum speed to stay glued when upside-down (>115°)
    wallRideGripMult: 1.42,       // extra lateral bite on steep banked walls & half-pipes
    maxArtificialDownforce: 58.0, // max surface-normal clamping acceleration
    surfaceAlignRate: 11.5,       // 1/s orientation alignment toward track normal when grounded
    airborneAlignRate: 2.8,       // 1/s gentle leveling when airborne
    guardrailRestitution: 0.72,   // raised guardrail bounce factor
    boostPadImpulse: 18.5,        // forward speed kick when hitting a boost pad
    boostPadMaxSpeedMult: 1.28,   // temporary speed cap multiplier during boost pad surge
    boostPadDurationSec: 1.35,    // active pad surge duration
    boostPadCooldownSec: 0.85,    // per-racer re-trigger cooldown
    boostPadFuelBonus: 16,        // nitro charge bonus (respects 3%/30% lockout hysteresis)
    defaultLoopOffset: 16.5,      // lateral entry/exit offset so loop-de-loop never self-intersects
  },
});

export type TuningTable = typeof TUNING;
