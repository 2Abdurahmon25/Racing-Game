import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRaceResultToSave,
  purchaseCarUnlock,
  purchaseUpgrade,
} from './progression/career';
import { createDefaultSaveData } from './storage/saveSchema';

test('winning a race awards credits, XP, level progress, track records, and first-win achievement', () => {
  const save = createDefaultSaveData();
  const { nextSave, rewards } = applyRaceResultToSave(save, {
    mapId: 'red-canyon',
    mode: 'quick-race',
    difficulty: 'pro',
    position: 1,
    totalRacers: 6,
    elapsed: 48.2,
    bestLapTime: 48.2,
    topSpeedMph: 146,
    driftScore: 1200,
    won: true,
    failedReason: null,
    ghostFrames: [],
    distanceKm: 1.4,
    blockadesShattered: 1,
    rocksShattered: 0,
    cleanRace: true,
  });

  assert.ok(rewards.totalCredits > 650);
  assert.ok(nextSave.xp > 0);
  assert.equal(nextSave.stats.racesWon, 1);
  assert.equal(nextSave.trackRecords['red-canyon']?.bestRaceTime, 48.2);
  assert.ok(rewards.newlyUnlockedAchievements.some((a) => a.id === 'first_win'));
  assert.ok(rewards.newlyUnlockedAchievements.some((a) => a.id === 'speed_demon'));
});

test('purchasing car unlock and stage upgrades checks credits/level and updates saved config', () => {
  const save = createDefaultSaveData();
  // Too low level for strada (requires level 2)
  const blocked = purchaseCarUnlock(save, 'strada');
  assert.equal(blocked.ok, false);

  save.level = 3;
  save.credits = 5000;
  const unlocked = purchaseCarUnlock(save, 'strada');
  assert.equal(unlocked.ok, true);
  assert.ok(unlocked.nextSave.unlockedCars.includes('strada'));
  assert.equal(unlocked.nextSave.credits, 3500);

  const upg = purchaseUpgrade(unlocked.nextSave, 'strada', 'engine');
  assert.equal(upg.ok, true);
  assert.equal(upg.nextLevel, 1);
  assert.equal(upg.nextSave.carConfigs.strada.upgrades.engine, 1);
  assert.equal(upg.nextSave.credits, 3100);
});
