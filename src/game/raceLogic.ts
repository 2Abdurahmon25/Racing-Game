import { stepAiDriver } from './ai/aiController';
import { mulberry32 } from './engine/rng';
import {
  CarId,
  computeEffectiveCarStats,
  DEFAULT_UPGRADES,
  getCarSpec,
} from './cars';
import {
  createInitialModeState,
  getModeDefinition,
  GhostFrame,
  ModeState,
  stepModeRules,
} from './modes/modeManager';
import { TUNING } from './physics/tuning';
import {
  computeSurfaceRelativePhysics,
  computeVehicleDynamicsStep,
} from './physics/vehiclePhysics';
import {
  findNearestBoostPad,
  sampleStuntFrameAtU,
  sampleStuntSurface,
} from './stunts';
import {
  findNearestShortcutPoint,
  findNearestTrackPoint,
  sampleTrackAt,
  SHOULDER_HALF_WIDTH,
  TrackData,
  wrapDistance,
} from './track';
import {
  AiPersonality,
  CarUpgrades as CarUpgradesType,
  DifficultyLevel,
  DrivingAssists,
  GamePhase,
  RaceMode,
  SurfaceType,
} from './types';

export type { GamePhase };

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  handbrake?: boolean;
  analogSteer?: number;
  analogThrottle?: number;
  analogBrake?: number;
}

export interface DestructionHit {
  x: number;
  z: number;
  kind: 'blockade' | 'rock' | 'car';
  intensity: number;
  vx?: number;
  vz?: number;
}

export interface RacerState {
  id: string;
  name: string;
  isPlayer: boolean;
  carId: CarId;
  color: number;
  x: number;
  z: number;
  vx: number;           // world velocity X
  vz: number;           // world velocity Z
  yaw: number;          // radians; 0 faces -Z, positive turns left (+CCW around Y)
  moveYaw: number;      // smoothed direction of travel for slip-angle & camera alignment
  speed: number;        // signed longitudinal speed along heading (units/sec)
  driftAngle: number;   // signed slip angle between nose heading and velocity vector (radians)
  steerInputSmoothed: number; // progressive rack steering -1..+1 (eliminates A/D microbump!)
  steerAngle: number;   // visual front wheel angle
  bodyRoll: number;     // visual corner tilt
  bodyPitch: number;    // squat on boost / dive on brake / water plane
  bodyHeave: number;    // suspension vertical travel
  weightTransfer: number; // -1 nose dive .. +1 rear squat
  surface: SurfaceType; // active ground surface under wheels
  wheelSpin: number;    // accumulated wheel angle
  boostFuel: number;    // 0..100
  isBoosting: boolean;
  boostLocked: boolean; // depleted nitro stays locked out until recharged
  boostSurge: number;   // 0..1 explosive ignition surge pulse
  inWater: boolean;     // driving through a desert oasis river crossing
  wasInWater: boolean;  // previous frame water flag for splash entry burst
  damageLevel: number;  // 0..1 cumulative cosmetic wear/scuff
  hitFlash: number;     // 0..1 brief flash on collision
  prevGear: number;
  trackIndex: number;
  trackS: number;
  cachedLateral: number; // cached track lateral offset for fast AI peer checks
  onShortcut: boolean;
  progress: number;     // monotonic race progress (0 at start line, 1 at finish line)
  lapProgress: number;  // 0..1 progress within current lap
  prevLapProgress?: number; // previous tick lapProgress for wrap direction check
  wrongWayTimer?: number;   // seconds driving backwards along track tangent
  offTrackTimer?: number;   // seconds off road shoulder on non-shortcut section
  lapsCompleted: number;
  checkpoint: number;   // 0..4 anti-cheat lap checkpoints
  finished: boolean;
  eliminated: boolean;
  finishTime: number;
  position: number;     // 1..6
  aiBaseSpeed: number;
  aiLaneOffset: number;
  aiLanePhase: number;
  aiTargetLane: number;
  aiSkill: number;
  aiPersonality: AiPersonality;
  aiStuckTimer: number;
  collisionCooldown: number;
  // v5.1 stunt & 3D surface state
  y?: number;
  vy?: number;
  grounded?: boolean;
  surfaceNormalX?: number;
  surfaceNormalY?: number;
  surfaceNormalZ?: number;
  surfaceFwdX?: number;
  surfaceFwdY?: number;
  surfaceFwdZ?: number;
  stuntId?: number | null;
  stuntU?: number;
  stuntLat?: number;
  onStuntKind?: string | null;
  boostPadTimer?: number;
  boostPadCooldown?: number;
  airborneTimer?: number;
  // v5.5 safe grounded respawn anchor
  safeX?: number;
  safeZ?: number;
  safeYaw?: number;
  safeS?: number;
  safeTrackIndex?: number;
}

export interface StepEvents {
  rockHitIntensity: number;     // 0..1
  blockadeHitIntensity: number; // 0..1
  buggyBump: boolean;
  inWater: boolean;
  enteredWater: boolean;
  waterSpeedNorm: number;
  driftIntensity: number;       // 0..1 normalized player drift slip
  gearShiftUp: boolean;
  overtakeDir: -1 | 0 | 1;      // +1 moved up a place, -1 lost a place
  lapCompleted: boolean;
  checkpointPassed: boolean;
  eliminatedRacerId: string | null;
  driftBanked: number;
  driftLost: boolean;
  finishedRace: boolean;
  boostActive: boolean;
  boostPadTriggered?: boolean;
  destroyedBlockades: number[];
  destroyedObstacles: number[];
  destructionHits: DestructionHit[];
}

export interface RaceState {
  phase: GamePhase;
  elapsed: number;
  topSpeedMph: number;
  racers: RacerState[];
  destroyedBlockadeIds: Set<number>;
  destroyedObstacleIds: Set<number>;
  assists: DrivingAssists;
  playerUpgrades: CarUpgradesType;
  weatherGripMult: number;
  modeState: ModeState;
  totalLaps: number;
  difficulty: DifficultyLevel;
  // Race telemetry
  peakDriftDeg: number;
  boostTimeSec: number;
  crashCount: number;
  speedSum: number;
  speedSamples: number;
}

export const DEFAULT_ASSISTS: DrivingAssists = {
  tractionControl: true,
  steeringAssist: false,
  brakingAssist: true,
};

export function getTrackRoadSurface(mapId: string): SurfaceType {
  if (
    mapId === 'obsidian-coast' ||
    mapId === 'jade-harbor' ||
    mapId === 'verdant-wasteland' ||
    mapId === 'pacific-highway' ||
    mapId === 'redwood-canopy'
  ) {
    return 'damp-asphalt';
  }
  if (
    mapId === 'golden-dunes' ||
    mapId === 'amber-mesa' ||
    mapId === 'kalahari-desert' ||
    mapId === 'vermilion-gorge'
  ) {
    return 'hardpack';
  }
  if (mapId === 'alpine-circuit' || mapId === 'frostveil-tundra') return 'alpine-ice';
  if (mapId === 'neon-district' || mapId === 'iron-foundry') return 'neon-wet';
  return 'tarmac';
}

export const BUGGY_RADIUS = 1.98;
export const NORMAL_MAX_SPEED = 37;
export const BOOST_MAX_SPEED = 56;
export const REVERSE_MAX_SPEED = -12;
export const MPH_FACTOR = 2.42;

const AI_CONFIGS: Array<{
  id: string;
  name: string;
  carId: CarId;
  color: number;
  startS: number;
  lane: number;
  baseSpeed: number;
  skill: number;
  personality: AiPersonality;
}> = [
  { id: 'ai-1', name: 'Strada',   carId: 'strada',    color: 0xe62238, startS: 23, lane:  0.0, baseSpeed: 34.8, skill: 0.96, personality: 'aggressive' },
  { id: 'ai-2', name: 'Phantom',  carId: 'phantom',   color: 0x00c48c, startS: 17, lane:  4.5, baseSpeed: 33.8, skill: 0.93, personality: 'technical' },
  { id: 'ai-3', name: 'Kestrel',  carId: 'porsche',   color: 0x38bdf8, startS: 12, lane: -4.5, baseSpeed: 32.9, skill: 0.91, personality: 'opportunist' },
  { id: 'ai-4', name: 'Valkyrie', carId: 'valkyrie',  color: 0x1e6bff, startS:  7, lane:  4.2, baseSpeed: 32.0, skill: 0.87, personality: 'defensive' },
  { id: 'ai-5', name: 'Viper',    carId: 'challenger',color: 0xf59e0b, startS:  2, lane: -4.2, baseSpeed: 31.1, skill: 0.83, personality: 'balanced' },
];

export function speedToMph(speed: number): number {
  return Math.max(0, Math.round(Math.abs(speed) * MPH_FACTOR));
}

