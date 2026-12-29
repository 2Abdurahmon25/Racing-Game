import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { MinimapRacerDot, MinimapTrackData } from '../game/desertScene';

export interface MinimapHandle {
  drawRacers: (dots: readonly MinimapRacerDot[]) => void;
}

interface MinimapCanvasProps {
  trackData: MinimapTrackData | null;
  mapName?: string;
  visible: boolean;
  refHandle: React.RefObject<MinimapHandle | null>;
}

interface MinimapBounds {
  minX: number;
  minZ: number;
  scale: number;
  padX: number;
  padZ: number;
}

function drawMinimapFrame(
  canvas: HTMLCanvasElement | null,
  trackData: MinimapTrackData | null,
  bounds: MinimapBounds,
  dots: readonly MinimapRacerDot[],
  visible: boolean,
): void {
  if (!canvas || !trackData || !visible) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const { minX, minZ, scale, padX, padZ } = bounds;
  const toX = (wx: number) => padX + (wx - minX) * scale;
  const toY = (wz: number) => padZ + (wz - minZ) * scale;

  ctx.clearRect(0, 0, w, h);

  // Subtle tactical grid overlay
  ctx.beginPath();
  const gridStep = 18;
  for (let gx = gridStep; gx < w; gx += gridStep) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
  }
  for (let gy = gridStep; gy < h; gy += gridStep) {
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
  }
  ctx.lineWidth = 0.75;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.stroke();

  // Main circuit — crisp outer border + darker inner asphalt ribbon
  if (trackData.mainLoop.length > 1) {
    const traceLoop = () => {
      ctx.beginPath();
      trackData.mainLoop.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
        else ctx.lineTo(toX(pt.x), toY(pt.z));
      });
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    traceLoop();
    ctx.lineWidth = 7.5;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.44)';
    ctx.stroke();

    traceLoop();
    ctx.lineWidth = 4.6;
    ctx.strokeStyle = 'rgba(42, 48, 58, 0.9)';
    ctx.stroke();
  }

  // 360° circular drive-around roundabouts
  if (trackData.roundabouts && trackData.roundabouts.length > 0) {
    for (const rb of trackData.roundabouts) {
      const cx = toX(rb.x);
      const cy = toY(rb.z);
      const outerR = Math.max(4.5, rb.outerRadius * scale);
      const innerR = Math.max(2, rb.islandRadius * scale);
      const midR = (outerR + innerR) * 0.5;
      const ringW = Math.max(2.6, outerR - innerR);

      ctx.beginPath();
      ctx.arc(cx, cy, midR, 0, Math.PI * 2);
      ctx.lineWidth = ringW;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.48)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.fillStyle = '#121822';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.lineWidth = 0.85;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.stroke();
    }
  }

  // Alternate inside shortcut line
  if (trackData.shortcutPath.length > 1) {
    ctx.beginPath();
    ctx.setLineDash([3, 3]);
    trackData.shortcutPath.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
      else ctx.lineTo(toX(pt.x), toY(pt.z));
    });
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(245, 193, 71, 0.72)';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Start/finish subtle tick bar
  if (trackData.mainLoop.length > 1) {
    const s0 = trackData.mainLoop[0];
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(toX(s0.x) - 3.5, toY(s0.z) - 1.5, 7, 3);
  }

  // AI racers — cyan dots matching reference HUD
  for (const d of dots) {
    if (d.isPlayer || d.eliminated) continue;
    const dx = toX(d.x);
    const dy = toY(d.z);
    ctx.beginPath();
    ctx.arc(dx, dy, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#22d3ee';
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(12, 18, 28, 0.9)';
    ctx.stroke();
  }

  // Player — directional orange arrow/chevron with crisp white outline
  const player = dots.find((d) => d.isPlayer);
  if (player) {
    const px = toX(player.x);
    const py = toY(player.z);
    // In world coords, yaw=0 faces -Z (up on minimap), positive yaw turns left (CCW)
    const angle = -(player.yaw ?? 0);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);

    // Subtle soft glow ring
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 106, 26, 0.25)';
    ctx.fill();

    // Directional marker arrow
    ctx.beginPath();
    ctx.moveTo(0, -6.8);
    ctx.lineTo(4.8, 4.6);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.8, 4.6);
    ctx.closePath();
    ctx.fillStyle = '#ff6a1a';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }
}

export function MinimapCanvas({ trackData, mapName, visible, refHandle }: MinimapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boundsRef = useRef<MinimapBounds>({
    minX: 0,
    minZ: 0,
    scale: 1,
    padX: 16,
    padZ: 14,
  });

  useEffect(() => {
    if (!trackData || trackData.mainLoop.length === 0) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const pt of trackData.mainLoop) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }
    for (const pt of trackData.shortcutPath) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }
    if (trackData.roundabouts) {
      for (const rb of trackData.roundabouts) {
        if (rb.x - rb.outerRadius < minX) minX = rb.x - rb.outerRadius;
        if (rb.x + rb.outerRadius > maxX) maxX = rb.x + rb.outerRadius;
        if (rb.z - rb.outerRadius < minZ) minZ = rb.z - rb.outerRadius;
        if (rb.z + rb.outerRadius > maxZ) maxZ = rb.z + rb.outerRadius;
      }
    }
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const cw = 188;
    const ch = 136;
    const padX = 18;
    const padZ = 14;
    const scale = Math.min((cw - padX * 2) / spanX, (ch - padZ * 2) / spanZ);
    boundsRef.current = {
      minX,
      minZ,
      scale,
      padX: (cw - spanX * scale) * 0.5,
      padZ: (ch - spanZ * scale) * 0.5,
    };
    drawMinimapFrame(canvasRef.current, trackData, boundsRef.current, [], visible);
  }, [trackData, visible]);

  useImperativeHandle(refHandle, () => ({
    drawRacers: (dots: readonly MinimapRacerDot[]) => {
      drawMinimapFrame(canvasRef.current, trackData, boundsRef.current, dots, visible);
    },
  }));

  if (!visible) return null;

  return (
    <div
      data-testid="hud-minimap"
      className="relative overflow-hidden rounded-xl border border-white/16 bg-[#141a24]/82 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-md"
    >
      <canvas
        ref={canvasRef}
        width={188}
        height={136}
        className="block h-[112px] w-[156px] sm:h-[132px] sm:w-[184px]"
      />

      {/* North compass badge (bottom-right) */}
      <div className="pointer-events-none absolute right-2.5 bottom-7 flex flex-col items-center gap-0.5 text-slate-200/90">
        <span className="font-display text-[9px] leading-none font-bold tracking-wider">N</span>
        <div className="flex h-5 w-5 items-center justify-center rounded-full border border-white/50 bg-[#0d121c]/80">
          <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden="true">
            <polygon points="8,2.2 11.4,12.2 8,9.8 4.6,12.2" fill="#f8fafc" />
          </svg>
        </div>
      </div>

      {/* Map name footer bar (bottom-left) */}
      {mapName && (
        <div className="border-t border-white/10 bg-[#0f141e]/68 px-2.5 py-1">
          <span className="block max-w-[140px] truncate text-[9px] font-semibold tracking-[0.12em] text-slate-200/90 uppercase">
            {mapName}
          </span>
        </div>
      )}
    </div>
  );
}
