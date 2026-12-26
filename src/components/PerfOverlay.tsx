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
      className="max-w-[144px] rounded-lg border border-white/15 bg-[#0a0e16]/80 px-2 py-0.5 text-right font-mono text-[10px] font-semibold text-cyan-200 shadow sm:max-w-none sm:px-2.5 sm:py-1 sm:text-[11px]"
    >
      60 FPS · 16.6 ms · 0 calls
    </div>
  );
}
