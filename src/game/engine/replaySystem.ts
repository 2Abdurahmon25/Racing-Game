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

export class ReplayRecorder {
  private readonly maxFrames: number;
  private readonly minStepSec: number;
  private frames: ReplayFrame[] = [];
  private lastRecordTime = -Infinity;

  constructor(maxFrames = 900, sampleRateHz = 30) {
    this.maxFrames = maxFrames;
    this.minStepSec = 1 / sampleRateHz;
  }

  clear(): void {
    this.frames = [];
    this.lastRecordTime = -Infinity;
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
    if (!force && time - this.lastRecordTime < this.minStepSec) {
      return false;
    }
    this.lastRecordTime = time;

    const snapshot: ReplayFrame = {
      time,
      racers: racers.map((r) => ({
        id: r.id,
        x: r.x,
        z: r.z,
        yaw: r.yaw,
        steerAngle: r.steerAngle,
        wheelSpin: r.wheelSpin,
        bodyRoll: r.bodyRoll,
        bodyPitch: r.bodyPitch,
        isBoosting: r.isBoosting,
        inWater: r.inWater,
        speed: r.speed,
      })),
    };

    if (this.frames.length >= this.maxFrames) {
      this.frames.shift();
    }
    this.frames.push(snapshot);
    return true;
  }

  getFrameCount(): number {
    return this.frames.length;
  }

  getStartTime(): number {
    return this.frames.length > 0 ? this.frames[0].time : 0;
  }

  getEndTime(): number {
    return this.frames.length > 0 ? this.frames[this.frames.length - 1].time : 0;
  }

  getDuration(): number {
    if (this.frames.length < 2) return 0;
    return Math.max(0, this.getEndTime() - this.getStartTime());
  }

  getFrames(): readonly ReplayFrame[] {
    return this.frames;
  }

  sampleAtTime(queryTime: number): ReplayFrame | null {
    const n = this.frames.length;
    if (n === 0) return null;
    if (n === 1 || queryTime <= this.frames[0].time) return this.frames[0];
    if (queryTime >= this.frames[n - 1].time) return this.frames[n - 1];

    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.frames[mid].time <= queryTime) lo = mid;
      else hi = mid;
    }

    const a = this.frames[lo];
    const b = this.frames[hi];
    const span = Math.max(1e-5, b.time - a.time);
    const t = Math.max(0, Math.min(1, (queryTime - a.time) / span));

    const bById = new Map<string, ReplayRacerPose>();
    for (const r of b.racers) bById.set(r.id, r);

    return {
      time: lerp(a.time, b.time, t),
      racers: a.racers.map((ra) => {
        const rb = bById.get(ra.id);
        if (!rb) return ra;
        return {
          id: ra.id,
          x: lerp(ra.x, rb.x, t),
          z: lerp(ra.z, rb.z, t),
          yaw: lerpAngle(ra.yaw, rb.yaw, t),
          steerAngle: lerp(ra.steerAngle, rb.steerAngle, t),
          wheelSpin: lerp(ra.wheelSpin, rb.wheelSpin, t),
          bodyRoll: lerp(ra.bodyRoll, rb.bodyRoll, t),
          bodyPitch: lerp(ra.bodyPitch, rb.bodyPitch, t),
          isBoosting: t < 0.5 ? ra.isBoosting : rb.isBoosting,
          inWater: t < 0.5 ? ra.inWater : rb.inWater,
          speed: lerp(ra.speed, rb.speed, t),
        };
      }),
    };
  }
}
