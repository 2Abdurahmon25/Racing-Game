import React, { useEffect, useRef, useState } from 'react';
import { Camera, Database, Gauge, Keyboard, Volume2, X } from 'lucide-react';
import { DEFAULT_KEY_BINDINGS, formatKeyCodeLabel } from '../game/storage/localSettings';
import {
  ChaseCameraPreset,
  DifficultyLevel,
  KeyBindings,
  LocalPreferences,
} from '../game/types';
import { useModalFocus } from '../hooks/useModalFocus';

interface SettingsModalProps {
  prefs: LocalPreferences;
  onUpdatePrefs: React.Dispatch<React.SetStateAction<LocalPreferences>>;
  onExportSave: () => string;
  onImportSave: (rawJson: string) => Promise<{ ok: boolean; error?: string }>;
  onResetSave: () => Promise<void>;
  onClose: () => void;
}

type SettingsTab = 'assists' | 'audio' | 'camera' | 'controls' | 'data';

const DIFFS: Array<{ id: DifficultyLevel; label: string }> = [
  { id: 'rookie', label: 'Rookie' },
  { id: 'pro', label: 'Pro' },
  { id: 'ace', label: 'Ace' },
  { id: 'legend', label: 'Legend' },
];

const CAM_PRESETS: Array<{ id: ChaseCameraPreset; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'far', label: 'Far Chase' },
  { id: 'hood', label: 'Hood' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'bumper', label: 'Bumper' },
  { id: 'cinematic', label: 'Cinematic' },
];

