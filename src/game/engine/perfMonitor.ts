import { PerformanceMetrics } from '../types';

export class PerfMonitor {
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;
  private smoothedSimMs = 0.5;
  private drawCalls = 0;

  recordFrame(frameTimeMs: number, simTimeMs: number, drawCalls: number): void {
    const safeFrame = Math.max(0.5, Math.min(500, frameTimeMs));
    const instantFps = Math.min(240, 1000 / safeFrame);
    const alpha = 0.14;
    this.smoothedFps += (instantFps - this.smoothedFps) * alpha;
    this.smoothedFrameMs += (safeFrame - this.smoothedFrameMs) * alpha;
    this.smoothedSimMs += (Math.max(0, simTimeMs) - this.smoothedSimMs) * alpha;
    this.drawCalls = drawCalls;
  }

  getMetrics(): PerformanceMetrics {
    return {
      fps: Math.round(this.smoothedFps),
      frameTimeMs: Number(this.smoothedFrameMs.toFixed(1)),
      simTimeMs: Number(this.smoothedSimMs.toFixed(2)),
      drawCalls: this.drawCalls,
    };
  }
}
