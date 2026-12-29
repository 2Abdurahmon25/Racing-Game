export interface ReplayRacerPose {
  id: string;
  x: number;
  z: number;
  yaw: number;
  steerAngle: number;
  wheelSpin: number;
  bodyRoll: number;
  bodyPitch: number;
  isBoosting: boolean;
  inWater: boolean;
  speed: number;
}

export interface ReplayFrame {
  time: number;
  racers: ReplayRacerPose[];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

const FLOATS_PER_RACER = 10; // x, z, yaw, steerAngle, wheelSpin, bodyRoll, bodyPitch, isBoosting, inWater, speed
const MAX_RACERS = 8;

/**
 * Packed Float32Array ring-buffer replay recorder (P1-T7).
 * Supports full-race lengths (default 10 minutes at 30 Hz = 18,000 frames)
 * with zero per-frame object allocations during record() and reusable
 * output poses during sampleAtTime().
 */
export class ReplayRecorder {
  private readonly maxFrames: number;
  private readonly minStepSec: number;
  private readonly frameStride: number;
  private readonly times: Float64Array;
  private readonly data: Float32Array;
  private readonly racerCounts: Uint8Array;
  private racerIds: string[] = [];
  private head = 0;
  private count = 0;
  private lastRecordTime = -Infinity;

  // Reusable scratch output for sampleAtTime()
  private sampleOut: ReplayFrame = { time: 0, racers: [] };
  private samplePoses: ReplayRacerPose[] = [];

  constructor(maxFrames = 18_000, sampleRateHz = 30) {
    this.maxFrames = Math.max(2, maxFrames);
    this.minStepSec = 1 / Math.max(1, sampleRateHz);
    this.frameStride = MAX_RACERS * FLOATS_PER_RACER;
    this.times = new Float64Array(this.maxFrames);
    this.data = new Float32Array(this.maxFrames * this.frameStride);
    this.racerCounts = new Uint8Array(this.maxFrames);
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.lastRecordTime = -Infinity;
    this.racerIds = [];
  }

  record(
    time: number,
    racers: ReadonlyArray<{
      id: string;
      x: number;
      z: number;
      yaw: number;
      steerAngle: number;
      wheelSpin: number;
      bodyRoll: number;
      bodyPitch: number;
      isBoosting: boolean;
      inWater: boolean;
      speed: number;
    }>,
    force = false,
  ): boolean {
    if (!force && time - this.lastRecordTime < this.minStepSec - 1e-6) {
      return false;
    }
    this.lastRecordTime = time;

    const writeIdx = (this.head + this.count) % this.maxFrames;
    if (this.count >= this.maxFrames) {
      this.head = (this.head + 1) % this.maxFrames;
    } else {
      this.count += 1;
    }

    this.times[writeIdx] = time;
    const n = Math.min(MAX_RACERS, racers.length);
    this.racerCounts[writeIdx] = n;

    if (this.racerIds.length !== n) {
      this.racerIds = new Array<string>(n);
      for (let i = 0; i < n; i++) this.racerIds[i] = racers[i].id;
    } else {
      for (let i = 0; i < n; i++) {
        if (this.racerIds[i] !== racers[i].id) {
          this.racerIds[i] = racers[i].id;
        }
      }
    }

    const base = writeIdx * this.frameStride;
    for (let i = 0; i < n; i++) {
      const r = racers[i];
      const off = base + i * FLOATS_PER_RACER;
      this.data[off + 0] = r.x;
      this.data[off + 1] = r.z;
      this.data[off + 2] = r.yaw;
      this.data[off + 3] = r.steerAngle;
      this.data[off + 4] = r.wheelSpin;
      this.data[off + 5] = r.bodyRoll;
      this.data[off + 6] = r.bodyPitch;
      this.data[off + 7] = r.isBoosting ? 1 : 0;
      this.data[off + 8] = r.inWater ? 1 : 0;
      this.data[off + 9] = r.speed;
    }
    return true;
  }

  getFrameCount(): number {
    return this.count;
  }

  private physicalIndex(logicalIdx: number): number {
    return (this.head + logicalIdx) % this.maxFrames;
  }

  getStartTime(): number {
    return this.count > 0 ? this.times[this.physicalIndex(0)] : 0;
  }

  getEndTime(): number {
    return this.count > 0 ? this.times[this.physicalIndex(this.count - 1)] : 0;
  }

  getDuration(): number {
    if (this.count < 2) return 0;
    return Math.max(0, this.getEndTime() - this.getStartTime());
  }

  private ensureSampleCapacity(n: number): void {
    while (this.samplePoses.length < n) {
      this.samplePoses.push({
        id: '',
        x: 0,
        z: 0,
        yaw: 0,
        steerAngle: 0,
        wheelSpin: 0,
        bodyRoll: 0,
        bodyPitch: 0,
        isBoosting: false,
        inWater: false,
        speed: 0,
      });
    }
    this.sampleOut.racers.length = n;
    for (let i = 0; i < n; i++) {
      this.sampleOut.racers[i] = this.samplePoses[i];
    }
  }

