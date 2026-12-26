import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { MinimapRacerDot, MinimapTrackData } from '../game/desertScene';

export interface MinimapHandle {
  drawRacers: (dots: readonly MinimapRacerDot[]) => void;
}

interface MinimapCanvasProps {
  trackData: MinimapTrackData | null;
  visible: boolean;
  refHandle: React.RefObject<MinimapHandle | null>;
}

export function MinimapCanvas({ trackData, visible, refHandle }: MinimapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boundsRef = useRef<{ minX: number; minZ: number; scale: number; padX: number; padZ: number }>({
    minX: 0,
    minZ: 0,
    scale: 1,
    padX: 12,
    padZ: 12,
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
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const pad = 12;
    const size = 128;
    const inner = size - pad * 2;
    const scale = Math.min(inner / spanX, inner / spanZ);
    boundsRef.current = {
      minX,
      minZ,
      scale,
      padX: (size - spanX * scale) * 0.5,
      padZ: (size - spanZ * scale) * 0.5,
    };
      const drawTrack = (dots: readonly MinimapRacerDot[]) => {
      const canvas = canvasRef.current;
      if (!canvas || !trackData || !visible) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { minX, minZ, scale, padX, padZ } = boundsRef.current;
      const toX = (wx: number) => padX + (wx - minX) * scale;
      const toY = (wz: number) => padZ + (wz - minZ) * scale;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Main circuit outline
      if (trackData.mainLoop.length > 1) {
        ctx.beginPath();
        trackData.mainLoop.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
          else ctx.lineTo(toX(pt.x), toY(pt.z));
        });
        ctx.closePath();
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = 'rgba(216, 221, 232, 0.42)';
        ctx.stroke();
      }

      // Inside shortcut
      if (trackData.shortcutPath.length > 1) {
        ctx.beginPath();
        ctx.setLineDash([3, 3]);
        trackData.shortcutPath.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
          else ctx.lineTo(toX(pt.x), toY(pt.z));
        });
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255, 170, 0, 0.72)';
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Start/finish marker
      if (trackData.mainLoop.length > 0) {
        const s0 = trackData.mainLoop[0];
        ctx.fillStyle = '#3ef8ff';
        ctx.fillRect(toX(s0.x) - 3, toY(s0.z) - 3, 6, 6);
      }

      // AI dots first, player dot on top
      for (const d of dots) {
        if (d.isPlayer || d.eliminated) continue;
        ctx.beginPath();
        ctx.arc(toX(d.x), toY(d.z), 3, 0, Math.PI * 2);
        ctx.fillStyle = '#94a3b8';
        ctx.fill();
      }
      const player = dots.find((d) => d.isPlayer);
      if (player) {
        ctx.beginPath();
        ctx.arc(toX(player.x), toY(player.z), 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ff6414';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#ece8e1';
        ctx.stroke();
      }
    };
    drawTrack([]);
  }, [trackData, visible]);

  useImperativeHandle(refHandle, () => ({
    drawRacers: (dots: readonly MinimapRacerDot[]) => {
      const canvas = canvasRef.current;
      if (!canvas || !trackData || !visible) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { minX, minZ, scale, padX, padZ } = boundsRef.current;
      const toX = (wx: number) => padX + (wx - minX) * scale;
      const toY = (wz: number) => padZ + (wz - minZ) * scale;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (trackData.mainLoop.length > 1) {
        ctx.beginPath();
        trackData.mainLoop.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
          else ctx.lineTo(toX(pt.x), toY(pt.z));
        });
        ctx.closePath();
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = 'rgba(216, 221, 232, 0.42)';
        ctx.stroke();
      }

      if (trackData.shortcutPath.length > 1) {
        ctx.beginPath();
        ctx.setLineDash([3, 3]);
        trackData.shortcutPath.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
          else ctx.lineTo(toX(pt.x), toY(pt.z));
        });
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255, 170, 0, 0.72)';
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (trackData.mainLoop.length > 0) {
        const s0 = trackData.mainLoop[0];
        ctx.fillStyle = '#3ef8ff';
        ctx.fillRect(toX(s0.x) - 3, toY(s0.z) - 3, 6, 6);
      }

      for (const d of dots) {
        if (d.isPlayer || d.eliminated) continue;
        ctx.beginPath();
        ctx.arc(toX(d.x), toY(d.z), 3, 0, Math.PI * 2);
        ctx.fillStyle = '#94a3b8';
        ctx.fill();
      }
      const player = dots.find((d) => d.isPlayer);
      if (player) {
        ctx.beginPath();
        ctx.arc(toX(player.x), toY(player.z), 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ff6414';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#ece8e1';
        ctx.stroke();
      }
    },
  }));

  if (!visible) return null;

  return (
    <div
      data-testid="hud-minimap"
      className="rounded-xl border border-white/15 bg-[#0a0e16]/78 p-1.5 shadow-lg"
    >
      <canvas ref={canvasRef} width={128} height={128} className="h-24 w-24 sm:h-28 sm:w-28" />
    </div>
  );
}
