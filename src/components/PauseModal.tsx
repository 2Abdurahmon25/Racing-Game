import React, { useRef } from 'react';
import { Camera, Film, Home, Play, RotateCcw, Settings, Wrench } from 'lucide-react';
import { useModalFocus } from '../hooks/useModalFocus';

interface PauseModalProps {
  hasReplay: boolean;
  cameraPresetLabel?: string;
  onResume: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onRestart: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onCycleCamera?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onEnterPhoto: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onStartReplay: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenGarage: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenSettings: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onExitToTitle: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function PauseModal({
  hasReplay,
  cameraPresetLabel,
  onResume,
  onRestart,
  onCycleCamera,
  onEnterPhoto,
  onStartReplay,
  onOpenGarage,
  onOpenSettings,
  onExitToTitle,
}: PauseModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocus(dialogRef, {
    initialFocusSelector: '[data-resume="true"]',
    onClose: () => onResume({} as React.MouseEvent<HTMLButtonElement>),
  });

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Game Paused"
        tabIndex={-1}
        className="glass-panel-strong animate-glass-in flex w-full max-w-xs flex-col items-center gap-4 select-text rounded-2xl p-6 text-center"
      >
        <div>
          <span className="text-xs font-semibold tracking-[0.2em] text-amber-300/90 uppercase">
            Salmon Drift v5.0 · Paused
          </span>
          <h2 className="font-display mt-0.5 text-3xl font-bold tracking-tight text-white">
            Paused
          </h2>
        </div>

        <div className="flex w-full flex-col gap-2">
          <button
            type="button"
            data-resume="true"
            onClick={onResume}
            className="glass-btn-primary font-display flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold tracking-wider uppercase"
          >
            <Play className="h-4 w-4 fill-current" />
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="glass-btn flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restart Race
          </button>

          {onCycleCamera && (
            <button
              type="button"
              onClick={onCycleCamera}
              className="glass-btn flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold text-cyan-200"
            >
              <Camera className="h-3.5 w-3.5" />
              Camera: {cameraPresetLabel ?? 'Chase'}
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onEnterPhoto}
              className="glass-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold"
            >
              <Camera className="h-3.5 w-3.5 text-slate-300" />
              Photo
            </button>
            <button
              type="button"
              disabled={!hasReplay}
              onClick={onStartReplay}
              className="glass-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Film className="h-3.5 w-3.5 text-amber-300" />
              Replay
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenGarage}
              className="glass-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold"
            >
              <Wrench className="h-3.5 w-3.5 text-amber-300" />
              Garage
            </button>
            <button
              type="button"
              data-testid="pause-settings-btn"
              onClick={onOpenSettings}
              className="glass-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold"
            >
              <Settings className="h-3.5 w-3.5 text-slate-300" />
              Settings
            </button>
          </div>
          <button
            type="button"
            onClick={onExitToTitle}
            className="glass-btn flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-300"
          >
            <Home className="h-3.5 w-3.5" />
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