  getFrames(): readonly ReplayFrame[] {
    const out: ReplayFrame[] = new Array(this.count);
    for (let f = 0; f < this.count; f++) {
      const pIdx = this.physicalIndex(f);
      const n = this.racerCounts[pIdx];
      const base = pIdx * this.frameStride;
      const racers: ReplayRacerPose[] = new Array(n);
      for (let i = 0; i < n; i++) {
        const off = base + i * FLOATS_PER_RACER;
        racers[i] = {
          id: this.racerIds[i] ?? `r-${i}`,
          x: this.data[off + 0],
          z: this.data[off + 1],
          yaw: this.data[off + 2],
          steerAngle: this.data[off + 3],
          wheelSpin: this.data[off + 4],
          bodyRoll: this.data[off + 5],
          bodyPitch: this.data[off + 6],
          isBoosting: this.data[off + 7] > 0.5,
          inWater: this.data[off + 8] > 0.5,
          speed: this.data[off + 9],
        };
      }
      out[f] = { time: this.times[pIdx], racers };
    }
    return out;
  }

  sampleAtTime(queryTime: number): ReplayFrame | null {
    const nFrames = this.count;
    if (nFrames === 0) return null;

    const firstP = this.physicalIndex(0);
    const lastP = this.physicalIndex(nFrames - 1);

    if (nFrames === 1 || queryTime <= this.times[firstP]) {
      return this.fillSingleFrame(firstP);
    }
    if (queryTime >= this.times[lastP]) {
      return this.fillSingleFrame(lastP);
    }

    let lo = 0;
    let hi = nFrames - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.times[this.physicalIndex(mid)] <= queryTime) lo = mid;
      else hi = mid;
    }

    const pA = this.physicalIndex(lo);
    const pB = this.physicalIndex(hi);
    const tA = this.times[pA];
    const tB = this.times[pB];
    const span = Math.max(1e-5, tB - tA);
    const t = Math.max(0, Math.min(1, (queryTime - tA) / span));

    const n = this.racerCounts[pA];
    this.ensureSampleCapacity(n);
    this.sampleOut.time = lerp(tA, tB, t);

    const baseA = pA * this.frameStride;
    const baseB = pB * this.frameStride;
    for (let i = 0; i < n; i++) {
      const offA = baseA + i * FLOATS_PER_RACER;
      const offB = baseB + i * FLOATS_PER_RACER;
      const pose = this.samplePoses[i];
      pose.id = this.racerIds[i] ?? `r-${i}`;
      pose.x = lerp(this.data[offA + 0], this.data[offB + 0], t);
      pose.z = lerp(this.data[offA + 1], this.data[offB + 1], t);
      pose.yaw = lerpAngle(this.data[offA + 2], this.data[offB + 2], t);
      pose.steerAngle = lerp(this.data[offA + 3], this.data[offB + 3], t);
      pose.wheelSpin = lerp(this.data[offA + 4], this.data[offB + 4], t);
      pose.bodyRoll = lerp(this.data[offA + 5], this.data[offB + 5], t);
      pose.bodyPitch = lerp(this.data[offA + 6], this.data[offB + 6], t);
      pose.isBoosting = (t < 0.5 ? this.data[offA + 7] : this.data[offB + 7]) > 0.5;
      pose.inWater = (t < 0.5 ? this.data[offA + 8] : this.data[offB + 8]) > 0.5;
      pose.speed = lerp(this.data[offA + 9], this.data[offB + 9], t);
    }
    return this.sampleOut;
  }

  private fillSingleFrame(pIdx: number): ReplayFrame {
    const n = this.racerCounts[pIdx];
    this.ensureSampleCapacity(n);
    this.sampleOut.time = this.times[pIdx];
    const base = pIdx * this.frameStride;
    for (let i = 0; i < n; i++) {
      const off = base + i * FLOATS_PER_RACER;
      const pose = this.samplePoses[i];
      pose.id = this.racerIds[i] ?? `r-${i}`;
      pose.x = this.data[off + 0];
      pose.z = this.data[off + 1];
      pose.yaw = this.data[off + 2];
      pose.steerAngle = this.data[off + 3];
      pose.wheelSpin = this.data[off + 4];
      pose.bodyRoll = this.data[off + 5];
      pose.bodyPitch = this.data[off + 6];
      pose.isBoosting = this.data[off + 7] > 0.5;
      pose.inWater = this.data[off + 8] > 0.5;
      pose.speed = this.data[off + 9];
    }
    return this.sampleOut;
  }
}
