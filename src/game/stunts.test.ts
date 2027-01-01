import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeStuntCameraUp } from './engine/cameraController';
import { mulberry32 } from './engine/rng';
import { MAP_CATALOG } from './maps';
import { TUNING } from './physics/tuning';
import {
  BOOST_CUTOFF_THRESHOLD,
  BOOST_REARM_THRESHOLD,
  computeSurfaceRelativePhysics,
} from './physics/vehiclePhysics';
import { VALID_MAP_IDS } from './storage/saveSchema';
import { createInitialRaceState, respawnRacerToSafeAnchor, stepRace } from './raceLogic';
import {
  buildStuntCollisionTriangles,
  buildStuntPieceFrames,
  findNearestBoostPad,
  getStuntCrossSectionPoint,
  getStuntCrossSegments,
  rotateAroundAxis,
  sampleStuntSurface,
  type TrackBaseSampler,
} from './stunts';
import { buildTrack } from './track';
import type { StuntPieceKind } from './types';

function makeStraightCircleSampler(totalLength = 900, roadHalfWidth = 10): TrackBaseSampler {
  const radius = totalLength / (Math.PI * 2);
  const wrapS = (s: number) => ((s % totalLength) + totalLength) % totalLength;
  return {
    totalLength,
    roadHalfWidth,
    wrapS,
    sampleAt(s: number) {
      const ws = wrapS(s);
      const angle = (ws / totalLength) * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const tx = -Math.sin(angle);
      const tz = Math.cos(angle);
      const nx = -tz;
      const nz = tx;
      return { x, z, tx, tz, nx, nz, s: ws };
    },
  };
}

test('rotateAroundAxis preserves vector length and handles cardinal rotations', () => {
  const [rx, ry, rz] = rotateAroundAxis(0, 1, 0, 1, 0, 0, Math.PI * 0.5);
  assert.ok(Math.abs(rx) < 1e-6);
  assert.ok(Math.abs(ry) < 1e-6);
  assert.ok(Math.abs(rz - 1) < 1e-6);
  const [ux, uy, uz] = rotateAroundAxis(0.3, 0.7, -0.5, 0, 1, 0, 1.23);
  const lenBefore = Math.hypot(0.3, 0.7, -0.5);
  const lenAfter = Math.hypot(ux, uy, uz);
  assert.ok(Math.abs(lenBefore - lenAfter) < 1e-6);
});

test('all 6 stunt piece kinds produce finite orthonormal frames and collision triangles', () => {
  const kinds: StuntPieceKind[] = [
    'loop',
    'corkscrew',
    'banked-wall',
    'half-pipe',
    'twisted-ribbon',
    'gap-jump',
  ];
  const sampler = makeStraightCircleSampler(1000, 10);

  for (const kind of kinds) {
    const piece = buildStuntPieceFrames(
      {
        kind,
        rel: 0.25,
        length: 110,
        bankDeg: kind === 'banked-wall' ? 95 : undefined,
        radius: kind === 'loop' ? 18 : undefined,
        height: kind === 'half-pipe' ? 4.2 : undefined,
      },
      sampler,
      mulberry32(0x123456),
    );

    assert.ok(piece.frames.length >= 24, `${kind} should have high-segment frames`);
    for (const f of piece.frames) {
      for (const v of [f.x, f.y, f.z, f.tx, f.ty, f.tz, f.rx, f.ry, f.rz, f.ux, f.uy, f.uz]) {
        assert.ok(Number.isFinite(v), `${kind} frame value must be finite`);
      }
      const tLen = Math.hypot(f.tx, f.ty, f.tz);
      const uLen = Math.hypot(f.ux, f.uy, f.uz);
      const rLen = Math.hypot(f.rx, f.ry, f.rz);
      assert.ok(Math.abs(tLen - 1) < 1e-2, `${kind} tangent should be unit length`);
      assert.ok(Math.abs(uLen - 1) < 1e-2, `${kind} up should be unit length`);
      assert.ok(Math.abs(rLen - 1) < 1e-2, `${kind} right should be unit length`);
      // Orthonormality dot product checks
      const dotTU = f.tx * f.ux + f.ty * f.uy + f.tz * f.uz;
      const dotTR = f.tx * f.rx + f.ty * f.ry + f.tz * f.rz;
      const dotUR = f.ux * f.rx + f.uy * f.ry + f.uz * f.rz;
      assert.ok(Math.abs(dotTU) < 0.05, `${kind} t·u should be ~0, got ${dotTU}`);
      assert.ok(Math.abs(dotTR) < 0.05, `${kind} t·r should be ~0, got ${dotTR}`);
      assert.ok(Math.abs(dotUR) < 0.05, `${kind} u·r should be ~0, got ${dotUR}`);
    }

    const tris = buildStuntCollisionTriangles([piece]);
    assert.ok(tris.length > 0 && tris.length % 9 === 0, `${kind} collision tris must be valid`);
    for (let i = 0; i < tris.length; i++) {
      assert.ok(Number.isFinite(tris[i]), `${kind} collision vertex must be finite`);
    }
  }
});

