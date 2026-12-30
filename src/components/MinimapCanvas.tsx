import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { MinimapRacerDot, MinimapTrackData } from '../game/desertScene';

export interface MinimapHandle {
  drawRacers: (dots: readonly MinimapRacerDot[]) => void;
}

interface MinimapCanvasProps {
  trackData: MinimapTrackData | null;
  mapName?: string;
  lengthLabel?: string;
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

const LOGICAL_W = 188;
const LOGICAL_H = 148;

function renderStaticTrackLayer(
  ctx: CanvasRenderingContext2D,
  trackData: MinimapTrackData,
  bounds: MinimapBounds,
): void {
  const { minX, minZ, scale, padX, padZ } = bounds;
  const toX = (wx: number) => padX + (wx - minX) * scale;
  const toY = (wz: number) => padZ + (wz - minZ) * scale;

  ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 8;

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
    ctx.lineWidth = 8.5;
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.stroke();

    ctx.shadowBlur = 0;
    traceLoop();
    ctx.lineWidth = 5.2;
    ctx.strokeStyle = 'rgba(44, 52, 66, 0.92)';
    ctx.stroke();
  }
  ctx.restore();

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
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(18, 24, 34, 0.9)';
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.82)';
      ctx.stroke();
    }
  }

  if (trackData.shortcutPath.length > 1) {
    ctx.beginPath();
    ctx.setLineDash([3, 3]);
    trackData.shortcutPath.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
      else ctx.lineTo(toX(pt.x), toY(pt.z));
    });
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (trackData.stunts && trackData.stunts.length > 0) {
    for (const st of trackData.stunts) {
      const sx = toX(st.x);
      const sy = toY(st.z);
      ctx.beginPath();
      ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = st.kind === 'twisted-ribbon' ? 'rgba(192, 132, 252, 0.85)' : 'rgba(56, 189, 248, 0.85)';
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.stroke();
    }
  }

  if (trackData.boostPads && trackData.boostPads.length > 0) {
    for (const bp of trackData.boostPads) {
      ctx.fillStyle = 'rgba(251, 146, 60, 0.95)';
      ctx.fillRect(toX(bp.x) - 2.2, toY(bp.z) - 2.2, 4.4, 4.4);
    }
  }

  if (trackData.mainLoop.length > 1) {
    const s0 = trackData.mainLoop[0];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(toX(s0.x) - 3.5, toY(s0.z) - 1.5, 7, 3);
  }
}

function drawDynamicFrame(
  canvas: HTMLCanvasElement | null,
  staticCache: HTMLCanvasElement | null,
  bounds: MinimapBounds,
  dots: readonly MinimapRacerDot[],
  visible: boolean,
): void {
  if (!canvas || !visible) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

  if (staticCache) {
    ctx.drawImage(staticCache, 0, 0, LOGICAL_W, LOGICAL_H);
  }

  const { minX, minZ, scale, padX, padZ } = bounds;
  const toX = (wx: number) => padX + (wx - minX) * scale;
  const toY = (wz: number) => padZ + (wz - minZ) * scale;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    if (d.isPlayer || d.eliminated) continue;
    const dx = toX(d.x);
    const dy = toY(d.z);
    ctx.beginPath();
    ctx.arc(dx, dy, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#22d3ee' : '#fbbf24';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(12, 18, 28, 0.92)';
    ctx.stroke();
  }

  const player = dots.find((d) => d.isPlayer);
  if (player) {
    const px = toX(player.x);
    const py = toY(player.z);
    const angle = -(player.yaw ?? 0);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(6.0, 5.2);
    ctx.lineTo(0, 2.4);
    ctx.lineTo(-6.0, 5.2);
    ctx.closePath();
    ctx.fillStyle = '#f97316';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = '800 10px "Oxanium", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const labelX = px < LOGICAL_W - 34 ? px + 9 : px - 30;
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = '#fb923c';
    ctx.fillText('YOU', labelX, py);
    ctx.restore();
  }
}

export function MinimapCanvas({ trackData, mapName, lengthLabel, visible, refHandle }: MinimapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCacheRef = useRef<HTMLCanvasElement | null>(null);
  const boundsRef = useRef<MinimapBounds>({
    minX: 0,
    minZ: 0,
    scale: 1,
    padX: 16,
    padZ: 14,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    if (canvas) {
      canvas.width = Math.round(LOGICAL_W * dpr);
      canvas.height = Math.round(LOGICAL_H * dpr);
    }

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
    const padX = 22;
    const padZ = 16;
    const scale = Math.min((LOGICAL_W - padX * 2) / spanX, (LOGICAL_H - padZ * 2) / spanZ);
    const bounds: MinimapBounds = {
      minX,
      minZ,
      scale,
      padX: (LOGICAL_W - spanX * scale) * 0.5,
      padZ: (LOGICAL_H - spanZ * scale) * 0.5,
    };
    boundsRef.current = bounds;

    if (typeof document !== 'undefined') {
      const off = staticCacheRef.current ?? document.createElement('canvas');
      off.width = Math.round(LOGICAL_W * dpr);
      off.height = Math.round(LOGICAL_H * dpr);
      const offCtx = off.getContext('2d');
      if (offCtx) {
        offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderStaticTrackLayer(offCtx, trackData, bounds);
      }
      staticCacheRef.current = off;
    }

    drawDynamicFrame(canvas, staticCacheRef.current, bounds, [], visible);
  }, [trackData, visible]);

  useImperativeHandle(refHandle, () => ({
    drawRacers: (dots: readonly MinimapRacerDot[]) => {
      drawDynamicFrame(canvasRef.current, staticCacheRef.current, boundsRef.current, dots, visible);
    },
  }));

  if (!visible) return null;

  return (
    <div data-testid="hud-minimap" className="relative flex flex-col">
      <div className="relative">
        <canvas
          ref={canvasRef}
          width={LOGICAL_W}
          height={LOGICAL_H}
          className="block h-[126px] w-[160px] sm:h-[144px] sm:w-[184px]"
        />
        <div className="pointer-events-none absolute right-0.5 bottom-2 flex flex-col items-center gap-0.5 text-white">
          <span className="hud-shadow font-display text-[11px] leading-none font-bold tracking-wider">N</span>
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-white/75 bg-[#0f1520]/65 backdrop-blur-sm">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
              <polygon points="8,2 11.4,12.2 8,9.8 4.6,12.2" fill="#ffffff" />
            </svg>
          </div>
        </div>
      </div>

      {mapName && (
        <div className="hud-shadow mt-0.5 flex items-center gap-1.5 text-xs font-bold tracking-[0.08em] text-slate-100/95 uppercase">
          <span className="max-w-[148px] truncate">{mapName}</span>
          {lengthLabel && (
            <>
              <span className="text-white/45">·</span>
              <span className="font-display text-slate-200/90">{lengthLabel}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
