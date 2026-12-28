import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialModeState, sampleGhostAt, stepModeRules } from './modes/modeManager';
import { createInitialRaceState, getPlayerRacer, InputState, stepRace } from './raceLogic';
import { buildTrack, sampleTrackAt } from './track';

const NO_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  boost: false,
};

test('multi-lap race only finishes after completing configured totalLaps', () => {
  const track = buildTrack('red-canyon');
  const state = createInitialRaceState(track, 'playing', 'apex', undefined, {
    mode: 'quick-race',
    totalLaps: 2,
    opponentCount: 3,
  });
  assert.equal(state.racers.length, 4);
  const player = getPlayerRacer(state);
  assert.equal(player.position, 4);

  const runOneLap = () => {
    let finishedFlag = false;
    for (const rel of [0.22, 0.5, 0.78, 0.99, 0.02]) {
      const sm = sampleTrackAt(track, 32 + rel * track.totalLength);
      player.x = sm.x;
      player.z = sm.z;
      player.speed = 20;
      const ev = stepRace(state, track, NO_INPUT, 0.016);
      if (ev.finishedRace) finishedFlag = true;
    }
    return finishedFlag;
  };

  assert.equal(runOneLap(), false, 'Should NOT finish after lap 1 of 2');
  assert.equal(player.lapsCompleted, 1);
  assert.equal(state.phase, 'playing');

  assert.equal(runOneLap(), true, 'Should finish after completing lap 2 of 2');
  assert.equal(player.lapsCompleted, 2);
  assert.equal(state.phase, 'gameover');
});

test('time trial records ghost lap frames and interpolates ghost playback', () => {
  const ms = createInitialModeState('time-trial', 2, 'pro');
  for (let i = 1; i <= 12; i++) {
    stepModeRules({
      modeState: ms,
      elapsed: i * 0.1,
      dt: 0.1,
      playerX: i * 2,
      playerZ: -i * 3,
      playerYaw: 0.2,
      playerSteerAngle: 0.05,
      playerSpeedMph: 70,
      playerDriftRad: 0,
      playerInWater: false,
      playerLapProgress: i * 0.08,
      playerLapCompleted: i === 12,
      hardCrash: false,
      activeRacerRanking: [{ id: 'player', name: 'You', isPlayer: true, eliminated: false }],
    });
  }
  assert.ok(ms.bestLapTime !== null && ms.bestLapTime > 1.0);
  assert.ok(ms.bestGhost.length >= 6);
  const sample = sampleGhostAt(ms.bestGhost, 0.55);
  assert.ok(sample !== null && sample.x > 0 && sample.z < 0);
});

test('elimination mode knocks out last place and ends on player knockout or last survivor', () => {
  const ms = createInitialModeState('elimination', 3, 'pro');
  ms.eliminationTimer = 0.05;

  const r1 = stepModeRules({
    modeState: ms,
    elapsed: 22,
    dt: 0.1,
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    playerSteerAngle: 0,
    playerSpeedMph: 60,
    playerDriftRad: 0,
    playerInWater: false,
    playerLapProgress: 0.4,
    playerLapCompleted: false,
    hardCrash: false,
    activeRacerRanking: [
      { id: 'player', name: 'You', isPlayer: true, eliminated: false },
      { id: 'ai-1', name: 'Strada', isPlayer: false, eliminated: false },
    ],
  });
  assert.equal(r1.eliminatedRacerId, 'ai-1');
  assert.equal(r1.endedByMode, true);
  assert.equal(r1.playerWonByMode, true);
});

test('drift challenge builds multiplier, banks score cleanly, and drops unbanked points on crash', () => {
  const ms = createInitialModeState('drift-challenge', 1, 'pro');
  for (let i = 0; i < 20; i++) {
    stepModeRules({
      modeState: ms,
      elapsed: i * 0.05,
      dt: 0.05,
      playerX: 0,
      playerZ: 0,
      playerYaw: 0.4,
      playerSteerAngle: 0.2,
      playerSpeedMph: 65,
      playerDriftRad: 0.3,
      playerInWater: false,
      playerLapProgress: 0.2,
      playerLapCompleted: false,
      hardCrash: false,
      activeRacerRanking: [{ id: 'player', name: 'You', isPlayer: true, eliminated: false }],
    });
  }
  assert.ok(ms.activeDriftPoints > 300);

  // Clean settle for 1.8s banks points
  for (let i = 0; i < 20; i++) {
    stepModeRules({
      modeState: ms,
      elapsed: 1 + i * 0.1,
      dt: 0.1,
      playerX: 0,
      playerZ: 0,
      playerYaw: 0,
      playerSteerAngle: 0,
      playerSpeedMph: 60,
      playerDriftRad: 0.01,
      playerInWater: false,
      playerLapProgress: 0.3,
      playerLapCompleted: false,
      hardCrash: false,
      activeRacerRanking: [{ id: 'player', name: 'You', isPlayer: true, eliminated: false }],
    });
  }
  assert.ok(ms.driftScore > 300);
  assert.equal(ms.activeDriftPoints, 0);

  // Build points again and crash -> drops unbanked drift
  for (let i = 0; i < 10; i++) {
    stepModeRules({
      modeState: ms,
      elapsed: 4 + i * 0.05,
      dt: 0.05,
      playerX: 0,
      playerZ: 0,
      playerYaw: 0.4,
      playerSteerAngle: 0.2,
      playerSpeedMph: 65,
      playerDriftRad: 0.3,
      playerInWater: false,
      playerLapProgress: 0.4,
      playerLapCompleted: false,
      hardCrash: false,
      activeRacerRanking: [{ id: 'player', name: 'You', isPlayer: true, eliminated: false }],
    });
  }
  const scoreBeforeCrash = ms.driftScore;
  const crashRes = stepModeRules({
    modeState: ms,
    elapsed: 5,
    dt: 0.05,
    playerX: 0,
    playerZ: 0,
    playerYaw: 0.4,
    playerSteerAngle: 0.2,
    playerSpeedMph: 40,
    playerDriftRad: 0.2,
    playerInWater: false,
    playerLapProgress: 0.4,
    playerLapCompleted: false,
    hardCrash: true,
    activeRacerRanking: [{ id: 'player', name: 'You', isPlayer: true, eliminated: false }],
  });
  assert.equal(crashRes.driftLost, true);
  assert.equal(ms.activeDriftPoints, 0);
  assert.equal(ms.driftScore, scoreBeforeCrash);
});

test('championship and sprint-race modes expose proper defaults and target times', async () => {
  const { CHAMPIONSHIP_POINTS, RACE_MODES } = await import('./modes/modeManager');
  assert.deepEqual(CHAMPIONSHIP_POINTS, [25, 18, 15, 12, 10, 8]);
  assert.ok(RACE_MODES.some((m) => m.id === 'championship'));
  assert.ok(RACE_MODES.some((m) => m.id === 'sprint-race'));

  const sprint = createInitialModeState('sprint-race', 1, 'pro');
  assert.ok(sprint.sprintTargetSeconds !== null && sprint.sprintTargetSeconds > 20);
  const champ = createInitialModeState('championship', 2, 'ace');
  assert.equal(champ.mode, 'championship');
});

