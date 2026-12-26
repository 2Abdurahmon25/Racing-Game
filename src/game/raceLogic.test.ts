import test from 'node:test';
import assert from 'node:assert/strict';
import { getCarSpec } from './cars';
import { MAP_CATALOG } from './maps';
import {
  createInitialRaceState,
  getPlayerRacer,
  InputState,
  speedToMph,
  stepRace,
} from './raceLogic';
import { buildTrack, findNearestTrackPoint, sampleTrackAt, SHOULDER_HALF_WIDTH } from './track';

const NO_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  boost: false,
};

test('all 3 maps build continuous closed loops with passable rivers and distinct geometry', () => {
  const lengths: number[] = [];
  for (const mapCfg of MAP_CATALOG) {
    const track = buildTrack(mapCfg.id);
    assert.equal(track.mapId, mapCfg.id);
    assert.ok(track.totalLength > 700, `Map ${mapCfg.id} too short`);
    assert.ok(track.obstacles.length > 35, `Map ${mapCfg.id} needs rocks/cliffs`);
    assert.ok(track.props.length > 20, `Map ${mapCfg.id} needs foliage`);
    assert.equal(track.rivers.length, 3);

    for (const rv of track.rivers) {
      assert.ok(rv.gapHalfWidth >= 4.0, 'River blockade gap must fit larger real-scale cars cleanly');
      assert.ok(rv.blockades.length >= 1, 'Each river crossing needs at least one blockade');
    }

    const start = sampleTrackAt(track, 0);
    const endWrap = sampleTrackAt(track, track.totalLength);
    assert.ok(Math.hypot(start.x - endWrap.x, start.z - endWrap.z) < 0.1);
    lengths.push(track.totalLength);
  }

  assert.notEqual(Math.round(lengths[0]), Math.round(lengths[1]));
  assert.notEqual(Math.round(lengths[1]), Math.round(lengths[2]));
});

test('player starts in 6th place behind 5 AI opponents with chosen car spec', () => {
  const track = buildTrack('obsidian-coast');
  const state = createInitialRaceState(track, 'playing', 'strada', 0xe62238);
  assert.equal(state.racers.length, 6);

  const player = getPlayerRacer(state);
  assert.equal(player.position, 6);
  assert.equal(player.carId, 'strada');
  assert.equal(player.color, 0xe62238);

  const ai = state.racers.filter((r) => !r.isPlayer);
  assert.equal(ai.length, 5);
  for (const opp of ai) {
    assert.ok(opp.z < player.z, 'Every AI car should start ahead of player');
  }
});

test('progressive steering eliminates sudden A/D tap microbump and builds smooth slip-angle drift at high speed', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing', 'apex');
  const player = getPlayerRacer(state);

  // Accelerate onto straightaway speed (~34 u/s)
  for (let i = 0; i < 45; i++) {
    stepRace(state, track, { ...NO_INPUT, forward: true }, 0.04);
  }
  const yawBefore = player.yaw;

  // Single 16ms tap of D must ramp smoothly instead of jumping steerInput/yaw abruptly
  stepRace(state, track, { ...NO_INPUT, forward: true, right: true }, 0.016);
  const yawAfterTap = Math.abs(player.yaw - yawBefore);
  assert.ok(player.steerInputSmoothed > -0.25 && player.steerInputSmoothed < 0, 'Steering rack must ramp gently on initial tap');
  assert.ok(yawAfterTap < 0.012, `Yaw jumped too sharply on initial steer frame: ${yawAfterTap}`);

  // Holding turn at speed creates real slip-angle drift > 0.06 rad without snapping position
  let maxDrift = 0;
  for (let i = 0; i < 24; i++) {
    const ev = stepRace(state, track, { ...NO_INPUT, forward: true, right: true }, 0.03);
    maxDrift = Math.max(maxDrift, Math.abs(player.driftAngle), ev.driftIntensity);
  }
  assert.ok(maxDrift > 0.08, `Expected controllable slip-angle drift during high-speed cornering, got ${maxDrift}`);

  // Releasing A/D recovers slip angle smoothly back toward straight velocity
  for (let i = 0; i < 25; i++) {
    stepRace(state, track, { ...NO_INPUT, forward: true }, 0.03);
  }
  assert.ok(Math.abs(player.driftAngle) < 0.05, `Expected drift slip to settle smoothly on release, got ${player.driftAngle}`);
});

test('different cars apply distinct top speed and nitro boost characteristics', () => {
  const track = buildTrack('golden-dunes');
  const strada = createInitialRaceState(track, 'playing', 'strada');
  const valkyrie = createInitialRaceState(track, 'playing', 'valkyrie');

  for (let i = 0; i < 80; i++) {
    stepRace(strada, track, { ...NO_INPUT, forward: true }, 0.05);
    stepRace(valkyrie, track, { ...NO_INPUT, forward: true }, 0.05);
  }

  assert.ok(
    getPlayerRacer(strada).speed > getPlayerRacer(valkyrie).speed,
    'Solar Strada hypercar should outrun Dune Valkyrie on top speed',
  );
  assert.ok(speedToMph(getPlayerRacer(strada).speed) >= 85);

  const sSpec = getCarSpec('strada');
  const boostState = createInitialRaceState(track, 'playing', 'strada');
  for (let i = 0; i < 28; i++) {
    stepRace(boostState, track, { ...NO_INPUT, forward: true, boost: true }, 0.05);
  }
  assert.ok(getPlayerRacer(boostState).speed > sSpec.maxSpeed);
  assert.ok(getPlayerRacer(boostState).boostFuel < 100);
});