export function computeGearFromMph(mph: number): { gear: number; rpmNorm: number } {
  const gearThresholds = [0, 24, 48, 76, 106, 136, 195];
  let gear = 1;
  for (let g = 1; g <= 6; g++) {
    if (mph >= gearThresholds[g - 1]) gear = g;
  }
  const low = gearThresholds[gear - 1];
  const high = gearThresholds[gear];
  const band = Math.max(0, Math.min(1.06, (mph - low) / Math.max(1, high - low)));
  const rpmNorm = mph < 2 ? 0.14 : 0.3 + band * 0.7;
  return { gear, rpmNorm };
}

export function yawFromForward(tx: number, tz: number): number {
  return Math.atan2(-tx, -tz);
}

export function forwardFromYaw(yaw: number): { fx: number; fz: number } {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createInitialRaceState(
  track: TrackData,
  phase: GamePhase = 'title',
  selectedCarId: CarId = 'apex',
  selectedColor?: number,
  options?: {
    assists?: DrivingAssists;
    playerUpgrades?: CarUpgradesType;
    weatherGripMult?: number;
    mode?: RaceMode;
    totalLaps?: number;
    opponentCount?: number;
    difficulty?: DifficultyLevel;
    priorGhost?: GhostFrame[];
    priorBestLap?: number | null;
  },
): RaceState {
  const racers: RacerState[] = [];
  const roadSurface = getTrackRoadSurface(track.mapId);
  const mode: RaceMode = options?.mode ?? 'quick-race';
  const modeDef = getModeDefinition(mode);
  const totalLaps = Math.max(1, Math.min(5, options?.totalLaps ?? 1));
  const difficulty: DifficultyLevel = options?.difficulty ?? 'pro';
  const maxOpp = modeDef.allowOpponents ? (options?.opponentCount ?? 5) : 0;
  const activeAiConfigs = AI_CONFIGS.slice(0, Math.max(0, Math.min(AI_CONFIGS.length, maxOpp)));

  activeAiConfigs.forEach((cfg, idx) => {
    const sm = sampleTrackAt(track, cfg.startS);
    const x = sm.x + sm.nx * cfg.lane;
    const z = sm.z + sm.nz * cfg.lane;
    const yaw = yawFromForward(sm.tx, sm.tz);
    const nearest = findNearestTrackPoint(track, x, z);

    racers.push({
      id: cfg.id,
      name: cfg.name,
      isPlayer: false,
      carId: cfg.carId,
      color: cfg.color,
      x,
      z,
      vx: 0,
      vz: 0,
      yaw,
      moveYaw: yaw,
      speed: 0,
      driftAngle: 0,
      steerInputSmoothed: 0,
      steerAngle: 0,
      bodyRoll: 0,
      bodyPitch: 0,
      bodyHeave: 0,
      weightTransfer: 0,
      surface: roadSurface,
      wheelSpin: 0,
      boostFuel: 100,
      isBoosting: false,
      boostLocked: false,
      boostSurge: 0,
      inWater: false,
      wasInWater: false,
      damageLevel: 0,
      hitFlash: 0,
      prevGear: 1,
      trackIndex: nearest.index,
      trackS: cfg.startS,
      cachedLateral: nearest.lateral,
      onShortcut: false,
      progress: (cfg.startS - 32) / (track.totalLength * totalLaps),
      lapProgress: (cfg.startS - 32) / track.totalLength,
      lapsCompleted: 0,
      checkpoint: 0,
      finished: false,
      eliminated: false,
      finishTime: 0,
      position: idx + 1,
      aiBaseSpeed: cfg.baseSpeed,
      aiLaneOffset: cfg.lane,
      aiLanePhase: idx * 1.3,
      aiTargetLane: cfg.lane,
      aiSkill: cfg.skill,
      aiPersonality: cfg.personality,
      aiStuckTimer: 0,
      collisionCooldown: 0,
      y: 0,
      vy: 0,
      grounded: true,
      surfaceNormalX: 0,
      surfaceNormalY: 1,
      surfaceNormalZ: 0,
      stuntId: null,
      stuntU: 0,
      stuntLat: 0,
      onStuntKind: null,
      boostPadTimer: 0,
      boostPadCooldown: 0,
      airborneTimer: 0,
    });
  });

  const spec = getCarSpec(selectedCarId);
  const playerStartS = -6;
  const pSample = sampleTrackAt(track, playerStartS);
  const px = pSample.x;
  const pz = pSample.z;
  const pYaw = yawFromForward(pSample.tx, pSample.tz);
  const pNearest = findNearestTrackPoint(track, px, pz);

  racers.push({
    id: 'player',
    name: 'You',
    isPlayer: true,
    carId: spec.id,
    color: selectedColor ?? spec.defaultColor,
    x: px,
    z: pz,
    vx: 0,
    vz: 0,
    yaw: pYaw,
    moveYaw: pYaw,
    speed: 0,
    driftAngle: 0,
    steerInputSmoothed: 0,
    steerAngle: 0,
    bodyRoll: 0,
    bodyPitch: 0,
    bodyHeave: 0,
    weightTransfer: 0,
    surface: roadSurface,
    wheelSpin: 0,
    boostFuel: 100,
    isBoosting: false,
    boostLocked: false,
    boostSurge: 0,
    inWater: false,
    wasInWater: false,
    damageLevel: 0,
    hitFlash: 0,
    prevGear: 1,
    trackIndex: pNearest.index,
    trackS: wrapDistance(playerStartS, track.totalLength),
    cachedLateral: pNearest.lateral,
    onShortcut: false,
    progress: (playerStartS - 32) / (track.totalLength * totalLaps),
    lapProgress: (playerStartS - 32) / track.totalLength,
    lapsCompleted: 0,
    checkpoint: 0,
    finished: false,
    eliminated: false,
    finishTime: 0,
    position: racers.length + 1,
    aiBaseSpeed: 0,
    aiLaneOffset: 0,
    aiLanePhase: 0,
    aiTargetLane: 0,
    aiSkill: 1,
    aiPersonality: 'balanced',
    aiStuckTimer: 0,
    collisionCooldown: 0,
    y: 0,
    vy: 0,
    grounded: true,
    surfaceNormalX: 0,
    surfaceNormalY: 1,
    surfaceNormalZ: 0,
    stuntId: null,
    stuntU: 0,
    stuntLat: 0,
    onStuntKind: null,
    boostPadTimer: 0,
    boostPadCooldown: 0,
    airborneTimer: 0,
  });

  updatePositions(racers);

  return {
    phase,
    elapsed: 0,
    topSpeedMph: 0,
    racers,
    destroyedBlockadeIds: new Set<number>(),
    destroyedObstacleIds: new Set<number>(),
    assists: options?.assists ? { ...options.assists } : { ...DEFAULT_ASSISTS },
    playerUpgrades: options?.playerUpgrades ? { ...options.playerUpgrades } : { ...DEFAULT_UPGRADES },
    weatherGripMult: options?.weatherGripMult ?? 1.0,
    modeState: createInitialModeState(
      mode,
      totalLaps,
      difficulty,
      options?.priorGhost,
      options?.priorBestLap,
    ),
    totalLaps,
    difficulty,
    peakDriftDeg: 0,
    boostTimeSec: 0,
    crashCount: 0,
    speedSum: 0,
    speedSamples: 0,
  };
}

export function getPlayerRacer(state: RaceState): RacerState {
  const player = state.racers.find((r) => r.isPlayer);
  return player ?? state.racers[state.racers.length - 1];
}

function updatePositions(racers: RacerState[]): void {
  const sorted = [...racers].sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((r, idx) => {
    r.position = idx + 1;
  });
}

function updateProgress(
  racer: RacerState,
  track: TrackData,
  elapsed: number,
  totalLaps: number,
  overrideS?: number,
): { lapCompleted: boolean; finishedRace: boolean } {
  const nearest = findNearestTrackPoint(track, racer.x, racer.z, racer.trackIndex);
  const nearSc = findNearestShortcutPoint(track, racer.x, racer.z);
  const effectiveS =
    overrideS !== undefined
      ? overrideS
      : racer.onShortcut && nearSc?.onShortcut
        ? nearSc.mainS
        : nearest.s;
  racer.trackIndex = nearest.index;
  racer.trackS = effectiveS;
  racer.cachedLateral = overrideS !== undefined ? (racer.stuntLat ?? nearest.lateral) : nearest.lateral;

  const finishLineS = 32;
  const prevRel = racer.prevLapProgress ?? racer.lapProgress;
  const rel = wrapDistance(effectiveS - finishLineS, track.totalLength) / track.totalLength;
  racer.lapProgress = rel;
  racer.prevLapProgress = rel;

  let lapCompleted = false;
  let finishedRace = false;

  // Detect reverse crossing across finish line (from < 0.1 back to > 0.9) and reset checkpoint chain
  const wrappedBackward = prevRel < 0.12 && rel > 0.88;
  const wrappedForward = prevRel > 0.88 && rel < 0.12;

  if (wrappedBackward) {
    racer.checkpoint = 0;
  } else if (racer.checkpoint === 0 && rel > 0.08 && rel < 0.45) {
    racer.checkpoint = 1;
  } else if (racer.checkpoint === 1 && rel >= 0.35 && rel < 0.7) {
    racer.checkpoint = 2;
  } else if (racer.checkpoint === 2 && rel >= 0.65 && rel < 0.96) {
    racer.checkpoint = 3;
  } else if (racer.checkpoint === 3 && (wrappedForward || (rel < 0.15 && prevRel > 0.8))) {
    racer.lapsCompleted += 1;
    lapCompleted = true;
    if (racer.lapsCompleted >= totalLaps) {
      racer.checkpoint = 4;
      if (!racer.finished) {
        racer.finished = true;
        racer.finishTime = elapsed;
        finishedRace = true;
      }
    } else {
      racer.checkpoint = 0;
    }
  } else if (racer.checkpoint === 3 && rel < 0.55 && prevRel >= 0.55) {
    // Drove backwards from checkpoint 3 without wrapping forward across the start/finish line
    racer.checkpoint = 1;
  }

  const lapOffset = racer.checkpoint === 0 && rel > 0.75 && racer.lapsCompleted === 0 ? rel - 1 : rel;
  racer.progress = racer.finished
    ? 1 + rel / totalLaps
    : (racer.lapsCompleted + lapOffset) / totalLaps;

  return { lapCompleted, finishedRace };
}

function isInsideRiver(x: number, z: number, track: TrackData): boolean {
  for (let i = 0; i < track.rivers.length; i++) {
    const rv = track.rivers[i];
    const dx = x - rv.x;
    const dz = z - rv.z;
    const along = Math.abs(dx * rv.tx + dz * rv.tz);
    const lat = Math.abs(dx * rv.nx + dz * rv.nz);
    if (along < rv.riverWidth * 0.54 && lat < rv.riverSpan * 0.5) {
      return true;
    }
  }
  return false;
}

function computeSmartAiSteering(
  r: RacerState,
  state: RaceState,
  track: TrackData,
  dt: number,
  peerViews: Array<{
    id: string;
    x: number;
    z: number;
    trackIndex: number;
    trackS: number;
    speed: number;
    eliminated: boolean;
    lateral: number;
    isPlayer: boolean;
  }>,
): void {
  stepAiDriver({
    racer: r,
    peers: peerViews,
    track,
    destroyedObstacleIds: state.destroyedObstacleIds,
    difficulty: state.difficulty,
    elapsed: state.elapsed,
    dt,
    weatherGripMult: state.weatherGripMult,
  });
}

export function stepRace(
  state: RaceState,
  track: TrackData,
  input: InputState,
  rawDt: number,
): StepEvents {
  const events: StepEvents = {
    rockHitIntensity: 0,
    blockadeHitIntensity: 0,
    buggyBump: false,
    inWater: false,
    enteredWater: false,
    waterSpeedNorm: 0,
    driftIntensity: 0,
    gearShiftUp: false,
    overtakeDir: 0,
    lapCompleted: false,
    checkpointPassed: false,
    eliminatedRacerId: null,
    driftBanked: 0,
    driftLost: false,
    finishedRace: false,
    boostActive: false,
    destroyedBlockades: [],
    destroyedObstacles: [],
    destructionHits: [],
  };

  if (state.phase !== 'playing') {
    return events;
  }

  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  state.elapsed += dt;

  const player = getPlayerRacer(state);
  const prevPos = player.position;

  // Build lightweight cached peer snapshot once per frame to avoid per-AI track lookups
  const peerViews = state.racers.map((pr) => ({
    id: pr.id,
    x: pr.x,
    z: pr.z,
    trackIndex: pr.trackIndex,
    trackS: pr.trackS,
    speed: pr.speed,
    eliminated: pr.eliminated,
    lateral: pr.cachedLateral,
    isPlayer: pr.isPlayer,
  }));

  for (const r of state.racers) {
    if (r.collisionCooldown > 0) r.collisionCooldown = Math.max(0, r.collisionCooldown - dt);
    if (r.hitFlash > 0) r.hitFlash = Math.max(0, r.hitFlash - dt * 3.5);
    const spec = getCarSpec(r.carId);

    if (r.isPlayer) {
      if (r.finished || r.eliminated) {
        r.vx *= Math.exp(-2.2 * dt);
        r.vz *= Math.exp(-2.2 * dt);
        r.speed = Math.hypot(r.vx, r.vz);
        r.isBoosting = false;
        r.boostSurge = 0;
        r.steerInputSmoothed *= Math.exp(-8 * dt);
        r.steerAngle *= Math.exp(-8 * dt);
        r.bodyRoll *= Math.exp(-6 * dt);
        r.bodyPitch *= Math.exp(-6 * dt);
        r.driftAngle *= Math.exp(-6 * dt);
      } else {
        // Ensure world velocity vector initializes coherently on start or after test overrides
        if (Math.abs(r.speed) > 0.2 && Math.hypot(r.vx, r.vz) < 0.1) {
          const { fx: f0, fz: z0 } = forwardFromYaw(r.yaw);
          r.vx = f0 * r.speed;
          r.vz = z0 * r.speed;
        }

        const nearForSurf = findNearestTrackPoint(track, r.x, r.z, r.trackIndex);
        r.cachedLateral = nearForSurf.lateral;
        const nearScSurf = findNearestShortcutPoint(track, r.x, r.z);
        const onScRoad = Boolean(
          nearScSurf &&
            nearScSurf.onShortcut &&
            track.shortcut &&
            Math.abs(nearScSurf.lateral) <= track.shortcut.roadHalfWidth,
        );
        const roadSurface = getTrackRoadSurface(track.mapId);
        let onRoundaboutRoad = false;
        for (let ri = 0; ri < track.roundabouts.length; ri++) {
          const rb = track.roundabouts[ri];
          const rdx = r.x - rb.x;
          const rdz = r.z - rb.z;
          const rDistSq = rdx * rdx + rdz * rdz;
          if (rDistSq <= rb.outerRadius * rb.outerRadius && rDistSq >= rb.islandRadius * rb.islandRadius * 0.92) {
            onRoundaboutRoad = true;
            break;
          }
        }
        r.surface = r.inWater
          ? 'water'
          : onScRoad || onRoundaboutRoad || Math.abs(nearForSurf.lateral) <= track.roadHalfWidth
          ? roadSurface
          : 'sand';

        const roadYaw = yawFromForward(nearForSurf.tx, nearForSurf.tz);
        const trackYawOffset = normalizeAngle(roadYaw - r.yaw);

        const stats = computeEffectiveCarStats(spec, state.playerUpgrades);
        const dyn = computeVehicleDynamicsStep({
          spec,
          stats,
          surface: r.surface,
          assists: state.assists,
          weatherGripMult: state.weatherGripMult,
          vx: r.vx,
          vz: r.vz,
          yaw: r.yaw,
          fallbackSpeed: r.speed,
          steerInputSmoothed: r.steerInputSmoothed,
          boostFuel: r.boostFuel,
          boostLocked: r.boostLocked,
          wasBoosting: r.isBoosting,
          boostSurge: r.boostSurge,
          driftAngle: r.driftAngle,
          trackYawOffset,
          timeSec: state.elapsed,
          input,
          dt,
        });

        r.steerInputSmoothed = dyn.steerInputSmoothed;
        r.boostFuel = dyn.boostFuel;
        r.isBoosting = dyn.isBoosting;
        r.boostLocked = dyn.boostLocked;
        r.boostSurge = dyn.boostSurge;
        r.weightTransfer = dyn.weightTransfer;
        if (dyn.isBoosting) {
          events.boostActive = true;
          state.boostTimeSec += dt;
        }

        r.yaw = normalizeAngle(r.yaw + dyn.yawDelta);

        const { fx, fz } = forwardFromYaw(r.yaw);
        const rx = -fz;
        const rz = fx;
        const fwdVel = dyn.fwdVel;
        const latVel = dyn.latVel;

        // Reconstruct world velocity (vx, vz)
        r.vx = fx * fwdVel + rx * latVel;
        r.vz = fz * fwdVel + rz * latVel;
        r.speed = fwdVel;

        // Calculate clean slip angle (driftAngle) between heading & velocity direction
        const vMag = Math.hypot(r.vx, r.vz);
        if (vMag > 3.5 && fwdVel > 2.0) {
          const velYaw = yawFromForward(r.vx, r.vz);
          const rawDrift = normalizeAngle(r.yaw - velYaw);
          const clampedDrift = Math.max(-0.62, Math.min(0.62, rawDrift));
          r.driftAngle += (clampedDrift - r.driftAngle) * (1 - Math.exp(-14 * dt));
          const targetMoveYaw = normalizeAngle(r.yaw - r.driftAngle * 0.85);
          r.moveYaw += normalizeAngle(targetMoveYaw - r.moveYaw) * (1 - Math.exp(-9 * dt));
        } else {
          r.driftAngle *= Math.exp(-10 * dt);
          r.moveYaw = r.yaw;
        }

        events.driftIntensity = Math.min(1, Math.max(0, (Math.abs(r.driftAngle) - 0.08) / 0.34));

        const rawSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
        const visualCounterSteer =
          Math.abs(r.driftAngle) > 0.1 && Math.abs(rawSteer) < 0.15
            ? -r.driftAngle * 0.55
            : r.steerInputSmoothed * 0.38;
        r.steerAngle += (Math.max(-0.42, Math.min(0.42, visualCounterSteer)) - r.steerAngle) * (1 - Math.exp(-10 * dt));

        r.bodyRoll += (dyn.targetRoll - r.bodyRoll) * (1 - Math.exp(-6.5 * dt));
        r.bodyPitch += (dyn.targetPitch - r.bodyPitch) * (1 - Math.exp(-7.5 * dt));
        r.bodyHeave += (dyn.targetHeave - r.bodyHeave) * (1 - Math.exp(-14 * dt));

        const { gear } = computeGearFromMph(speedToMph(r.speed));
        if (gear > r.prevGear && (input.forward || dyn.isBoosting)) {
          events.gearShiftUp = true;
        }
        r.prevGear = gear;
      }
    } else if (r.eliminated) {
      r.vx *= Math.exp(-3.2 * dt);
      r.vz *= Math.exp(-3.2 * dt);
      r.speed = Math.hypot(r.vx, r.vz);
      r.isBoosting = false;
    } else {
      computeSmartAiSteering(r, state, track, dt, peerViews);
    }

    // Advance world position using true velocity vector (vx, vz)
    r.x += r.vx * dt;
    r.z += r.vz * dt;
    r.wheelSpin += (r.speed / 0.48) * dt;

    // v5.1: Boost Pad triggers (respecting 3% / 30% nitro lockout hysteresis)
    r.boostPadTimer = Math.max(0, (r.boostPadTimer ?? 0) - dt);
    r.boostPadCooldown = Math.max(0, (r.boostPadCooldown ?? 0) - dt);
    if (r.boostPadCooldown <= 0 && track.boostPads && track.boostPads.length > 0) {
      const hitPad = findNearestBoostPad(track.boostPads, r.x, r.z, r.y ?? 0);
      if (hitPad) {
        r.boostPadTimer = TUNING.stunt.boostPadDurationSec;
        r.boostPadCooldown = TUNING.stunt.boostPadCooldownSec;
        const speedBoost = TUNING.stunt.boostPadImpulse;
        const targetSpd = Math.min(
          spec.boostMaxSpeed * TUNING.stunt.boostPadMaxSpeedMult,
          Math.max(Math.abs(r.speed) + speedBoost, spec.maxSpeed * 1.15),
        );
        const { fx: pfx, fz: pfz } = forwardFromYaw(r.yaw);
        r.speed = targetSpd;
        r.vx = pfx * targetSpd;
        r.vz = pfz * targetSpd;
        r.boostFuel = Math.min(100, r.boostFuel + TUNING.stunt.boostPadFuelBonus);
        // Rearm locked tank only if charge actually crosses the 30% invariant threshold
        if (r.boostLocked && r.boostFuel >= TUNING.nitro.rearmThreshold) {
          r.boostLocked = false;
        }
        r.boostSurge = Math.min(1, Math.max(r.boostSurge, 0.92));
        if (r.isPlayer) {
          events.boostPadTriggered = true;
          events.boostActive = true;
        }
      }
    }

    // v5.8: True 3D arc-length coupling for Loop-de-Loops so both player & AI bots travel smoothly
    // around the full 360° circle without 2D teleporting, sideways heading collapse, or getting stuck.
    let onLoopRail = false;
    const loopStunt =
      track.stunts && track.stunts.length > 0
        ? (r.stuntId != null
            ? track.stunts.find((st) => st.id === r.stuntId && st.kind === 'loop') ?? null
            : track.stunts.find((st) => {
                if (st.kind !== 'loop') return false;
                if ((r.y ?? 0) > 4.0) return false;
                const relS = wrapDistance(r.trackS - st.startS, track.totalLength);
                return relS >= -2.5 && relS <= 14.0 && r.speed > 8;
              }) ?? null)
        : null;

    if (loopStunt && (r.grounded !== false || r.stuntId === loopStunt.id)) {
      if (r.stuntId !== loopStunt.id) {
        const relS = Math.max(0, wrapDistance(r.trackS - loopStunt.startS, track.totalLength));
        const initU = Math.max(0, Math.min(0.12, relS / loopStunt.length));
        const initFrame = sampleStuntFrameAtU(loopStunt, initU);
        const dx = r.x - initFrame.x;
        const dy = (r.y ?? 0) - initFrame.y;
        const dz = r.z - initFrame.z;
        const railLimit = Math.max(2.5, initFrame.halfWidth - BUGGY_RADIUS * 0.85);
        const lat = Math.max(-railLimit, Math.min(railLimit, dx * initFrame.rx + dy * initFrame.ry + dz * initFrame.rz));
        r.stuntId = loopStunt.id;
        r.stuntU = initU;
        r.stuntLat = lat;
      }

      // Ensure AI bots always carry enough momentum to clear the full 360° loop cleanly
      let loopSpeed = r.speed;
      if (!r.isPlayer && !r.finished && !r.eliminated) {
        const botFloor = Math.max(TUNING.stunt.invertedStickSpeed * 1.48, 36);
        if (loopSpeed < botFloor) {
          loopSpeed = Math.min(spec.boostMaxSpeed * 0.96, loopSpeed + 42 * dt);
          r.speed = loopSpeed;
        }
      }

      const curU = r.stuntU ?? 0;
      const sampleCur = sampleStuntFrameAtU(loopStunt, curU);
      const isSteepOrInverted = sampleCur.uy < 0.35;
      const minStick = sampleCur.uy < -0.25 ? TUNING.stunt.invertedStickSpeed : TUNING.stunt.minLoopStickSpeed;

      // Players who deliberately brake/stop upside-down still detach naturally under gravity
      if (r.isPlayer && isSteepOrInverted && loopSpeed < minStick * 0.82 && (r.boostPadTimer ?? 0) <= 0) {
        r.stuntId = null;
        r.stuntU = 0;
        r.surfaceFwdX = undefined;
        r.surfaceFwdY = undefined;
        r.surfaceFwdZ = undefined;
        r.grounded = false;
        r.vy = -4;
        r.onStuntKind = null;
      } else {
        onLoopRail = true;
        r.onStuntKind = 'loop';
        const nextU = curU + (Math.max(4, loopSpeed) * dt) / Math.max(loopStunt.length, loopStunt.arcLength);
        if (nextU >= 1.0) {
          // Clean seamless release onto exit road centerline
          const exitSm = sampleTrackAt(track, loopStunt.endS);
          const railLimit = Math.max(2.5, loopStunt.halfWidth - BUGGY_RADIUS * 0.85);
          const lat = Math.max(-railLimit, Math.min(railLimit, r.stuntLat ?? 0));
          const exitYaw = yawFromForward(exitSm.tx, exitSm.tz);
          r.x = exitSm.x + exitSm.nx * lat;
          r.z = exitSm.z + exitSm.nz * lat;
          r.y = 0;
          r.vy = 0;
          r.grounded = true;
          r.airborneTimer = 0;
          r.yaw = exitYaw;
          r.moveYaw = exitYaw;
          r.vx = exitSm.tx * Math.max(12, loopSpeed);
          r.vz = exitSm.tz * Math.max(12, loopSpeed);
          r.speed = Math.max(12, loopSpeed);
          r.trackS = loopStunt.endS;
          r.surfaceNormalX = 0;
          r.surfaceNormalY = 1;
          r.surfaceNormalZ = 0;
          r.surfaceFwdX = undefined;
          r.surfaceFwdY = undefined;
          r.surfaceFwdZ = undefined;
          r.stuntId = null;
          r.stuntU = 0;
          r.stuntLat = 0;
          r.onStuntKind = null;
          r.aiStuckTimer = 0;
        } else {
          r.stuntU = nextU;
          const f = sampleStuntFrameAtU(loopStunt, nextU);
          const railLimit = Math.max(2.5, f.halfWidth - BUGGY_RADIUS * 0.85);
          // Gentle lane control inside the loop while keeping smooth tracking
          const steerLat = r.isPlayer
            ? ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * 7.5
            : Math.max(-4.5, Math.min(4.5, (r.aiTargetLane - (r.stuntLat ?? 0)) * 1.8));
          const lat = Math.max(-railLimit, Math.min(railLimit, (r.stuntLat ?? 0) + steerLat * dt));
          r.stuntLat = lat;
          r.x = f.x + f.rx * lat;
          r.y = Math.max(0, f.y + f.ry * lat);
          r.z = f.z + f.rz * lat;
          r.vy = 0;
          r.grounded = true;
          r.airborneTimer = 0;
          r.surfaceFwdX = f.tx;
          r.surfaceFwdY = f.ty;
          r.surfaceFwdZ = f.tz;
          r.surfaceNormalX = f.ux;
          r.surfaceNormalY = f.uy;
          r.surfaceNormalZ = f.uz;
          const horizLen = Math.hypot(f.tx, f.tz);
          if (horizLen > 0.25) {
            r.yaw = yawFromForward(f.tx / horizLen, f.tz / horizLen);
            r.moveYaw = r.yaw;
          }
          r.vx = f.tx * loopSpeed;
          r.vz = f.tz * loopSpeed;
          r.trackS = ((loopStunt.startS + nextU * loopStunt.length) % track.totalLength + track.totalLength) % track.totalLength;
          r.wrongWayTimer = 0;
          r.offTrackTimer = 0;
          r.aiStuckTimer = 0;
        }
      }
    } else {
      r.surfaceFwdX = undefined;
      r.surfaceFwdY = undefined;
      r.surfaceFwdZ = undefined;
      // v5.1: Stunt track 3D surface normal, artificial downforce & gravity detachment (non-loop stunts)
      const activeStunt =
        track.stunts && track.stunts.length > 0
          ? sampleStuntSurface(track.stunts, track.totalLength, r.trackS, r.x, r.y ?? 0, r.z)
          : null;

      if (activeStunt) {
        r.onStuntKind = activeStunt.kind;
        const surfPhys = computeSurfaceRelativePhysics({
          speed: r.speed,
          surfaceNormal: { x: activeStunt.nx, y: activeStunt.ny, z: activeStunt.nz },
          isGap: activeStunt.isGap,
          boostPadActive: (r.boostPadTimer ?? 0) > 0,
          dt,
        });

        if (activeStunt.isGap) {
          // Launch cleanly across open gap jump with parabolic arc
          if (r.grounded && r.speed > 10) {
            r.vy = Math.max(r.vy ?? 0, r.speed * activeStunt.launchUpMult);
          }
          r.grounded = false;
          r.airborneTimer = (r.airborneTimer ?? 0) + dt;
          r.vy = (r.vy ?? 0) - TUNING.stunt.gravity * dt;
          r.y = Math.max(0, (r.y ?? 0) + r.vy * dt);
          const airAlign = 1 - Math.exp(-TUNING.stunt.airborneAlignRate * dt);
          const rn = rotateNormalTowardUp(
            r.surfaceNormalX ?? 0,
            r.surfaceNormalY ?? 1,
            r.surfaceNormalZ ?? 0,
            airAlign,
          );
          r.surfaceNormalX = rn.x;
          r.surfaceNormalY = rn.y;
          r.surfaceNormalZ = rn.z;
        } else if (surfPhys.staysGlued) {
          // Smoothly adhere to deck surface and align normal
          r.grounded = true;
          r.airborneTimer = 0;
          r.vy = 0;
          const yBlend = 1 - Math.exp(-16 * dt);
          r.y = (r.y ?? 0) + (activeStunt.y - (r.y ?? 0)) * yBlend;
          const nBlend = 1 - Math.exp(-TUNING.stunt.surfaceAlignRate * dt);
          const rn = slerpUnitVectors(
            r.surfaceNormalX ?? 0,
            r.surfaceNormalY ?? 1,
            r.surfaceNormalZ ?? 0,
            activeStunt.nx,
            activeStunt.ny,
            activeStunt.nz,
            nBlend,
          );
          r.surfaceNormalX = rn.x;
          r.surfaceNormalY = rn.y;
          r.surfaceNormalZ = rn.z;

          // Smooth raised side guardrail containment so cars don't clip or hard-snap laterally
          const railLimit = Math.max(2.5, activeStunt.halfWidth - BUGGY_RADIUS * 0.85);
          if (Math.abs(activeStunt.lateral) > railLimit) {
            const sign = activeStunt.lateral >= 0 ? 1 : -1;
            const clampedLat = sign * railLimit;
            const targetX = activeStunt.x + activeStunt.rx * clampedLat;
            const targetZ = activeStunt.z + activeStunt.rz * clampedLat;
            const railBlend = 1 - Math.exp(-22 * dt);
            r.x += (targetX - r.x) * railBlend;
            r.z += (targetZ - r.z) * railBlend;
            const vn = r.vx * activeStunt.rx + r.vz * activeStunt.rz;
            if (vn * sign > 0) {
              r.vx -= activeStunt.rx * vn * (1 + TUNING.stunt.guardrailRestitution * 0.45);
              r.vz -= activeStunt.rz * vn * (1 + TUNING.stunt.guardrailRestitution * 0.45);
            }
          }
        } else {
          // Below minimum speed on steep bank/inversion: gravity pulls car off naturally
          r.grounded = false;
          r.airborneTimer = (r.airborneTimer ?? 0) + dt;
          r.vy = (r.vy ?? 0) - TUNING.stunt.gravity * dt;
          r.y = Math.max(0, (r.y ?? 0) + r.vy * dt);
          const airAlign = 1 - Math.exp(-TUNING.stunt.airborneAlignRate * dt);
          const rn = rotateNormalTowardUp(
            r.surfaceNormalX ?? 0,
            r.surfaceNormalY ?? 1,
            r.surfaceNormalZ ?? 0,
            airAlign,
          );
          r.surfaceNormalX = rn.x;
          r.surfaceNormalY = rn.y;
          r.surfaceNormalZ = rn.z;
          if (r.y <= 0.01) {
            r.y = 0;
            r.vy = 0;
            r.grounded = true;
            r.airborneTimer = 0;
          }
        }
      } else {
        r.onStuntKind = null;
        if ((r.y ?? 0) > 0.02) {
          r.grounded = false;
          r.vy = (r.vy ?? 0) - TUNING.stunt.gravity * dt;
          r.y = Math.max(0, (r.y ?? 0) + r.vy * dt);
          if (r.y <= 0.02) {
            r.y = 0;
            r.vy = 0;
            r.grounded = true;
            r.airborneTimer = 0;
          }
        } else {
          r.y = 0;
          r.vy = 0;
          r.grounded = true;
          r.airborneTimer = 0;
        }
        const nBlend = 1 - Math.exp(-10 * dt);
        const rn = rotateNormalTowardUp(
          r.surfaceNormalX ?? 0,
          r.surfaceNormalY ?? 1,
          r.surfaceNormalZ ?? 0,
          nBlend,
        );
        r.surfaceNormalX = rn.x;
        r.surfaceNormalY = rn.y;
        r.surfaceNormalZ = rn.z;
      }
    }

    // Water physics: gate on elevation so overhead loops/stunts above rivers stay dry
    r.wasInWater = r.inWater;
    r.inWater = !onLoopRail && (r.y ?? 0) < 1.8 && isInsideRiver(r.x, r.z, track);
    if (r.inWater && !r.isBoosting) {
      const resist = r.isPlayer ? computeEffectiveCarStats(spec, state.playerUpgrades).offroadPenaltyResist : spec.offroadPenaltyResist;
      const waterDrag = Math.exp(-(0.92 * (1 - resist * 0.4)) * dt);
      r.vx *= waterDrag;
      r.vz *= waterDrag;
      r.speed *= waterDrag;
    }
    if (r.isPlayer && r.inWater) {
      events.inWater = true;
      events.waterSpeedNorm = Math.min(1.5, Math.hypot(r.vx, r.vz) / spec.maxSpeed);
      if (!r.wasInWater && Math.hypot(r.vx, r.vz) > 8) {
        events.enteredWater = true;
      }
    }

    // Skip flat 2D off-road drag & ground corridor wall snapping while riding a 3D loop arc
    if (onLoopRail) {
      updateProgress(r, track, state.elapsed, state.totalLaps, r.trackS);
      continue;
    }

    // Off-road sand drag & canyon/shortcut corridor bounds
    const nearCheck = findNearestTrackPoint(track, r.x, r.z, r.trackIndex);
    const nearSc = findNearestShortcutPoint(track, r.x, r.z);
    const onShortcut = Boolean(nearSc && nearSc.onShortcut && track.shortcut);
    r.onShortcut = onShortcut;

    if (onShortcut && nearSc && track.shortcut) {
      const scAbsLat = Math.abs(nearSc.lateral);
      if (scAbsLat > track.shortcut.roadHalfWidth) {
        const resist = r.isPlayer ? computeEffectiveCarStats(spec, state.playerUpgrades).offroadPenaltyResist : spec.offroadPenaltyResist;
        const offDrag = Math.exp(-(0.85 * (1 - resist * 0.55)) * dt);
        r.vx *= offDrag;
        r.vz *= offDrag;
        r.speed *= offDrag;
      }
      const scMaxLat = track.shortcut.roadHalfWidth + 3.0 - BUGGY_RADIUS;
      if (scAbsLat > scMaxLat && Math.abs(nearCheck.lateral) > SHOULDER_HALF_WIDTH - 2) {
        const sign = nearSc.lateral >= 0 ? 1 : -1;
        r.x = nearSc.x + nearSc.nx * sign * scMaxLat;
        r.z = nearSc.z + nearSc.nz * sign * scMaxLat;
      }
    } else {
      // Check if racer is inside any 360° circle drive-around roundabout
      let activeRoundabout: (typeof track.roundabouts)[number] | null = null;
      for (let ri = 0; ri < track.roundabouts.length; ri++) {
        const rb = track.roundabouts[ri];
        const rdx = r.x - rb.x;
        const rdz = r.z - rb.z;
        if (rdx * rdx + rdz * rdz <= (rb.outerRadius + 4.5) * (rb.outerRadius + 4.5)) {
          activeRoundabout = rb;
          break;
        }
      }

      const absLat = Math.abs(nearCheck.lateral);
      if (!activeRoundabout && absLat > track.roadHalfWidth) {
        const resist = r.isPlayer ? computeEffectiveCarStats(spec, state.playerUpgrades).offroadPenaltyResist : spec.offroadPenaltyResist;
        const offDrag = Math.exp(-(1.05 * (1 - resist * 0.55)) * dt);
        r.vx *= offDrag;
        r.vz *= offDrag;
        r.speed *= offDrag;
      }

      if (activeRoundabout) {
        // Keep racer inside the circular 360° outer wall, EXCEPT leave seamless entry/exit along the main road!
        const rdx = r.x - activeRoundabout.x;
        const rdz = r.z - activeRoundabout.z;
        const rDist = Math.hypot(rdx, rdz);
        const maxR = activeRoundabout.outerRadius - BUGGY_RADIUS;
        const inEntryExitCorridor = absLat <= SHOULDER_HALF_WIDTH - BUGGY_RADIUS;
        if (rDist > maxR && rDist > 0.0001 && !inEntryExitCorridor) {
          const onx = rdx / rDist;
          const onz = rdz / rDist;
          r.x = activeRoundabout.x + onx * maxR;
          r.z = activeRoundabout.z + onz * maxR;
          const vn = r.vx * onx + r.vz * onz;
          if (vn > 0) {
            r.vx -= onx * vn * 1.25;
            r.vz -= onz * vn * 1.25;
          }
          r.vx *= 0.92;
          r.vz *= 0.92;
          r.speed = Math.hypot(r.vx, r.vz) * (r.speed < 0 ? -1 : 1);
          if (r.isPlayer && Math.hypot(r.vx, r.vz) > 10 && r.collisionCooldown <= 0) {
            events.rockHitIntensity = Math.max(events.rockHitIntensity, 0.42);
            events.destructionHits.push({ x: r.x, z: r.z, kind: 'rock', intensity: 0.42 });
            r.hitFlash = 0.6;
            r.damageLevel = Math.min(1, r.damageLevel + 0.06);
            r.collisionCooldown = 0.28;
          }
        }
      } else {
        // Keep inside outer canyon corridor with glancing slide impulse (no sticky wall snagging)
        const maxLat = SHOULDER_HALF_WIDTH - BUGGY_RADIUS;
        if (absLat > maxLat) {
          const sign = nearCheck.lateral >= 0 ? 1 : -1;
          r.x = nearCheck.x + nearCheck.nx * sign * maxLat;
          r.z = nearCheck.z + nearCheck.nz * sign * maxLat;
          const vn = r.vx * nearCheck.nx * sign + r.vz * nearCheck.nz * sign;
          if (vn > 0) {
            r.vx -= nearCheck.nx * sign * vn * TUNING.collision.wallBounceFactor;
            r.vz -= nearCheck.nz * sign * vn * TUNING.collision.wallBounceFactor;
          }
          const spdNow = Math.hypot(r.vx, r.vz);
          if (spdNow > 10) {
            r.vx *= TUNING.collision.wallSpeedRetain;
            r.vz *= TUNING.collision.wallSpeedRetain;
            r.speed *= TUNING.collision.wallSpeedRetain;
            if (r.isPlayer && r.collisionCooldown <= 0) {
              events.rockHitIntensity = Math.max(events.rockHitIntensity, 0.5);
              events.destructionHits.push({ x: r.x, z: r.z, kind: 'rock', intensity: 0.5 });
              state.crashCount += 1;
              r.hitFlash = 0.75;
              r.damageLevel = Math.min(1, r.damageLevel + 0.08);
              r.collisionCooldown = TUNING.collision.cooldownSec;
            }
          }
        }
      }
    }

    // Destructible roadside rock boulders & cliff obstacles
    for (let i = 0; i < track.obstacles.length; i++) {
      const ob = track.obstacles[i];
      if (!ob.onEdge || state.destroyedObstacleIds.has(ob.id)) continue;
      const dx = r.x - ob.x;
      const dz = r.z - ob.z;
      const minDist = BUGGY_RADIUS + ob.radius * 0.85;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const impactSpeed = Math.max(Math.abs(r.speed), Math.hypot(r.vx, r.vz));
        if (ob.kind !== 'cliff' && (impactSpeed > 15 || r.isBoosting)) {
          state.destroyedObstacleIds.add(ob.id);
          events.destroyedObstacles.push(ob.id);
          const mul = r.isPlayer ? 0.68 : 0.76;
          r.vx *= mul;
          r.vz *= mul;
          r.speed *= mul;
          const intensity = Math.min(1, impactSpeed / spec.maxSpeed);
          events.destructionHits.push({
            x: ob.x,
            z: ob.z,
            kind: 'rock',
            intensity,
            vx: r.vx,
            vz: r.vz,
          });
          if (r.isPlayer) {
            events.rockHitIntensity = Math.max(events.rockHitIntensity, intensity);
            r.hitFlash = 1.0;
            r.damageLevel = Math.min(1, r.damageLevel + 0.14);
          }
          continue;
        }

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;
        r.x += nx * overlap;
        r.z += nz * overlap;

        // Glancing bounce reflection along obstacle normal instead of dead stop
        const vn = r.vx * nx + r.vz * nz;
        if (vn < 0) {
          r.vx -= nx * vn * 1.38;
          r.vz -= nz * vn * 1.38;
        }
        const mul = r.isPlayer ? 0.68 : 0.76;
        r.vx *= mul;
        r.vz *= mul;
        r.speed = Math.hypot(r.vx, r.vz) * (r.speed < 0 ? -1 : 1);
        if (r.isPlayer && impactSpeed > 6 && r.collisionCooldown <= 0) {
          const intensity = Math.min(1, impactSpeed / spec.maxSpeed);
          events.rockHitIntensity = Math.max(events.rockHitIntensity, intensity);
          events.destructionHits.push({ x: r.x, z: r.z, kind: 'rock', intensity });
          r.hitFlash = 0.85;
          r.damageLevel = Math.min(1, r.damageLevel + 0.1);
          r.collisionCooldown = 0.32;
        }
      }
    }

    // v3.6: Solid colliders for ALL trees, palms, cacti, far rocks, buildings, bricks, poles & roundabout islands!
    for (let i = 0; i < track.solidColliders.length; i++) {
      const col = track.solidColliders[i];
      const dx = r.x - col.x;
      const dz = r.z - col.z;
      const minDist = BUGGY_RADIUS + col.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = distSq > 0.0001 ? Math.sqrt(distSq) : 0.0001;
        const nx = distSq > 0.0001 ? dx / dist : 1;
        const nz = distSq > 0.0001 ? dz / dist : 0;
        const overlap = minDist - dist;
        r.x += nx * (overlap + 0.02);
        r.z += nz * (overlap + 0.02);

        const impactSpeed = Math.max(Math.abs(r.speed), Math.hypot(r.vx, r.vz));
        const vn = r.vx * nx + r.vz * nz;
        if (vn < 0) {
          // Bounce factor = 1 + e (energy-safe when e <= 1.0)
          const bounceFactor =
            col.kind === 'island'
              ? 1 + Math.min(0.32, TUNING.collision.islandRestitution)
              : 1 + Math.min(0.42, TUNING.collision.solidRestitution);
          r.vx -= nx * vn * bounceFactor;
          r.vz -= nz * vn * bounceFactor;
        }
        const retain = col.kind === 'island' ? 0.86 : 0.72;
        r.vx *= retain;
        r.vz *= retain;
        r.speed = Math.hypot(r.vx, r.vz) * (r.speed < 0 ? -1 : 1);

        if (r.isPlayer && impactSpeed > 5 && r.collisionCooldown <= 0) {
          const intensity = Math.min(1, Math.max(0.32, impactSpeed / spec.maxSpeed));
          events.rockHitIntensity = Math.max(events.rockHitIntensity, intensity);
          events.destructionHits.push({
            x: r.x - nx * BUGGY_RADIUS * 0.6,
            z: r.z - nz * BUGGY_RADIUS * 0.6,
            kind: 'rock',
            intensity,
          });
          state.crashCount += 1;
          r.hitFlash = 0.82;
          r.damageLevel = Math.min(1, r.damageLevel + (col.kind === 'island' ? 0.06 : 0.09));
          r.collisionCooldown = TUNING.collision.cooldownSec;
        }
      }
    }

    // Destructible concrete river blockade barriers
    for (let i = 0; i < track.rivers.length; i++) {
      const rv = track.rivers[i];
      for (let j = 0; j < rv.blockades.length; j++) {
        const blk = rv.blockades[j];
        if (state.destroyedBlockadeIds.has(blk.id)) continue;

        const dx = r.x - blk.x;
        const dz = r.z - blk.z;
        const localAlong = dx * blk.tx + dz * blk.tz;
        const localLat = dx * blk.nx + dz * blk.nz;

        const clampedAlong = Math.max(-blk.halfDepth, Math.min(blk.halfDepth, localAlong));
        const clampedLat = Math.max(-blk.halfWidth, Math.min(blk.halfWidth, localLat));
        const diffAlong = localAlong - clampedAlong;
        const diffLat = localLat - clampedLat;
        const distSq = diffAlong * diffAlong + diffLat * diffLat;

        if (distSq < BUGGY_RADIUS * BUGGY_RADIUS) {
          const impactSpeed = Math.max(Math.abs(r.speed), Math.hypot(r.vx, r.vz));
          const intensity = Math.min(1, Math.max(0.35, impactSpeed / spec.maxSpeed));

          if (impactSpeed >= 13 || r.isBoosting) {
            state.destroyedBlockadeIds.add(blk.id);
            events.destroyedBlockades.push(blk.id);
            events.destructionHits.push({
              x: blk.x,
              z: blk.z,
              kind: 'blockade',
              intensity,
              vx: r.vx,
              vz: r.vz,
            });
            const mul = r.isPlayer ? 0.56 : 0.7;
            r.vx *= mul;
            r.vz *= mul;
            r.speed *= mul;
            if (r.isPlayer) {
              events.blockadeHitIntensity = Math.max(events.blockadeHitIntensity, intensity);
              r.hitFlash = 1.0;
              r.damageLevel = Math.min(1, r.damageLevel + 0.18);
              r.collisionCooldown = 0.28;
            }
            continue;
          }

          const dist = Math.sqrt(distSq);
          let pushAlong = 0;
          let pushLat = 0;
          if (dist > 0.0001) {
            const overlap = BUGGY_RADIUS - dist;
            pushAlong = (diffAlong / dist) * overlap;
            pushLat = (diffLat / dist) * overlap;
          } else {
            pushAlong = (localAlong >= 0 ? 1 : -1) * (blk.halfDepth + BUGGY_RADIUS);
          }

          r.x += blk.tx * pushAlong + blk.nx * pushLat;
          r.z += blk.tz * pushAlong + blk.nz * pushLat;

          const mul = r.isPlayer ? 0.38 : 0.6;
          r.vx *= mul;
          r.vz *= mul;
          r.speed *= mul;
          if (r.isPlayer && impactSpeed > 4 && r.collisionCooldown <= 0) {
            events.blockadeHitIntensity = Math.max(events.blockadeHitIntensity, intensity);
            events.destructionHits.push({ x: r.x, z: r.z, kind: 'blockade', intensity });
            r.hitFlash = 0.9;
            r.collisionCooldown = 0.32;
          }
        }
      }
    }

    const progRes = updateProgress(r, track, state.elapsed, state.totalLaps);
    if (r.isPlayer) {
      // Off-track timer: outside road surface on a non-shortcut section (ignoring roundabouts)
      const nearPt = findNearestTrackPoint(track, r.x, r.z, r.trackIndex);
      let inRoundabout = false;
      for (let ri = 0; ri < track.roundabouts.length; ri++) {
        const rb = track.roundabouts[ri];
        const rdx = r.x - rb.x;
        const rdz = r.z - rb.z;
        if (rdx * rdx + rdz * rdz <= (rb.outerRadius + 2.0) * (rb.outerRadius + 2.0)) {
          inRoundabout = true;
          break;
        }
      }
      const isOffRoad = !r.onShortcut && !inRoundabout && Math.abs(nearPt.lateral) > track.roadHalfWidth + 1.5;
      r.offTrackTimer = isOffRoad && !r.finished ? (r.offTrackTimer ?? 0) + dt : 0;

      // Record last safe non-inverted grounded anchor for instant one-button reset
      if (
        !r.onStuntKind &&
        (r.grounded ?? true) &&
        (r.surfaceNormalY ?? 1) > 0.85 &&
        !isOffRoad &&
        (r.y ?? 0) < 0.5
      ) {
        r.safeX = nearPt.x;
        r.safeZ = nearPt.z;
        r.safeYaw = Math.atan2(-nearPt.tx, -nearPt.tz);
        r.safeS = r.trackS;
        r.safeTrackIndex = r.trackIndex;
      }

      // Wrong-way timer: velocity pointing opposite track tangent
      const spd = Math.hypot(r.vx, r.vz);
      const tangentDot = spd > 2.5 ? (r.vx * nearPt.tx + r.vz * nearPt.tz) / spd : 0;
      r.wrongWayTimer = tangentDot < -0.3 && !r.finished ? (r.wrongWayTimer ?? 0) + dt : 0;

      if (progRes.lapCompleted) events.lapCompleted = true;
      if (progRes.finishedRace) {
        events.finishedRace = true;
        state.phase = 'gameover';
      }
    }
  }

  // Car-vs-car hard trading-paint collisions
  for (let i = 0; i < state.racers.length; i++) {
    for (let j = i + 1; j < state.racers.length; j++) {
      const a = state.racers[i];
      const b = state.racers[j];
      if (a.eliminated || b.eliminated) continue;
      if (Math.abs((a.y ?? 0) - (b.y ?? 0)) > 2.6) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const minDist = BUGGY_RADIUS * 1.85;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const halfPush = (minDist - dist) * 0.55;
        a.x -= nx * halfPush;
        a.z -= nz * halfPush;
        b.x += nx * halfPush;
        b.z += nz * halfPush;

        const colRand = mulberry32(((a.x * 31 + b.z * 17 + state.elapsed * 60) | 0) ^ 0x9e3779b9);
        a.bodyRoll += (colRand() - 0.5) * 0.05;
        b.bodyRoll += (colRand() - 0.5) * 0.05;

        // --- Mass-scaled real momentum exchange --------------------------------
        const massA = getCarSpec(a.carId).massKg;
        const massB = getCarSpec(b.carId).massKg;
        const invMassA = 1 / Math.max(600, massA);
        const invMassB = 1 / Math.max(600, massB);
        const avN = a.vx * nx + a.vz * nz;
        const bvN = b.vx * nx + b.vz * nz;
        const closingVel = avN - bvN;
        const restitution = 0.38;
        const impulseMag = (closingVel * (1 + restitution)) / (invMassA + invMassB);
        if (impulseMag > 0) {
          a.vx -= nx * impulseMag * invMassA;
          a.vz -= nz * impulseMag * invMassA;
          b.vx += nx * impulseMag * invMassB;
          b.vz += nz * impulseMag * invMassB;
        }
        const combined = Math.max(0, closingVel * (1 + restitution) * 0.5);

        // Only apply yaw spin-out nudge on genuine closing impacts gated by cooldown (prevents 60Hz spin-out pileups!)
        const isAiPair = !a.isPlayer && !b.isPlayer;
        const canHitFx = a.collisionCooldown <= 0 || b.collisionCooldown <= 0;
        const fx = -Math.sin(a.yaw);
        const fz = -Math.cos(a.yaw);
        const leverZ = dx * -fz + dz * fx;
        const lateral = Math.abs(leverZ);
        if (closingVel > 1.8 && lateral > 0.45 && canHitFx) {
          const spinDir = leverZ > 0 ? 1 : -1;
          const maxNudge = isAiPair ? 0.045 : 0.12;
          a.yaw = normalizeAngle(
            a.yaw + spinDir * Math.min(maxNudge, combined * 0.006 * (massB / Math.max(massA, massB))),
          );
          b.yaw = normalizeAngle(
            b.yaw - spinDir * Math.min(maxNudge, combined * 0.006 * (massA / Math.max(massA, massB))),
          );
        }

        // Keep AI scalar speed honest with post-impact world velocity so blocked cars can detect & clear jams
        if (closingVel > 2.2) {
          const aFwd = -Math.sin(a.yaw) * a.vx + -Math.cos(a.yaw) * a.vz;
          const bFwd = -Math.sin(b.yaw) * b.vx + -Math.cos(b.yaw) * b.vz;
          if (!a.isPlayer) a.speed = Math.max(0, a.speed * 0.55 + Math.max(0, aFwd) * 0.45);
          if (!b.isPlayer) b.speed = Math.max(0, b.speed * 0.55 + Math.max(0, bFwd) * 0.45);
        }

        const relSpeed = Math.abs(closingVel) + Math.abs(a.speed - b.speed);
        if (closingVel > 1.5 && relSpeed > 5.5 && canHitFx) {
          events.destructionHits.push({
            x: (a.x + b.x) * 0.5,
            z: (a.z + b.z) * 0.5,
            kind: 'car',
            intensity: Math.min(1, relSpeed / 24),
          });
          a.hitFlash = 0.85;
          b.hitFlash = 0.85;
          a.damageLevel = Math.min(1, a.damageLevel + 0.06);
          b.damageLevel = Math.min(1, b.damageLevel + 0.06);
          a.speed *= 0.94;
          b.speed *= 0.94;
          if (!a.isPlayer) a.collisionCooldown = Math.max(a.collisionCooldown, 0.28);
          if (!b.isPlayer) b.collisionCooldown = Math.max(b.collisionCooldown, 0.28);
        }

        if ((a.isPlayer || b.isPlayer) && player.collisionCooldown <= 0) {
          events.buggyBump = true;
          state.crashCount += 1;
          player.collisionCooldown = 0.25;
        }
      }
    }
  }

  updatePositions(state.racers);

  const mph = speedToMph(player.speed);
  if (mph > state.topSpeedMph) {
    state.topSpeedMph = mph;
  }
  const driftDeg = Math.abs((player.driftAngle * 180) / Math.PI);
  if (driftDeg > state.peakDriftDeg) {
    state.peakDriftDeg = driftDeg;
  }
  state.speedSum += mph;
  state.speedSamples += 1;

  if (player.position < prevPos) events.overtakeDir = 1;
  else if (player.position > prevPos) events.overtakeDir = -1;

  // Step mode-specific rules (Time Trial ghost, Checkpoint Rush timer, Elimination knockout, Drift scoring)
  const sortedRanking = [...state.racers].sort((a, b) => a.position - b.position);
  const modeTick = stepModeRules({
    modeState: state.modeState,
    elapsed: state.elapsed,
    dt,
    playerX: player.x,
    playerZ: player.z,
    playerYaw: player.yaw,
    playerSteerAngle: player.steerAngle,
    playerSpeedMph: mph,
    playerDriftRad: player.driftAngle,
    playerInWater: player.inWater,
    playerLapProgress: player.lapProgress,
    playerLapCompleted: events.lapCompleted,
    hardCrash: Math.max(events.rockHitIntensity, events.blockadeHitIntensity) > 0.45,
    activeRacerRanking: sortedRanking,
  });

  if (modeTick.checkpointPassed) events.checkpointPassed = true;
  if (modeTick.driftBanked > 0) events.driftBanked = modeTick.driftBanked;
  if (modeTick.driftLost) events.driftLost = true;

  if (modeTick.eliminatedRacerId) {
    events.eliminatedRacerId = modeTick.eliminatedRacerId;
    const victim = state.racers.find((r) => r.id === modeTick.eliminatedRacerId);
    if (victim) victim.eliminated = true;
    updatePositions(state.racers);
  }

  if (modeTick.endedByMode) {
    if (modeTick.playerWonByMode) {
      player.finished = true;
      player.finishTime = state.elapsed;
    }
    events.finishedRace = true;
    state.phase = 'gameover';
  }

  // On final finish of drift challenge, auto-bank any remaining clean active drift points
  if (events.finishedRace && state.modeState.mode === 'drift-challenge' && state.modeState.activeDriftPoints > 0) {
    const finalBank = Math.round(state.modeState.activeDriftPoints * state.modeState.driftMultiplier);
    state.modeState.driftScore += finalBank;
    state.modeState.activeDriftPoints = 0;
    events.driftBanked += finalBank;
  }

  return events;
}

