import assert from 'node:assert/strict';
import test from 'node:test';
import { getCarSpec, DEFAULT_UPGRADES, computeEffectiveCarStats } from './cars';
import {
  advanceFrameLoop,
  createFrameLoopState,
  FIXED_DT,
  triggerHitstop,
} from './engine/frameLoop';
import { AutoQualityController } from './engine/postProcessing';
import { ReplayRecorder } from './engine/replaySystem';
import { applyStickDeadzoneAndCurve } from './input/gamepadAndTouch';
import { MAP_CATALOG } from './maps';
import { createInitialModeState, stepModeRules } from './modes/modeManager';
import { TUNING } from './physics/tuning';
import {
  BOOST_CUTOFF_THRESHOLD,
  BOOST_REARM_THRESHOLD,
  computeVehicleDynamicsStep,
} from './physics/vehiclePhysics';
import { computeEnginePitchFromRpm } from './sound';
import { pickNewerSaveRaw } from './storage/indexedDb';
import { createDefaultSaveData, VALID_MAP_IDS } from './storage/saveSchema';
import { buildTrack } from './track';
import { createInitialRaceState, getPlayerRacer, stepRace } from './raceLogic';

test('frameLoop keeps stable simulation rate across 30/60/75/120/144/240 Hz and supports hit-stop ease-out', () => {
  for (const hz of [30, 60, 75, 120, 144, 240]) {
    const state = createFrameLoopState();
    const dt = 1 / hz;
    let totalSteps = 0;
    for (let i = 0; i < hz * 2; i++) {
      const res = advanceFrameLoop(state, dt);
      totalSteps += res.steps;
      assert.ok(res.alpha >= 0 && res.alpha < 1, `alpha out of bounds at ${hz}Hz: ${res.alpha}`);
    }
    assert.ok(
      totalSteps >= 117 && totalSteps <= 123,
      `Expected ~120 fixed steps in 2s at ${hz}Hz, got ${totalSteps}`,
    );
  }

  const hs = createFrameLoopState();
  triggerHitstop(hs, 0.12, false);
  const resDuring = advanceFrameLoop(hs, FIXED_DT);
  assert.ok(resDuring.simScale < 1.0, 'hit-stop must slow simScale');
  assert.equal(resDuring.steps, 0, 'hit-stop must pause fixed step advancement');

  const hsReduced = createFrameLoopState();
  triggerHitstop(hsReduced, 0.12, true);
  assert.equal(hsReduced.hitstopTimer, 0, 'reduced motion disables hit-stop');
});

test('all 24 maps are registered in VALID_MAP_IDS', () => {
  assert.equal(MAP_CATALOG.length, 24);
  for (const m of MAP_CATALOG) {
    assert.ok(
      VALID_MAP_IDS.includes(m.id),
      `Missing map ID ${m.id} in VALID_MAP_IDS`,
    );
  }
});

test('driving backwards across the start/finish line never increments lap count', () => {
  const track = buildTrack('kalahari-desert', 380, 0);
  const state = createInitialRaceState(track, 'playing', 'apex', 0xff5a1f);
  const p = getPlayerRacer(state);
  p.lapsCompleted = 0;
  p.checkpoint = 1;
  p.prevLapProgress = 0.04;
  p.trackS = track.totalLength - 8;
  p.x = track.samples[track.samples.length - 2].x;
  p.z = track.samples[track.samples.length - 2].z;
  p.vx = -track.samples[0].tx * 15;
  p.vz = -track.samples[0].tz * 15;
  p.speed = -15;
  stepRace(state, track, { forward: false, backward: true, left: false, right: false, boost: false }, FIXED_DT);
  assert.equal(p.lapsCompleted, 0, 'wrong-way crossing must not count a lap');
});

test('Sprint Race awards gold, silver, bronze medals and fails outside PAR window', () => {
  const runCase = (elapsed: number) => {
    const modeState = createInitialModeState('sprint-race', 1, 'pro');
    const par = modeState.sprintTargetSeconds;
    const t = par * elapsed;
    stepModeRules({
      modeState,
      elapsed: t,
      dt: FIXED_DT,
      playerX: 0,
      playerZ: 0,
      playerYaw: 0,
      playerSteerAngle: 0,
      playerSpeedMph: 90,
      playerDriftRad: 0,
      playerInWater: false,
      playerLapProgress: 1,
      playerLapCompleted: true,
      hardCrash: false,
      activeRacerRanking: [{ id: 'p', name: 'You', isPlayer: true, eliminated: false }],
    });
    return modeState;
  };

  const gold = runCase(0.88);
  assert.equal(gold.sprintMedal, 'gold');
  assert.equal(gold.failedReason, null);

  const silver = runCase(0.98);
  assert.equal(silver.sprintMedal, 'silver');
  assert.equal(silver.failedReason, null);

  const bronze = runCase(1.05);
  assert.equal(bronze.sprintMedal, 'bronze');

  const missed = runCase(1.2);
  assert.equal(missed.sprintMedal, null);
  assert.ok(missed.failedReason?.startsWith('Missed PAR'));
});

