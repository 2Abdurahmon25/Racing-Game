import test from 'node:test';
import assert from 'node:assert/strict';
import {
  benchmarkPhysicsStep,
  createPhysicsBackend,
  JoltPhysicsBackend,
} from './joltBackend';
import { StandardPhysicsBackend } from './physicsBackend';
import type { SolidCollider } from '../track';

const SAMPLE_COLLIDERS: SolidCollider[] = [
  { id: 1, x: 10, z: 12, radius: 1.5, kind: 'tree' },
  { id: 2, x: -24, z: 8, radius: 3.0, kind: 'island' },
  { id: 3, x: 40, z: -18, radius: 1.1, kind: 'rock' },
];

test('StandardPhysicsBackend initializes, tracks colliders & vehicle bodies, and disposes cleanly', async () => {
  const backend = createPhysicsBackend('standard');
  assert.ok(backend instanceof StandardPhysicsBackend);
  assert.equal(backend.isReady(), false);

  const ok = await backend.init();
  assert.equal(ok, true);
  assert.equal(backend.isReady(), true);

  backend.loadTrackColliders(SAMPLE_COLLIDERS);
  backend.syncVehicleBody({ id: 'player', x: 5, y: 0.2, z: -3, yaw: 0.4, vx: 20, vz: -15 });
  backend.step(1 / 60);

  const pose = backend.getBodyPosition('player');
  assert.deepEqual(pose, { x: 5, y: 0.2, z: -3 });

  const diag = backend.getDiagnostics();
  assert.equal(diag.backend, 'standard');
  assert.equal(diag.initialized, true);
  assert.equal(diag.staticBodyCount, 3);
  assert.equal(diag.dynamicBodyCount, 1);

  const bench = benchmarkPhysicsStep(backend, 30, 1 / 60);
  assert.equal(bench.iterations, 30);
  assert.ok(Number.isFinite(bench.avgMs) && bench.avgMs >= 0);

  backend.dispose();
  assert.equal(backend.isReady(), false);
  assert.equal(backend.getBodyPosition('player'), null);
});

test('JoltPhysicsBackend defers WASM loading until init and queues colliders safely', () => {
  const backend = createPhysicsBackend('jolt-wasm');
  assert.ok(backend instanceof JoltPhysicsBackend);
  assert.equal(backend.isReady(), false);

  // Safe to register colliders before async WASM initialization completes
  backend.loadTrackColliders(SAMPLE_COLLIDERS, 0);
  const diag = backend.getDiagnostics();
  assert.equal(diag.backend, 'jolt-wasm');
  assert.equal(diag.initialized, false);
  assert.equal(diag.staticBodyCount, 3);

  // Stepping and disposing before init are safe no-ops
  backend.step(1 / 60);
  backend.dispose();
  backend.dispose();
  assert.equal(backend.isReady(), false);
});
