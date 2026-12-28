import React, { useState } from 'react';
import { Camera, Pause, Play, X } from 'lucide-react';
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
          <div className="glass-panel pointer-events-auto rounded-2xl px-4 py-3">
            <span className="text-[10px] font-semibold tracking-[0.2em] text-amber-300/90 uppercase">
              Photo Studio
            </span>
            <h2 className="font-display text-xl font-bold text-white">Free Camera</h2>
            <p className="text-[11px] text-slate-300">Drag to orbit · Scroll to zoom</p>
          </div>
          <button
            type="button"
            onClick={onExitPhoto}
            className="glass-btn pointer-events-auto flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            <X className="h-4 w-4" />
            Exit Photo
          </button>
        </div>

        <div className="flex justify-center">
          <div className="glass-panel pointer-events-auto flex flex-wrap items-center gap-4 rounded-2xl px-5 py-3">
            <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-200">
              <span className="font-display">FOV {fov}°</span>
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
                className="w-32"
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
              className="glass-btn-primary font-display flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2 text-xs font-extrabold tracking-wider uppercase"
            >
              <Camera className="h-4 w-4" />
              {capturedToast ? 'PNG Saved' : 'Capture PNG'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      <div className="flex items-start justify-between">
        <div className="glass-panel pointer-events-auto rounded-2xl px-4 py-2.5">
          <span className="text-[10px] font-semibold tracking-[0.2em] text-cyan-300 uppercase">
            Instant Replay
          </span>
          <div className="font-display text-lg font-bold text-white">30 Hz Playback</div>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onEnterPhotoFromReplay}
            className="glass-btn flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-amber-200"
          >
            <Camera className="h-3.5 w-3.5" />
            Photo Mode
          </button>
          <button
            type="button"
            onClick={onExitReplay}
            className="glass-btn flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <X className="h-3.5 w-3.5" />
            Exit
          </button>
        </div>
      </div>

      <div className="flex justify-center">
        <div className="glass-panel pointer-events-auto flex w-full max-w-3xl flex-col gap-2.5 rounded-2xl p-4">
          <div className="flex items-center gap-3">
            <input
              ref={scrubRef}
              type="range"
              min={0}
              max={1000}
              defaultValue={0}
              aria-label="Replay timeline scrubber"
              onChange={(e) => onReplayScrub(Number(e.target.value) / 1000)}
              className="flex-1"
            />
            <span ref={timeLabelRef} className="font-display min-w-[78px] text-right text-xs font-bold text-slate-200">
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
                className="glass-btn-primary font-display flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-extrabold uppercase"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              {[0.5, 1, 2].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    setSpeed(sp);
                    onReplaySpeed(sp);
                  }}
                  className={`font-display cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold ${
                    speed === sp ? 'glass-card-active text-amber-200' : 'glass-card text-slate-300'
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
                  className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold ${
                    angle === cam.id
                      ? 'border border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                      : 'glass-card text-slate-300'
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