test('handbrake increases drift slip, water triggers hydroplaning, and drift earns nitro', () => {
  const spec = getCarSpec('strada');
  const stats = computeEffectiveCarStats(spec, DEFAULT_UPGRADES);

  const base = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'tarmac',
    assists: { tractionControl: false, steeringAssist: false, brakingAssist: false },
    weatherGripMult: 1,
    vx: 14,
    vz: -30,
    yaw: 0,
    fallbackSpeed: 33,
    steerInputSmoothed: 0.7,
    boostFuel: 40,
    driftAngle: 0.32,
    trackYawOffset: 0,
    timeSec: 1,
    input: { forward: true, backward: false, left: true, right: false, boost: false, handbrake: false },
    dt: FIXED_DT,
  });

  const withHandbrake = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'tarmac',
    assists: { tractionControl: false, steeringAssist: false, brakingAssist: false },
    weatherGripMult: 1,
    vx: 14,
    vz: -30,
    yaw: 0,
    fallbackSpeed: 33,
    steerInputSmoothed: 0.7,
    boostFuel: 40,
    driftAngle: 0.32,
    trackYawOffset: 0,
    timeSec: 1,
    input: { forward: true, backward: false, left: true, right: false, boost: false, handbrake: true },
    dt: FIXED_DT,
  });

  assert.ok(
    Math.abs(withHandbrake.latVel) > Math.abs(base.latVel),
    'handbrake must preserve more lateral slip velocity',
  );
  assert.ok(
    Math.abs(withHandbrake.yawDelta) > Math.abs(base.yawDelta),
    'handbrake must add turn-in yaw impulse',
  );

  const straight = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'tarmac',
    assists: { tractionControl: false, steeringAssist: false, brakingAssist: false },
    weatherGripMult: 1,
    vx: 0,
    vz: -30,
    yaw: 0,
    fallbackSpeed: 30,
    steerInputSmoothed: 0,
    boostFuel: 40,
    driftAngle: 0,
    trackYawOffset: 0,
    timeSec: 1,
    input: { forward: true, backward: false, left: false, right: false, boost: false },
    dt: 0.1,
  });
  const drifting = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'tarmac',
    assists: { tractionControl: false, steeringAssist: false, brakingAssist: false },
    weatherGripMult: 1,
    vx: 12,
    vz: -28,
    yaw: 0,
    fallbackSpeed: 30,
    steerInputSmoothed: 0.5,
    boostFuel: 40,
    driftAngle: 0.35,
    trackYawOffset: 0,
    timeSec: 1,
    input: { forward: true, backward: false, left: true, right: false, boost: false },
    dt: 0.1,
  });
  assert.ok(drifting.boostFuel > straight.boostFuel, 'drifting must recharge nitro faster');
  assert.equal(BOOST_CUTOFF_THRESHOLD, 3);
  assert.equal(BOOST_REARM_THRESHOLD, 30);

  const hydro = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'water',
    assists: { tractionControl: false, steeringAssist: false, brakingAssist: false },
    weatherGripMult: 1,
    vx: 0,
    vz: -(TUNING.grip.hydroplaneSpeedThreshold + 6),
    yaw: 0,
    fallbackSpeed: TUNING.grip.hydroplaneSpeedThreshold + 6,
    steerInputSmoothed: 0.5,
    boostFuel: 50,
    driftAngle: 0.1,
    trackYawOffset: 0,
    timeSec: 1,
    input: { forward: true, backward: false, left: true, right: false, boost: false },
    dt: FIXED_DT,
  });
  assert.equal(hydro.isHydroplaning, true);
});

test('applyStickDeadzoneAndCurve zeroes noise inside deadzone and preserves sign/monotonicity', () => {
  const gp = { deadzone: 0.14, sensitivity: 1.0, curve: 'exponential' as const };
  assert.equal(applyStickDeadzoneAndCurve(0.08, gp), 0);
  const lo = applyStickDeadzoneAndCurve(0.4, gp);
  const hi = applyStickDeadzoneAndCurve(0.9, gp);
  assert.ok(lo > 0 && hi > lo && hi <= 1);
  assert.ok(applyStickDeadzoneAndCurve(-0.9, gp) < 0);
});

test('pickNewerSaveRaw selects whichever save copy has the newer updatedAt', () => {
  const older = { ...createDefaultSaveData(), updatedAt: '2026-01-01T00:00:00.000Z', xp: 100 };
  const newer = { ...createDefaultSaveData(), updatedAt: '2026-06-01T00:00:00.000Z', xp: 900 };
  assert.equal(pickNewerSaveRaw(older, newer), newer);
  assert.equal(pickNewerSaveRaw(newer, older), newer);
});

test('ReplayRecorder packed buffer holds 3 minutes at 30 Hz and interpolates poses', () => {
  const rec = new ReplayRecorder(18000, 30);
  const racer = {
    id: 'p',
    x: 0,
    z: 0,
    yaw: 0,
    steerAngle: 0,
    wheelSpin: 0,
    bodyRoll: 0,
    bodyPitch: 0,
    isBoosting: false,
    inWater: false,
    speed: 25,
  };
  for (let i = 0; i < 5400; i++) {
    const t = i / 30;
    racer.x = t * 20;
    rec.record(t, [racer]);
  }
  assert.equal(rec.getFrameCount(), 5400);
  const mid = rec.sampleAtTime(90.0);
  assert.ok(mid !== null && mid.racers.length === 1);
  assert.ok(Math.abs(mid.racers[0].x - 1800) < 5);
});

test('computeEnginePitchFromRpm drops sharply on gear upshift', () => {
  const preShiftHz = computeEnginePitchFromRpm('v8', 0.96, false);
  const postShiftHz = computeEnginePitchFromRpm('v8', 0.56, false);
  assert.ok(postShiftHz < preShiftHz, 'engine pitch must drop across gear upshift');
});

test('AutoQualityController recovers quality on steady 60 Hz frame times', () => {
  const ctrl = new AutoQualityController(false, 'auto');
  let next = null;
  for (let i = 0; i < 10; i++) {
    next = ctrl.update(0.3, 34, 'auto', false, 16.67) ?? next;
  }
  assert.equal(next, 'medium');

  let recovered = null;
  for (let i = 0; i < 20; i++) {
    recovered = ctrl.update(0.35, 16.5, 'auto', false, 16.67) ?? recovered;
  }
  assert.equal(recovered, 'high');
});
