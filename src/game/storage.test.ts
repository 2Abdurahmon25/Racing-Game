import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLevelFromXp,
  createDefaultSaveData,
  exportSaveJson,
  importSaveJson,
  migrateAndValidateSave,
  SAVE_VERSION,
} from './storage/saveSchema';

test('default save starts with unlocked starter cars and valid schema version', () => {
  const save = createDefaultSaveData();
  assert.equal(save.version, SAVE_VERSION);
  assert.equal(save.level, 1);
  assert.ok(save.unlockedCars.includes('apex'));
  assert.ok(save.unlockedCars.includes('valkyrie'));
  assert.equal(save.carConfigs.apex.upgrades.engine, 0);
});

test('v1 legacy save migrates cleanly to v2 preserving xp, credits, and selection', () => {
  const legacy = {
    version: 1,
    xp: 1200,
    credits: 4500,
    selectedCar: 'strada',
    selectedMap: 'obsidian-coast',
    paint: 0x1e6bff,
    unlockedCars: ['apex', 'strada'],
  };
  const res = migrateAndValidateSave(legacy);
  assert.equal(res.recovered, false);
  assert.equal(res.migratedFrom, 1);
  assert.equal(res.save.version, SAVE_VERSION);
  assert.equal(res.save.credits, 4500);
  assert.equal(res.save.level, computeLevelFromXp(1200));
  assert.equal(res.save.selectedCarId, 'strada');
  assert.equal(res.save.selectedMapId, 'obsidian-coast');
  assert.equal(res.save.carConfigs.strada.visual.paintColor, 0x1e6bff);
  assert.ok(res.save.unlockedCars.includes('valkyrie'));
});

test('corrupt or malformed save data recovers safely to clean factory defaults', () => {
  const res1 = migrateAndValidateSave(null);
  assert.equal(res1.recovered, true);
  assert.equal(res1.save.version, SAVE_VERSION);

  const res2 = migrateAndValidateSave({ version: 999, credits: -500 });
  assert.equal(res2.recovered, true);
  assert.equal(res2.save.credits, 600);
});

test('JSON export and import roundtrip validates and rejects corrupted payloads', () => {
  const orig = createDefaultSaveData();
  orig.credits = 8800;
  orig.xp = 3200;
  orig.carConfigs.apex.upgrades.engine = 3;
  const json = exportSaveJson(orig);

  const imported = importSaveJson(json);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(imported.save.credits, 8800);
    assert.equal(imported.save.carConfigs.apex.upgrades.engine, 3);
    assert.equal(imported.save.level, computeLevelFromXp(3200));
  }

  const badJson = importSaveJson('{not valid json');
  assert.equal(badJson.ok, false);
});
