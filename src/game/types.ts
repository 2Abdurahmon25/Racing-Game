export type CarId =
  | 'apex'
  | 'valkyrie'
  | 'strada'
  | 'phantom'
  | 'vipera'
  | 'goliath'
  | 'eclipse'
  | 'vulcan'
  | 'tempest'
  // Muscle Cars
  | 'mustang'
  | 'challenger'
  | 'camaro'
  | 'corvette'
  // Rally Cars
  | 'lancerevo'
  | 'subaru'
  | 'stratos'
  | 'rs200'
  // Supercars
  | 'huracan'
  | 'ferrari'
  | 'mclaren'
  | 'porsche'
  // Hypercars
  | 'bugatti'
  | 'koenigsegg'
  | 'pagani'
  | 'valkyrie_amr'
  // Ultra Flagship Hypercar
  | 'ultra';

export type CarCategory = 'muscle' | 'rally' | 'track' | 'supercar' | 'hypercar' | 'raid' | 'proto';

export type RimFinishId = 'silver' | 'gold' | 'carbon';
export type WheelStyle = 'y-spoke' | '5-spoke' | 'multi-mesh' | 'deep-dish' | 'turbofan' | 'aero-disc';
export type PaintFinish = 'metallic' | 'gloss' | 'matte' | 'satin';
export type WindowTint = 'clear' | 'smoke' | 'dark' | 'blue-tint';
export type ExhaustStyle = 'dual-ti' | 'quad-sport' | 'center-f1' | 'side-dump';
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
  | 'jade-harbor'
  // 10 New Diverse Biomes
  | 'kalahari-desert'
  | 'verdant-wasteland'
  | 'golden-farmland'
  | 'cloudpeak-pass'
  | 'pacific-highway'
  | 'redwood-canopy'
  | 'vermilion-gorge'
  | 'frostveil-tundra'
  | 'iron-foundry'
  | 'willow-countryside'
  // v3.6 Cartoon / LEGO / Toy-Block Maps
  | 'lego-brick-town'
  | 'toy-block-canyon'
  | 'toon-sunshine-island'
  // v3.6 F1 Grand Prix Maps (with giant 360° circle drive-arounds)
  | 'monza-carousel-f1'
  | 'apex-ring-f1'
  | 'marina-night-gp-f1';

export type MapBiomeGroup =
  | 'desert'
  | 'coastal'
  | 'mountain'
  | 'forest'
  | 'rural'
  | 'urban'
  | 'snow'
  | 'cartoon'
  | 'f1';

export type RouteVariantMode =
  | 'standard'
  | 'chicane'
  | 'sweeper'
  | 'reverse'
  | 'split'
  | 'hairpin'
  | 'chaos'
  | 'switchback';

export interface RouteVariantInfo {
  seed: number;
  mode: RouteVariantMode;
  label: string;
}

export type StuntPieceKind =
  | 'loop'
  | 'corkscrew'
  | 'banked-wall'
  | 'half-pipe'
  | 'twisted-ribbon'
  | 'gap-jump';

export interface StuntPieceBlueprint {
  kind: StuntPieceKind;
  rel: number;         // normalized start progress 0..1 along circuit
  length: number;      // arc length along track in world units
  radius?: number;     // loop/corkscrew radius or curve scale
  height?: number;     // peak height (gap jump / loop / twisted ribbon)
  bankDeg?: number;    // target bank angle in degrees (75..110 for banked-wall)
  latOffset?: number;  // horizontal exit offset for loop-de-loop non-self-intersection
  segments?: number;   // high-segment procedural resolution override
  addBoostPad?: boolean; // auto-place boost pad before entry (default true for loop/corkscrew/gap-jump)
}

export interface BoostPadBlueprint {
  rel: number;         // normalized progress 0..1 along circuit
  lateral?: number;    // lateral offset from centerline (defaults to 0)
  width?: number;
  length?: number;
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
  | 'drift-challenge'
  | 'championship'
  | 'sprint-race';

export type DifficultyLevel = 'rookie' | 'pro' | 'ace' | 'legend';
export type TimeOfDay = 'auto' | 'dawn' | 'noon' | 'sunset' | 'night';
export type WeatherType = 'auto' | 'clear' | 'sandstorm' | 'rain' | 'snow';

export type UpgradeKey = 'engine' | 'nitro' | 'tires' | 'suspension' | 'aero';
export type CarUpgrades = Record<UpgradeKey, number>; // 0..3

export interface CarVisualConfig {
  paintColor: number;
  paintFinish: PaintFinish;
  rimFinish: RimFinishId;
  wheelStyle: WheelStyle;
  spoilerStyle: SpoilerStyle;
  liveryPattern: LiveryPattern;
  underglowColor: number | null;
  windowTint: WindowTint;
  caliperColor: number;
  exhaustStyle: ExhaustStyle;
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

export type ChaseCameraPreset = 'chase' | 'far' | 'hood' | 'cockpit' | 'bumper' | 'cinematic';

export interface KeyBindings {
  accelerate: string;
  brake: string;
  steerLeft: string;
  steerRight: string;
  boost: string;
  cameraCycle: string;
  pause: string;
  restart: string;
}

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'auto';
export type PhysicsBackendMode = 'standard' | 'jolt-wasm';
export type CameraComfortMode = 'full-roll' | 'horizon-locked';

export interface UiSettings {
  showPerfOverlay: boolean;
  showMinimap: boolean;
  unitSystem: 'mph' | 'kmh';
  cameraPreset: ChaseCameraPreset;
  cameraFov: number;        // 56..86 deg
  cameraShake: number;      // 0..1.5
  cameraSmoothness: number; // 0.5..1.6
  showTelemetryBar: boolean;
  graphicsQuality?: GraphicsQuality;
  physicsBackend?: PhysicsBackendMode;
  cameraComfort?: CameraComfortMode;
}

export interface LocalPreferences {
  assists: DrivingAssists;
  difficulty: DifficultyLevel;
  audio: AudioSettings;
  ui: UiSettings;
  keyBindings: KeyBindings;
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

export type AiPersonality =
  | 'aggressive'
  | 'defensive'
  | 'technical'
  | 'balanced'
  | 'beginner'
  | 'opportunist';

export type GarageCameraPreset = 'hero' | 'front' | 'rear' | 'wheel' | 'top' | 'interior';
export type ReplayCameraAngle = 'chase' | 'orbit' | 'trackside' | 'hood';

export interface PerformanceMetrics {
  fps: number;
  frameTimeMs: number;
  simTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometryMb: number;
  textureMb: number;
  activeInstances: number;
  uniqueMaterials: number;
  shadowUpdates: number;
  lodSummary: string;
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
  wrongWayWarning?: boolean;
  surface: SurfaceType;
  championshipRound?: number;
  championshipRoundsTotal?: number;
  championshipPoints?: number;
  sprintTargetSeconds?: number;
  sprintMedal?: 'gold' | 'silver' | 'bronze' | null;
  upcomingStuntKind?: string | null;
  upcomingStuntSpeedOk?: boolean;
  upcomingStuntMinMph?: number;
}

export interface ChampionshipStanding {
  id: string;
  name: string;
  isPlayer: boolean;
  points: number;
  wins: number;
  lastPlace: number;
}

export interface ChampionshipSession {
  active: boolean;
  mapIds: MapId[];
  roundIndex: number; // 0..3
  standings: ChampionshipStanding[];
}

export interface DailyChallenge {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  xpReward: number;
  completed: boolean;
}
