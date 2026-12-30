import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_CATALOG, getMapConfig } from './maps';
import { buildTrack, describeRouteVariant, findNearestShortcutPoint } from './track';
import { sampleTerrainHeight } from './terrain';
import { createInitialRaceState, getPlayerRacer, stepRace } from './raceLogic';

test('all 24 circuits build valid closed splines, 3 rivers, 360° roundabouts, solid colliders, and an inside shortcut', () => {
  assert.equal(MAP_CATALOG.length, 24);
  for (const cfg of MAP_CATALOG) {
    const track = buildTrack(cfg.id);
    assert.equal(track.mapId, cfg.id);
    assert.equal(track.rivers.length, 3);
    assert.ok(track.totalLength > 900);
    assert.ok(track.shortcut !== null, `${cfg.id} missing shortcut`);
    assert.ok(track.shortcut!.samples.length >= 20);
    assert.ok(track.shortcut!.totalLength > 40);
    assert.ok(track.roundabouts.length >= 1, `${cfg.id} missing 360° roundabout circle`);
    assert.ok(
      track.solidColliders.length >= track.roundabouts.length + track.props.length,
      `${cfg.id} missing solid colliders for props/roundabout islands`,
    );

    // Ensure F1 maps have TWO giant 360° carousel drive-arounds
    if (cfg.id.endsWith('-f1')) {
      assert.ok(track.roundabouts.length >= 2, `${cfg.id} should have at least 2 F1 360° carousels`);
      for (const rb of track.roundabouts) {
        assert.ok(rb.outerRadius >= 33, `${cfg.id} F1 carousel should be wide`);
      }
    }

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

test('v3.6 solid colliders block and bounce cars off trees and roundabout central islands', () => {
  const track = buildTrack('lego-brick-town');
  assert.ok(track.roundabouts.length >= 1);
  const rb = track.roundabouts[0];
  const islandCol = track.solidColliders.find((c) => c.kind === 'island');
  const treeCol = track.solidColliders.find((c) => c.kind === 'brick' || c.kind === 'tree');
  assert.ok(islandCol, 'expected solid roundabout central island collider');
  assert.ok(treeCol, 'expected solid prop collider');

  // Drive straight toward the central roundabout island and confirm car cannot pass through
  const state = createInitialRaceState(track, 'playing', 'apex');
  const player = getPlayerRacer(state);
  player.x = islandCol.x;
  player.z = islandCol.z + islandCol.radius + 0.8;
  player.yaw = 0;
  player.vx = 0;
  player.vz = -28;
  player.speed = 28;
  const ev = stepRace(state, track, { forward: true, backward: false, left: false, right: false, boost: false }, 0.016);
  const distAfter = Math.hypot(player.x - islandCol.x, player.z - islandCol.z);
  assert.ok(distAfter >= islandCol.radius + 1.9, `expected bounce outside island (${distAfter.toFixed(2)})`);
  assert.ok(ev.rockHitIntensity > 0, 'expected collision event on solid island hit');

  // Drive onto a roundabout asphalt ring and verify car stays on road surface (not sand!)
  player.x = rb.x + (rb.islandRadius + rb.outerRadius) * 0.5;
  player.z = rb.z;
  player.vx = 0;
  player.vz = -18;
  player.speed = 18;
  stepRace(state, track, { forward: true, backward: false, left: false, right: false, boost: false }, 0.016);
  assert.notEqual(player.surface, 'sand', '360° roundabout paved ring must count as road surface');
});

test('random route variants never roll switchback/hairpin/chaos or self-intersect across all 24 circuits', () => {
  const seeds = [157, 257, 300, 412, 513, 624, 735, 846, 957, 1024, 2048, 3333, 4444, 5551, 5555];
  const forbiddenModes = new Set(['switchback', 'hairpin', 'chaos']);
  for (const seed of seeds) {
    const info = describeRouteVariant(seed);
    assert.ok(!forbiddenModes.has(info.mode), `Seed ${seed} rolled forbidden mode ${info.mode}`);
  }

  for (const cfg of MAP_CATALOG) {
    for (const seed of seeds) {
      const tr = buildTrack(cfg.id, 380, seed);
      const n = tr.samples.length;
      const minArcSkip = Math.max(24, Math.floor(n * 0.085));
      for (let i = 0; i < n; i++) {
        for (let j = i + minArcSkip; j < n; j++) {
          const arcDist = Math.min(j - i, n - (j - i));
          if (arcDist < minArcSkip) continue;
          const d = Math.hypot(tr.samples[i].x - tr.samples[j].x, tr.samples[i].z - tr.samples[j].z);
          assert.ok(
            d >= tr.roadHalfWidth * 2.9,
            `${cfg.id} seed=${seed} (${tr.variant.label}) overlapped at ${i}/${j}: dist=${d.toFixed(1)}m`,
          );
        }
      }
    }
  }
});
