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
      className="hud-glass max-w-[340px] whitespace-pre-line rounded-lg px-2.5 py-1.5 text-right font-mono text-[10px] leading-snug font-semibold text-cyan-200 sm:max-w-none sm:text-[11px]"
    >
      {'60 FPS · 16.6 ms · 0 calls\n0 tris · G 0.0MB · T 0.0MB · 0 inst'}
    </div>
  );
}
