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

  assert.ok(agg.passAggression > tech.passAggression);
  assert.ok(tech.apexWeight > beg.apexWeight);
  assert.ok(def.blockAggression > agg.blockAggression);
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
