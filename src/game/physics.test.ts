import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEffectiveCarStats, DEFAULT_UPGRADES, getCarSpec } from './cars';
import {
  BOOST_CUTOFF_THRESHOLD,
  BOOST_REARM_THRESHOLD,
  computeVehicleDynamicsStep,
} from './physics/vehiclePhysics';
import { createInitialRaceState, getPlayerRacer, InputState, stepRace } from './raceLogic';
import { buildTrack } from './track';

const NO_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  boost: false,
};

test('Dune Valkyrie retains far higher speed on off-road sand than Solar Strada', () => {
  const track = buildTrack('red-canyon');
  const valk = createInitialRaceState(track, 'playing', 'valkyrie');
  const strada = createInitialRaceState(track, 'playing', 'strada');
  const pv = getPlayerRacer(valk);
  const ps = getPlayerRacer(strada);

  // Place both on sand shoulder just outside roadHalfWidth
  pv.x = track.roadHalfWidth + 3.5;
  ps.x = track.roadHalfWidth + 3.5;

  for (let i = 0; i < 65; i++) {
    stepRace(valk, track, { ...NO_INPUT, forward: true }, 0.04);
    stepRace(strada, track, { ...NO_INPUT, forward: true }, 0.04);
  }

  assert.equal(pv.surface, 'sand');
  assert.equal(ps.surface, 'sand');
  assert.ok(
    pv.speed > ps.speed,
    `Expected AWD Dune Valkyrie (${pv.speed.toFixed(2)}) to beat RWD Solar Strada (${ps.speed.toFixed(2)}) off-road`,
  );
});

test('surface grip affects braking and lateral slip (alpine-ice vs tarmac)', () => {
  const spec = getCarSpec('apex');
  const stats = computeEffectiveCarStats(spec, DEFAULT_UPGRADES);

  const tarmacRes = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'tarmac',
    assists: { tractionControl: false, steeringAssist: false, brakingAssist: false },
    weatherGripMult: 1,
    vx: 5,
    vz: -30,
    yaw: 0,
    fallbackSpeed: 30,
    steerInputSmoothed: 0.4,
    boostFuel: 100,
    driftAngle: 0.15,
    trackYawOffset: 0,
    timeSec: 1,
    input: { forward: false, backward: true, left: false, right: false, boost: false },
    dt: 0.03,
  });

  const iceRes = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'alpine-ice',
    assists: { tractionControl: false, steeringAssist: false, brakingAssist: false },
    weatherGripMult: 1,
    vx: 5,
    vz: -30,
    yaw: 0,
    fallbackSpeed: 30,
    steerInputSmoothed: 0.4,
    boostFuel: 100,
    driftAngle: 0.15,
    trackYawOffset: 0,
    timeSec: 1,
    input: { forward: false, backward: true, left: false, right: false, boost: false },
    dt: 0.03,
  });

  assert.ok(tarmacRes.fwdVel < iceRes.fwdVel, 'Braking on tarmac should scrub speed faster than on alpine-ice');
  assert.ok(Math.abs(tarmacRes.latVel) < Math.abs(iceRes.latVel), 'Tarmac should damp lateral slide faster than ice');
  assert.ok(tarmacRes.weightTransfer < -0.5, 'Hard braking should shift weight transfer forward');
});

test('performance upgrades increase top speed, acceleration, and nitro efficiency', () => {
  const track = buildTrack('red-canyon');
  const stock = createInitialRaceState(track, 'playing', 'apex');
  const tuned = createInitialRaceState(track, 'playing', 'apex', undefined, {
    playerUpgrades: { engine: 3, nitro: 3, tires: 2, suspension: 2, aero: 2 },
  });

  for (let i = 0; i < 60; i++) {
    stepRace(stock, track, { ...NO_INPUT, forward: true, boost: true }, 0.04);
    stepRace(tuned, track, { ...NO_INPUT, forward: true, boost: true }, 0.04);
  }

  const ps = getPlayerRacer(stock);
  const pt = getPlayerRacer(tuned);
  assert.ok(pt.speed > ps.speed + 2, `Upgraded car (${pt.speed}) should be notably faster than stock (${ps.speed})`);
  assert.ok(pt.boostFuel >= ps.boostFuel, 'Nitro upgrade should conserve more fuel');
});