/**
 * Shortest-arc normalized slerp between two unit direction vectors with a safe
 * non-collinear axis fallback so antiparallel (0,-1,0)->(0,1,0) never collapses to zero.
 */
function slerpUnitVectors(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  t: number,
): { x: number; y: number; z: number } {
  const aLen = Math.hypot(ax, ay, az);
  const bLen = Math.hypot(bx, by, bz);
  const ux = aLen > 1e-6 ? ax / aLen : 0;
  const uy = aLen > 1e-6 ? ay / aLen : 1;
  const uz = aLen > 1e-6 ? az / aLen : 0;
  const vx = bLen > 1e-6 ? bx / bLen : 0;
  const vy = bLen > 1e-6 ? by / bLen : 1;
  const vz = bLen > 1e-6 ? bz / bLen : 0;
  const alpha = Math.max(0, Math.min(1, t));
  const dot = Math.max(-1, Math.min(1, ux * vx + uy * vy + uz * vz));
  if (dot > 0.9999) return { x: vx, y: vy, z: vz };
  if (dot < -0.9999) {
    const px = Math.abs(ux) < 0.85 ? 1 : 0;
    const py = Math.abs(ux) < 0.85 ? 0 : 1;
    let rx = uy * 0 - uz * py;
    let ry = uz * px - ux * 0;
    let rz = ux * py - uy * px;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;
    const angle = Math.PI * alpha;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const ox = ux * cos + (ry * uz - rz * uy) * sin;
    const oy = uy * cos + (rz * ux - rx * uz) * sin;
    const oz = uz * cos + (rx * uy - ry * ux) * sin;
    const oLen = Math.hypot(ox, oy, oz) || 1;
    return { x: ox / oLen, y: oy / oLen, z: oz / oLen };
  }
  const theta = Math.acos(dot);
  const sinT = Math.sin(theta) || 1;
  const w0 = Math.sin((1 - alpha) * theta) / sinT;
  const w1 = Math.sin(alpha * theta) / sinT;
  const ox = ux * w0 + vx * w1;
  const oy = uy * w0 + vy * w1;
  const oz = uz * w0 + vz * w1;
  const oLen = Math.hypot(ox, oy, oz) || 1;
  return { x: ox / oLen, y: oy / oLen, z: oz / oLen };
}

