import test from 'node:test';
import assert from 'node:assert/strict';
import { getPersonalityProfile } from './ai/aiController';
import { createInitialRaceState, InputState, stepRace } from './raceLogic';
import { buildTrack, findNearestTrackPoint } from './track';

const idleInput: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  boost: false,
};

test('AI difficulties scale pace fairly without cheat rubber-banding', () => {
  const track = buildTrack('red-canyon');
  const rookieState = createInitialRaceState(track, 'playing', 'apex', undefined, {
    difficulty: 'rookie',
  });
  const legendState = createInitialRaceState(track, 'playing', 'apex', undefined, {
    difficulty: 'legend',
  });

  for (let i = 0; i < 240; i++) {
    stepRace(rookieState, track, idleInput, 1 / 60);
    stepRace(legendState, track, idleInput, 1 / 60);
  }

  const rookieLead = rookieState.racers.find((r) => r.id === 'ai-1')!;
  const legendLead = legendState.racers.find((r) => r.id === 'ai-1')!;
  assert.ok(
    legendLead.progress > rookieLead.progress,
    `Expected Legend AI (${legendLead.progress.toFixed(3)}) to outpace Rookie AI (${rookieLead.progress.toFixed(3)})`,
  );
});

test('AI personalities expose distinct cornering, passing, and blocking traits', () => {
  const agg = getPersonalityProfile('aggressive');
  const tech = getPersonalityProfile('technical');
  const def = getPersonalityProfile('defensive');
  const beg = getPersonalityProfile('beginner');
  const opp = getPersonalityProfile('opportunist');

  assert.ok(agg.passAggression > tech.passAggression);
  assert.ok(tech.apexWeight > beg.apexWeight);
  assert.ok(def.blockAggression > agg.blockAggression);
  assert.ok(opp.passAggression > beg.passAggression);
});

test('stuck AI off-track recovers back onto the track corridor', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing', 'apex');
  const ai = state.racers[0];
  // Push AI far off-road and freeze speed
  ai.x += 40;
  ai.speed = 0;
  ai.vx = 0;
  ai.vz = 0;
  state.elapsed = 4.0;

  for (let i = 0; i < 120; i++) {
    stepRace(state, track, idleInput, 1 / 60);
  }

  const nearest = findNearestTrackPoint(track, ai.x, ai.z);
  assert.ok(Math.abs(nearest.lateral) < track.shoulderHalfWidth + 1, 'Stuck AI should recover onto corridor');
  assert.ok(ai.speed > 10, 'Recovered AI should resume racing speed');
});

test('AI pack navigates shortcut cleanly without piling up or U-turning at shortcut exit', () => {
  const track = buildTrack('verdant-wasteland', 380, 169);
  const state = createInitialRaceState(track, 'playing', 'apex', undefined, {
    difficulty: 'ace',
    totalLaps: 1,
  });

  let carCrashEventsNearShortcut = 0;
  for (let i = 0; i < 65 * 60; i++) {
    const ev = stepRace(state, track, idleInput, 1 / 60);
    if (ev.destructionHits.some((h) => h.kind === 'car')) {
      carCrashEventsNearShortcut += 1;
    }
  }

  const aiCars = state.racers.filter((r) => !r.isPlayer);
  for (const ai of aiCars) {
    assert.ok(
      ai.lapsCompleted >= 1 || ai.progress > 0.72,
      `Expected ${ai.id} to complete/clear track & shortcut instead of piling up (progress=${ai.progress.toFixed(3)}, laps=${ai.lapsCompleted})`,
    );
    assert.ok(
      Math.hypot(ai.vx, ai.vz) > 8,
      `Expected ${ai.id} to remain moving at speed, got ${Math.hypot(ai.vx, ai.vz).toFixed(2)}`,
    );
  }
  assert.ok(
    carCrashEventsNearShortcut < 35,
    `Expected minimal AI-vs-AI crashes instead of ongoing fight pileup, got ${carCrashEventsNearShortcut}`,
  );
});

test('nose-to-nose blocked AI bots detect low actual world velocity and recover forward', () => {
  const track = buildTrack('verdant-wasteland', 380, 169);
  const state = createInitialRaceState(track, 'playing', 'apex', undefined, {
    difficulty: 'pro',
  });
  state.elapsed = 4.0;
  const a = state.racers[0];
  const b = state.racers[1];
  const startS = a.trackS;

  // Spin two AI bots nose-to-nose across each other while throttle scalar remains high
  a.yaw += Math.PI * 0.65;
  b.yaw -= Math.PI * 0.65;
  b.x = a.x;
  b.z = a.z + 1.4;
  a.speed = 25;
  b.speed = 25;
  a.vx = 0;
  a.vz = 0;
  b.vx = 0;
  b.vz = 0;

  for (let i = 0; i < 180; i++) {
    stepRace(state, track, idleInput, 1 / 60);
  }

  assert.ok(
    Math.hypot(a.vx, a.vz) > 12 && Math.hypot(b.vx, b.vz) > 12,
    `Both bots should recover and accelerate cleanly (va=${Math.hypot(a.vx, a.vz).toFixed(1)}, vb=${Math.hypot(b.vx, b.vz).toFixed(1)})`,
  );
  assert.ok(
    a.progress > startS / track.totalLength + 0.02,
    'Recovered bot should advance forward along the circuit',
  );
});

