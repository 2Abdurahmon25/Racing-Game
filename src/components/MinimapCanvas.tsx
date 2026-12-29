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

  // Subtle glow drop behind track ribbon so borderless minimap stays crisp over any terrain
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

  // Alternate inside shortcut line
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

  // Start/finish marker bar
  if (trackData.mainLoop.length > 1) {
    const s0 = trackData.mainLoop[0];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(toX(s0.x) - 3.5, toY(s0.z) - 1.5, 7, 3);
  }

  // AI racers — cyan/sky dots (plus gold for trailing dots)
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

  // Player — directional orange arrow + crisp YOU label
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

    // Compact floating YOU tag beside player marker
    ctx.save();
    ctx.font = '800 9.5px "Oxanium", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const labelX = px < w - 34 ? px + 9 : px - 30;
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = '#fb923c';
    ctx.fillText('YOU', labelX, py);
    ctx.restore();
  }
}

export function MinimapCanvas({ trackData, mapName, lengthLabel, visible, refHandle }: MinimapCanvasProps) {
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
    const ch = 148;
    const padX = 22;
    const padZ = 16;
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
    <div data-testid="hud-minimap" className="relative flex flex-col">
      <div className="relative">
        <canvas
          ref={canvasRef}
          width={188}
          height={148}
          className="block h-[126px] w-[160px] sm:h-[144px] sm:w-[184px]"
        />
        {/* Crisp floating North compass rose (bottom-right) */}
        <div className="pointer-events-none absolute right-0.5 bottom-2 flex flex-col items-center gap-0.5 text-white">
          <span className="hud-shadow font-display text-[9px] leading-none font-bold tracking-wider">N</span>
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-white/75 bg-[#0f1520]/65 backdrop-blur-sm">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
              <polygon points="8,2 11.4,12.2 8,9.8 4.6,12.2" fill="#ffffff" />
            </svg>
          </div>
        </div>
      </div>

      {/* Clean floating map caption */}
      {mapName && (
        <div className="hud-shadow mt-0.5 flex items-center gap-1.5 text-[10px] font-bold tracking-[0.1em] text-slate-100/95 uppercase">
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
