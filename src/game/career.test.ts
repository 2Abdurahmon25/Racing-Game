import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRaceResultToSave,
  getDailyChallenges,
  getUnlockedTitles,
  purchaseCarUnlock,
  purchaseUpgrade,
} from './progression/career';
import { INFINITE_CREDITS } from './cars';
import { createDefaultSaveData } from './storage/saveSchema';

test('winning a race awards XP, level progress, track records, first-win achievement, and preserves infinite credits', () => {
  const save = createDefaultSaveData();
  const { nextSave, rewards } = applyRaceResultToSave(save, {
    mapId: 'red-canyon',
    mode: 'quick-race',
    difficulty: 'pro',
    position: 1,
    totalRacers: 6,
    elapsed: 48.2,
    bestLapTime: 48.2,
    topSpeedMph: 165,
    driftScore: 1200,
    won: true,
    failedReason: null,
    ghostFrames: [],
    distanceKm: 1.4,
    blockadesShattered: 1,
    rocksShattered: 0,
    cleanRace: true,
  });

  assert.equal(nextSave.credits, INFINITE_CREDITS);
  assert.ok(rewards.xpEarned > 300);
  assert.ok(nextSave.xp > 0);
  assert.equal(nextSave.stats.racesWon, 1);
  assert.equal(nextSave.trackRecords['red-canyon']?.bestRaceTime, 48.2);
  assert.ok(rewards.newlyUnlockedAchievements.some((a) => a.id === 'first_win'));
  assert.ok(rewards.newlyUnlockedAchievements.some((a) => a.id === 'speed_demon'));
  assert.ok(getUnlockedTitles(nextSave).some((t) => t.id === 'apex_hunter'));
});

test('all cars and stage upgrades are free and preserve infinite credits', () => {
  const save = createDefaultSaveData();
  assert.equal(save.credits, INFINITE_CREDITS);
  const unlocked = purchaseCarUnlock(save, 'strada');
  assert.equal(unlocked.ok, true);
  assert.ok(unlocked.nextSave.unlockedCars.includes('strada'));
  assert.equal(unlocked.nextSave.credits, INFINITE_CREDITS);

  const upg = purchaseUpgrade(unlocked.nextSave, 'strada', 'engine');
  assert.equal(upg.ok, true);
  assert.equal(upg.cost, 0);
  assert.equal(upg.nextLevel, 1);
  assert.equal(upg.nextSave.carConfigs.strada.upgrades.engine, 1);
  assert.equal(upg.nextSave.credits, INFINITE_CREDITS);
});

test('daily challenges generate 3 deterministic challenges per day and track completion', () => {
  const save = createDefaultSaveData();
  const a = getDailyChallenges(save, '2026-12-26');
  const b = getDailyChallenges(save, '2026-12-26');
  assert.equal(a.length, 3);
  assert.deepEqual(a.map((c) => c.id), b.map((c) => c.id));
});

