import assert from 'node:assert/strict';
import test from 'node:test';
import { ReplayRecorder } from './engine/replaySystem';

test('ReplayRecorder throttles to sample rate, caps ring buffer, and interpolates poses', () => {
  const rec = new ReplayRecorder(10, 30);

  const mkRacers = (x: number, yaw: number, wheelSpin: number) => [
    {
      id: 'player',
      x,
      z: 0,
      yaw,
      steerAngle: 0.1,
      wheelSpin,
      bodyRoll: 0,
      bodyPitch: 0,
      isBoosting: false,
      inWater: false,
      speed: 30,
    },
  ];

  assert.equal(rec.record(0.0, mkRacers(0, 0.1, 0)), true);
  // Same timestamp step < 1/30s should skip unless forced
  assert.equal(rec.record(0.01, mkRacers(1, 0.2, 1)), false);
  assert.equal(rec.record(0.04, mkRacers(10, -0.1, 4)), true);

  const mid = rec.sampleAtTime(0.02);
  assert.ok(mid, 'interpolated frame should exist');
  assert.ok(Math.abs(mid.racers[0].x - 5) < 0.01, `expected x near 5, got ${mid.racers[0].x}`);
  // Shortest angle wrap check between +0.1 and -0.1 -> ~0.0
  assert.ok(Math.abs(mid.racers[0].yaw) < 0.02, `expected yaw near 0, got ${mid.racers[0].yaw}`);

  // Push past maxFrames = 10 to verify ring buffer rollover
  for (let i = 1; i <= 15; i++) {
    rec.record(i * 0.1, mkRacers(i * 10, 0, i));
  }
  assert.equal(rec.getFrameCount(), 10);
  assert.ok(rec.getStartTime() > 0.4, 'oldest frames should be evicted');
  assert.ok(Math.abs(rec.getDuration() - 0.9) < 0.01);
});
