import { PerformanceMetrics } from '../types';

export interface ExtraPerfStats {
  triangles: number;
  geometryBytes: number;
  textureBytes: number;
  activeInstances: number;
  uniqueMaterials: number;
  shadowUpdates: number;
  lodSummary: string;
}

export class PerfMonitor {
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;
  private smoothedSimMs = 0.5;
  private drawCalls = 0;
  private triangles = 0;
  private geometryBytes = 0;
  private textureBytes = 0;
  private activeInstances = 0;
  private uniqueMaterials = 0;
  private shadowUpdates = 0;
  private lodSummary = '0/0/0';
  private readonly frameHistory = new Float32Array(120);
  private readonly sortScratch = new Float32Array(120);
  private historyIdx = 0;
  private historyCount = 0;
  private longFrameCount = 0;
  private readonly cachedMetrics: PerformanceMetrics = {
    fps: 60,
    frameTimeMs: 16.6,
    simTimeMs: 0.5,
    drawCalls: 0,
    triangles: 0,
    geometryMb: 0,
    textureMb: 0,
    activeInstances: 0,
    uniqueMaterials: 0,
    shadowUpdates: 0,
    lodSummary: '0/0/0',
  };

  recordFrame(
    frameTimeMs: number,
    simTimeMs: number,
    drawCalls: number,
    extra?: ExtraPerfStats,
  ): void {
    const safeFrame = Math.max(0.5, Math.min(500, frameTimeMs));
    this.frameHistory[this.historyIdx] = safeFrame;
    this.historyIdx = (this.historyIdx + 1) % this.frameHistory.length;
    if (this.historyCount < this.frameHistory.length) this.historyCount++;
    if (safeFrame > 50) this.longFrameCount++;

    const instantFps = Math.min(240, 1000 / safeFrame);
    const alpha = 0.14;
    this.smoothedFps += (instantFps - this.smoothedFps) * alpha;
    this.smoothedFrameMs += (safeFrame - this.smoothedFrameMs) * alpha;
    this.smoothedSimMs += (Math.max(0, simTimeMs) - this.smoothedSimMs) * alpha;
    this.drawCalls = drawCalls;
    if (extra) {
      this.triangles = extra.triangles;
      this.geometryBytes = extra.geometryBytes;
      this.textureBytes = extra.textureBytes;
      this.activeInstances = extra.activeInstances;
      this.uniqueMaterials = extra.uniqueMaterials;
      this.shadowUpdates = extra.shadowUpdates;
      this.lodSummary = extra.lodSummary;
    }
  }

  getP95FrameMs(): number {
    if (this.historyCount === 0) return 16.6;
    const slice = this.sortScratch.subarray(0, this.historyCount);
    for (let i = 0; i < this.historyCount; i++) slice[i] = this.frameHistory[i];
    slice.sort();
    const idx = Math.min(this.historyCount - 1, Math.floor(this.historyCount * 0.95));
    return Number(slice[idx].toFixed(1));
  }

  getLongFrameCount(): number {
    return this.longFrameCount;
  }

  getMetrics(): PerformanceMetrics {
    const m = this.cachedMetrics;
    m.fps = Math.round(this.smoothedFps);
    m.frameTimeMs = Number(this.smoothedFrameMs.toFixed(1));
    m.simTimeMs = Number(this.smoothedSimMs.toFixed(2));
    m.drawCalls = this.drawCalls;
    m.triangles = this.triangles;
    m.geometryMb = Number((this.geometryBytes / (1024 * 1024)).toFixed(2));
    m.textureMb = Number((this.textureBytes / (1024 * 1024)).toFixed(2));
    m.activeInstances = this.activeInstances;
    m.uniqueMaterials = this.uniqueMaterials;
    m.shadowUpdates = this.shadowUpdates;
    m.lodSummary = this.lodSummary;
    return m;
  }
}