test('high-speed impact shatters a river blockade and leaves the lane clear', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing', 'apex');
  const player = getPlayerRacer(state);
  const rv = track.rivers[0];
  const blk = rv.blockades[0];

  player.x = blk.x + blk.tx * (blk.halfDepth + 0.9);
  player.z = blk.z + blk.tz * (blk.halfDepth + 0.9);
  player.speed = 32;

  const ev = stepRace(state, track, { ...NO_INPUT, forward: true }, 0.016);
  assert.ok(ev.blockadeHitIntensity > 0, 'Expected blockade hit event');
  assert.ok(player.speed < 20, `Expected slowdown after smashing blockade, got ${player.speed}`);
  assert.ok(ev.destroyedBlockades.includes(blk.id), 'Expected blockade to shatter at high speed');
  assert.ok(ev.destructionHits.some((h) => h.kind === 'blockade'));

  player.x = blk.x;
  player.z = blk.z;
  player.speed = 25;
  const ev2 = stepRace(state, track, { ...NO_INPUT, forward: true }, 0.016);
  assert.equal(ev2.blockadeHitIntensity, 0);
});

test('low-speed contact bounces off an intact river blockade without destroying it', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing', 'apex');
  const player = getPlayerRacer(state);
  const rv = track.rivers[0];
  const blk = rv.blockades[0];

  player.x = blk.x + blk.tx * (blk.halfDepth + 0.9);
  player.z = blk.z + blk.tz * (blk.halfDepth + 0.9);
  player.speed = 8;

  const ev = stepRace(state, track, { ...NO_INPUT, forward: true }, 0.016);
  assert.ok(ev.blockadeHitIntensity > 0);
  assert.equal(ev.destroyedBlockades.length, 0);
});

test('high-speed boost impact shatters roadside rock boulders into debris', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing', 'strada');
  const player = getPlayerRacer(state);
  const boulder = track.obstacles.find(
    (o) =>
      o.onEdge &&
      o.kind !== 'cliff' &&
      Math.abs(findNearestTrackPoint(track, o.x, o.z).lateral) < SHOULDER_HALF_WIDTH - 2,
  );
  assert.ok(boulder, 'Expected at least one destructible in-corridor boulder');

  player.x = boulder.x;
  player.z = boulder.z;
  player.speed = 28;

  const ev = stepRace(state, track, { ...NO_INPUT, forward: true, boost: true }, 0.016);
  assert.ok(ev.destroyedObstacles.includes(boulder.id));
  assert.ok(ev.rockHitIntensity > 0);
  assert.ok(player.hitFlash > 0.5);
});

test('driving through the open river ford gap triggers water splash without hitting blockade', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing', 'apex');
  const player = getPlayerRacer(state);
  const rv = track.rivers[0];

  player.x = rv.x + rv.nx * rv.gapCenterLat;
  player.z = rv.z + rv.nz * rv.gapCenterLat;
  player.speed = 28;

  const ev = stepRace(state, track, { ...NO_INPUT, forward: true }, 0.016);
  assert.equal(ev.inWater, true);
  assert.equal(ev.enteredWater, true);
  assert.ok(ev.waterSpeedNorm > 0.4);
  assert.equal(ev.blockadeHitIntensity, 0);
  assert.ok(player.speed > 24);
});

test('smart AI steers around slower cars directly ahead in its lane', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing', 'apex');
  const leadAi = state.racers[0];
  const trailingAi = state.racers[1];

  const smFront = sampleTrackAt(track, 65);
  const smBack = sampleTrackAt(track, 53);
  leadAi.x = smFront.x + smFront.nx * 0.4;
  leadAi.z = smFront.z + smFront.nz * 0.4;
  leadAi.speed = 12;

  trailingAi.x = smBack.x + smBack.nx * 0.4;
  trailingAi.z = smBack.z + smBack.nz * 0.4;
  trailingAi.aiTargetLane = 0.4;
  trailingAi.speed = 30;

  for (let i = 0; i < 12; i++) {
    stepRace(state, track, NO_INPUT, 0.03);
  }
  assert.ok(
    Math.abs(trailingAi.aiTargetLane - 0.4) > 0.8,
    `Expected smart AI to shift lane for overtaking, got aiTargetLane=${trailingAi.aiTargetLane}`,
  );
});

test('steering left turns toward -X and right toward +X', () => {
  const track = buildTrack('red-canyon');
  const leftState = createInitialRaceState(track, 'playing');
  const rightState = createInitialRaceState(track, 'playing');

  for (let i = 0; i < 30; i++) {
    stepRace(leftState, track, { ...NO_INPUT, forward: true, left: true }, 0.04);
    stepRace(rightState, track, { ...NO_INPUT, forward: true, right: true }, 0.04);
  }
  assert.ok(getPlayerRacer(leftState).x < getPlayerRacer(rightState).x - 3);
});

test('driving through checkpoints across finish line ends the race', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing');
  const player = getPlayerRacer(state);

  const stops = [0.22, 0.5, 0.78, 0.99, 0.02];
  let finished = false;
  for (const rel of stops) {
    const sm = sampleTrackAt(track, 32 + rel * track.totalLength);
    player.x = sm.x;
    player.z = sm.z;
    player.speed = 15;
    const ev = stepRace(state, track, NO_INPUT, 0.016);
    if (ev.finishedRace) finished = true;
  }
  assert.equal(finished, true);
  assert.equal(state.phase, 'gameover');
});
