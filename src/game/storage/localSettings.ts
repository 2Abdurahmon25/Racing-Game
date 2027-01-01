import { TUNING } from '../physics/tuning';
import { CameraComfortMode, ChaseCameraPreset, DifficultyLevel, GraphicsQuality, KeyBindings, LocalPreferences, PhysicsBackendMode } from '../types';

const PREFS_KEY = 'salmon_drift_prefs_v3';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  accelerate: 'KeyW',
  brake: 'KeyS',
  steerLeft: 'KeyA',
  steerRight: 'KeyD',
  boost: 'Space',
  cameraCycle: 'KeyC',
  pause: 'KeyP',
  restart: 'KeyR',
};

export const DEFAULT_LOCAL_PREFERENCES: LocalPreferences = {
  assists: {
    tractionControl: true,
    steeringAssist: false,
    brakingAssist: true,
  },
  difficulty: 'pro',
  audio: {
    muted: false,
    masterVolume: 0.85,
    sfxVolume: 0.9,
    engineVolume: 0.85,
    musicVolume: 0.45,
    musicEnabled: true,
  },
  ui: {
    showPerfOverlay: false,
    showMinimap: true,
    unitSystem: 'mph',
    cameraPreset: 'chase',
    cameraFov: 68,
    cameraShake: 1.0,
    cameraSmoothness: 1.0,
    showTelemetryBar: true,
    graphicsQuality: 'auto',
    physicsBackend: 'standard',
    cameraComfort: 'full-roll',
  },
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};

function clampRange(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function clamp01(val: unknown, fallback: number): number {
  return clampRange(val, 0, 1, fallback);
}

function safeKey(val: unknown, fallback: string): string {
  return typeof val === 'string' && val.length > 0 && val.length <= 24 ? val : fallback;
}

export function formatKeyCodeLabel(code: string): string {
  if (code === 'Space') return 'SPACE';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5).toUpperCase();
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  return code.toUpperCase();
}

export function loadLocalPreferences(): LocalPreferences {
  const def = structuredClone(DEFAULT_LOCAL_PREFERENCES);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return def;
    const currentRaw = window.localStorage.getItem(PREFS_KEY);
    const isLegacyMigration = currentRaw === null;
    const raw =
      currentRaw ??
      window.localStorage.getItem('salmon_drift_prefs_v2') ??
      window.localStorage.getItem('salmon_drift_prefs_v1');
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<LocalPreferences>;
    const validDiffs: DifficultyLevel[] = ['rookie', 'pro', 'ace', 'legend'];
    const validCams: ChaseCameraPreset[] = [
      'chase',
      'far',
      'hood',
      'cockpit',
      'bumper',
      'cinematic',
    ];

    return {
      assists: {
        tractionControl: Boolean(parsed.assists?.tractionControl ?? def.assists.tractionControl),
        steeringAssist: Boolean(parsed.assists?.steeringAssist ?? def.assists.steeringAssist),
        brakingAssist: Boolean(parsed.assists?.brakingAssist ?? def.assists.brakingAssist),
      },
      difficulty: validDiffs.includes(parsed.difficulty as DifficultyLevel)
        ? (parsed.difficulty as DifficultyLevel)
        : def.difficulty,
      audio: {
        muted: Boolean(parsed.audio?.muted ?? def.audio.muted),
        masterVolume: clamp01(parsed.audio?.masterVolume, def.audio.masterVolume),
        sfxVolume: clamp01(parsed.audio?.sfxVolume, def.audio.sfxVolume),
        engineVolume: clamp01(parsed.audio?.engineVolume, def.audio.engineVolume),
        musicVolume: clamp01(parsed.audio?.musicVolume, def.audio.musicVolume),
        musicEnabled: Boolean(parsed.audio?.musicEnabled ?? def.audio.musicEnabled),
      },
      ui: {
        showPerfOverlay: Boolean(parsed.ui?.showPerfOverlay ?? def.ui.showPerfOverlay),
        showMinimap: Boolean(parsed.ui?.showMinimap ?? def.ui.showMinimap),
        unitSystem: parsed.ui?.unitSystem === 'kmh' ? 'kmh' : 'mph',
        cameraPreset: validCams.includes(parsed.ui?.cameraPreset as ChaseCameraPreset)
          ? (parsed.ui?.cameraPreset as ChaseCameraPreset)
          : def.ui.cameraPreset,
        cameraFov: clampRange(parsed.ui?.cameraFov, TUNING.camera.fovMin, TUNING.camera.fovMax, def.ui.cameraFov),
        cameraShake: clampRange(parsed.ui?.cameraShake, TUNING.camera.shakeMin, TUNING.camera.shakeMax, def.ui.cameraShake),
        cameraSmoothness: clampRange(parsed.ui?.cameraSmoothness, TUNING.camera.smoothMin, TUNING.camera.smoothMax, def.ui.cameraSmoothness),
        showTelemetryBar: Boolean(parsed.ui?.showTelemetryBar ?? def.ui.showTelemetryBar),
        graphicsQuality: (['low', 'medium', 'high', 'auto'] as GraphicsQuality[]).includes(
          parsed.ui?.graphicsQuality as GraphicsQuality,
        )
          ? (parsed.ui?.graphicsQuality as GraphicsQuality)
          : 'auto',
        physicsBackend:
          !isLegacyMigration &&
          (['standard', 'jolt-wasm'] as PhysicsBackendMode[]).includes(
            parsed.ui?.physicsBackend as PhysicsBackendMode,
          )
            ? (parsed.ui?.physicsBackend as PhysicsBackendMode)
            : 'standard',
        cameraComfort: (['full-roll', 'horizon-locked'] as CameraComfortMode[]).includes(
          parsed.ui?.cameraComfort as CameraComfortMode,
        )
          ? (parsed.ui?.cameraComfort as CameraComfortMode)
          : 'full-roll',
      },
      keyBindings: {
        accelerate: safeKey(parsed.keyBindings?.accelerate, def.keyBindings.accelerate),
        brake: safeKey(parsed.keyBindings?.brake, def.keyBindings.brake),
        steerLeft: safeKey(parsed.keyBindings?.steerLeft, def.keyBindings.steerLeft),
        steerRight: safeKey(parsed.keyBindings?.steerRight, def.keyBindings.steerRight),
        boost: safeKey(parsed.keyBindings?.boost, def.keyBindings.boost),
        cameraCycle: safeKey(parsed.keyBindings?.cameraCycle, def.keyBindings.cameraCycle),
        pause: safeKey(parsed.keyBindings?.pause, def.keyBindings.pause),
        restart: safeKey(parsed.keyBindings?.restart, def.keyBindings.restart),
      },
    };
  } catch {
    return def;
  }
}

export function saveLocalPreferences(prefs: LocalPreferences): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private mode failures gracefully
  }
}
