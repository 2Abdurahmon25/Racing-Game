import React from 'react';
import { InputState } from '../game/raceLogic';

interface MobileControlsProps {
  onTouchInput: (partial: Partial<InputState>) => void;
}

export function MobileControls({ onTouchInput }: MobileControlsProps) {
  const bindHold = (down: Partial<InputState>, up: Partial<InputState>) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      onTouchInput(down);
    },
    onPointerUp: () => onTouchInput(up),
    onPointerLeave: () => onTouchInput(up),
    onPointerCancel: () => onTouchInput(up),
  });

  return (
    <div
      data-testid="mobile-controls"
      className="pointer-events-auto flex items-end justify-between gap-2 [@media(pointer:fine)_and_(min-width:768px)]:hidden"
    >
      <div className="flex gap-1.5 sm:gap-2">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Steer left"
          {...bindHold({ left: true }, { left: false })}
          className="flex h-12 w-12 touch-none items-center justify-center rounded-xl border border-white/20 bg-black/60 text-xl font-bold text-[#d8dde8] active:scale-95 sm:h-14 sm:w-14 sm:text-2xl"
        >
          &larr;
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Steer right"
          {...bindHold({ right: true }, { right: false })}
          className="flex h-12 w-12 touch-none items-center justify-center rounded-xl border border-white/20 bg-black/60 text-xl font-bold text-[#d8dde8] active:scale-95 sm:h-14 sm:w-14 sm:text-2xl"
        >
          &rarr;
        </button>
      </div>
      <div className="flex gap-1.5 sm:gap-2">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Handbrake drift"
          {...bindHold({ handbrake: true }, { handbrake: false })}
          className="flex h-12 w-12 touch-none items-center justify-center rounded-xl border border-amber-400/50 bg-amber-950/75 text-xs font-extrabold tracking-wider text-amber-100 active:scale-95 sm:h-14 sm:w-14"
        >
          DRF
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Brake or reverse"
          {...bindHold({ backward: true }, { backward: false })}
          className="flex h-12 w-12 touch-none items-center justify-center rounded-xl border border-rose-400/50 bg-rose-950/75 text-xs font-extrabold tracking-wider text-rose-100 active:scale-95 sm:h-14 sm:w-14"
        >
          BRK
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Nitro boost"
          {...bindHold({ boost: true, forward: true }, { boost: false, forward: false })}
          className="flex h-12 touch-none items-center justify-center rounded-xl border border-cyan-300/60 bg-cyan-500/80 px-3 text-xs font-extrabold tracking-wider text-slate-950 active:scale-95 sm:h-14 sm:px-4 sm:text-sm"
        >
          NITRO
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Accelerate"
          {...bindHold({ forward: true }, { forward: false })}
          className="flex h-12 w-14 touch-none items-center justify-center rounded-xl bg-[#ff6414] text-xs font-extrabold tracking-wider text-[#ece8e1] active:scale-95 sm:h-14 sm:w-16 sm:text-sm"
        >
          GAS
        </button>
      </div>
    </div>
  );
}