test('loop-de-loop offsets entry and exit horizontally to prevent self-intersection', () => {
  const sampler = makeStraightCircleSampler(1000, 10);
  const loop = buildStuntPieceFrames(
    { kind: 'loop', rel: 0.2, length: 120, radius: 19 },
    sampler,
    mulberry32(42),
  );

  // Compare points near bottom entry (lu ~ 0) and bottom exit (lu ~ 1) of the 360° loop
  const entry = loop.frames[Math.floor(loop.frames.length * 0.16)];
  const exit = loop.frames[Math.floor(loop.frames.length * 0.84)];
  const sep = Math.hypot(exit.x - entry.x, exit.z - entry.z);
  assert.ok(sep > 8, `Expected entry/exit horizontal separation > 8m, got ${sep.toFixed(2)}m`);

  // Mid-point of loop should be inverted (uy < -0.5)
  const apex = loop.frames[Math.floor(loop.frames.length * 0.5)];
  assert.ok(apex.uy < -0.5, `Expected inverted apex normal (uy < -0.5), got ${apex.uy.toFixed(2)}`);
});

test('buildTrack produces deterministic stunts and boost pads across rebuilds', () => {
  const a = buildTrack('lego-brick-town', 380, 0);
  const b = buildTrack('lego-brick-town', 380, 0);

  assert.equal(a.stunts.length, b.stunts.length);
  assert.ok(a.stunts.length >= 2, 'lego-brick-town should feature at least 2 stunt pieces');
  assert.equal(a.boostPads.length, b.boostPads.length);
  assert.ok(a.boostPads.length >= 1, 'lego-brick-town should have auto-placed boost pads');

  for (let i = 0; i < a.stunts.length; i++) {
    assert.equal(a.stunts[i].kind, b.stunts[i].kind);
    assert.equal(a.stunts[i].frames.length, b.stunts[i].frames.length);
    assert.equal(a.stunts[i].frames[10].x, b.stunts[i].frames[10].x);
    assert.equal(a.stunts[i].frames[10].y, b.stunts[i].frames[10].y);
    assert.equal(a.stunts[i].frames[10].z, b.stunts[i].frames[10].z);
  }

  // Sampling halfway through the first stunt (loop) should detect it
  const st0 = a.stunts[0];
  const midS = (st0.startS + st0.length * 0.5) % a.totalLength;
  const fMid = st0.frames[Math.floor(st0.frames.length * 0.5)];
  const sample = sampleStuntSurface(a.stunts, a.totalLength, midS, fMid.x, fMid.y, fMid.z);
  assert.ok(sample && sample.onStunt);
  assert.equal(sample.kind, st0.kind);
});

test('computeSurfaceRelativePhysics glues at high speed, detaches at low speed, and releases on gaps', () => {
  const invertedNormal = { x: 0, y: -1, z: 0 };

  const fastInverted = computeSurfaceRelativePhysics({
    speed: TUNING.stunt.invertedStickSpeed * 1.4,
    surfaceNormal: invertedNormal,
    isGap: false,
    boostPadActive: false,
    dt: 1 / 60,
  });
  assert.equal(fastInverted.staysGlued, true);
  assert.ok(fastInverted.normalAccel > 0);
  assert.ok(fastInverted.tiltAngleDeg > 170);

  const slowInverted = computeSurfaceRelativePhysics({
    speed: 6,
    surfaceNormal: invertedNormal,
    isGap: false,
    boostPadActive: false,
    dt: 1 / 60,
  });
  assert.equal(slowInverted.staysGlued, false);
  assert.equal(slowInverted.detachedDueToLowSpeed, true);
  assert.ok(slowInverted.normalAccel < 0);

  const gapState = computeSurfaceRelativePhysics({
    speed: 60,
    surfaceNormal: { x: 0, y: 1, z: 0 },
    isGap: true,
    boostPadActive: true,
    dt: 1 / 60,
  });
  assert.equal(gapState.staysGlued, false);
  assert.equal(gapState.detachedDueToLowSpeed, false);
  assert.ok(gapState.normalAccel < 0);
});

test('boost pad detection and nitro lockout hysteresis invariants hold', () => {
  const track = buildTrack('toy-block-canyon', 380, 0);
  const pad = track.boostPads[0];
  assert.ok(pad, 'toy-block-canyon should have a boost pad');

  const hit = findNearestBoostPad(track.boostPads, pad.x, pad.z, pad.y);
  assert.ok(hit && hit.id === pad.id);

  const tooHigh = findNearestBoostPad(track.boostPads, pad.x, pad.z, pad.y + 12);
  assert.equal(tooHigh, null);

  const farAway = findNearestBoostPad(track.boostPads, pad.x + 500, pad.z + 500, 0);
  assert.equal(farAway, null);

  assert.equal(BOOST_CUTOFF_THRESHOLD, TUNING.nitro.cutoffThreshold);
  assert.equal(BOOST_REARM_THRESHOLD, TUNING.nitro.rearmThreshold);
});

