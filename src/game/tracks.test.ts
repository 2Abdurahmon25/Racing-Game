import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_CATALOG, getMapConfig } from './maps';
import { buildTrack, describeRouteVariant, findNearestShortcutPoint } from './track';
import { sampleTerrainHeight } from './terrain';
import { createInitialRaceState, getPlayerRacer, stepRace } from './raceLogic';

test('all 18 circuits build valid closed splines, 3 rivers, and an inside shortcut', () => {
  assert.equal(MAP_CATALOG.length, 18);
  for (const cfg of MAP_CATALOG) {
    const track = buildTrack(cfg.id);
    assert.equal(track.mapId, cfg.id);
    assert.equal(track.rivers.length, 3);
    assert.ok(track.totalLength > 900);
    assert.ok(track.shortcut !== null, `${cfg.id} missing shortcut`);
    assert.ok(track.shortcut!.samples.length >= 20);
    assert.ok(track.shortcut!.totalLength > 40);

    // Ensure no edge obstacle sits directly on top of the shortcut road center
    for (const ob of track.obstacles) {
      if (!ob.onEdge) continue;
      for (const scPt of track.shortcut!.samples) {
        const d = Math.hypot(ob.x - scPt.x, ob.z - scPt.z);
        assert.ok(d >= 4.0, `${cfg.id} obstacle ${ob.id} too close (${d.toFixed(1)}) to shortcut`);
      }
    }
  }
});

test('sampleTerrainHeight keeps road corridor flat and provides valid finite off-road relief across all 18 maps', () => {
  for (const cfg of MAP_CATALOG) {
    const track = buildTrack(cfg.id);
    // Check road centerline samples remain flush near y = 0
    for (let i = 0; i < track.samples.length; i += 24) {
      const s = track.samples[i];
      const hRoad = sampleTerrainHeight(track, s.x, s.z);
      assert.ok(Number.isFinite(hRoad), `${cfg.id} non-finite road height`);
      assert.ok(hRoad >= -0.08 && hRoad <= 0.02, `${cfg.id} road height ${hRoad} should be flat under road`);
    }

    // Check outer landscape points return finite values with varied relief
    let maxAbsOuter = 0;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      for (const r of [240, 340, 420]) {
        const hOuter = sampleTerrainHeight(track, Math.cos(ang) * r, Math.sin(ang) * r);
        assert.ok(Number.isFinite(hOuter), `${cfg.id} non-finite outer height at r=${r}`);
        maxAbsOuter = Math.max(maxAbsOuter, Math.abs(hOuter));
      }
    }
    assert.ok(maxAbsOuter > 1.0, `${cfg.id} outer terrain relief too flat (${maxAbsOuter})`);
  }
});

test('driving onto a track shortcut updates surface and advances race progress monotonically', () => {
  const track = buildTrack('alpine-circuit');
  assert.ok(track.shortcut);
  const midSc = track.shortcut!.samples[Math.floor(track.shortcut!.samples.length / 2)];

  const nearSc = findNearestShortcutPoint(track, midSc.x, midSc.z);
  assert.ok(nearSc && nearSc.onShortcut);

  const state = createInitialRaceState(track, 'playing', 'valkyrie', undefined, {
    weatherGripMult: 0.8,
  });
  const player = getPlayerRacer(state);
  player.x = midSc.x;
  player.z = midSc.z;
  player.yaw = Math.atan2(-midSc.tx, -midSc.tz);
  player.speed = 25;
  player.vx = midSc.tx * 25;
  player.vz = midSc.tz * 25;
  player.checkpoint = 1;

  stepRace(
    state,
    track,
    { forward: true, backward: false, left: false, right: false, boost: false },
    0.016,
  );

  assert.equal(player.onShortcut, true);
  assert.equal(player.surface, 'alpine-ice');
  assert.ok(player.lapProgress > 0.4);
});

test('neon-district and alpine-circuit have distinct calibrated anti-glare properties', () => {
  const alpine = getMapConfig('alpine-circuit');
  const neon = getMapConfig('neon-district');
  assert.equal(alpine.landmarkStyle, 'alpine');
  assert.equal(neon.landmarkStyle, 'neon');
  assert.ok(alpine.sunLightIntensity <= 1.25);
  assert.ok(alpine.terrainColors.cap[0] <= 0.79);
});

test('new v2.2 maps (emerald-valley, amber-mesa, jade-harbor) have distinct landmark styles', () => {
  const valley = getMapConfig('emerald-valley');
  const mesa = getMapConfig('amber-mesa');
  const harbor = getMapConfig('jade-harbor');
  assert.equal(valley.landmarkStyle, 'valley');
  assert.equal(mesa.landmarkStyle, 'mesa');
  assert.equal(harbor.landmarkStyle, 'harbor');
  assert.equal(harbor.hasOceanShelf, true);
});

test('random route variants are deterministic per seed and distinct across seeds', () => {
  const a1 = buildTrack('red-canyon', 380, 12345);
  const a2 = buildTrack('red-canyon', 380, 12345);
  const b = buildTrack('red-canyon', 380, 98765);

  assert.equal(a1.variant.seed, 12345);
  assert.equal(a1.variant.label, a2.variant.label);
  assert.equal(a1.samples[40].x, a2.samples[40].x);
  assert.notEqual(a1.samples[40].x, b.samples[40].x);

  // Confirm multiple seeds build valid closed loops with 3 rivers and clear shortcuts
  const seeds = [101, 202, 303, 404, 505, 1337, 4242, 7777];
  const seenModes = new Set<string>();
  for (const seed of seeds) {
    const t = buildTrack('emerald-valley', 380, seed);
    seenModes.add(t.variant.mode);
    assert.equal(t.rivers.length, 3);
    assert.ok(t.totalLength > 850, `seed ${seed} produced short track ${t.totalLength}`);
    assert.ok(t.shortcut && t.shortcut.samples.length >= 20);
    for (const rv of t.rivers) {
      assert.ok(Math.abs(rv.gapCenterLat) <= 5.21);
    }
  }
  assert.ok(seenModes.size >= 2, 'route variants should produce multiple modes');
  assert.equal(describeRouteVariant(0).mode, 'standard');
  assert.equal(describeRouteVariant(0).label, 'CLASSIC');
});
