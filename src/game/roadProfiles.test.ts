import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_CATALOG } from './maps';
import { getRoadProfile, ROAD_PROFILES } from './roadProfiles';

test('all 24 maps define valid calibrated RoadProfiles with dry matte asphalt and smoother wet states', () => {
  assert.equal(Object.keys(ROAD_PROFILES).length, 24);
  const guardrailStyles = new Set<string>();
  const centerLineStyles = new Set<string>();
  const edgeTreatments = new Set<string>();
  const v36CurbMaps = new Set([
    'lego-brick-town',
    'toy-block-canyon',
    'toon-sunshine-island',
    'monza-carousel-f1',
    'apex-ring-f1',
    'marina-night-gp-f1',
  ]);

  for (const cfg of MAP_CATALOG) {
    const prof = getRoadProfile(cfg.id);
    assert.equal(prof.mapId, cfg.id);
    assert.ok(prof.dryRoughness >= 0.64 && prof.dryRoughness <= 0.96, `${cfg.id} dry roughness out of range`);
    assert.ok(prof.wetRoughness < prof.dryRoughness, `${cfg.id} wet roughness must be lower than dry`);
    assert.ok(prof.shoulderWidth >= 4.0 && prof.shoulderWidth <= 8.0, `${cfg.id} shoulder width invalid`);
    if (v36CurbMaps.has(cfg.id)) {
      assert.equal(prof.continuousRacingCurbs, true, `${cfg.id} should use continuous curbs`);
    } else {
      assert.equal(prof.continuousRacingCurbs, false, `${cfg.id} should not use continuous karting curbs`);
    }
    guardrailStyles.add(prof.guardrailStyle);
    centerLineStyles.add(prof.centerLineStyle);
    edgeTreatments.add(prof.edgeTreatment);
  }

  assert.equal(guardrailStyles.size, 4, 'expected all 4 guardrail styles in use');
  assert.ok(centerLineStyles.size >= 4, 'expected varied centerline styles across biomes');
  assert.ok(edgeTreatments.size >= 5, 'expected varied shoulder/edge treatments across biomes');
});

test('flagship v3.5 environments (Emerald Valley, Amber Mesa, Jade Harbor) have distinct road identities', () => {
  const emerald = getRoadProfile('emerald-valley');
  assert.equal(emerald.roadClass, 'rural');
  assert.equal(emerald.guardrailStyle, 'timber-rail');
  assert.equal(emerald.edgeTreatment, 'shoulder-grass');

  const amber = getRoadProfile('amber-mesa');
  assert.equal(amber.roadClass, 'desert');
  assert.equal(amber.guardrailStyle, 'w-beam');
  assert.equal(amber.edgeTreatment, 'shoulder-sand');
  assert.ok(amber.edgeCreepStrength >= 0.75);

  const jade = getRoadProfile('jade-harbor');
  assert.equal(jade.roadClass, 'urban-harbor');
  assert.equal(jade.guardrailStyle, 'jersey-barrier');
  assert.equal(jade.edgeTreatment, 'curb-sidewalk');
  assert.equal(jade.hasSidewalk, true);
  assert.equal(jade.hasCrosswalks, true);
  assert.equal(jade.hasStormDrains, true);
  assert.equal(jade.hasManholes, true);
});
