import React from 'react';

interface PerfOverlayProps {
  visible: boolean;
  textRef: React.RefObject<HTMLDivElement | null>;
}

export function PerfOverlay({ visible, textRef }: PerfOverlayProps) {
  if (!visible) return null;
  return (
    <div
      ref={textRef}
      data-testid="perf-overlay"
      className="hud-shadow max-w-[340px] whitespace-nowrap text-right font-mono text-[10px] leading-tight font-semibold tracking-wide text-slate-200/90 sm:max-w-none sm:text-[11px]"
    >
      {'60 FPS · 16.6 ms · 0 calls · LOD -'}
    </div>
  );
}
