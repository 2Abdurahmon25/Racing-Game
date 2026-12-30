import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_CATALOG, INFINITE_CREDITS, createDefaultVisualConfig } from './cars';
import {
  computeLevelFromXp,
  createDefaultSaveData,
  exportSaveJson,
  importSaveJson,
  migrateAndValidateSave,
  SAVE_VERSION,
} from './storage/saveSchema';

test('default save starts with all 26 cars unlocked, infinite credits, and valid schema version', () => {
  const save = createDefaultSaveData();
  assert.equal(save.version, SAVE_VERSION);
  assert.equal(save.level, 1);
  assert.equal(save.credits, INFINITE_CREDITS);
  assert.equal(CAR_CATALOG.length, 26);
  assert.equal(save.unlockedCars.length, 26);
  assert.ok(save.unlockedCars.includes('apex'));
  assert.ok(save.unlockedCars.includes('valkyrie'));
  assert.ok(save.unlockedCars.includes('ultra'));
  assert.equal(save.carConfigs.apex.upgrades.engine, 0);
  const mustangDef = createDefaultVisualConfig('mustang');
  assert.equal(save.carConfigs.mustang.visual.wheelStyle, mustangDef.wheelStyle);
  assert.equal(save.carConfigs.mustang.visual.paintFinish, mustangDef.paintFinish);
  assert.equal(save.carConfigs.mustang.visual.windowTint, mustangDef.windowTint);
  assert.equal(save.carConfigs.mustang.visual.exhaustStyle, mustangDef.exhaustStyle);
  assert.equal(save.carConfigs.mustang.visual.caliperColor, mustangDef.caliperColor);
});

test('v1 legacy save migrates cleanly to v2 preserving xp, selection, and unlocking infinite credits', () => {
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
  assert.equal(res.save.credits, INFINITE_CREDITS);
  assert.equal(res.save.level, computeLevelFromXp(1200));
  assert.equal(res.save.selectedCarId, 'strada');
  assert.equal(res.save.selectedMapId, 'obsidian-coast');
  assert.equal(res.save.carConfigs.strada.visual.paintColor, 0x1e6bff);
  assert.ok(res.save.unlockedCars.includes('valkyrie'));
  assert.ok(res.save.unlockedCars.includes('ultra'));
  assert.equal(res.save.unlockedCars.length, 26);
});

test('legacy v2 save missing extended visual fields migrates cleanly without recovery', () => {
  const v2Partial = {
    version: 2,
    xp: 600,
    selectedCarId: 'lancerevo',
    selectedMapId: 'golden-farmland',
    carConfigs: {
      lancerevo: {
        visual: {
          paintColor: 0x22c55e,
          rimFinish: 'gold',
          spoilerStyle: 'gt',
          liveryPattern: 'rally-slash',
          underglowColor: 0x00f5ff,
        },
        upgrades: { engine: 2, nitro: 1, tires: 2, suspension: 1, aero: 0 },
      },
    },
  };
  const res = migrateAndValidateSave(v2Partial);
  assert.equal(res.recovered, false);
  const evoVis = res.save.carConfigs.lancerevo.visual;
  const evoDef = createDefaultVisualConfig('lancerevo');
  assert.equal(evoVis.paintColor, 0x22c55e);
  assert.equal(evoVis.rimFinish, 'gold');
  assert.equal(evoVis.wheelStyle, evoDef.wheelStyle);
  assert.equal(evoVis.paintFinish, evoDef.paintFinish);
  assert.equal(evoVis.windowTint, evoDef.windowTint);
  assert.equal(evoVis.caliperColor, evoDef.caliperColor);
  assert.equal(evoVis.exhaustStyle, evoDef.exhaustStyle);
});

test('corrupt or malformed save data recovers safely to clean factory defaults', () => {
  const res1 = migrateAndValidateSave(null);
  assert.equal(res1.recovered, true);
  assert.equal(res1.save.version, SAVE_VERSION);

  const res2 = migrateAndValidateSave({ version: 999, credits: -500 });
  assert.equal(res2.recovered, true);
  assert.equal(res2.save.credits, INFINITE_CREDITS);
});

test('JSON export and import roundtrip validates and rejects corrupted payloads', () => {
  const orig = createDefaultSaveData();
  orig.xp = 3200;
  orig.selectedTitleId = 'apex_hunter';
  orig.carConfigs.apex.upgrades.engine = 3;
  orig.carConfigs.apex.visual.wheelStyle = 'turbofan';
  orig.carConfigs.apex.visual.paintFinish = 'matte';
  orig.carConfigs.apex.visual.exhaustStyle = 'side-dump';
  const json = exportSaveJson(orig);

  const imported = importSaveJson(json);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(imported.save.credits, INFINITE_CREDITS);
    assert.equal(imported.save.selectedTitleId, 'apex_hunter');
    assert.equal(imported.save.carConfigs.apex.upgrades.engine, 3);
    assert.equal(imported.save.carConfigs.apex.visual.wheelStyle, 'turbofan');
    assert.equal(imported.save.carConfigs.apex.visual.paintFinish, 'matte');
    assert.equal(imported.save.carConfigs.apex.visual.exhaustStyle, 'side-dump');
    assert.equal(imported.save.level, computeLevelFromXp(3200));
  }

  const badJson = importSaveJson('{not valid json');
  assert.equal(badJson.ok, false);
});

test('Hyperion Ultra-X leads every core stat in CAR_CATALOG', () => {
  const ultra = CAR_CATALOG.find((c) => c.id === 'ultra');
  assert.ok(ultra, 'ultra car must exist in CAR_CATALOG');
  assert.equal(ultra.speedStat, 100);
  assert.equal(ultra.accelStat, 100);
  assert.equal(ultra.handlingStat, 100);
  assert.equal(ultra.nitroStat, 100);
  for (const c of CAR_CATALOG) {
    if (c.id === 'ultra') continue;
    assert.ok(ultra.maxSpeed > c.maxSpeed, `ultra maxSpeed should beat ${c.id}`);
    assert.ok(ultra.boostMaxSpeed > c.boostMaxSpeed, `ultra boostMaxSpeed should beat ${c.id}`);
    assert.ok(ultra.accel > c.accel, `ultra accel should beat ${c.id}`);
    assert.ok(ultra.boostAccel > c.boostAccel, `ultra boostAccel should beat ${c.id}`);
    assert.ok(ultra.turnRate > c.turnRate, `ultra turnRate should beat ${c.id}`);
    assert.ok(ultra.driftGrip > c.driftGrip, `ultra driftGrip should beat ${c.id}`);
    assert.ok(ultra.boostDrain < c.boostDrain, `ultra boostDrain should beat ${c.id}`);
  }
});