const KEYBIND_LABELS: Array<{ key: keyof KeyBindings; label: string }> = [
  { key: 'accelerate', label: 'Accelerate' },
  { key: 'brake', label: 'Brake / Reverse' },
  { key: 'steerLeft', label: 'Steer Left' },
  { key: 'steerRight', label: 'Steer Right' },
  { key: 'boost', label: 'Nitro Boost' },
  { key: 'cameraCycle', label: 'Cycle Camera' },
  { key: 'pause', label: 'Pause' },
  { key: 'restart', label: 'Restart' },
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<SettingsTab>('assists');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [resetArmed, setResetArmed] = useState(false);
  const [listeningKey, setListeningKey] = useState<keyof KeyBindings | null>(null);
  useModalFocus(dialogRef, { onClose: listeningKey ? undefined : onClose });

  useEffect(() => {
    if (!listeningKey) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningKey(null);
        return;
      }
      onUpdatePrefs((prev) => ({
        ...prev,
        keyBindings: { ...prev.keyBindings, [listeningKey]: e.code },
      }));
      setListeningKey(null);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [listeningKey, onUpdatePrefs]);

  const setAssist = (key: keyof LocalPreferences['assists'], value: boolean) => {
    onUpdatePrefs((prev) => ({ ...prev, assists: { ...prev.assists, [key]: value } }));
  };

  const setAudio = <K extends keyof LocalPreferences['audio']>(
    key: K,
    value: LocalPreferences['audio'][K],
  ) => {
    onUpdatePrefs((prev) => ({ ...prev, audio: { ...prev.audio, [key]: value } }));
  };

  const setUi = <K extends keyof LocalPreferences['ui']>(
    key: K,
    value: LocalPreferences['ui'][K],
  ) => {
    onUpdatePrefs((prev) => ({ ...prev, ui: { ...prev.ui, [key]: value } }));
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
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Game Settings"
        tabIndex={-1}
        className="glass-panel-strong animate-glass-in flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl p-5 select-text sm:p-6"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div>
            <span className="text-xs font-semibold tracking-[0.16em] text-amber-300/90 uppercase">
              Salmon Drift v5.6 · Preferences
            </span>
            <h2 className="font-display mt-0.5 text-2xl leading-none font-bold text-white sm:text-3xl">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="glass-btn flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <X className="h-4 w-4" />
            Done
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="glass-scroll mt-4 flex gap-1.5 overflow-x-auto border-b border-white/10 pb-3">
          {(
            [
              { id: 'assists', label: 'Assists & AI', Icon: Gauge },
              { id: 'audio', label: 'Audio', Icon: Volume2 },
              { id: 'camera', label: 'Camera & HUD', Icon: Camera },
              { id: 'controls', label: 'Controls', Icon: Keyboard },
              { id: 'data', label: 'Save Data', Icon: Database },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setListeningKey(null);
                setTab(id);
              }}
              className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                tab === id ? 'glass-card-active text-white' : 'glass-card text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="glass-scroll mt-4 flex-1 overflow-y-auto pr-1">
          {tab === 'assists' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    ['tractionControl', 'Traction Control', 'Stabilizes wheelspin'],
                    ['steeringAssist', 'Steering Assist', 'Smooths oversteer'],
                    ['brakingAssist', 'Braking Assist', 'Prevents lockups'],
                  ] as const
                ).map(([key, label, hint]) => (
                  <label
                    key={key}
                    className="glass-card flex cursor-pointer items-center justify-between rounded-xl px-3.5 py-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{label}</div>
                      <div className="text-[10px] text-slate-400">{hint}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.assists[key]}
                      onChange={(e) => setAssist(key, e.target.checked)}
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                ))}
              </div>

              <div className="glass-card rounded-xl p-3.5">
                <div className="text-xs font-bold text-white">AI Pace Difficulty</div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Controls corner confidence, strategic nitro timing, and overtaking pace (no cheat rubber-banding).
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {DIFFS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onUpdatePrefs((prev) => ({ ...prev, difficulty: d.id }))}
                      className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                        prefs.difficulty === d.id
                          ? 'glass-card-active text-white'
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="glass-card rounded-xl p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">Physics Engine</span>
                  <span className="text-[10px] font-medium text-slate-400">
                    Jolt WASM primary (auto-fallback if unavailable)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { id: 'jolt-wasm', label: 'Jolt WASM (Primary)' },
                    { id: 'standard', label: 'Standard Drift' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`physics-btn-${opt.id}`}
                      onClick={() => setUi('physicsBackend', opt.id)}
                      className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                        (prefs.ui.physicsBackend ?? 'jolt-wasm') === opt.id
                          ? 'border border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <label className="glass-card flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white">
                  <input
                    type="checkbox"
                    checked={prefs.audio.musicEnabled}
                    onChange={(e) => setAudio('musicEnabled', e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                  Synth Soundtrack
                </label>
                <label className="glass-card flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white">
                  <input
                    type="checkbox"
                    checked={prefs.audio.muted}
                    onChange={(e) => setAudio('muted', e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                  Mute All Audio
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    ['masterVolume', 'Master Volume'],
                    ['engineVolume', 'Engine & Exhaust'],
                    ['sfxVolume', 'Tires, Water & SFX'],
                    ['musicVolume', 'Music Level'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="glass-card flex flex-col gap-2 rounded-xl p-3.5 text-xs font-semibold text-white">
                    <div className="flex justify-between">
                      <span>{label}</span>
                      <span className="font-display text-amber-300">
                        {Math.round(prefs.audio[key] * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(prefs.audio[key] * 100)}
                      onChange={(e) => setAudio(key, Number(e.target.value) / 100)}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {tab === 'camera' && (
            <div className="space-y-4">
              <div className="glass-card rounded-xl p-3.5">
                <div className="mb-2 text-xs font-bold text-white">Graphics Quality (Auto adapts with hysteresis)</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['low', 'medium', 'high', 'auto'] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      data-testid={`quality-btn-${tier}`}
                      onClick={() => setUi('graphicsQuality', tier)}
                      className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold uppercase transition-all ${
                        (prefs.ui.graphicsQuality ?? 'auto') === tier
                          ? 'border border-orange-300/70 bg-orange-500/25 text-orange-100'
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </div>

              <div className="glass-card rounded-xl p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">Physics Engine</span>
                  <span className="text-xs font-medium text-slate-400">
                    Auto-falls back if WASM unavailable
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { id: 'jolt-wasm', label: 'Jolt WASM (Primary)' },
                    { id: 'standard', label: 'Standard Drift' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`physics-btn-${opt.id}`}
                      onClick={() => setUi('physicsBackend', opt.id)}
                      className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                        (prefs.ui.physicsBackend ?? 'jolt-wasm') === opt.id
                          ? 'border border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="glass-card rounded-xl p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">Stunt Camera Comfort</span>
                  <span className="text-[10px] font-medium text-slate-400">
                    Loops, corkscrews &amp; twisted ribbons
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { id: 'full-roll', label: 'Full Stunt Roll' },
                    { id: 'horizon-locked', label: 'Horizon-Locked' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`camera-comfort-${opt.id}`}
                      onClick={() => setUi('cameraComfort', opt.id)}
                      className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                        (prefs.ui.cameraComfort ?? 'full-roll') === opt.id
                          ? 'border border-amber-300/65 bg-amber-500/20 text-amber-100'
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="glass-card rounded-xl p-3.5">
                <div className="mb-2 text-xs font-bold text-white">Active Camera Angle (press C in race)</div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {CAM_PRESETS.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => setUi('cameraPreset', cam.id)}
                      className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                        prefs.ui.cameraPreset === cam.id
                          ? 'border border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="glass-card flex flex-col gap-2 rounded-xl p-3.5 text-xs font-semibold text-white">
                  <div className="flex justify-between">
                    <span>Field of View</span>
                    <span className="font-display text-cyan-300">{Math.round(prefs.ui.cameraFov)}°</span>
                  </div>
                  <input
                    type="range"
                    min={56}
                    max={86}
                    value={Math.round(prefs.ui.cameraFov)}
                    onChange={(e) => setUi('cameraFov', Number(e.target.value))}
                  />
                </label>

                <label className="glass-card flex flex-col gap-2 rounded-xl p-3.5 text-xs font-semibold text-white">
                  <div className="flex justify-between">
                    <span>Camera Shake</span>
                    <span className="font-display text-cyan-300">{Math.round(prefs.ui.cameraShake * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={150}
                    value={Math.round(prefs.ui.cameraShake * 100)}
                    onChange={(e) => setUi('cameraShake', Number(e.target.value) / 100)}
                  />
                </label>

                <label className="glass-card flex flex-col gap-2 rounded-xl p-3.5 text-xs font-semibold text-white">
                  <div className="flex justify-between">
                    <span>Responsiveness</span>
                    <span className="font-display text-cyan-300">{prefs.ui.cameraSmoothness.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={160}
                    value={Math.round(prefs.ui.cameraSmoothness * 100)}
                    onChange={(e) => setUi('cameraSmoothness', Number(e.target.value) / 100)}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="glass-card flex items-center justify-between rounded-xl px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-white">Speed Units</span>
                  <div className="flex gap-1">
                    {(['mph', 'kmh'] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        data-testid={`unit-btn-${unit}`}
                        onClick={() => setUi('unitSystem', unit)}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-bold uppercase ${
                          prefs.ui.unitSystem === unit
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-white/8 text-slate-300'
                        }`}
                      >
                        {unit}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="glass-card flex cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white">
                  <span>Live Telemetry Strip</span>
                  <input
                    type="checkbox"
                    checked={prefs.ui.showTelemetryBar}
                    onChange={(e) => setUi('showTelemetryBar', e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>

                <label className="glass-card flex cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white">
                  <span>Track Minimap</span>
                  <input
                    type="checkbox"
                    checked={prefs.ui.showMinimap}
                    onChange={(e) => setUi('showMinimap', e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>

                <label className="glass-card flex cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white">
                  <span>FPS Performance Overlay</span>
                  <input
                    type="checkbox"
                    checked={prefs.ui.showPerfOverlay}
                    onChange={(e) => setUi('showPerfOverlay', e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-300">
                  Click any binding to assign a new key. Arrow keys &amp; gamepads also work automatically.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      keyBindings: { ...DEFAULT_KEY_BINDINGS },
                    }))
                  }
                  className="glass-btn shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                >
                  Reset Keys
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {KEYBIND_LABELS.map(({ key, label }) => {
                  const active = listeningKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setListeningKey(active ? null : key)}
                      className={`flex cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-all ${
                        active ? 'glass-card-active' : 'glass-card'
                      }`}
                    >
                      <span className="text-xs font-semibold text-slate-100">{label}</span>
                      <span className="font-display rounded-md border border-white/15 bg-black/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                        {active ? 'Press key…' : formatKeyCodeLabel(prefs.keyBindings[key])}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'data' && (
            <div className="glass-card rounded-xl p-4">
              <h3 className="text-xs font-bold tracking-wider text-amber-300 uppercase">
                Local Save Backup
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                All progress, records, titles, daily challenges, and tuned car setups are saved locally in your browser.
              </p>
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="glass-btn cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="glass-btn cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  Import JSON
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
                    className="ml-auto cursor-pointer rounded-xl border border-rose-400/35 bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/60"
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
                        setStatusMsg('Career progress reset.');
                      }}
                      className="cursor-pointer rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white"
                    >
                      Confirm Wipe
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetArmed(false)}
                      className="glass-btn cursor-pointer rounded-xl px-3 py-2 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
              {statusMsg && <p className="mt-3 text-xs font-semibold text-cyan-200">{statusMsg}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
