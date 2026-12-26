import React from 'react';

interface PauseModalProps {
  hasReplay: boolean;
  onResume: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onRestart: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onEnterPhoto: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onStartReplay: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenGarage: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenSettings: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onExitToTitle: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function PauseModal({
  hasReplay,
  onResume,
  onRestart,
  onEnterPhoto,
  onStartReplay,
  onOpenGarage,
  onOpenSettings,
  onExitToTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-4">
      <div className="forza-panel flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl p-6 text-center">
        <h2 className="font-hud text-4xl font-extrabold tracking-wide text-[#d8dde8] italic">
          PAUSED
        </h2>
        <div className="flex w-full flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="forza-btn w-full cursor-pointer rounded-xl bg-[#ff6414] py-3 font-hud text-xl font-extrabold tracking-wider text-[#ece8e1] italic"
          >
            RESUME
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="forza-btn w-full cursor-pointer rounded-xl border border-white/20 bg-white/10 py-2.5 font-hud text-lg font-bold tracking-wider text-[#d8dde8] italic hover:bg-white/20"
          >
            RESTART
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onEnterPhoto}
              className="forza-btn cursor-pointer rounded-xl border border-white/20 bg-white/10 py-2 font-hud text-sm font-bold tracking-wider text-cyan-200 italic hover:bg-white/20"
            >
              PHOTO MODE
            </button>
            <button
              type="button"
              disabled={!hasReplay}
              onClick={onStartReplay}
              className="forza-btn cursor-pointer rounded-xl border border-white/20 bg-white/10 py-2 font-hud text-sm font-bold tracking-wider text-amber-200 italic hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              REPLAY
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenGarage}
              className="forza-btn cursor-pointer rounded-xl border border-white/20 bg-white/10 py-2.5 font-hud text-base font-bold tracking-wider text-amber-300/90 italic hover:bg-white/20"
            >
              3D GARAGE
            </button>
            <button
              type="button"
              data-testid="pause-settings-btn"
              onClick={onOpenSettings}
              className="forza-btn cursor-pointer rounded-xl border border-white/20 bg-white/10 py-2.5 font-hud text-base font-bold tracking-wider text-slate-200 italic hover:bg-white/20"
            >
              SETTINGS
            </button>
          </div>
          <button
            type="button"
            onClick={onExitToTitle}
            className="forza-btn w-full cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 font-hud text-base font-bold tracking-wider text-slate-300 italic hover:bg-white/15"
          >
            CHANGE MAP
          </button>
        </div>
      </div>
    </div>
  );
}
