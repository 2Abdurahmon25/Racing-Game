import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mulberry32, sfc32, hashSeed } from './rng';
import {
  ensureIndexedGeometry,
  getGeometryByteSize,
  optimizeGeometry,
  quantizeGeometry,
  resetGeometryOptStats,
  getGeometryOptStats,
} from './geometryOpt';
import { ChunkLodManager } from './chunkCuller';
import { MaterialPool } from './materialPool';

test('mulberry32 and sfc32 are deterministic and bounded to [0, 1)', () => {
  const a = mulberry32(0x12345678);
  const b = mulberry32(0x12345678);
  for (let i = 0; i < 64; i++) {
    const va = a();
    const vb = b();
    assert.equal(va, vb);
    assert.ok(va >= 0 && va < 1);
  }

  const s = hashSeed(0x4f1bbcdc, 35);
  const sa = sfc32(s);
  const sb = sfc32(s);
  for (let i = 0; i < 64; i++) {
    const va = sa();
    const vb = sb();
    assert.equal(va, vb);
    assert.ok(va >= 0 && va < 1);
  }
});

test('ensureIndexedGeometry welds duplicate vertices and picks Uint16 when <65536', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const res = ensureIndexedGeometry(geo);
  assert.equal(res.changed, true);
  assert.equal(res.indexType, 'Uint16');
  assert.ok(geo.index !== null);
  assert.ok(geo.index!.array instanceof Uint16Array);
  assert.ok(res.vertsAfter < res.vertsBefore, `expected welding (${res.vertsBefore} -> ${res.vertsAfter})`);
});

test('quantizeGeometry converts normals to Int8, unit UVs to Uint16, and preserves tiling UVs', () => {
  const unitGeo = new THREE.BoxGeometry(2, 2, 2);
  const didUnit = quantizeGeometry(unitGeo);
  assert.equal(didUnit, true);
  assert.ok(unitGeo.getAttribute('normal').array instanceof Int8Array);
  assert.equal(unitGeo.getAttribute('normal').normalized, true);
  assert.ok(unitGeo.getAttribute('uv').array instanceof Uint16Array);
  assert.equal(unitGeo.getAttribute('uv').normalized, true);

  const tilingGeo = new THREE.PlaneGeometry(10, 10);
  const uv = tilingGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 8);
  quantizeGeometry(tilingGeo);
  assert.ok(tilingGeo.getAttribute('normal').array instanceof Int8Array);
  assert.ok(tilingGeo.getAttribute('uv').array instanceof Float32Array, 'tiling UVs outside [0,1] must remain Float32');
});

test('optimizeGeometry strips unused attributes and reduces byte footprint', () => {
  resetGeometryOptStats();
  const geo = new THREE.SphereGeometry(1, 16, 12).toNonIndexed();
  const vCount = geo.getAttribute('position').count;
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vCount * 3), 3));
  geo.setAttribute('tangent', new THREE.BufferAttribute(new Float32Array(vCount * 4), 4));
  const before = getGeometryByteSize(geo);

  optimizeGeometry(geo, {
    stripVertexColors: true,
    stripTangent: true,
    quantize: true,
  });

  const after = getGeometryByteSize(geo);
  assert.equal(geo.getAttribute('color'), undefined);
  assert.equal(geo.getAttribute('tangent'), undefined);
  assert.ok(after < before, `expected byte reduction (${before} -> ${after})`);
  const stats = getGeometryOptStats();
  assert.equal(stats.attributesStripped, 2);
  assert.ok(stats.bytesAfter < stats.bytesBefore);
});

test('ChunkLodManager switches across 3 LOD levels with hysteresis', () => {
  const mgr = new ChunkLodManager();
  const l0 = new THREE.Group();
  const l1 = new THREE.Group();
  const l2 = new THREE.Group();
  mgr.register({
    center: new THREE.Vector3(0, 0, 0),
    lod0: [l0],
    lod1: [l1],
    lod2: [l2],
    dist0to1: 100,
    dist1to2: 200,
    hysteresis: 15,
  });

  mgr.update(new THREE.Vector3(0, 0, 80));
  assert.equal(l0.visible, true);
  assert.equal(l1.visible, false);
  assert.equal(l2.visible, false);

  // Inside hysteresis band (110 < 100+15) — stays at LOD0
  mgr.update(new THREE.Vector3(0, 0, 110));
  assert.equal(l0.visible, true);
  assert.equal(l1.visible, false);

  // Past upper hysteresis band (120 > 115) — switches to LOD1
  mgr.update(new THREE.Vector3(0, 0, 120));
  assert.equal(l0.visible, false);
  assert.equal(l1.visible, true);

  // Back inside lower hysteresis band (92 > 100-15) — stays at LOD1
  mgr.update(new THREE.Vector3(0, 0, 92));
  assert.equal(l1.visible, true);
  assert.equal(l0.visible, false);

  // Far past LOD2 threshold — switches to LOD2
  mgr.update(new THREE.Vector3(0, 0, 230));
  assert.equal(l2.visible, true);
  assert.equal(mgr.getSummary().lod2, 1);

  // Back near origin — switches to LOD0
  mgr.update(new THREE.Vector3(0, 0, 10));
  assert.equal(l0.visible, true);
  assert.equal(mgr.getSummary().lod0, 1);
});

test('MaterialPool deduplicates identical standard and basic materials', () => {
  const pool = new MaterialPool();
  const s1 = pool.getStandard({ color: 0x334455, roughness: 0.7, metalness: 0.2 });
  const s2 = pool.getStandard({ color: 0x334455, roughness: 0.7, metalness: 0.2 });
  const s3 = pool.getStandard({ color: 0x998877, roughness: 0.7, metalness: 0.2 });
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);

  const b1 = pool.getBasic({ color: 0xffffff, transparent: true, opacity: 0.5 });
  const b2 = pool.getBasic({ color: 0xffffff, transparent: true, opacity: 0.5 });
  assert.equal(b1, b2);

  assert.equal(pool.getStats().uniqueMaterials, 3);
  assert.equal(pool.getStats().dedupedCount, 2);
  pool.disposeAll();
});
