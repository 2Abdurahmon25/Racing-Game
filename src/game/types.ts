export type CarId =
  | 'apex'
  | 'valkyrie'
  | 'strada'
  | 'phantom'
  | 'vipera'
  | 'goliath'
  | 'eclipse'
  | 'vulcan'
  | 'tempest';
export type RimFinishId = 'silver' | 'gold' | 'carbon';
export type SpoilerStyle = 'gt' | 'ducktail' | 'twin-blade';
export type LiveryPattern = 'clean' | 'racing-stripe' | 'rally-slash';

export type MapId =
  | 'red-canyon'
  | 'obsidian-coast'
  | 'golden-dunes'
  | 'alpine-circuit'
  | 'neon-district'
  | 'emerald-valley'
  | 'amber-mesa'
  | 'jade-harbor';

export type RouteVariantMode = 'standard' | 'chicane' | 'sweeper' | 'reverse' | 'split';

export interface RouteVariantInfo {
  seed: number;
  mode: RouteVariantMode;
  label: string;
}

export type SurfaceType =
  | 'tarmac'
  | 'damp-asphalt'
  | 'hardpack'
  | 'alpine-ice'
  | 'neon-wet'
  | 'sand'
  | 'water';

export type GamePhase =
  | 'title'
  | 'garage'
  | 'playing'
  | 'paused'
  | 'gameover'
  | 'photo'
  | 'replay';

export type RaceMode =
  | 'quick-race'
  | 'time-trial'
  | 'checkpoint-challenge'
  | 'elimination'
  | 'drift-challenge';

export type DifficultyLevel = 'rookie' | 'pro' | 'ace' | 'legend';
export type TimeOfDay = 'auto' | 'dawn' | 'noon' | 'sunset' | 'night';
export type WeatherType = 'auto' | 'clear' | 'sandstorm' | 'rain' | 'snow';

export type UpgradeKey = 'engine' | 'nitro' | 'tires' | 'suspension' | 'aero';
export type CarUpgrades = Record<UpgradeKey, number>; // 0..3

export interface CarVisualConfig {
  paintColor: number;
  rimFinish: RimFinishId;
  spoilerStyle: SpoilerStyle;
  liveryPattern: LiveryPattern;
  underglowColor: number | null;
}

export interface CarSavedConfig {
  visual: CarVisualConfig;
  upgrades: CarUpgrades;
}

export interface DrivingAssists {
  tractionControl: boolean;
  steeringAssist: boolean;
  brakingAssist: boolean;
}

export interface AudioSettings {
  muted: boolean;
  masterVolume: number; // 0..1
  sfxVolume: number;    // 0..1
  engineVolume: number; // 0..1
  musicVolume: number;  // 0..1
  musicEnabled: boolean;
}

export type ChaseCameraPreset = 'chase' | 'far' | 'hood';

export interface UiSettings {
  showPerfOverlay: boolean;
  showMinimap: boolean;
  unitSystem: 'mph' | 'kmh';
  cameraPreset: ChaseCameraPreset;
}

export interface LocalPreferences {
  assists: DrivingAssists;
  difficulty: DifficultyLevel;
  audio: AudioSettings;
  ui: UiSettings;
}

export interface RaceLaunchOptions {
  mode: RaceMode;
  mapId: MapId;
  laps: number;
  opponentCount: number;
  difficulty: DifficultyLevel;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  randomRoutes?: boolean;
  routeSeed?: number;
}

export type AiPersonality = 'aggressive' | 'defensive' | 'technical' | 'balanced' | 'beginner';

export type GarageCameraPreset = 'hero' | 'front' | 'rear' | 'wheel' | 'top';
export type ReplayCameraAngle = 'chase' | 'orbit' | 'trackside' | 'hood';

export interface PerformanceMetrics {
  fps: number;
  frameTimeMs: number;
  simTimeMs: number;
  drawCalls: number;
}

export interface ModeLiveStatus {
  mode: RaceMode;
  lap: number;
  totalLaps: number;
  lapTime: number;
  bestLapTime: number | null;
  checkpointIndex: number;
  checkpointsTotal: number;
  checkpointTimer: number;
  eliminationTimer: number;
  activeRacersCount: number;
  eliminated: boolean;
  driftScore: number;
  activeDriftPoints: number;
  driftMultiplier: number;
  driftTarget: number;
  countdownRemaining: number; // > 0 during 3-2-1-GO intro
  shortcutActive: boolean;
  offTrackWarning: boolean;
  surface: SurfaceType;
}