function rotateNormalTowardUp(
  nx: number,
  ny: number,
  nz: number,
  alpha: number,
): { x: number; y: number; z: number } {
  return slerpUnitVectors(nx, ny, nz, 0, 1, 0, alpha);
}

/**
 * Instant one-button safe-anchor reset: returns the racer upright on the last
 * safe grounded track point with zero spin and gentle forward grace momentum.
 */
export function respawnRacerToSafeAnchor(racer: RacerState, track: TrackData): void {
  const sm = sampleTrackAt(track, racer.safeS ?? racer.trackS);
  const sx = racer.safeX ?? sm.x;
  const sz = racer.safeZ ?? sm.z;
  const syaw = racer.safeYaw ?? Math.atan2(-sm.tx, -sm.tz);
  const { fx, fz } = forwardFromYaw(syaw);
  const graceSpeed = 10;

  racer.x = sx;
  racer.z = sz;
  racer.y = 0;
  racer.vy = 0;
  racer.grounded = true;
  racer.airborneTimer = 0;
  racer.onStuntKind = null;
  racer.stuntId = null;
  racer.stuntU = 0;
  racer.stuntLat = 0;
  racer.surfaceFwdX = undefined;
  racer.surfaceFwdY = undefined;
  racer.surfaceFwdZ = undefined;
  racer.surfaceNormalX = 0;
  racer.surfaceNormalY = 1;
  racer.surfaceNormalZ = 0;
  racer.yaw = syaw;
  racer.moveYaw = syaw;
  racer.speed = graceSpeed;
  racer.vx = fx * graceSpeed;
  racer.vz = fz * graceSpeed;
  racer.driftAngle = 0;
  racer.steerAngle = 0;
  racer.steerInputSmoothed = 0;
  racer.bodyRoll = 0;
  racer.bodyPitch = 0;
  racer.bodyHeave = 0;
  racer.wrongWayTimer = 0;
  racer.offTrackTimer = 0;
  if (racer.safeS !== undefined) racer.trackS = racer.safeS;
  if (racer.safeTrackIndex !== undefined) racer.trackIndex = racer.safeTrackIndex;
}
