import React, { useRef, useState } from 'react';
import {
  ChaseCameraPreset,
  DifficultyLevel,
  LocalPreferences,
} from '../game/types';

interface SettingsModalProps {
  prefs: LocalPreferences;
  onUpdatePrefs: React.Dispatch<React.SetStateAction<LocalPreferences>>;
  onExportSave: () => string;
  onImportSave: (rawJson: string) => Promise<{ ok: boolean; error?: string }>;
  onResetSave: () => Promise<void>;
  onClose: () => void;
}

const DIFFS: Array<{ id: DifficultyLevel; label: string }> = [
  { id: 'rookie', label: 'Rookie' },
  { id: 'pro', label: 'Pro' },
  { id: 'ace', label: 'Ace' },
  { id: 'legend', label: 'Legend' },
];

const CAM_PRESETS: Array<{ id: ChaseCameraPreset; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'far', label: 'Far Chase' },
  { id: 'hood', label: 'Hood Cam' },
];

export function SettingsModal({
  prefs,
  onUpdatePrefs,
  onExportSave,
  onImportSave,
  onResetSave,
  onClose,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [resetArmed, setResetArmed] = useState(false);

  const setAssist = (key: keyof LocalPreferences['assists'], value: boolean) => {
    onUpdatePrefs((prev) => ({
      ...prev,
      assists: { ...prev.assists, [key]: value },
    }));
  };

  const setAudio = <K extends keyof LocalPreferences['audio']>(
    key: K,
    value: LocalPreferences['audio'][K],
  ) => {
    onUpdatePrefs((prev) => ({
      ...prev,
      audio: { ...prev.audio, [key]: value },
    }));
  };

  const setUi = <K extends keyof LocalPreferences['ui']>(
    key: K,
    value: LocalPreferences['ui'][K],
  ) => {
    onUpdatePrefs((prev) => ({
      ...prev,
      ui: { ...prev.ui, [key]: value },
    }));
  };

  const handleDownloadBackup = () => {
    const json = onExportSave();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `salmon-drift-save-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatusMsg('Career save exported as JSON.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await onImportSave(text);
    setStatusMsg(res.ok ? 'Career save imported successfully.' : res.error ?? 'Invalid save file.');
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-label="Game Settings"
        className="forza-panel flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 overflow-hidden rounded-2xl p-5 sm:p-6"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <span className="text-[11px] font-bold tracking-[0.22em] text-amber-300/90 uppercase">
              Preferences &amp; Assists
            </span>
            <h2 className="font-hud text-3xl leading-none font-extrabold text-[#d8dde8] italic">
              SETTINGS
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="forza-btn cursor-pointer rounded-xl border border-white/20 bg-white/10 px-4 py-2 font-hud text-base font-bold tracking-wider text-[#d8dde8] italic hover:bg-white/20"
          >
            DONE
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {/* Driving Assists & AI */}
          <section className="rounded-xl border border-white/12 bg-white/4 p-3.5">
            <h3 className="text-xs font-bold tracking-[0.18em] text-amber-300 uppercase">
              Driving Assists &amp; AI Pace
            </h3>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  ['tractionControl', 'Traction Control'],
                  ['steeringAssist', 'Steering Assist'],
                  ['brakingAssist', 'Braking Assist'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs font-bold text-slate-200"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={prefs.assists[key]}
                    onChange={(e) => setAssist(key, e.target.checked)}
                    className="h-4 w-4 accent-[#ff6414]"
                  />
                </label>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-2 text-xs font-bold text-slate-300 uppercase">AI Difficulty:</span>
              {DIFFS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onUpdatePrefs((prev) => ({ ...prev, difficulty: d.id }))}
                  className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-bold uppercase ${
                    prefs.difficulty === d.id
                      ? 'border-[#ff6414] bg-[#ff6414]/25 text-[#d8dde8]'
                      : 'border-white/12 bg-white/5 text-slate-300'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </section>

          {/* Audio Channels */}
          <section className="rounded-xl border border-white/12 bg-white/4 p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-[0.18em] text-amber-300 uppercase">
                Audio Mixer
              </h3>
              <div className="flex items-center gap-3">
                <label className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-200">
                  <input
                    type="checkbox"
                    checked={prefs.audio.musicEnabled}
                    onChange={(e) => setAudio('musicEnabled', e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#ff6414]"
                  />
                  <span>Synth Music</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-200">
                  <input
                    type="checkbox"
                    checked={prefs.audio.muted}
                    onChange={(e) => setAudio('muted', e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#ff6414]"
                  />
                  <span>Mute All</span>
                </label>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  ['masterVolume', 'Master Volume'],
                  ['engineVolume', 'Engine & Exhaust'],
                  ['sfxVolume', 'Tires, Water & SFX'],
                  ['musicVolume', 'Music Level'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex flex-col gap-1 text-xs font-semibold text-slate-200">
                  <div className="flex justify-between">
                    <span>{label}</span>
                    <span className="text-amber-300">{Math.round(prefs.audio[key] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(prefs.audio[key] * 100)}
                    onChange={(e) => setAudio(key, Number(e.target.value) / 100)}
                    className="accent-[#ff6414]"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* HUD & Camera */}
          <section className="rounded-xl border border-white/12 bg-white/4 p-3.5">
            <h3 className="text-xs font-bold tracking-[0.18em] text-amber-300 uppercase">
              HUD &amp; Camera
            </h3>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span className="mr-1 text-xs font-bold text-slate-300 uppercase">Units:</span>
                {(['mph', 'kmh'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    data-testid={`unit-btn-${unit}`}
                    onClick={() => setUi('unitSystem', unit)}
                    className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-bold uppercase ${
                      prefs.ui.unitSystem === unit
                        ? 'border-[#ff6414] bg-[#ff6414]/25 text-[#d8dde8]'
                        : 'border-white/12 bg-white/5 text-slate-300'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="mr-1 text-xs font-bold text-slate-300 uppercase">Camera:</span>
                {CAM_PRESETS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setUi('cameraPreset', cam.id)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold uppercase ${
                      prefs.ui.cameraPreset === cam.id
                        ? 'border-cyan-300 bg-cyan-400/20 text-cyan-100'
                        : 'border-white/12 bg-white/5 text-slate-300'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs font-bold text-slate-200">
                <span>Show Track Minimap</span>
                <input
                  type="checkbox"
                  checked={prefs.ui.showMinimap}
                  onChange={(e) => setUi('showMinimap', e.target.checked)}
                  className="h-4 w-4 accent-[#ff6414]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs font-bold text-slate-200">
                <span>Show FPS / Telemetry Overlay</span>
                <input
                  type="checkbox"
                  checked={prefs.ui.showPerfOverlay}
                  onChange={(e) => setUi('showPerfOverlay', e.target.checked)}
                  className="h-4 w-4 accent-[#ff6414]"
                />
              </label>
            </div>
          </section>

          {/* Local Save Management */}
          <section className="rounded-xl border border-white/12 bg-white/4 p-3.5">
            <h3 className="text-xs font-bold tracking-[0.18em] text-amber-300 uppercase">
              Local Save Data
            </h3>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="forza-btn cursor-pointer rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold tracking-wider text-[#d8dde8] uppercase hover:bg-white/20"
              >
                Export JSON Save
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="forza-btn cursor-pointer rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold tracking-wider text-[#d8dde8] uppercase hover:bg-white/20"
              >
                Import JSON Save
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
              {!resetArmed ? (
                <button
                  type="button"
                  onClick={() => setResetArmed(true)}
                  className="ml-auto cursor-pointer rounded-lg border border-rose-400/40 bg-rose-950/50 px-3 py-2 text-xs font-bold tracking-wider text-rose-200 uppercase hover:bg-rose-900/60"
                >
                  Reset Progress
                </button>
              ) : (
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onResetSave();
                      setResetArmed(false);
                      setStatusMsg('Career progress reset to starter profile.');
                    }}
                    className="cursor-pointer rounded-lg bg-rose-600 px-3 py-2 text-xs font-extrabold tracking-wider text-white uppercase"
                  >
                    Confirm Wipe
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetArmed(false)}
                    className="cursor-pointer rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-slate-200 uppercase"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
            {statusMsg && <p className="mt-2 text-xs font-semibold text-cyan-200">{statusMsg}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