test('driving assists stabilize slip and aid braking', () => {
  const spec = getCarSpec('strada');
  const stats = computeEffectiveCarStats(spec, DEFAULT_UPGRADES);

  const raw = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'neon-wet',
    assists: { tractionControl: false, steeringAssist: false, brakingAssist: false },
    weatherGripMult: 0.9,
    vx: 8,
    vz: -32,
    yaw: 0,
    fallbackSpeed: 32,
    steerInputSmoothed: 0,
    boostFuel: 100,
    driftAngle: 0.35,
    trackYawOffset: 0.1,
    timeSec: 1,
    input: { forward: true, backward: false, left: false, right: false, boost: false },
    dt: 0.03,
  });

  const assisted = computeVehicleDynamicsStep({
    spec,
    stats,
    surface: 'neon-wet',
    assists: { tractionControl: true, steeringAssist: true, brakingAssist: true },
    weatherGripMult: 0.9,
    vx: 8,
    vz: -32,
    yaw: 0,
    fallbackSpeed: 32,
    steerInputSmoothed: 0,
    boostFuel: 100,
    driftAngle: 0.35,
    trackYawOffset: 0.1,
    timeSec: 1,
    input: { forward: true, backward: false, left: false, right: false, boost: false },
    dt: 0.03,
  });

  assert.ok(Math.abs(assisted.latVel) < Math.abs(raw.latVel), 'Traction control should tighten lateral grip');
  assert.ok(assisted.yawDelta < raw.yawDelta, 'Steering assist should apply counter-steer recovery when drifting');
});

test('depleted boost locks out cleanly without oscillating until recharged', () => {
  const spec = getCarSpec('apex');
  const stats = computeEffectiveCarStats(spec, DEFAULT_UPGRADES);

  let boostFuel = 8;
  let boostLocked = false;
  let wasBoosting = false;
  let sawLockout = false;
  const reengageLevels: number[] = [];

  for (let i = 0; i < 160; i++) {
    const res = computeVehicleDynamicsStep({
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
      boostFuel,
      boostLocked,
      driftAngle: 0,
      trackYawOffset: 0,
      timeSec: i * 0.02,
      input: { forward: true, backward: false, left: false, right: false, boost: true },
      dt: 0.02,
    });

    if (res.isBoosting && !wasBoosting) {
      if (sawLockout) reengageLevels.push(boostFuel);
    }
    wasBoosting = res.isBoosting;

    if (res.boostLocked && !sawLockout) {
      sawLockout = true;
      assert.ok(res.boostFuel <= BOOST_CUTOFF_THRESHOLD, 'Lockout should trigger at or below cutoff threshold');
    }

    // Releasing Space while still below rearm threshold must NOT unlock boost
    if (res.boostLocked && res.boostFuel < BOOST_REARM_THRESHOLD - 1) {
      const released = computeVehicleDynamicsStep({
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
        boostFuel: res.boostFuel,
        boostLocked: res.boostLocked,
        driftAngle: 0,
        trackYawOffset: 0,
        timeSec: i * 0.02,
        input: { forward: true, backward: false, left: false, right: false, boost: false },
        dt: 0.02,
      });
      assert.equal(released.boostLocked, true, 'Releasing Space below rearm threshold must keep boost locked');
    }

    boostFuel = res.boostFuel;
    boostLocked = res.boostLocked;
  }

  assert.equal(sawLockout, true, 'Expected boost to lock out once fuel dropped low');
  assert.ok(reengageLevels.length >= 1, 'Expected boost to re-engage once recharged');
  for (const level of reengageLevels) {
    assert.ok(
      level >= BOOST_REARM_THRESHOLD,
      `Expected boost to stay off until ${BOOST_REARM_THRESHOLD}%, got ${level}`,
    );
  }
});