test('computeStuntCameraUp interpolates shortest arc through 90° and 180° without NaN or gimbal lock', () => {
  let up = { x: 0, y: 1, z: 0 };
  const targets = [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
  ];

  for (const tgt of targets) {
    for (let i = 0; i < 30; i++) {
      up = computeStuntCameraUp(up, tgt, 1 / 60, 8, 0, { x: 0, y: 0, z: 1 });
      const len = Math.hypot(up.x, up.y, up.z);
      assert.ok(Number.isFinite(len) && Math.abs(len - 1) < 1e-3, 'camera up must remain unit length');
    }
    const dot = up.x * tgt.x + up.y * tgt.y + up.z * tgt.z;
    assert.ok(dot > 0.9, `expected camera up to converge toward target, dot=${dot.toFixed(3)}`);
  }
});

test('MAP_CATALOG length (24) and VALID_MAP_IDS remain intact with 7 stunt-enabled circuits', () => {
  assert.equal(MAP_CATALOG.length, 24);
  let stuntMaps = 0;
  for (const m of MAP_CATALOG) {
    assert.ok(VALID_MAP_IDS.includes(m.id), `Map ${m.id} must exist in VALID_MAP_IDS`);
    if (m.stunts && m.stunts.length > 0) stuntMaps++;
  }
  assert.ok(stuntMaps >= 7, `Expected at least 7 stunt-enabled circuits, got ${stuntMaps}`);
});

test('v5.5 loop-de-loop is C0 continuous across u=0.14 entry and u=0.86 exit transitions', () => {
  const sampler = makeStraightCircleSampler(1000, 10);
  const loop = buildStuntPieceFrames(
    { kind: 'loop', rel: 0.25, length: 120, radius: 18, segments: 120 },
    sampler,
    mulberry32(7),
  );
  const maxStepJump = 12;
  for (let i = 1; i < loop.frames.length; i++) {
    const a = loop.frames[i - 1];
    const b = loop.frames[i];
    const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    assert.ok(
      dist < maxStepJump,
      `Loop discontinuity between frame ${i - 1} (u=${a.u.toFixed(3)}) and ${i} (u=${b.u.toFixed(3)}): jump=${dist.toFixed(2)}m`,
    );
  }
  // Verify smooth ramp tangents near entry/exit aren't collapsed to flat (ty === 0)
  const nearEntryRamp = loop.frames.find((f) => f.u >= 0.08 && f.u <= 0.12);
  assert.ok(nearEntryRamp && nearEntryRamp.ty > 0.005, 'entry ramp should have real upward tangent slope');
});

