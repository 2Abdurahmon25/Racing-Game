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

  recordFrame(
    frameTimeMs: number,
    simTimeMs: number,
    drawCalls: number,
    extra?: ExtraPerfStats,
  ): void {
    const safeFrame = Math.max(0.5, Math.min(500, frameTimeMs));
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

  getMetrics(): PerformanceMetrics {
    return {
      fps: Math.round(this.smoothedFps),
      frameTimeMs: Number(this.smoothedFrameMs.toFixed(1)),
      simTimeMs: Number(this.smoothedSimMs.toFixed(2)),
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      geometryMb: Number((this.geometryBytes / (1024 * 1024)).toFixed(2)),
      textureMb: Number((this.textureBytes / (1024 * 1024)).toFixed(2)),
      activeInstances: this.activeInstances,
      uniqueMaterials: this.uniqueMaterials,
      shadowUpdates: this.shadowUpdates,
      lodSummary: this.lodSummary,
    };
  }
}
