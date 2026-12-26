import { ChaseCameraPreset, DifficultyLevel, LocalPreferences } from '../types';

const PREFS_KEY = 'salmon_drift_prefs_v1';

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
  },
};

function clamp01(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, val));
}

export function loadLocalPreferences(): LocalPreferences {
  const def = structuredClone(DEFAULT_LOCAL_PREFERENCES);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return def;
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<LocalPreferences>;
    const validDiffs: DifficultyLevel[] = ['rookie', 'pro', 'ace', 'legend'];
    const validCams: ChaseCameraPreset[] = ['chase', 'far', 'hood'];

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
