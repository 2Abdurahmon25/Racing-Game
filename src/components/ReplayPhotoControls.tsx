import React, { useState } from 'react';
import { GamePhase, ReplayCameraAngle } from '../game/types';

interface ReplayPhotoControlsProps {
  phase: GamePhase;
  scrubRef: React.RefObject<HTMLInputElement | null>;
  timeLabelRef: React.RefObject<HTMLSpanElement | null>;
  onToggleReplayPlay: (playing: boolean) => void;
  onReplaySpeed: (speed: number) => void;
  onReplayScrub: (norm: number) => void;
  onReplayAngle: (angle: ReplayCameraAngle) => void;
  onEnterPhotoFromReplay: () => void;
  onExitReplay: () => void;
  onPhotoFovChange: (fov: number) => void;
  onCapturePhoto: () => void;
  onExitPhoto: () => void;
}

const REPLAY_ANGLES: Array<{ id: ReplayCameraAngle; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'trackside', label: 'Trackside' },
  { id: 'hood', label: 'Hood' },
];

export function ReplayPhotoControls({
  phase,
  scrubRef,
  timeLabelRef,
  onToggleReplayPlay,
  onReplaySpeed,
  onReplayScrub,
  onReplayAngle,
  onEnterPhotoFromReplay,
  onExitReplay,
  onPhotoFovChange,
  onCapturePhoto,
  onExitPhoto,
}: ReplayPhotoControlsProps) {
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [angle, setAngle] = useState<ReplayCameraAngle>('chase');
  const [fov, setFov] = useState(48);
  const [capturedToast, setCapturedToast] = useState(false);

  if (phase !== 'replay' && phase !== 'photo') return null;

  if (phase === 'photo') {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
        <div className="flex items-start justify-between">
          <div className="forza-panel pointer-events-auto rounded-xl px-4 py-2.5">
            <span className="text-[11px] font-bold tracking-[0.22em] text-amber-300 uppercase">
              Photo Studio
            </span>
            <h2 className="font-hud text-2xl font-extrabold text-[#d8dde8] italic">
              FREE CAMERA CAPTURE
            </h2>
            <p className="text-xs text-slate-300">
              Drag to orbit around your car · Scroll wheel to zoom
            </p>
          </div>
          <button
            type="button"
            onClick={onExitPhoto}
            className="forza-btn pointer-events-auto cursor-pointer rounded-xl border border-white/20 bg-black/70 px-4 py-2.5 font-hud text-base font-bold tracking-wider text-[#d8dde8] italic hover:bg-black/90"
          >
            EXIT PHOTO
          </button>
        </div>

        <div className="flex justify-center">
          <div className="forza-panel pointer-events-auto flex flex-wrap items-center gap-4 rounded-2xl px-5 py-3">
            <label className="flex items-center gap-2.5 text-xs font-bold tracking-wider text-slate-200 uppercase">
              <span>LENS FOV {fov}°</span>
              <input
                type="range"
                min={28}
                max={82}
                value={fov}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setFov(next);
                  onPhotoFovChange(next);
                }}
                className="w-32 accent-[#ff6414]"
              />
            </label>
            <button
              type="button"
              data-testid="photo-capture-btn"
              onClick={() => {
                onCapturePhoto();
                setCapturedToast(true);
                window.setTimeout(() => setCapturedToast(false), 1800);
              }}
              className="forza-btn cursor-pointer rounded-xl bg-[#ff6414] px-5 py-2 font-hud text-lg font-extrabold tracking-wider text-[#ece8e1] italic hover:bg-[#ff7a33]"
            >
              {capturedToast ? 'PNG SAVED!' : 'CAPTURE PNG'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      <div className="flex items-start justify-between">
        <div className="forza-panel pointer-events-auto rounded-xl px-4 py-2">
          <span className="text-[11px] font-bold tracking-[0.22em] text-cyan-300 uppercase">
            Instant Replay
          </span>
          <div className="font-hud text-xl font-extrabold text-[#d8dde8] italic">
            30HZ TELEMETRY PLAYBACK
          </div>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onEnterPhotoFromReplay}
            className="forza-btn cursor-pointer rounded-xl border border-white/20 bg-black/70 px-4 py-2 font-hud text-base font-bold tracking-wider text-amber-300 italic hover:bg-black/90"
          >
            PHOTO MODE
          </button>
          <button
            type="button"
            onClick={onExitReplay}
            className="forza-btn cursor-pointer rounded-xl border border-white/20 bg-black/70 px-4 py-2 font-hud text-base font-bold tracking-wider text-[#d8dde8] italic hover:bg-black/90"
          >
            EXIT REPLAY
          </button>
        </div>
      </div>

      <div className="flex justify-center">
        <div className="forza-panel pointer-events-auto flex w-full max-w-3xl flex-col gap-2.5 rounded-2xl p-4">
          <div className="flex items-center gap-3">
            <input
              ref={scrubRef}
              type="range"
              min={0}
              max={1000}
              defaultValue={0}
              aria-label="Replay timeline scrubber"
              onChange={(e) => {
                onReplayScrub(Number(e.target.value) / 1000);
              }}
              className="flex-1 accent-[#ff6414]"
            />
            <span
              ref={timeLabelRef}
              className="font-hud min-w-[74px] text-right text-sm font-bold text-slate-200"
            >
              0.0s / 0.0s
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !playing;
                  setPlaying(next);
                  onToggleReplayPlay(next);
                }}
                className="forza-btn cursor-pointer rounded-lg bg-[#ff6414] px-4 py-1.5 font-hud text-base font-extrabold tracking-wider text-[#ece8e1] italic"
              >
                {playing ? 'PAUSE' : 'PLAY'}
              </button>
              {[0.5, 1, 2].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    setSpeed(sp);
                    onReplaySpeed(sp);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold ${
                    speed === sp
                      ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                      : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {REPLAY_ANGLES.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => {
                    setAngle(cam.id);
                    onReplayAngle(cam.id);
                  }}
                  className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-bold tracking-wider uppercase ${
                    angle === cam.id
                      ? 'border-cyan-300 bg-cyan-400/20 text-cyan-200'
                      : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