test('v5.5 computeStuntCameraUp handles 180-deg flip with collinear camFwd and supports horizon-locked mode', () => {
  // Collinear camFwd === currentUp with antiparallel targetUp must never return zero at alpha=0.5
  const mid = computeStuntCameraUp(
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    Math.LN2, // alpha = 1 - exp(-1 * ln(2)) = 0.5
    1,
    0,
    { x: 0, y: 1, z: 0 },
  );
  const midLen = Math.hypot(mid.x, mid.y, mid.z);
  assert.ok(Number.isFinite(midLen) && Math.abs(midLen - 1) < 1e-4, `expected unit vector at alpha=0.5, got len=${midLen}`);

  // Horizon-locked comfort mode keeps up vector upright even when track normal is inverted
  const locked = computeStuntCameraUp(
    { x: 0, y: -1, z: 0 },
    { x: 0, y: -1, z: 0 },
    1 / 60,
    8,
    0,
    { x: 0, y: 0, z: 1 },
    true,
  );
  assert.ok(locked.y > 0.99, `expected horizon-locked up.y > 0.99, got ${locked.y}`);

  // Zero-length inputs safely fall back to world up
  const safe = computeStuntCameraUp({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 1 / 60);
  assert.deepEqual(safe, { x: 0, y: 1, z: 0 });
});

test('v5.5 half-pipe cross-section helper keeps collision triangles in parity with deck pipeDepth', () => {
  const sampler = makeStraightCircleSampler(1000, 10);
  const pipe = buildStuntPieceFrames(
    { kind: 'half-pipe', rel: 0.3, length: 90, height: 4.5 },
    sampler,
    mulberry32(99),
  );
  assert.ok(getStuntCrossSegments(pipe) >= 8);
  const midFrame = pipe.frames[Math.floor(pipe.frames.length * 0.5)];
  const centerPt = getStuntCrossSectionPoint(midFrame, pipe, 0);
  const edgePt = getStuntCrossSectionPoint(midFrame, pipe, 1);
  assert.ok(edgePt[1] - centerPt[1] >= pipe.pipeDepth * 0.9, 'half-pipe lip must rise by pipeDepth');
  const tris = buildStuntCollisionTriangles([pipe]);
  const expectedTris = (pipe.frames.length - 1) * getStuntCrossSegments(pipe) * 2;
  assert.equal(tris.length / 9, expectedTris);
});

test('v5.5 respawnRacerToSafeAnchor restores upright zero-spin state with gentle forward grace speed', () => {
  const track = buildTrack('red-canyon', 380, 0);
  const state = createInitialRaceState(track, 'playing');
  const player = state.racers.find((r) => r.isPlayer)!;
  player.safeX = 12;
  player.safeZ = -24;
  player.safeYaw = 0.5;
  player.safeS = 40;
  player.y = 14;
  player.vy = -12;
  player.surfaceNormalX = 0;
  player.surfaceNormalY = -1;
  player.surfaceNormalZ = 0;
  player.onStuntKind = 'loop';
  player.driftAngle = 1.2;

  respawnRacerToSafeAnchor(player, track);
  assert.equal(player.x, 12);
  assert.equal(player.z, -24);
  assert.equal(player.y, 0);
  assert.equal(player.vy, 0);
  assert.equal(player.surfaceNormalY, 1);
  assert.equal(player.onStuntKind, null);
  assert.equal(player.driftAngle, 0);
  assert.ok(player.speed >= 8, 'respawn should grant gentle forward grace momentum');
});

test('v5.8 half-pipe tapers pipeDepth to 0 at entry/exit and rises smoothly mid-span', () => {
  const sampler = makeStraightCircleSampler(1000, 10);
  const pipe = buildStuntPieceFrames(
    { kind: 'half-pipe', rel: 0.3, length: 90, height: 4.5 },
    sampler,
    mulberry32(99),
  );
  const first = pipe.frames[0];
  const last = pipe.frames[pipe.frames.length - 1];
  const mid = pipe.frames[Math.floor(pipe.frames.length * 0.5)];
  assert.ok(first.pipeDepth < 1e-4, `expected flush entry pipeDepth=0, got ${first.pipeDepth}`);
  assert.ok(last.pipeDepth < 1e-4, `expected flush exit pipeDepth=0, got ${last.pipeDepth}`);
  assert.ok(mid.pipeDepth > pipe.pipeDepth * 0.85, `expected full mid-span pipeDepth, got ${mid.pipeDepth}`);
  assert.ok(first.guardrailHeight < 0.05, 'expected guardrail height tapered to flush at entry');
  assert.ok(last.guardrailHeight < 0.05, 'expected guardrail height tapered to flush at exit');
});

test('v5.8 AI bots traverse and cleanly exit a full 360-degree loop-de-loop without getting stuck', () => {
  const track = buildTrack('toon-sunshine-island', 380, 0);
  const loop = track.stunts.find((s) => s.kind === 'loop');
  assert.ok(loop, 'toon-sunshine-island should include a loop-de-loop stunt');

  const state = createInitialRaceState(track, 'playing');
  const bot = state.racers.find((r) => !r.isPlayer)!;
  const entry = loop.frames[0];
  bot.x = entry.x;
  bot.y = 0;
  bot.z = entry.z;
  bot.trackS = loop.startS + 1.0;
  bot.speed = 46;
  bot.vx = entry.tx * 46;
  bot.vz = entry.tz * 46;
  bot.stuntId = null;
  bot.stuntU = 0;

  let enteredLoop = false;
  let reachedInvertedApex = false;
  let exitedLoop = false;
  const neutralInput = { forward: false, backward: false, left: false, right: false, boost: false };

  for (let i = 0; i < 400; i++) {
    stepRace(state, track, neutralInput, 1 / 60);
    if (bot.stuntId === loop.id) {
      enteredLoop = true;
      if ((bot.surfaceNormalY ?? 1) < -0.5) {
        reachedInvertedApex = true;
      }
    } else if (enteredLoop) {
      exitedLoop = true;
      break;
    }
  }

  assert.equal(enteredLoop, true, 'bot should latch onto the loop-de-loop rail');
  assert.equal(reachedInvertedApex, true, 'bot should reach the inverted apex of the loop');
  assert.equal(exitedLoop, true, 'bot should cleanly exit the loop-de-loop');
  assert.equal(bot.stuntId, null);
  assert.ok((bot.y ?? 0) < 0.5, `expected bot back on ground after exit, got y=${bot.y}`);
  assert.ok((bot.surfaceNormalY ?? 0) > 0.99, 'expected upright normal after exiting loop');
});

