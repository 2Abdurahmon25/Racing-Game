import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { buildForzaCar, ForzaCarRig } from './carBuilder';
import {
  CarId,
  createDefaultVisualConfig,
  getCarSpec,
  getPaintFinishSpec,
  getRimFinish,
  getWindowTintSpec,
  RimFinishId,
} from './cars';
import { buildGarageStage, GarageStage } from './garageStage';
import { getMapConfig, MapConfig, MapId } from './maps';
import {
  computeGearFromMph,
  createInitialRaceState,
  forwardFromYaw,
  GamePhase,
  getPlayerRacer,
  InputState,
  NORMAL_MAX_SPEED,
  RaceState,
  speedToMph,
  stepRace,
} from './raceLogic';
import {
  createCausticWaterMaterial,
  createColorGradingShader,
  createGodRayMaterial,
  createRadialMotionBlurShader,
  createSandFogMaterial,
  createSplashRingMaterial,
  createVolumetricSmokeMaterial,
} from './shaders';
import { createSkyDomeMaterial, resolveSkyState } from './skySystem';
import { SoundEngine } from './sound';
import {
  buildCanyonRockFormations,
  buildCanyonTerrain,
  buildHorizonSkirt,
  ObstacleVisualHandle,
} from './terrain';
import { createGameTextures, GameTextures } from './textures';
import { buildTrack, rollRouteSeed, sampleTrackAt, TrackData } from './track';
import {
  buildMapLandmarks,
  buildMotorsportGantry,
  buildRoadsideMotorsportProps,
} from './worldProps';
import { buildFoliageAndScrub, vegetationWindUniform } from './vegetation';
import { buildCircuitProps } from './circuitProps';
import { buildMapScenery } from './mapScenery';
import { buildRiverCrossingVisuals } from './riverCrossings';
import { buildAdditionalRoadProps } from './roadProps';
import { buildRoadSurfaceAndDetails, RoadWetnessHandle } from './roadSurface';

import {
  createInitialModeState,
  getModeDefinition,
  GhostFrame,
  sampleGhostAt,
} from './modes/modeManager';
import { PerfMonitor } from './engine/perfMonitor';
import { ReplayRacerPose, ReplayRecorder } from './engine/replaySystem';
import { collectProtectedTextures, disposeObject3DTree } from './engine/resourceManager';
import { mulberry32 } from './engine/rng';
import { deduplicateTreeMaterials, sharedMaterialPool } from './engine/materialPool';
import {
  estimateSceneStats,
  optimizeGeometry,
  optimizeObject3DTree,
  resetGeometryOptStats,
} from './engine/geometryOpt';
import { ChunkLodManager } from './engine/chunkCuller';
import { GamepadPoller } from './input/gamepadAndTouch';
import { DEFAULT_KEY_BINDINGS } from './storage/localSettings';
import {
  AudioSettings,
  ChaseCameraPreset,
  ExhaustStyle,
  GarageCameraPreset,
  KeyBindings,
  LiveryPattern,
  ModeLiveStatus,
  PaintFinish,
  PerformanceMetrics,
  RaceLaunchOptions,
  RaceMode,
  ReplayCameraAngle,
  SpoilerStyle,
  TimeOfDay,
  WeatherType,
  WheelStyle,
  WindowTint,
} from './types';

export interface MinimapTrackData {
  mainLoop: Array<{ x: number; z: number }>;
  shortcutPath: Array<{ x: number; z: number }>;
  roundabouts?: Array<{ x: number; z: number; outerRadius: number; islandRadius: number }>;
  routeVariantLabel?: string;
}

export interface MinimapRacerDot {
  x: number;
  z: number;
  yaw?: number;
  isPlayer: boolean;
  eliminated: boolean;
}

export interface HudLeaderboardEntry {
  id: string;
  tag: string;
  position: number;
  isPlayer: boolean;
  eliminated: boolean;
}

const RACER_NUMBER_TAGS: Record<string, string> = {
  'ai-1': '#42',
  'ai-2': '#18',
  'ai-3': '#07',
  'ai-4': '#24',
  'ai-5': '#88',
  player: 'YOU',
};

export interface HudLiveSnapshot {
  position: number;
  totalRacers: number;
  mph: number;
  boostFuel: number;
  boostLocked: boolean;
  boostSurge: number;
  isBoosting: boolean;
  inWater: boolean;
  waterSplashPulse: number;
  rpmNorm: number;
  gear: number;
  hitShake: number;
  driftDegrees: number;
  driftHoldRatio: number;
  progress: number;
  elapsed: number;
  countdownRemaining: number;
  goBannerActive: boolean;
  replayProgress: number;
  replayTime: number;
  replayDuration: number;
  cameraPreset: ChaseCameraPreset;
  avgSpeedMph: number;
  peakDriftDeg: number;
  boostTimeSec: number;
  crashCount: number;
  perf: PerformanceMetrics;
  racerDots: MinimapRacerDot[];
  leaderboard: HudLeaderboardEntry[];
  modeStatus: ModeLiveStatus;
}

export interface FinishSummary {
  position: number;
  totalRacers: number;
  elapsed: number;
  topSpeedMph: number;
  avgSpeedMph: number;
  peakDriftDeg: number;
  boostTimeSec: number;
  crashCount: number;
  lapTimes: number[];
  sprintTargetSeconds: number;
  carName: string;
  mapName: string;
  mode: RaceMode;
  modeName: string;
  lapsCompleted: number;
  totalLaps: number;
  bestLapTime: number | null;
  driftScore: number;
  bestDriftChain: number;
  driftTarget: number;
  checkpointsCleared: number;
  failedReason: string | null;
  won: boolean;
  ghostFrames: GhostFrame[];
  distanceKm: number;
  blockadesShattered: number;
  rocksShattered: number;
  cleanRace: boolean;
}

export interface EngineCallbacks {
  onPhaseChange: (phase: GamePhase, summary?: FinishSummary) => void;
  onHudTick: (snapshot: HudLiveSnapshot) => void;
  onMuteChange: (muted: boolean) => void;
  onRouteChange?: (label: string, seed: number) => void;
  onCameraPresetChange?: (preset: ChaseCameraPreset) => void;
}

const FOG_LAYER = 2;
const PUFF_POOL_SIZE = 96;
const SKID_POOL_SIZE = 160;
const DEBRIS_POOL_SIZE = 36;
const SPARK_POOL_SIZE = 64;
const VAPOR_POOL_SIZE = 110;

interface PuffParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface DebrisChunk {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  sx: number;
  sy: number;
  sz: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface SplashRing {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface SkidMark {
  x: number;
  z: number;
  yaw: number;
  life: number;
  maxLife: number;
}

interface VolumetricBlast {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface SparkStreak {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  life: number;
  maxLife: number;
}

interface VaporSegment {
  mx: number;
  my: number;
  mz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  sx: number;
  sy: number;
  sz: number;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function addUv2(geo: THREE.BufferGeometry): void {
  const uv = geo.getAttribute('uv');
  if (uv) {
    geo.setAttribute('uv2', uv.clone());
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Soft, balanced automotive reflection environment (avoids RoomEnvironment's 10x HDR light boxes
 * that cause specular & UnrealBloomPass whiteouts on real GPUs).
 */
function createSoftAutoEnvScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1c2434);

  const skyBand = new THREE.Mesh(
    new THREE.SphereGeometry(20, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x3b4c68, side: THREE.BackSide }),
  );
  envScene.add(skyBand);

  const warmStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 4),
    new THREE.MeshBasicMaterial({ color: 0xa89278, side: THREE.DoubleSide }),
  );
  warmStrip.position.set(-6, 8, 5);
  warmStrip.lookAt(0, 0, 0);
  envScene.add(warmStrip);

  const coolStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 4),
    new THREE.MeshBasicMaterial({ color: 0x6b8aa8, side: THREE.DoubleSide }),
  );
  coolStrip.position.set(7, 7, -6);
  coolStrip.lookAt(0, 0, 0);
  envScene.add(coolStrip);

  const groundBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 28),
    new THREE.MeshBasicMaterial({ color: 0x262022, side: THREE.DoubleSide }),
  );
  groundBounce.rotation.x = -Math.PI / 2;
  groundBounce.position.y = -4;
  envScene.add(groundBounce);

  return envScene;
}

interface EffectiveAtmosphere {
  effectiveWeather: 'clear' | 'sandstorm' | 'rain' | 'snow';
  weatherGripMult: number;
  sunDir: [number, number, number];
  skyTopColor: number;
  skyMidColor: number;
  skyHorizonColor: number;
  skySunColor: number;
  fogColor: number;
  fogDensity: number;
  sandFogColor: number;
  sandFogOpacity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  sunLightColor: number;
  sunLightIntensity: number;
}

export function resolveEffectiveAtmosphere(
  cfg: MapConfig,
  tod: TimeOfDay,
  weather: WeatherType,
): EffectiveAtmosphere {
  const effectiveWeather: 'clear' | 'sandstorm' | 'rain' | 'snow' =
    weather === 'auto' ? cfg.defaultWeather : weather;
  const weatherGripMult =
    effectiveWeather === 'snow'
      ? 0.80
      : effectiveWeather === 'rain'
      ? 0.85
      : effectiveWeather === 'sandstorm'
      ? 0.94
      : 1.0;

  let sunDir: [number, number, number] = [...cfg.sunDir];
  let skyTopColor = cfg.skyTopColor;
  let skyMidColor = cfg.skyMidColor;
  let skyHorizonColor = cfg.skyHorizonColor;
  let skySunColor = cfg.skySunColor;
  let fogColor = cfg.fogColor;
  let fogDensity = cfg.fogDensity;
  let sandFogColor = cfg.sandFogColor;
  let sandFogOpacity = cfg.sandFogOpacity;
  let hemiSkyColor = cfg.hemiSkyColor;
  let hemiGroundColor = cfg.hemiGroundColor;
  let hemiIntensity = cfg.hemiIntensity;
  let sunLightColor = cfg.sunLightColor;
  let sunLightIntensity = cfg.sunLightIntensity;

  if (tod === 'dawn') {
    sunDir = [0.64, 0.24, -0.72];
    skyTopColor = 0x1b2b5c;
    skyMidColor = 0x6274a8;
    skyHorizonColor = 0xe8a58c;
    skySunColor = 0xffd7b0;
    fogColor = 0xc9968c;
    hemiSkyColor = 0x8aa2d8;
    hemiGroundColor = 0x6b4b46;
    hemiIntensity = 0.48;
    sunLightColor = 0xffc49c;
    sunLightIntensity = 1.06;
  } else if (tod === 'noon') {
    sunDir = [-0.22, 0.78, -0.58];
    skyTopColor = 0x1555ab;
    skyMidColor = 0x66a8e8;
    skyHorizonColor = 0xd6d2c8;
    skySunColor = 0xf8f0dc;
    fogColor = 0xd2c4b4;
    hemiSkyColor = 0x8bc0f4;
    hemiGroundColor = 0x8f6b54;
    hemiIntensity = 0.50;
    sunLightColor = 0xf5e9d4;
    sunLightIntensity = 1.22;
  } else if (tod === 'sunset') {
    sunDir = [-0.72, 0.19, -0.66];
    skyTopColor = 0x1b1d45;
    skyMidColor = 0x6b4875;
    skyHorizonColor = 0xe8895c;
    skySunColor = 0xffc278;
    fogColor = 0xc47e65;
    hemiSkyColor = 0x8c70a8;
    hemiGroundColor = 0x613d32;
    hemiIntensity = 0.45;
    sunLightColor = 0xffab6e;
    sunLightIntensity = 1.12;
  } else if (tod === 'night') {
    sunDir = [-0.45, 0.34, -0.82];
    skyTopColor = 0x070b18;
    skyMidColor = 0x152246;
    skyHorizonColor = 0x2e3b63;
    skySunColor = 0x7da2e0;
    fogColor = 0x141b30;
    fogDensity = Math.max(fogDensity, 0.0024);
    sandFogColor = 0x2a395c;
    hemiSkyColor = 0x4b6ba8;
    hemiGroundColor = 0x1d1a26;
    hemiIntensity = 0.52;
    sunLightColor = 0x8aaee8;
    sunLightIntensity = 0.92;
  }

  if (effectiveWeather === 'sandstorm') {
    fogDensity = Math.max(fogDensity, 0.0033);
    sandFogOpacity = Math.max(sandFogOpacity, 0.52);
  } else if (effectiveWeather === 'rain') {
    fogDensity = Math.max(fogDensity, 0.0027);
    sunLightIntensity *= 0.88;
  } else if (effectiveWeather === 'snow') {
    fogDensity = Math.max(fogDensity, 0.0028);
    sandFogColor = 0xb5c6d9;
    sandFogOpacity = Math.max(sandFogOpacity, 0.32);
  } else if (effectiveWeather === 'clear') {
    sandFogOpacity = Math.min(sandFogOpacity, 0.16);
  }

  return {
    effectiveWeather,
    weatherGripMult,
    sunDir,
    skyTopColor,
    skyMidColor,
    skyHorizonColor,
    skySunColor,
    fogColor,
    fogDensity,
    sandFogColor,
    sandFogOpacity,
    hemiSkyColor,
    hemiGroundColor,
    hemiIntensity,
    sunLightColor,
    sunLightIntensity,
  };
}

const ROAD_HANDLES: RoadWetnessHandle[] = [];

function buildTrackAndRiverWorld(
  track: TrackData,
  textures: GameTextures,
  worldGroup: THREE.Group,
  sunDir: THREE.Vector3,
  isSoftwareGl: boolean,
  waterMaterials: THREE.ShaderMaterial[],
  beaconMaterials: THREE.MeshStandardMaterial[],
  godRayMaterials: THREE.ShaderMaterial[],
): Map<number, THREE.Object3D> {
  const cfg = track.mapConfig;
  const blockadeMeshes = new Map<number, THREE.Object3D>();
  const roadSurface = buildRoadSurfaceAndDetails(track, textures, worldGroup, isSoftwareGl);
  for (const h of roadSurface.handles) ROAD_HANDLES.push(h);
  for (const bm of roadSurface.beaconMaterials) beaconMaterials.push(bm);

  worldGroup.add(buildMotorsportGantry(track, isSoftwareGl));

  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.barrier,
    roughness: 0.78,
    metalness: 0.08,
  });

  for (const rv of track.rivers) {
    const rGroup = new THREE.Group();
    rGroup.position.set(rv.x, 0, rv.z);
    rGroup.rotation.y = Math.atan2(-rv.tx, -rv.tz);

    const bedGeo = new THREE.PlaneGeometry(rv.riverSpan, rv.riverWidth + 1.6);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMat = new THREE.MeshStandardMaterial({
      color: cfg.waterDeepColor,
      roughness: 0.9,
      metalness: 0.0,
    });
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.position.y = 0.06;
    rGroup.add(bed);

    if (!isSoftwareGl) {
      const mirrorGeo = new THREE.PlaneGeometry(rv.riverSpan, rv.riverWidth);
      const mirror = new Reflector(mirrorGeo, {
        clipBias: 0.003,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x457387,
      });
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.y = 0.14;
      rGroup.add(mirror);
    }

    const waterGeo = new THREE.PlaneGeometry(rv.riverSpan, rv.riverWidth, 32, 12);
    const waterMat = createCausticWaterMaterial(sunDir, !isSoftwareGl, {
      deep: cfg.waterDeepColor,
      shallow: cfg.waterShallowColor,
      sky: cfg.waterSkyColor,
    });
    waterMaterials.push(waterMat);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0.18;
    rGroup.add(waterMesh);

    const guideMat = new THREE.MeshStandardMaterial({
      color: 0x00f5d4,
      emissive: 0x00e5c3,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    const pylonSteelMat = new THREE.MeshStandardMaterial({ color: 0x262b36, metalness: 0.85, roughness: 0.3 });
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.2, 8), pylonSteelMat);
      pylon.position.set(rv.gapCenterLat + side * (rv.gapHalfWidth - 0.1), 1.1, 0);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), guideMat);
      cap.position.set(rv.gapCenterLat + side * (rv.gapHalfWidth - 0.1), 2.35, 0);
      rGroup.add(pylon, cap);
    }

    const rayMat = createGodRayMaterial(cfg.skySunColor, 0.085);
    godRayMaterials.push(rayMat);
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 16, 62, 14, 1, true), rayMat);
    ray.position.set(rv.gapCenterLat, 26, -6);
    ray.rotation.set(0.38, 0, -0.45);
    rGroup.add(ray);

    worldGroup.add(rGroup);

    for (const blk of rv.blockades) {
      const bGroup = new THREE.Group();
      bGroup.position.set(blk.x, 0, blk.z);
      bGroup.rotation.y = Math.atan2(-blk.tx, -blk.tz);

      const width = blk.halfWidth * 2;
      const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.65, blk.halfDepth * 2), barrierMat);
      base.position.y = 0.36;
      base.castShadow = !isSoftwareGl;
      base.receiveShadow = true;
      bGroup.add(base);

      const top = new THREE.Mesh(new THREE.BoxGeometry(width, 0.95, blk.halfDepth * 1.15), barrierMat);
      top.position.y = 1.08;
      top.castShadow = !isSoftwareGl;
      top.receiveShadow = true;
      bGroup.add(top);

      const beaconCount = Math.max(2, Math.floor(width / 3.4));
      for (let i = 0; i < beaconCount; i++) {
        const bx = -blk.halfWidth + (width / (beaconCount + 1)) * (i + 1);
        const bMat = new THREE.MeshStandardMaterial({
          color: 0xffaa00,
          emissive: 0xff6b00,
          emissiveIntensity: 2.6,
        });
        beaconMaterials.push(bMat);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), bMat);
        lamp.position.set(bx, 1.82, 0);
        bGroup.add(lamp);
      }

      worldGroup.add(bGroup);
      blockadeMeshes.set(blk.id, bGroup);
    }
  }

  // Coastal twilight ocean surf shelf for Obsidian Coast
  if (cfg.hasOceanShelf) {
    const oceanGeo = new THREE.PlaneGeometry(520, 920, 36, 36);
    const oceanMat = createCausticWaterMaterial(sunDir, true, {
      deep: cfg.oceanColor,
      shallow: cfg.waterShallowColor,
      sky: cfg.waterSkyColor,
    });
    waterMaterials.push(oceanMat);
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.set(cfg.center.x + 365, -0.45, cfg.center.z);
    worldGroup.add(oceanMesh);
  }

  return blockadeMeshes;
}

export class DesertRaceEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private currentMapId: MapId = 'red-canyon';
  private track: TrackData;
  private state: RaceState;
  private sound = new SoundEngine();
  private textures: GameTextures;
  private protectedTextures: Set<THREE.Texture>;
  private perfMonitor = new PerfMonitor();

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private fogCompositePass: ShaderPass | null = null;
  private motionBlurPass: ShaderPass | null = null;
  private colorGradePass: ShaderPass | null = null;
  private fogCamera: THREE.PerspectiveCamera;
  private fogRT: THREE.WebGLRenderTarget;
  private fogOverlayScene: THREE.Scene;
  private fogOverlayCam: THREE.OrthographicCamera;
  private fogOverlayMat: THREE.MeshBasicMaterial;
  private isSoftwareGl: boolean;

  private desertLightGroup: THREE.Group;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private sunDir = new THREE.Vector3(-0.48, 0.42, -0.77).normalize();
  private shadowDirty = true;
  private shadowUpdateCount = 0;
  private shadowFrameCounter = 0;
  private lastShadowX = Number.NaN;
  private lastShadowZ = Number.NaN;
  private lodManager = new ChunkLodManager();
  private fxRand = mulberry32(0x73a1d35f);
  private perfStatsFrame = 0;
  private cachedPerfStats = {
    triangles: 0,
    geometryBytes: 0,
    textureBytes: 0,
    activeInstances: 0,
    uniqueMaterials: 0,
    shadowUpdates: 0,
    lodSummary: '0/0/0',
  };
  private lastMainCalls = 0;
  private lastMainTris = 0;

  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private terrainMesh: THREE.Mesh | null = null;
  private apronMesh: THREE.Mesh;
  private worldGroup: THREE.Group;
  private garageStage: GarageStage;
  private sandFogGroup: THREE.Group;
  private sandFogMats: THREE.ShaderMaterial[] = [];

  private selectedCarId: CarId = 'apex';
  private selectedPaintColor: number = getCarSpec('apex').defaultColor;
  private selectedPaintFinish: PaintFinish = createDefaultVisualConfig('apex').paintFinish;
  private selectedRimFinish: RimFinishId = 'silver';
  private selectedWheelStyle: WheelStyle = createDefaultVisualConfig('apex').wheelStyle;
  private selectedSpoilerStyle: SpoilerStyle = 'gt';
  private selectedLiveryPattern: LiveryPattern = 'clean';
  private selectedUnderglowColor: number | null = null;
  private selectedWindowTint: WindowTint = createDefaultVisualConfig('apex').windowTint;
  private selectedCaliperColor: number = createDefaultVisualConfig('apex').caliperColor;
  private selectedExhaustStyle: ExhaustStyle = createDefaultVisualConfig('apex').exhaustStyle;
  private playerUpgrades: import('./types').CarUpgrades = {
    engine: 0,
    nitro: 0,
    tires: 0,
    suspension: 0,
    aero: 0,
  };
  private assists: import('./types').DrivingAssists = {
    tractionControl: true,
    steeringAssist: false,
    brakingAssist: true,
  };
  private launchOptions: RaceLaunchOptions = {
    mode: 'quick-race',
    mapId: 'red-canyon',
    laps: 1,
    opponentCount: 5,
    difficulty: 'pro',
    timeOfDay: 'auto',
    weather: 'auto',
    randomRoutes: true,
    routeSeed: 0,
  };
  private priorGhostFrames: GhostFrame[] = [];
  private priorBestLap: number | null = null;
  private playerHeavyCrashCount = 0;

  private rigs = new Map<string, ForzaCarRig>();
  private ghostRig: ForzaCarRig | null = null;
  private blockadeMeshes = new Map<number, THREE.Object3D>();
  private obstacleMeshes = new Map<number, ObstacleVisualHandle>();
  private waterMaterials: THREE.ShaderMaterial[] = [];
  private riverFoamTextures: THREE.CanvasTexture[] = [];
  private beaconMaterials: THREE.MeshStandardMaterial[] = [];
  private godRayMaterials: THREE.ShaderMaterial[] = [];
  private puffs: PuffParticle[] = [];
  private puffIdx = 0;
  private puffInst!: THREE.InstancedMesh;
  private puffDirty = false;
  private debris: DebrisChunk[] = [];
  private debrisIdx = 0;
  private debrisInst!: THREE.InstancedMesh;
  private debrisDirty = false;
  private splashRings: SplashRing[] = [];
  private splashRingIdx = 0;
  private skidMarks: SkidMark[] = [];
  private skidIdx = 0;
  private skidInst!: THREE.InstancedMesh;
  private skidDirty = false;
  private volumetricBlasts: VolumetricBlast[] = [];
  private blastIdx = 0;
  private sparkStreaks: SparkStreak[] = [];
  private sparkIdx = 0;
  private sparkInst!: THREE.InstancedMesh;
  private sparkDirty = false;
  private vaporSegments: VaporSegment[] = [];
  private vaporIdx = 0;
  private vaporInst!: THREE.InstancedMesh;
  private vaporDirty = false;
  private explosionLight: THREE.PointLight;
  private explosionLightTimer = 0;
  private vaporTimer = 0;
  private hitstopTimer = 0;
  private _tmpWorldPos = new THREE.Vector3();
  private _prevTipPos: Array<THREE.Vector3 | null> = [null, null, null, null];
  private _fxDummy = new THREE.Object3D();
  private _fxColor = new THREE.Color();
  private _fxZeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  private _fxLookObj = new THREE.Object3D();
  private _fxQuat = new THREE.Quaternion();
  private _fxPos = new THREE.Vector3();
  private _fxScale = new THREE.Vector3();
  private _fxMat4 = new THREE.Matrix4();

  private weatherMesh: THREE.InstancedMesh | null = null;
  private weatherMat: THREE.MeshBasicMaterial | null = null;
  private weatherSeeds: Array<{ ox: number; oy: number; oz: number; speed: number }> = [];
  private puddleMesh: THREE.InstancedMesh | null = null;
  private puddleMat: THREE.MeshPhysicalMaterial | null = null;
  private weatherDummy = new THREE.Object3D();
  private activeEffectiveWeather: 'clear' | 'sandstorm' | 'rain' | 'snow' = 'clear';
  private activeAtmosphere: EffectiveAtmosphere | null = null;

  private input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    boost: false,
  };
  private keyInput: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    boost: false,
  };
  private touchInput: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    boost: false,
  };
  private gamepadInput: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    boost: false,
  };
  private gamepadPoller = new GamepadPoller();

  private frameId = 0;
  private lastTime = 0;
  private fixedAccumulator = 0;
  private hudTimer = 0;
  private puffTimer = 0;
  private skidTimer = 0;
  private waterSprayTimer = 0;
  private wakeTimer = 0;
  private aiWaterTimer = 0;
  private revFlashTimer = 0;
  private waterSplashPulse = 0;
  private shakeTrauma = 0;
  private gearShiftKick = 0;

  // Decoupled smooth chase camera state (eliminates A/D microbump!)
  private chaseCameraPreset: ChaseCameraPreset = 'chase';
  private cameraFovBase = 62;
  private cameraShakeScale = 1.0;
  private cameraSmoothScale = 1.0;
  private keyBindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  private camPos = new THREE.Vector3(0, 5, 12);
  private camLook = new THREE.Vector3(0, 1.4, -6);
  private smoothedCamYaw = 0;
  private camBankAngle = 0;

  // Interactive 3D Garage Orbit state (2.38 rad = front-three-quarter hero showcase view!)
  private garageCameraPreset: GarageCameraPreset = 'hero';
  private garageOrbitAzim = 2.38;
  private garageOrbitElev = 0.22;
  private garageOrbitDist = 8.4;
  private garageTargetAzim = 2.38;
  private garageTargetElev = 0.22;
  private garageTargetDist = 8.4;
  private garageAutoSpinAngle = -0.2;
  private isDraggingOrbit = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // 3-2-1 Cinematic grid flyover countdown
  private countdownRemaining = 0;
  private stuckTimer = 0;
  private lastCountdownInt = 0;
  private goBannerTimer = 0;

  // Replay & Photo Mode state
  private replayRecorder = new ReplayRecorder(900, 30);
  private replayReturnPhase: 'paused' | 'gameover' = 'paused';
  private replayTime = 0;
  private replayPlaying = true;
  private replaySpeed = 1;
  private replayCameraAngle: ReplayCameraAngle = 'chase';
  private lastFinishSummary: FinishSummary | undefined = undefined;
  private replayPoseScratchMap = new Map<string, ReplayRacerPose>();

  private photoReturnPhase: 'paused' | 'gameover' | 'replay' = 'paused';
  private photoAzim = 2.2;
  private photoElev = 0.24;
  private photoDist = 8.8;
  private photoTargetAzim = 2.2;
  private photoTargetElev = 0.24;
  private photoTargetDist = 8.8;
  private photoFov = 48;

  private disposed = false;
  private resizeObserver: ResizeObserver;

  private _desiredPos = new THREE.Vector3();
  private _desiredLook = new THREE.Vector3();
  private _racerDotsScratch: MinimapRacerDot[] = [];
  private _leaderboardScratch: HudLeaderboardEntry[] = [];

  constructor(container: HTMLElement, callbacks: EngineCallbacks, autostart = false) {
    this.container = container;
    this.callbacks = callbacks;
    this.track = buildTrack(this.currentMapId, 380, this.launchOptions.routeSeed ?? 0);
    this.state = createInitialRaceState(
      this.track,
      autostart ? 'playing' : 'title',
      this.selectedCarId,
      this.selectedPaintColor,
    );
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.dataset.testid = 'game-canvas';
    // Focusable canvas: clicking the game always restores keyboard control,
    // even after a browser-level focus loss (e.g. a button blur() on Firefox).
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.style.outline = 'none';
    this.renderer.domElement.addEventListener('pointerdown', () => {
      this.focusGame();
    });
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = createSoftAutoEnvScene();
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    this.scene.environmentIntensity = 0.72;
    disposeObject3DTree(envScene);
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.35, 1150);
    this.camera.layers.disable(FOG_LAYER);

    // Half-resolution volumetric fog render target & overlay composite (Technique #4)
    this.fogCamera = new THREE.PerspectiveCamera(58, w / h, 0.35, 1150);
    this.fogCamera.layers.set(FOG_LAYER);
    const hw = Math.max(1, Math.floor(w * 0.5));
    const hh = Math.max(1, Math.floor(h * 0.5));
    this.fogRT = new THREE.WebGLRenderTarget(hw, hh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.fogOverlayScene = new THREE.Scene();
    this.fogOverlayCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fogOverlayMat = new THREE.MeshBasicMaterial({
      map: this.fogRT.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const fogQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fogOverlayMat);
    fogQuad.frustumCulled = false;
    this.fogOverlayScene.add(fogQuad);

    // Sky Dome mesh (reconfigured dynamically per biome)
    const cfg = getMapConfig(this.currentMapId);
    this.sunDir.set(...cfg.sunDir).normalize();
    this.skyMat = createSkyDomeMaterial(this.sunDir, {
      topColor: cfg.skyTopColor,
      midColor: cfg.skyMidColor,
      horizonColor: cfg.skyHorizonColor,
      sunColor: cfg.skySunColor,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 32), this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
    this.scene.add(this.skyMesh);

    // Outdoor Desert / Coastal Lighting Group
    this.desertLightGroup = new THREE.Group();
    this.hemiLight = new THREE.HemisphereLight(cfg.hemiSkyColor, cfg.hemiGroundColor, cfg.hemiIntensity);
    this.sunLight = new THREE.DirectionalLight(cfg.sunLightColor, cfg.sunLightIntensity);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(110);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 40;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.desertLightGroup.add(this.hemiLight, this.sunLight, this.sunLight.target);
    this.scene.add(this.desertLightGroup);

    this.textures = createGameTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.protectedTextures = collectProtectedTextures(this.textures);

    // Distant horizon apron
    this.apronMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 2600),
      new THREE.MeshStandardMaterial({ color: cfg.apronColor, roughness: 0.96, metalness: 0.0 }),
    );
    this.apronMesh.rotation.x = -Math.PI / 2;
    this.apronMesh.position.set(cfg.center.x, -2.6, cfg.center.z);
    this.scene.add(this.apronMesh);

    // Active biome world group
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    // 3D Garage architectural showroom
    this.garageStage = buildGarageStage(this.isSoftwareGl);
    this.scene.add(this.garageStage.group);

    // Windblown volumetric sand-fog layers (ground-hugging + gentle sloped dust veils facing camera)
    this.sandFogGroup = new THREE.Group();
    const fogGeo = new THREE.PlaneGeometry(210, 210);
    fogGeo.rotateX(-Math.PI / 2);
    const fogSpecs: Array<{ y: number; rx: number; scaleMult: number }> = [
      { y: 0.55, rx: 0.0, scaleMult: 0.42 },
      { y: 1.5, rx: 0.05, scaleMult: 0.3 },
      { y: 2.9, rx: -0.04, scaleMult: 0.2 },
    ];
    for (let i = 0; i < fogSpecs.length; i++) {
      const mat = createSandFogMaterial(cfg.sandFogColor, cfg.sandFogOpacity * fogSpecs[i].scaleMult);
      this.sandFogMats.push(mat);
      const sheet = new THREE.Mesh(fogGeo, mat);
      sheet.position.y = fogSpecs[i].y;
      sheet.rotation.x = fogSpecs[i].rx;
      sheet.renderOrder = 2;
      sheet.layers.set(FOG_LAYER);
      this.sandFogGroup.add(sheet);
    }
    this.scene.add(this.sandFogGroup);

    // Build initial world terrain, track, props & landmarks
    this.rebuildWorldGeometry();

    // Build all 6 realistic full-sized Forza cars
    this.rebuildAllCarRigs();

    // Technique #1: GPU-Instanced dust / water spray / drift tire smoke / sparks / exhaust embers (1 draw call!)
    const puffGeo = optimizeGeometry(new THREE.SphereGeometry(0.42, 6, 5));
    const puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 });
    this.puffInst = new THREE.InstancedMesh(puffGeo, puffMat, PUFF_POOL_SIZE);
    this.puffInst.frustumCulled = false;
    this.puffInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < PUFF_POOL_SIZE; i++) {
      this.puffInst.setMatrixAt(i, this._fxZeroMat);
      this.puffInst.setColorAt(i, this._fxColor.setHex(0xffffff));
      this.puffs.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0, maxLife: 0.5, baseScale: 1 });
    }
    this.puffInst.instanceMatrix.needsUpdate = true;
    if (this.puffInst.instanceColor) this.puffInst.instanceColor.needsUpdate = true;
    this.scene.add(this.puffInst);

    // Technique #1: GPU-Instanced dark tire drift skid marks (1 draw call!)
    const skidGeo = optimizeGeometry(new THREE.PlaneGeometry(0.46, 1.45).rotateX(-Math.PI / 2));
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x101218,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.skidInst = new THREE.InstancedMesh(skidGeo, skidMat, SKID_POOL_SIZE);
    this.skidInst.frustumCulled = false;
    this.skidInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < SKID_POOL_SIZE; i++) {
      this.skidInst.setMatrixAt(i, this._fxZeroMat);
      this.skidMarks.push({ x: 0, z: 0, yaw: 0, life: 0, maxLife: 5.5 });
    }
    this.skidInst.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidInst);

    // Technique #1: GPU-Instanced tumbling 3D debris chunks (1 draw call!)
    const debrisGeo = optimizeGeometry(new THREE.DodecahedronGeometry(0.48, 0));
    const debrisMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.08 });
    this.debrisInst = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_POOL_SIZE);
    this.debrisInst.frustumCulled = false;
    this.debrisInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      this.debrisInst.setMatrixAt(i, this._fxZeroMat);
      this.debrisInst.setColorAt(i, this._fxColor.setHex(0xb8bcc2));
      this.debris.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        sx: 1,
        sy: 1,
        sz: 1,
        life: 0,
        maxLife: 1.4,
        baseScale: 1,
      });
    }
    this.debrisInst.instanceMatrix.needsUpdate = true;
    if (this.debrisInst.instanceColor) this.debrisInst.instanceColor.needsUpdate = true;
    this.scene.add(this.debrisInst);

    // Pooled concentric water shockwave rings
    const ringGeo = optimizeGeometry(new THREE.PlaneGeometry(8.8, 8.8).rotateX(-Math.PI / 2));
    for (let i = 0; i < 10; i++) {
      const mat = createSplashRingMaterial();
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.splashRings.push({ mesh, mat, life: 0, maxLife: 0.85, baseScale: 1 });
    }

    // Pooled volumetric explosion fireballs & billowing dark soot smoke
    const blastGeo = optimizeGeometry(new THREE.SphereGeometry(1.15, 14, 12));
    for (let i = 0; i < 16; i++) {
      const mat = createVolumetricSmokeMaterial();
      const mesh = new THREE.Mesh(blastGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.volumetricBlasts.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1.1,
        startScale: 0.6,
        endScale: 3.4,
      });
    }

    // Technique #1: GPU-Instanced elongated incandescent spark streaks (1 draw call!)
    const sparkGeo = optimizeGeometry(new THREE.BoxGeometry(0.06, 0.06, 0.72));
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL_SIZE);
    this.sparkInst.frustumCulled = false;
    this.sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      this.sparkInst.setMatrixAt(i, this._fxZeroMat);
      this.sparkInst.setColorAt(i, this._fxColor.setHex(0xffd166));
      this.sparkStreaks.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 0.82,
        b: 0.4,
        life: 0,
        maxLife: 0.4,
      });
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;
    if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;
    this.scene.add(this.sparkInst);

    // Technique #1: GPU-Instanced aerodynamic wingtip vortex & hard-turn vapor ribbon segments (1 draw call!)
    const vaporGeo = optimizeGeometry(new THREE.BoxGeometry(0.065, 0.045, 1.0));
    const vaporMat = new THREE.MeshBasicMaterial({
      color: 0xd9e6f2,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.vaporInst = new THREE.InstancedMesh(vaporGeo, vaporMat, VAPOR_POOL_SIZE);
    this.vaporInst.frustumCulled = false;
    this.vaporInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < VAPOR_POOL_SIZE; i++) {
      this.vaporInst.setMatrixAt(i, this._fxZeroMat);
      this.vaporSegments.push({
        mx: 0,
        my: 0,
        mz: 0,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        sx: 1,
        sy: 1,
        sz: 1,
        life: 0,
        maxLife: 0.48,
        baseOpacity: 0.34,
      });
    }
    this.vaporInst.instanceMatrix.needsUpdate = true;
    this.scene.add(this.vaporInst);

    // Dynamic pooled explosion emissive flash light illuminating road & canyon walls
    this.explosionLight = new THREE.PointLight(0xff7b1c, 0, 52, 1.35);
    this.explosionLight.position.set(0, 3, 0);
    this.scene.add(this.explosionLight);

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      // Technique #4: Composite half-resolution fog pass over main scene before bloom & grading
      this.fogCompositePass = new ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          tFog: { value: this.fogRT.texture },
          uFogEnabled: { value: 1.0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform sampler2D tFog;
          uniform float uFogEnabled;
          varying vec2 vUv;
          void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            if (uFogEnabled < 0.5) {
              gl_FragColor = base;
              return;
            }
            vec4 fog = texture2D(tFog, vUv);
            gl_FragColor = vec4(mix(base.rgb, fog.rgb, fog.a), base.a);
          }
        `,
      });
      this.composer.addPass(this.fogCompositePass);
      // Technique #4: Half-resolution bloom (4x lower fill-rate cost, naturally softer halo)
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(hw, hh), 0.52, 0.55, 1.05);
      this.composer.addPass(this.bloomPass);
      // Subtle edge-only radial motion blur (car stays razor sharp!)
      this.motionBlurPass = new ShaderPass(createRadialMotionBlurShader());
      this.composer.addPass(this.motionBlurPass);
      // Warm sunlit highlights, cool shadows, S-curve contrast, subtle vignette & film grain
      this.colorGradePass = new ShaderPass(createColorGradingShader());
      this.colorGradePass.uniforms.uResolution.value.set(w, h);
      this.composer.addPass(this.colorGradePass);
      // Subpixel morphological AA: keeps bodywork shut-lines and guardrails crisp.
      this.composer.addPass(new SMAAPass());
      this.composer.addPass(new OutputPass());
    }

    // Pooled instanced weather precipitation (rain streaks, snowflakes, blowing sand particles)
    const weatherGeo = optimizeGeometry(new THREE.BoxGeometry(0.12, 0.9, 0.12));
    this.weatherMat = new THREE.MeshBasicMaterial({
      color: 0xaad4f5,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const weatherCount = 420;
    this.weatherMesh = new THREE.InstancedMesh(weatherGeo, this.weatherMat, weatherCount);
    this.weatherMesh.frustumCulled = false;
    const weatherRand = mulberry32(0x3ea7be12);
    for (let i = 0; i < weatherCount; i++) {
      this.weatherSeeds.push({
        ox: (weatherRand() - 0.5) * 90,
        oy: weatherRand() * 28,
        oz: (weatherRand() - 0.5) * 90,
        speed: 0.75 + weatherRand() * 0.55,
      });
    }
    this.scene.add(this.weatherMesh);

    // Rain puddles: reflective decals scattered along the racing line that only
    // appear in wet weather, so the tarmac visibly changes state.
    const puddleGeo = optimizeGeometry(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2));
    this.puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1220,
      metalness: 0.1,
      roughness: 0.04,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 2.4,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      depthWrite: false,
    });
    const puddleCount = 160;
    this.puddleMesh = new THREE.InstancedMesh(puddleGeo, this.puddleMat, puddleCount);
    this.puddleMesh.frustumCulled = false;
    const puddleRand = mulberry32(this.track.mapConfig.seed ^ 0x90d01e5);
    const pDummy = new THREE.Object3D();
    for (let i = 0; i < puddleCount; i++) {
      const smp = sampleTrackAt(this.track, (i / puddleCount) * this.track.totalLength);
      const lat = (puddleRand() - 0.5) * 2 * (this.track.roadHalfWidth - 1.4);
      pDummy.position.set(smp.x + smp.nx * lat, 0.085, smp.z + smp.nz * lat);
      pDummy.rotation.y = puddleRand() * Math.PI;
      const sc = 0.9 + puddleRand() * 2.6;
      pDummy.scale.set(sc, 1, sc * (0.55 + puddleRand() * 0.6));
      pDummy.updateMatrix();
      this.puddleMesh.setMatrixAt(i, pDummy.matrix);
    }
    this.puddleMesh.instanceMatrix.needsUpdate = true;
    this.puddleMesh.computeBoundingSphere();
    this.puddleMesh.visible = false;
    this.scene.add(this.puddleMesh);

    this.sound.setEngineProfile(getCarSpec(this.selectedCarId).engineProfile);
    this.applySceneAtmosphere();
    this.syncStageVisibility();
    this.syncRigs(0, 0);
    this.snapCamera();

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    // Capture on document so a focused overlay cannot swallow driving input.
    document.addEventListener('keydown', this.handleKeyDown, { capture: true, passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    document.body.dataset.state = this.state.phase;
    this.callbacks.onPhaseChange(this.state.phase);
    this.emitHud();

    this.lastTime = performance.now();
    this.tick();
  }

  private rebuildWorldGeometry(): void {
    const cfg: MapConfig = this.track.mapConfig;
    this.sunDir.set(...cfg.sunDir).normalize();

    const protectedMats = sharedMaterialPool.getProtectedSet();
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      disposeObject3DTree(this.terrainMesh, this.protectedTextures, protectedMats);
    }
    disposeObject3DTree(this.worldGroup, this.protectedTextures, protectedMats);
    this.worldGroup.clear();
    this.lodManager.clear();
    resetGeometryOptStats();
    this.fxRand = mulberry32(cfg.seed ^ 0x73a1d35f);
    this.waterMaterials = [];
    this.beaconMaterials = [];
    this.godRayMaterials = [];
    ROAD_HANDLES.length = 0;

    this.terrainMesh = buildCanyonTerrain(this.track, this.textures, this.sunDir, this.isSoftwareGl);
    this.scene.add(this.terrainMesh);

    const horizonSkirt = buildHorizonSkirt(this.track, this.textures, this.sunDir, this.isSoftwareGl);
    this.worldGroup.add(horizonSkirt);

    (this.apronMesh.material as THREE.MeshStandardMaterial).color.setHex(cfg.apronColor);
    this.apronMesh.position.set(cfg.center.x, -2.6, cfg.center.z);

    this.blockadeMeshes = buildTrackAndRiverWorld(
      this.track,
      this.textures,
      this.worldGroup,
      this.sunDir,
      this.isSoftwareGl,
      this.waterMaterials,
      this.beaconMaterials,
      this.godRayMaterials,
    );
    this.obstacleMeshes = buildCanyonRockFormations(
      this.track,
      this.textures,
      this.worldGroup,
      this.sunDir,
      this.isSoftwareGl,
      this.lodManager,
    );
    buildFoliageAndScrub(
      this.track,
      this.textures,
      this.worldGroup,
      this.sunDir,
      this.isSoftwareGl,
      this.lodManager,
    );
    this.riverFoamTextures = [];
    const fordVisuals = buildRiverCrossingVisuals(this.track, this.worldGroup, this.isSoftwareGl);
    this.riverFoamTextures.push(...fordVisuals.foamTextures);
    for (const fb of fordVisuals.beaconMaterials) this.beaconMaterials.push(fb);
    const roadBeacons = buildRoadsideMotorsportProps(this.track, this.worldGroup, this.isSoftwareGl);
    for (const rb of roadBeacons) this.beaconMaterials.push(rb);
    const extraRoadBeacons = buildAdditionalRoadProps(
      this.track,
      this.worldGroup,
      this.isSoftwareGl,
      this.textures,
    );
    for (const eb of extraRoadBeacons) this.beaconMaterials.push(eb);
    buildCircuitProps(this.track, this.worldGroup, this.isSoftwareGl);
    const sceneryBeacons = buildMapScenery(
      this.track,
      this.textures,
      this.worldGroup,
      this.isSoftwareGl,
    );
    for (const sb of sceneryBeacons) this.beaconMaterials.push(sb);
    const lmBeacons = buildMapLandmarks(
      this.track,
      this.textures,
      this.worldGroup,
      this.sunDir,
      this.isSoftwareGl,
    );
    for (const bm of lmBeacons) this.beaconMaterials.push(bm);

    const startRayMat = createGodRayMaterial(cfg.skySunColor, 0.068);
    this.godRayMaterials.push(startRayMat);
    const startRay = new THREE.Mesh(new THREE.CylinderGeometry(5, 19, 68, 12, 1, true), startRayMat);
    startRay.position.set(14, 28, -32);
    startRay.rotation.set(0.36, 0, -0.45);
    this.worldGroup.add(startRay);

    // Techniques #6/#7/#8/#9: Deduplicate world materials & optimize static BufferGeometries
    deduplicateTreeMaterials(this.worldGroup, sharedMaterialPool);
    optimizeObject3DTree(this.worldGroup);
    this.shadowDirty = true;
    this.lastShadowX = Number.NaN;
    this.lastShadowZ = Number.NaN;

    // Update sky, light & sand-fog colors using active biome + TimeOfDay/Weather overrides
    this.applySceneAtmosphere();
  }

  private applySceneAtmosphere(): void {
    const cfg = this.track.mapConfig;
    const atmos = resolveEffectiveAtmosphere(cfg, this.launchOptions.timeOfDay, this.launchOptions.weather);
    this.activeAtmosphere = atmos;
    this.activeEffectiveWeather = atmos.effectiveWeather;
    this.state.weatherGripMult = atmos.weatherGripMult;

    this.sunDir.set(...atmos.sunDir).normalize();
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMat.uniforms.uTopColor.value.setHex(atmos.skyTopColor);
    this.skyMat.uniforms.uMidColor.value.setHex(atmos.skyMidColor);
    this.skyMat.uniforms.uHorizonColor.value.setHex(atmos.skyHorizonColor);
    this.skyMat.uniforms.uSunColor.value.setHex(atmos.skySunColor);

    const skyState = resolveSkyState(
      this.launchOptions.timeOfDay,
      atmos.effectiveWeather,
    );
    this.skyMat.uniforms.uNight.value = skyState.night;
    this.skyMat.uniforms.uCloudCover.value = skyState.cloudCover;
    this.skyMat.uniforms.uHaze.value = skyState.haze;
    this.skyMat.uniforms.uSunIntensity.value = skyState.sunIntensity;

    this.hemiLight.color.setHex(atmos.hemiSkyColor);
    this.hemiLight.groundColor.setHex(atmos.hemiGroundColor);
    this.hemiLight.intensity = atmos.hemiIntensity * 0.72;
    this.sunLight.color.setHex(atmos.sunLightColor);
    this.sunLight.intensity = atmos.sunLightIntensity * 1.42;
    this.sunLight.position.copy(this.sunDir).multiplyScalar(110);

    const baseOpacities = [
      atmos.sandFogOpacity * 0.46,
      atmos.sandFogOpacity * 0.32,
      atmos.sandFogOpacity * 0.22,
    ];
    for (let i = 0; i < this.sandFogMats.length; i++) {
      this.sandFogMats[i].uniforms.uColor.value.setHex(atmos.sandFogColor);
      this.sandFogMats[i].uniforms.uOpacity.value = baseOpacities[i];
    }

    const inGarage = this.state.phase === 'garage';
    if (this.weatherMesh && this.weatherMat) {
      const showWeather = !inGarage && atmos.effectiveWeather !== 'clear';
      this.weatherMesh.visible = showWeather;
      if (this.puddleMesh) {
        // Flush procedural puddles are rendered natively inside the v3.5 asphalt shader.
        this.puddleMesh.visible = false;
      }
      const wetVal = atmos.effectiveWeather === 'rain' ? 1.0 : atmos.effectiveWeather === 'snow' ? 0.36 : 0.0;
      const dustVal = atmos.effectiveWeather === 'sandstorm' ? 0.82 : 0.0;
      for (const h of ROAD_HANDLES) {
        h.uWetness.value = wetVal;
        h.uDust.value = dustVal;
        h.roadMat.envMapIntensity = wetVal > 0.6 ? 1.75 : wetVal > 0.1 ? 0.85 : 0.36;
      }
      if (atmos.effectiveWeather === 'rain') {
        this.weatherMat.color.setHex(0x9dcdf2);
        this.weatherMat.opacity = 0.48;
      } else if (atmos.effectiveWeather === 'snow') {
        this.weatherMat.color.setHex(0xc8d8ea);
        this.weatherMat.opacity = 0.56;
      } else if (atmos.effectiveWeather === 'sandstorm') {
        this.weatherMat.color.setHex(atmos.sandFogColor);
        this.weatherMat.opacity = 0.36;
      }
    }

    if (inGarage) {
      this.scene.background = new THREE.Color(0x10141f);
      this.scene.fog = new THREE.FogExp2(0x10141f, 0.011);
      this.scene.environmentIntensity = 0.68;
      if (this.bloomPass) {
        this.bloomPass.enabled = false;
      }
      if (this.motionBlurPass) {
        this.motionBlurPass.uniforms.uBlurAmount.value = 0.0;
      }
      if (this.colorGradePass) {
        this.colorGradePass.uniforms.uWarmth.value = 0.45;
        this.colorGradePass.uniforms.uGrain.value = 0.012;
        this.colorGradePass.uniforms.uVignette.value = 0.18;
      }
    } else {
      this.scene.background = new THREE.Color(atmos.fogColor);
      this.scene.fog = new THREE.FogExp2(atmos.fogColor, atmos.fogDensity);
      this.scene.environmentIntensity = 0.42;
      if (this.bloomPass) {
        this.bloomPass.enabled = true;
        this.bloomPass.strength = 0.52;
        this.bloomPass.radius = 0.55;
        this.bloomPass.threshold = 1.05;
      }
      if (this.colorGradePass) {
        this.colorGradePass.uniforms.uWarmth.value = this.launchOptions.timeOfDay === 'night' ? 0.5 : 1.0;
        this.colorGradePass.uniforms.uGrain.value = 0.018;
        this.colorGradePass.uniforms.uVignette.value = 0.24;
      }
    }
  }

  private syncStageVisibility(): void {
    const inGarage = this.state.phase === 'garage';
    this.garageStage.group.visible = inGarage;
    this.worldGroup.visible = !inGarage;
    if (this.terrainMesh) this.terrainMesh.visible = !inGarage;
    this.apronMesh.visible = !inGarage;
    this.skyMesh.visible = !inGarage;
    this.desertLightGroup.visible = !inGarage;
    this.sandFogGroup.visible = !inGarage;
    this.shadowDirty = true;

    for (const r of this.state.racers) {
      const rig = this.rigs.get(r.id);
      if (rig) {
        rig.root.visible = inGarage ? r.isPlayer : true;
      }
    }
    this.applySceneAtmosphere();
  }

  private rebuildAllCarRigs(): void {
    const protectedMats = sharedMaterialPool.getProtectedSet();
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.root);
      disposeObject3DTree(rig.root, this.protectedTextures, protectedMats);
    }
    this.rigs.clear();
    if (this.ghostRig) {
      this.scene.remove(this.ghostRig.root);
      disposeObject3DTree(this.ghostRig.root, this.protectedTextures, protectedMats);
      this.ghostRig = null;
    }

    for (const racer of this.state.racers) {
      const rig = buildForzaCar(
        racer.carId,
        racer.color,
        this.textures,
        this.sunDir,
        !this.isSoftwareGl,
        racer.isPlayer,
        racer.isPlayer ? this.selectedRimFinish : 'silver',
        racer.isPlayer
          ? {
              wheelStyle: this.selectedWheelStyle,
              paintFinish: this.selectedPaintFinish,
              windowTint: this.selectedWindowTint,
              caliperColor: this.selectedCaliperColor,
              exhaustStyle: this.selectedExhaustStyle,
              spoilerStyle: this.selectedSpoilerStyle,
              liveryPattern: this.selectedLiveryPattern,
              underglowColor: this.selectedUnderglowColor,
            }
          : undefined,
      );
      optimizeObject3DTree(rig.root);
      this.rigs.set(racer.id, rig);
      this.scene.add(rig.root);
    }

    if (this.launchOptions.mode === 'time-trial') {
      const ghost = buildForzaCar(
        this.selectedCarId,
        0x3ef8ff,
        this.textures,
        this.sunDir,
        false,
        false,
        'silver',
      );
      const holoMat = new THREE.MeshBasicMaterial({
        color: 0x3ef8ff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      ghost.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.material = holoMat;
          obj.castShadow = false;
          obj.receiveShadow = false;
        }
      });
      ghost.root.visible = false;
      this.ghostRig = ghost;
      this.scene.add(ghost.root);
    }
  }

  public setLaunchOptions(partial: Partial<RaceLaunchOptions>): void {
    const prevMode = this.launchOptions.mode;
    const prevDiff = this.launchOptions.difficulty;
    const prevLaps = this.launchOptions.laps;
    const prevOpp = this.launchOptions.opponentCount;
    const prevTod = this.launchOptions.timeOfDay;
    const prevWeather = this.launchOptions.weather;
    Object.assign(this.launchOptions, partial);
    if (partial.mapId && partial.mapId !== this.currentMapId) {
      this.setMap(partial.mapId);
      return;
    }
    if (prevTod !== this.launchOptions.timeOfDay || prevWeather !== this.launchOptions.weather) {
      this.applySceneAtmosphere();
    }
    if (
      this.state.phase === 'title' &&
      (prevMode !== this.launchOptions.mode ||
        prevDiff !== this.launchOptions.difficulty ||
        prevLaps !== this.launchOptions.laps ||
        prevOpp !== this.launchOptions.opponentCount)
    ) {
      this.resetState('title');
      this.emitHud();
    }
  }

  public setPriorGhost(frames: GhostFrame[], bestLap: number | null): void {
    this.priorGhostFrames = frames ? [...frames] : [];
    this.priorBestLap = bestLap;
    if (this.state.modeState.mode === 'time-trial') {
      this.state.modeState = createInitialModeState(
        this.launchOptions.mode,
        this.launchOptions.laps,
        this.launchOptions.difficulty,
        this.priorGhostFrames,
        this.priorBestLap,
      );
    }
  }

  public setPlayerUpgrades(upgrades: import('./types').CarUpgrades): void {
    this.playerUpgrades = { ...upgrades };
    this.state.playerUpgrades = { ...upgrades };
  }

  public setDrivingAssists(assists: import('./types').DrivingAssists): void {
    this.assists = { ...assists };
    this.state.assists = { ...assists };
  }

  public setMap(mapId: MapId, routeSeed?: number): void {
    const nextSeed = routeSeed !== undefined ? routeSeed : this.launchOptions.routeSeed ?? 0;
    if (this.currentMapId === mapId && nextSeed === this.track.variant.seed) return;
    this.currentMapId = mapId;
    this.launchOptions.mapId = mapId;
    this.launchOptions.routeSeed = nextSeed;
    this.track = buildTrack(mapId, 380, nextSeed);
    const keepPhase: GamePhase = this.state.phase === 'garage' ? 'garage' : 'title';
    this.rebuildWorldGeometry();
    this.resetState(keepPhase);
    this.renderNow();
    this.callbacks.onRouteChange?.(this.track.variant.label, this.track.variant.seed);
  }

  public rollNewRoute(): { label: string; seed: number } {
    const seed = rollRouteSeed();
    this.launchOptions.routeSeed = seed;
    this.track = buildTrack(this.currentMapId, 380, seed);
    const keepPhase: GamePhase = this.state.phase === 'garage' ? 'garage' : 'title';
    this.rebuildWorldGeometry();
    this.resetState(keepPhase);
    this.callbacks.onRouteChange?.(this.track.variant.label, this.track.variant.seed);
    return { label: this.track.variant.label, seed: this.track.variant.seed };
  }

  public setRouteSeed(seed: number): { label: string; seed: number } {
    const clean = Math.max(0, Math.floor(seed));
    this.launchOptions.routeSeed = clean;
    this.track = buildTrack(this.currentMapId, 380, clean);
    const keepPhase: GamePhase = this.state.phase === 'garage' ? 'garage' : 'title';
    this.rebuildWorldGeometry();
    this.resetState(keepPhase);
    this.callbacks.onRouteChange?.(this.track.variant.label, this.track.variant.seed);
    return { label: this.track.variant.label, seed: this.track.variant.seed };
  }

  public getRouteVariant(): { label: string; seed: number; mode: string } {
    return {
      label: this.track.variant.label,
      seed: this.track.variant.seed,
      mode: this.track.variant.mode,
    };
  }

  public selectCar(carId: CarId, colorOverride?: number): void {
    const spec = getCarSpec(carId);
    this.selectedCarId = carId;
    this.selectedPaintColor = colorOverride ?? spec.defaultColor;

    const player = getPlayerRacer(this.state);
    player.carId = carId;
    player.color = this.selectedPaintColor;

    const oldRig = this.rigs.get(player.id);
    if (oldRig) {
      this.scene.remove(oldRig.root);
      disposeObject3DTree(oldRig.root, this.protectedTextures, sharedMaterialPool.getProtectedSet());
    }
    const newRig = buildForzaCar(
      player.carId,
      player.color,
      this.textures,
      this.sunDir,
      !this.isSoftwareGl,
      true,
      this.selectedRimFinish,
      {
        wheelStyle: this.selectedWheelStyle,
        paintFinish: this.selectedPaintFinish,
        windowTint: this.selectedWindowTint,
        caliperColor: this.selectedCaliperColor,
        exhaustStyle: this.selectedExhaustStyle,
        spoilerStyle: this.selectedSpoilerStyle,
        liveryPattern: this.selectedLiveryPattern,
        underglowColor: this.selectedUnderglowColor,
      },
    );
    optimizeObject3DTree(newRig.root);
    this.rigs.set(player.id, newRig);
    this.scene.add(newRig.root);
    this.shadowDirty = true;

    this.revFlashTimer = 0.72;
    this.sound.unlock();
    this.sound.setEngineProfile(spec.engineProfile);
    this.sound.playOvertake(true);
    this.syncStageVisibility();
    this.syncRigs(performance.now() * 0.001, 0);
  }

  public setPaintColor(color: number): void {
    this.selectedPaintColor = color;
    const player = getPlayerRacer(this.state);
    player.color = color;
    const rig = this.rigs.get(player.id);
    if (rig) {
      rig.paintMaterials.forEach((m) => m.color.setHex(color));
    }
  }

  public setPaintFinish(finish: PaintFinish): void {
    this.selectedPaintFinish = finish;
    const spec = getPaintFinishSpec(finish);
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      rig.paintMaterials.forEach((m) => {
        m.metalness = spec.metalness;
        m.roughness = spec.roughness;
        m.clearcoat = spec.clearcoat;
        m.clearcoatRoughness = spec.clearcoatRoughness;
        m.normalScale.set(finish === 'matte' ? 0.05 : 0.025, finish === 'matte' ? 0.05 : 0.025);
        m.reflectivity = finish === 'matte' ? 0.36 : 0.88;
      });
    }
  }

  public setRimFinish(finish: RimFinishId): void {
    this.selectedRimFinish = finish;
    const spec = getRimFinish(finish);
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      rig.rimMaterials.forEach((m) => {
        m.color.setHex(spec.color);
        m.metalness = spec.metalness;
        m.roughness = spec.roughness;
      });
    }
  }

  public setWheelStyle(style: WheelStyle): void {
    this.selectedWheelStyle = style;
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      for (const grpMap of rig.wheelStyleGroups) {
        (Object.keys(grpMap) as WheelStyle[]).forEach((k) => {
          grpMap[k].visible = k === style;
        });
      }
    }
  }

  public setWindowTint(tint: WindowTint): void {
    this.selectedWindowTint = tint;
    const spec = getWindowTintSpec(tint);
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      rig.glassMaterials.forEach((m) => {
        m.color.setHex(spec.color);
        m.opacity = spec.opacity;
      });
    }
  }

  public setCaliperColor(color: number): void {
    this.selectedCaliperColor = color;
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      rig.caliperMaterials.forEach((m) => {
        m.color.setHex(color);
        m.emissive.setHex(color);
      });
    }
  }

  public setExhaustStyle(style: ExhaustStyle): void {
    this.selectedExhaustStyle = style;
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      (Object.keys(rig.exhaustGroups) as ExhaustStyle[]).forEach((k) => {
        rig.exhaustGroups[k].visible = k === style;
      });
    }
  }

  public setSpoilerStyle(style: SpoilerStyle): void {
    this.selectedSpoilerStyle = style;
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      (Object.keys(rig.spoilerGroups) as SpoilerStyle[]).forEach((k) => {
        rig.spoilerGroups[k].visible = k === style;
      });
    }
  }

  public setLiveryPattern(pattern: LiveryPattern): void {
    this.selectedLiveryPattern = pattern;
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      (Object.keys(rig.liveryGroups) as LiveryPattern[]).forEach((k) => {
        rig.liveryGroups[k].visible = k === pattern;
      });
    }
  }

  public setUnderglowColor(color: number | null): void {
    this.selectedUnderglowColor = color;
    const player = getPlayerRacer(this.state);
    const rig = this.rigs.get(player.id);
    if (rig) {
      if (rig.underglowLight) {
        rig.underglowLight.intensity = color !== null ? 2.4 : 0;
        if (color !== null) rig.underglowLight.color.setHex(color);
      }
      if (rig.underglowMesh) {
        rig.underglowMesh.visible = color !== null;
        if (color !== null) {
          (rig.underglowMesh.material as THREE.MeshBasicMaterial).color.setHex(color);
        }
      }
    }
  }

  public setGarageCameraPreset(preset: GarageCameraPreset): void {
    const prev = this.garageCameraPreset;
    this.garageCameraPreset = preset;
    if (preset === 'hero') {
      this.garageTargetAzim = 2.38;
      this.garageTargetElev = 0.22;
      this.garageTargetDist = 8.4;
    } else if (preset === 'front') {
      this.garageTargetAzim = Math.PI - 0.15;
      this.garageTargetElev = 0.16;
      this.garageTargetDist = 7.4;
    } else if (preset === 'rear') {
      this.garageTargetAzim = 0.22;
      this.garageTargetElev = 0.22;
      this.garageTargetDist = 7.6;
    } else if (preset === 'wheel') {
      this.garageTargetAzim = 1.65;
      this.garageTargetElev = 0.11;
      this.garageTargetDist = 6.0;
    } else if (preset === 'top') {
      this.garageTargetAzim = 2.38;
      this.garageTargetElev = 0.66;
      this.garageTargetDist = 9.4;
    } else if (preset === 'interior') {
      this.garageTargetAzim = Math.PI - 0.28;
      this.garageTargetElev = 0.14;
      this.garageTargetDist = 5.4;
    }
    if (this.state.phase === 'garage' && (preset === 'interior' || prev === 'interior')) {
      this.garageOrbitAzim = this.garageTargetAzim;
      this.garageOrbitElev = this.garageTargetElev;
      this.garageOrbitDist = this.garageTargetDist;
      this.updateCamera(10, performance.now() * 0.001);
      this.renderNow();
    }
  }

  public openGarage(): void {
    this.state.phase = 'garage';
    document.body.dataset.state = 'garage';
    this.clearInputs();
    this.sound.updateEngine(0, false, false);
    this.garageCameraPreset = 'hero';
    this.garageOrbitAzim = 2.38;
    this.garageOrbitElev = 0.22;
    this.garageOrbitDist = 8.4;
    this.garageTargetAzim = 2.38;
    this.garageTargetElev = 0.22;
    this.garageTargetDist = 8.4;
    this.garageAutoSpinAngle = -0.15;
    this.syncStageVisibility();
    this.syncRigs(performance.now() * 0.001, 0);
    this.snapCamera();
    this.renderNow();
    this.callbacks.onPhaseChange('garage');
    this.emitHud();
  }

  public closeGarage(): void {
    this.resetState('title');
    this.renderNow();
    this.emitHud();
  }

  private beginCountdown(): void {
    this.countdownRemaining = 3.0;
    this.lastCountdownInt = 3;
    this.goBannerTimer = 0;
    this.sound.playCountdownBeep(false);
  }

  public skipCountdown(): void {
    if (this.countdownRemaining <= 0) return;
    this.countdownRemaining = 0;
    this.lastCountdownInt = 0;
    this.goBannerTimer = 0.65;
    this.sound.playCountdownBeep(true);
    this.emitHud();
  }

  /** Restores keyboard focus to the game surface. */
  public focusGame(): void {
    try {
      this.renderer.domElement.focus({ preventScroll: true });
      window.focus();
    } catch {
      /* focus can be rejected by the browser; input still works via window */
    }
  }

  /** Re-seats the player car on the track centreline after being pinned. */
  private recoverPlayer(): void {
    const p = getPlayerRacer(this.state);
    const sm = sampleTrackAt(this.track, p.trackS);
    p.x = sm.x;
    p.z = sm.z;
    p.yaw = Math.atan2(sm.tx, sm.tz);
    p.moveYaw = p.yaw;
    p.vx = 0;
    p.vz = 0;
    p.speed = 0;
    p.driftAngle = 0;
    p.steerAngle = 0;
    p.steerInputSmoothed = 0;
    p.trackIndex = this.track.samples.reduce((best, smp, idx) => {
      const d = (smp.x - sm.x) ** 2 + (smp.z - sm.z) ** 2;
      return d < best.d ? { d, i: idx } : best;
    }, { d: Infinity, i: 0 }).i;
    this.camPos.set(sm.x - sm.tx * 10.8, 4.65, sm.z - sm.tz * 10.8);
    this.camLook.set(sm.x + sm.tx * 14, 1.72, sm.z + sm.tz * 14);
    this.shakeTrauma = Math.max(this.shakeTrauma, 0.35);
  }

  public startRace(): void {
    this.sound.unlock();
    if (this.state.phase === 'gameover' || this.state.phase === 'title') {
      if (this.launchOptions.randomRoutes) {
        const nextSeed = rollRouteSeed();
        this.launchOptions.routeSeed = nextSeed;
        this.track = buildTrack(this.currentMapId, 380, nextSeed);
        this.rebuildWorldGeometry();
        this.callbacks.onRouteChange?.(this.track.variant.label, this.track.variant.seed);
      }
    }
    if (this.state.phase === 'gameover') {
      this.resetState('playing');
      this.beginCountdown();
    } else if (this.state.phase !== 'playing') {
      this.resetState('playing');
      this.clearInputs();
      this.replayRecorder.clear();
      this.replayRecorder.record(0, this.state.racers, true);
      this.beginCountdown();
      this.syncStageVisibility();
      this.syncRigs(performance.now() * 0.001, 0);
      this.snapCamera();
      this.renderNow();
      this.callbacks.onPhaseChange('playing');
    }
    this.emitHud();
  }

  public togglePause(): void {
    if (this.state.phase === 'playing') {
      this.state.phase = 'paused';
      document.body.dataset.state = 'paused';
      this.clearInputs();
      this.sound.updateEngine(0, false, false);
      this.callbacks.onPhaseChange('paused');
    } else if (this.state.phase === 'paused') {
      this.state.phase = 'playing';
      document.body.dataset.state = 'playing';
      this.lastTime = performance.now();
      this.callbacks.onPhaseChange('playing');
    }
  }

  public restartRace(): void {
    this.sound.unlock();
    if (this.launchOptions.randomRoutes) {
      const nextSeed = rollRouteSeed();
      this.launchOptions.routeSeed = nextSeed;
      this.track = buildTrack(this.currentMapId, 380, nextSeed);
      this.rebuildWorldGeometry();
      this.callbacks.onRouteChange?.(this.track.variant.label, this.track.variant.seed);
    }
    this.resetState('playing');
    this.beginCountdown();
    this.emitHud();
  }

  public goToGarage(): void {
    this.resetState('garage');
    this.emitHud();
  }

  public toggleMute(): void {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.callbacks.onMuteChange(next);
  }

  public setAudioSettings(audio: AudioSettings): void {
    this.sound.setVolumes(audio);
  }

  public hasReplayData(): boolean {
    return this.replayRecorder.getFrameCount() >= 2;
  }

  public startReplay(): void {
    if (!this.hasReplayData()) return;
    this.replayReturnPhase = this.state.phase === 'gameover' ? 'gameover' : 'paused';
    this.state.phase = 'replay';
    document.body.dataset.state = 'replay';
    this.clearInputs();
    this.sound.updateEngine(0, false, false);
    this.replayTime = this.replayRecorder.getStartTime();
    this.replayPlaying = true;
    this.callbacks.onPhaseChange('replay');
    this.emitHud();
  }

  public stopReplay(): void {
    if (this.state.phase !== 'replay') return;
    this.state.phase = this.replayReturnPhase;
    document.body.dataset.state = this.replayReturnPhase;
    this.syncRigs(performance.now() * 0.001, 0);
    this.callbacks.onPhaseChange(
      this.replayReturnPhase,
      this.replayReturnPhase === 'gameover' ? this.lastFinishSummary : undefined,
    );
    this.emitHud();
  }

  public setReplayPlaying(playing: boolean): void {
    this.replayPlaying = playing;
  }

  public setReplaySpeed(speed: number): void {
    this.replaySpeed = Math.max(0.25, Math.min(4, speed));
  }

  public setReplayProgress(norm: number): void {
    const clamped = Math.max(0, Math.min(1, norm));
    const start = this.replayRecorder.getStartTime();
    const dur = this.replayRecorder.getDuration();
    this.replayTime = start + clamped * dur;
    this.emitHud();
  }

  public setReplayCameraAngle(angle: ReplayCameraAngle): void {
    this.replayCameraAngle = angle;
  }

  public enterPhotoMode(): void {
    const cur = this.state.phase;
    if (cur === 'replay') this.photoReturnPhase = 'replay';
    else if (cur === 'gameover') this.photoReturnPhase = 'gameover';
    else this.photoReturnPhase = 'paused';

    const p = getPlayerRacer(this.state);
    this.photoTargetAzim = p.yaw + 2.45;
    this.photoAzim = this.photoTargetAzim;
    this.photoTargetElev = 0.22;
    this.photoElev = 0.22;
    this.photoTargetDist = 8.4;
    this.photoDist = 8.4;
    this.photoFov = 48;

    this.state.phase = 'photo';
    document.body.dataset.state = 'photo';
    this.clearInputs();
    this.sound.updateEngine(0, false, false);
    this.callbacks.onPhaseChange('photo');
    this.emitHud();
  }

  public exitPhotoMode(): void {
    if (this.state.phase !== 'photo') return;
    this.state.phase = this.photoReturnPhase;
    document.body.dataset.state = this.photoReturnPhase;
    this.callbacks.onPhaseChange(
      this.photoReturnPhase,
      this.photoReturnPhase === 'gameover' ? this.lastFinishSummary : undefined,
    );
    this.emitHud();
  }

  public setPhotoFov(fov: number): void {
    this.photoFov = Math.max(28, Math.min(85, fov));
  }

  public capturePhotoScreenshot(): string {
    this.renderNow();
    return this.renderer.domElement.toDataURL('image/png');
  }

  public setTouchInput(partial: Partial<InputState>): void {
    Object.assign(this.touchInput, partial);
    this.syncMergedInput();
  }

  public setChaseCameraPreset(preset: ChaseCameraPreset): void {
    const prev = this.chaseCameraPreset;
    this.chaseCameraPreset = preset;
    if (
      this.state.phase === 'playing' &&
      (preset === 'cockpit' || preset === 'hood' || preset === 'bumper' || prev === 'cockpit' || prev === 'hood' || prev === 'bumper')
    ) {
      this.updateCamera(10, performance.now() * 0.001);
      this.renderNow();
    }
    this.callbacks.onCameraPresetChange?.(preset);
  }

  public cycleCameraPreset(): ChaseCameraPreset {
    const order: ChaseCameraPreset[] = ['chase', 'far', 'hood', 'cockpit', 'bumper', 'cinematic'];
    const idx = order.indexOf(this.chaseCameraPreset);
    const next = order[(idx + 1) % order.length];
    this.setChaseCameraPreset(next);
    return next;
  }

  public setCameraSettings(settings: { fov?: number; shake?: number; smoothness?: number }): void {
    if (settings.fov !== undefined) {
      this.cameraFovBase = Math.max(52, Math.min(90, settings.fov));
    }
    if (settings.shake !== undefined) {
      this.cameraShakeScale = Math.max(0, Math.min(1.6, settings.shake));
    }
    if (settings.smoothness !== undefined) {
      this.cameraSmoothScale = Math.max(0.45, Math.min(1.8, settings.smoothness));
    }
  }

  public setKeyBindings(bindings: KeyBindings): void {
    this.keyBindings = { ...bindings };
  }

  public getTrackMinimapData(): MinimapTrackData {
    const mainLoop: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < this.track.samples.length; i += 2) {
      const s = this.track.samples[i];
      mainLoop.push({ x: s.x, z: s.z });
    }
    const shortcutPath: Array<{ x: number; z: number }> = [];
    if (this.track.shortcut) {
      for (let i = 0; i < this.track.shortcut.samples.length; i++) {
        const s = this.track.shortcut.samples[i];
        shortcutPath.push({ x: s.x, z: s.z });
      }
    }
    const roundabouts = this.track.roundabouts.map((rb) => ({
      x: rb.x,
      z: rb.z,
      outerRadius: rb.outerRadius,
      islandRadius: rb.islandRadius,
    }));
    return { mainLoop, shortcutPath, roundabouts, routeVariantLabel: this.track.variant.label };
  }

  private resetState(phase: GamePhase): void {
    const atmos = this.activeAtmosphere ?? resolveEffectiveAtmosphere(
      this.track.mapConfig,
      this.launchOptions.timeOfDay,
      this.launchOptions.weather,
    );
    this.state = createInitialRaceState(
      this.track,
      phase,
      this.selectedCarId,
      this.selectedPaintColor,
      {
        assists: this.assists,
        playerUpgrades: this.playerUpgrades,
        weatherGripMult: atmos.weatherGripMult,
        mode: this.launchOptions.mode,
        totalLaps: this.launchOptions.laps,
        opponentCount: this.launchOptions.opponentCount,
        difficulty: this.launchOptions.difficulty,
        priorGhost: this.priorGhostFrames,
        priorBestLap: this.priorBestLap,
      },
    );
    this.playerHeavyCrashCount = 0;
    this.fixedAccumulator = 0;
    this.countdownRemaining = 0;
    this.lastCountdownInt = 0;
    this.goBannerTimer = 0;
    this.lastFinishSummary = undefined;
    this.replayRecorder.clear();
    if (phase === 'playing') {
      this.replayRecorder.record(0, this.state.racers, true);
    }
    this.rebuildAllCarRigs();
    this.clearInputs();
    this.revFlashTimer = 0;
    this.shakeTrauma = 0;
    this.gearShiftKick = 0;
    this.waterSplashPulse = 0;
    this.camBankAngle = 0;
    for (const m of this.blockadeMeshes.values()) m.visible = true;
    for (const handle of this.obstacleMeshes.values()) handle.setVisible(true);
    for (let i = 0; i < this.puffs.length; i++) {
      this.puffs[i].life = 0;
      this.puffInst.setMatrixAt(i, this._fxZeroMat);
    }
    this.puffInst.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.skidMarks.length; i++) {
      this.skidMarks[i].life = 0;
      this.skidInst.setMatrixAt(i, this._fxZeroMat);
    }
    this.skidInst.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.debris.length; i++) {
      this.debris[i].life = 0;
      this.debrisInst.setMatrixAt(i, this._fxZeroMat);
    }
    this.debrisInst.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.sparkStreaks.length; i++) {
      this.sparkStreaks[i].life = 0;
      this.sparkInst.setMatrixAt(i, this._fxZeroMat);
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.vaporSegments.length; i++) {
      this.vaporSegments[i].life = 0;
      this.vaporInst.setMatrixAt(i, this._fxZeroMat);
    }
    this.vaporInst.instanceMatrix.needsUpdate = true;
    for (const r of this.splashRings) {
      r.life = 0;
      r.mesh.visible = false;
    }
    this.shadowDirty = true;
    this.sound.updateEngine(0, false, false);
    this.syncStageVisibility();
    this.syncRigs(0, 0);
    this.snapCamera();
    document.body.dataset.state = phase;
    this.callbacks.onPhaseChange(phase);
  }

  private syncMergedInput(): void {
    this.input.forward = this.keyInput.forward || this.touchInput.forward || this.gamepadInput.forward;
    this.input.backward = this.keyInput.backward || this.touchInput.backward || this.gamepadInput.backward;
    this.input.left = this.keyInput.left || this.touchInput.left || this.gamepadInput.left;
    this.input.right = this.keyInput.right || this.touchInput.right || this.gamepadInput.right;
    this.input.boost = this.keyInput.boost || this.touchInput.boost || this.gamepadInput.boost;
  }

  private clearInputs(): void {
    this.keyInput.forward = false;
    this.keyInput.backward = false;
    this.keyInput.left = false;
    this.keyInput.right = false;
    this.keyInput.boost = false;
    this.touchInput.forward = false;
    this.touchInput.backward = false;
    this.touchInput.left = false;
    this.touchInput.right = false;
    this.touchInput.boost = false;
    this.gamepadInput.forward = false;
    this.gamepadInput.backward = false;
    this.gamepadInput.left = false;
    this.gamepadInput.right = false;
    this.gamepadInput.boost = false;
    this.syncMergedInput();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const hw = Math.max(1, Math.floor(w * 0.5));
    const hh = Math.max(1, Math.floor(h * 0.5));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fogCamera.aspect = w / h;
    this.fogCamera.updateProjectionMatrix();
    this.fogRT.setSize(hw, hh);
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloomPass?.setSize(hw, hh);
    if (this.colorGradePass) {
      (this.colorGradePass.uniforms.uResolution.value as THREE.Vector2).set(w, h);
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (
      this.state.phase !== 'garage' &&
      this.state.phase !== 'title' &&
      this.state.phase !== 'photo'
    ) {
      return;
    }
    this.isDraggingOrbit = true;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingOrbit) return;
    const dx = e.clientX - this.lastDragX;
    const dy = e.clientY - this.lastDragY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    if (this.state.phase === 'photo') {
      this.photoTargetAzim -= dx * 0.009;
      this.photoTargetElev = Math.max(0.06, Math.min(0.85, this.photoTargetElev + dy * 0.006));
    } else {
      if (this.garageCameraPreset === 'interior') this.garageCameraPreset = 'hero';
      this.garageTargetAzim -= dx * 0.009;
      this.garageTargetElev = Math.max(0.08, Math.min(0.68, this.garageTargetElev + dy * 0.006));
    }
  };

  private handlePointerUp = (): void => {
    this.isDraggingOrbit = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.state.phase === 'garage') {
      e.preventDefault();
      this.garageTargetDist = Math.max(5.8, Math.min(12.2, this.garageTargetDist + e.deltaY * 0.006));
    } else if (this.state.phase === 'photo') {
      e.preventDefault();
      this.photoTargetDist = Math.max(4.5, Math.min(20.0, this.photoTargetDist + e.deltaY * 0.008));
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (document.querySelector('[role="dialog"]')) {
      return;
    }
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (this.state.phase === 'photo') {
      if (code === 'Escape') this.exitPhotoMode();
      return;
    }
    if (this.state.phase === 'replay') {
      if (code === 'Escape') this.stopReplay();
      else if (code === 'Space') this.replayPlaying = !this.replayPlaying;
      return;
    }
    if (this.state.phase === 'title' || this.state.phase === 'garage') {
      if (code === 'Enter' || code === 'Space') this.startRace();
      else if (code === 'Escape' && this.state.phase === 'garage') this.closeGarage();
      return;
    }
    if (this.state.phase === 'gameover') {
      if (code === 'Enter' || code === 'Space' || code === 'KeyR') this.restartRace();
      return;
    }
    if (this.state.phase === 'playing' && this.countdownRemaining > 0) {
      if (code === 'Space' || code === 'Enter') {
        this.skipCountdown();
        return;
      }
    }
    if (code === this.keyBindings.pause || code === 'Escape' || code === 'KeyP') {
      this.togglePause();
      return;
    }
    if (code === this.keyBindings.restart) {
      this.restartRace();
      return;
    }
    if (code === this.keyBindings.cameraCycle) {
      this.cycleCameraPreset();
      return;
    }
    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === this.keyBindings.accelerate || code === 'ArrowUp') this.keyInput.forward = true;
    if (code === this.keyBindings.brake || code === 'ArrowDown') this.keyInput.backward = true;
    if (code === this.keyBindings.steerLeft || code === 'ArrowLeft') this.keyInput.left = true;
    if (code === this.keyBindings.steerRight || code === 'ArrowRight') this.keyInput.right = true;
    if (code === this.keyBindings.boost) this.keyInput.boost = true;
    this.syncMergedInput();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === this.keyBindings.accelerate || code === 'ArrowUp') this.keyInput.forward = false;
    if (code === this.keyBindings.brake || code === 'ArrowDown') this.keyInput.backward = false;
    if (code === this.keyBindings.steerLeft || code === 'ArrowLeft') this.keyInput.left = false;
    if (code === this.keyBindings.steerRight || code === 'ArrowRight') this.keyInput.right = false;
    if (code === this.keyBindings.boost) this.keyInput.boost = false;
    this.syncMergedInput();
  };

  private handleBlur = (): void => {
    this.isDraggingOrbit = false;
    this.clearInputs();
  };

  private handleVisibility = (): void => {
    if (document.hidden) this.clearInputs();
  };

  private spawnPuff(
    x: number,
    y: number,
    z: number,
    color: number,
    scale = 1,
    vy = 2.0,
    vx = (this.fxRand() - 0.5) * 4.5,
    vz = (this.fxRand() - 0.5) * 4.5,
    gravity = 0,
    maxLife = 0.42,
  ): void {
    const idx = this.puffIdx;
    const p = this.puffs[idx];
    this.puffIdx = (idx + 1) % this.puffs.length;
    p.x = x;
    p.y = y;
    p.z = z;
    p.baseScale = scale;
    p.vx = vx;
    p.vy = vy + this.fxRand() * 1.4;
    p.vz = vz;
    p.g = gravity;
    p.maxLife = maxLife;
    p.life = maxLife;
    this._fxColor.setHex(color);
    this.puffInst.setColorAt(idx, this._fxColor);
    if (this.puffInst.instanceColor) this.puffInst.instanceColor.needsUpdate = true;
    this._fxDummy.position.set(x, y, z);
    this._fxDummy.rotation.set(0, 0, 0);
    this._fxDummy.scale.setScalar(scale);
    this._fxDummy.updateMatrix();
    this.puffInst.setMatrixAt(idx, this._fxDummy.matrix);
    this.puffDirty = true;
  }

  private spawnSkidPair(x: number, z: number, moveYaw: number, carYaw: number): void {
    const { fx, fz } = forwardFromYaw(carYaw);
    const nx = -fz;
    const nz = fx;
    for (const side of [-1.02, 1.02]) {
      const idx = this.skidIdx;
      const sk = this.skidMarks[idx];
      this.skidIdx = (idx + 1) % this.skidMarks.length;
      sk.x = x - fx * 1.65 + nx * side;
      sk.z = z - fz * 1.65 + nz * side;
      sk.yaw = moveYaw;
      sk.life = sk.maxLife;
      this._fxDummy.position.set(sk.x, 0.062, sk.z);
      this._fxDummy.rotation.set(0, moveYaw, 0);
      this._fxDummy.scale.set(1, 1, 1);
      this._fxDummy.updateMatrix();
      this.skidInst.setMatrixAt(idx, this._fxDummy.matrix);
      this.skidDirty = true;
    }
  }

  private spawnDebrisBurst(x: number, z: number, kind: 'blockade' | 'rock', count: number): void {
    for (let i = 0; i < count; i++) {
      const idx = this.debrisIdx;
      const d = this.debris[idx];
      this.debrisIdx = (idx + 1) % this.debris.length;
      d.x = x + (this.fxRand() - 0.5) * 1.8;
      d.y = 0.5 + this.fxRand() * 1.1;
      d.z = z + (this.fxRand() - 0.5) * 1.8;
      d.baseScale = 0.65 + this.fxRand() * 0.9;
      d.sx = d.baseScale * (0.7 + this.fxRand() * 0.6);
      d.sy = d.baseScale * (0.6 + this.fxRand() * 0.6);
      d.sz = d.baseScale * (0.7 + this.fxRand() * 0.6);
      d.rotX = 0;
      d.rotY = 0;
      d.rotZ = 0;
      if (kind === 'blockade') {
        this._fxColor.setHex(i % 3 === 0 ? 0xff5a12 : 0xbec3cc);
      } else {
        this._fxColor.setHex(i % 2 === 0 ? 0x9b5737 : 0x764128);
      }
      this.debrisInst.setColorAt(idx, this._fxColor);
      if (this.debrisInst.instanceColor) this.debrisInst.instanceColor.needsUpdate = true;
      const ang = this.fxRand() * Math.PI * 2;
      const spd = 6 + this.fxRand() * 14;
      d.vx = Math.cos(ang) * spd;
      d.vz = Math.sin(ang) * spd;
      d.vy = 6 + this.fxRand() * 10;
      d.rx = (this.fxRand() - 0.5) * 12;
      d.ry = (this.fxRand() - 0.5) * 12;
      d.rz = (this.fxRand() - 0.5) * 12;
      d.maxLife = 1.25 + this.fxRand() * 0.45;
      d.life = d.maxLife;
      this._fxDummy.position.set(d.x, d.y, d.z);
      this._fxDummy.rotation.set(0, 0, 0);
      this._fxDummy.scale.set(d.sx, d.sy, d.sz);
      this._fxDummy.updateMatrix();
      this.debrisInst.setMatrixAt(idx, this._fxDummy.matrix);
      this.debrisDirty = true;
    }
  }

  private spawnSplashRing(x: number, z: number, baseScale = 1.1): void {
    const r = this.splashRings[this.splashRingIdx];
    this.splashRingIdx = (this.splashRingIdx + 1) % this.splashRings.length;
    r.mesh.visible = true;
    r.mesh.position.set(x, 0.21, z);
    r.baseScale = baseScale;
    r.mesh.scale.setScalar(baseScale * 0.45);
    r.mat.uniforms.uProgress.value = 0;
    r.mat.uniforms.uOpacity.value = 0.92;
    r.maxLife = 0.85;
    r.life = r.maxLife;
  }

  private spawnVolumetricBlast(x: number, y: number, z: number, isFire: boolean, scaleMult = 1.0, ivx = 0, ivz = 0): void {
    const b = this.volumetricBlasts[this.blastIdx];
    this.blastIdx = (this.blastIdx + 1) % this.volumetricBlasts.length;
    b.mesh.visible = true;
    b.mesh.position.set(x, y, z);
    b.startScale = 0.55 * scaleMult;
    b.endScale = (isFire ? 3.2 : 2.6) * scaleMult;
    b.mesh.scale.setScalar(b.startScale);
    b.mat.uniforms.uProgress.value = 0;
    b.mat.uniforms.uIsFire.value = isFire ? 1.0 : 0.0;
    b.vx = ivx * 0.14 + (this.fxRand() - 0.5) * 2.5;
    b.vy = (isFire ? 3.8 : 2.2) + this.fxRand() * 2.2;
    b.vz = ivz * 0.14 + (this.fxRand() - 0.5) * 2.5;
    b.maxLife = isFire ? 1.05 : 0.95;
    b.life = b.maxLife;

    if (isFire) {
      this.explosionLight.position.set(x, y + 1.8, z);
      this.explosionLight.intensity = 28 * Math.min(1.4, scaleMult);
      this.explosionLightTimer = 0.28;
    }
  }

  private spawnSparkBurst(x: number, y: number, z: number, count: number, biasVx = 0, biasVz = 0): void {
    for (let i = 0; i < count; i++) {
      const idx = this.sparkIdx;
      const s = this.sparkStreaks[idx];
      this.sparkIdx = (idx + 1) % this.sparkStreaks.length;
      s.x = x + (this.fxRand() - 0.5) * 0.8;
      s.y = y + this.fxRand() * 0.6;
      s.z = z + (this.fxRand() - 0.5) * 0.8;
      const ang = this.fxRand() * Math.PI * 2;
      const spd = 9 + this.fxRand() * 19;
      s.vx = biasVx * 0.35 + Math.cos(ang) * spd;
      s.vz = biasVz * 0.35 + Math.sin(ang) * spd;
      s.vy = 4 + this.fxRand() * 11;
      const hex = i % 3 === 0 ? 0xffe9a3 : i % 2 === 0 ? 0xffae33 : 0xff5a00;
      this._fxColor.setHex(hex);
      s.r = this._fxColor.r;
      s.g = this._fxColor.g;
      s.b = this._fxColor.b;
      this.sparkInst.setColorAt(idx, this._fxColor);
      if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;
      s.maxLife = 0.26 + this.fxRand() * 0.24;
      s.life = s.maxLife;
      this._fxLookObj.position.set(s.x, s.y, s.z);
      this._fxLookObj.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      this._fxLookObj.scale.set(1, 1, 1);
      this._fxLookObj.updateMatrix();
      this.sparkInst.setMatrixAt(idx, this._fxLookObj.matrix);
      this.sparkDirty = true;
    }
  }

  private spawnVaporSegment(from: THREE.Vector3, to: THREE.Vector3, opacity: number, thickness = 1.0): void {
    const dist = from.distanceTo(to);
    if (dist < 0.08 || dist > 10.0) return;
    const idx = this.vaporIdx;
    const v = this.vaporSegments[idx];
    this.vaporIdx = (idx + 1) % this.vaporSegments.length;
    v.mx = (from.x + to.x) * 0.5;
    v.my = (from.y + to.y) * 0.5;
    v.mz = (from.z + to.z) * 0.5;
    this._fxLookObj.position.set(v.mx, v.my, v.mz);
    this._fxLookObj.lookAt(to);
    v.qx = this._fxLookObj.quaternion.x;
    v.qy = this._fxLookObj.quaternion.y;
    v.qz = this._fxLookObj.quaternion.z;
    v.qw = this._fxLookObj.quaternion.w;
    v.sx = thickness;
    v.sy = thickness;
    v.sz = dist * 1.08;
    v.baseOpacity = opacity;
    v.maxLife = 0.44;
    v.life = v.maxLife;
    this._fxLookObj.scale.set(v.sx, v.sy, v.sz);
    this._fxLookObj.updateMatrix();
    this.vaporInst.setMatrixAt(idx, this._fxLookObj.matrix);
    this.vaporDirty = true;
  }

  private syncRigs(timeSec: number, dt: number): void {
    if (this.revFlashTimer > 0) this.revFlashTimer = Math.max(0, this.revFlashTimer - dt);
    const inGarage = this.state.phase === 'garage';
    const replaySample =
      this.state.phase === 'replay' ? this.replayRecorder.sampleAtTime(this.replayTime) : null;
    this.replayPoseScratchMap.clear();
    if (replaySample) {
      for (const rp of replaySample.racers) {
        this.replayPoseScratchMap.set(rp.id, rp);
      }
    }

    for (const r of this.state.racers) {
      const rig = this.rigs.get(r.id);
      if (!rig) continue;

      const pose = replaySample ? (this.replayPoseScratchMap.get(r.id) ?? r) : r;

      if (inGarage && r.isPlayer) {
        rig.root.position.set(0, this.garageStage.deckY, 0);
        rig.root.rotation.y = this.garageAutoSpinAngle;
        rig.body.rotation.z = 0;
        rig.body.rotation.x = 0;
        rig.body.position.y = 0;
      } else {
        rig.root.position.set(pose.x, 0, pose.z);
        rig.root.rotation.y = pose.yaw;
        rig.body.rotation.z = pose.bodyRoll;
        rig.body.rotation.x = pose.bodyPitch;
        // True suspension travel + water plunge offset
        rig.body.position.y = (pose.inWater ? -0.05 : 0) + (replaySample ? 0 : r.bodyHeave);
      }

      for (const fp of rig.frontPivots) fp.rotation.y = pose.steerAngle;
      for (const w of rig.wheels) w.rotation.x = -pose.wheelSpin;
      if (rig.steeringWheelMesh) {
        rig.steeringWheelMesh.rotation.z = pose.steerAngle * 2.3;
      }

      // Distance LOD: hide interior meshes for far-away AI vehicles
      if (rig.interiorGroup) {
        if (r.isPlayer || inGarage) {
          rig.interiorGroup.visible = true;
        } else {
          const playerPos = getPlayerRacer(this.state);
          const dx = pose.x - playerPos.x;
          const dz = pose.z - playerPos.z;
          rig.interiorGroup.visible = dx * dx + dz * dz < 42 * 42;
        }
      }

      const showRev = inGarage && r.isPlayer && this.revFlashTimer > 0;
      const surge = replaySample ? 0 : r.boostSurge;
      const flameIntensity = pose.isBoosting
        ? Math.min(1.45, 1.0 + surge * 0.42)
        : showRev
        ? Math.min(1, this.revFlashTimer * 1.45)
        : 0;
      const flickerScale = 0.9 + Math.sin(timeSec * 58 + r.trackS) * 0.22 + surge * 0.26;

      for (let i = 0; i < rig.flameMeshes.length; i++) {
        const fm = rig.flameMeshes[i];
        const mat = rig.flameMaterials[i];
        fm.visible = flameIntensity > 0.04;
        if (fm.visible) {
          mat.uniforms.uTime.value = timeSec + (r.isPlayer ? 0 : r.aiLanePhase);
          mat.uniforms.uIntensity.value = flameIntensity;
          fm.scale.set(
            0.86 + flameIntensity * 0.36,
            0.86 + flameIntensity * 0.36,
            (0.7 + flameIntensity * 1.24) * flickerScale,
          );
        }
      }

      rig.boreGlowMat.emissiveIntensity = flameIntensity > 0.04 ? 2.1 + surge * 0.95 : 0.06;

      // Incandescent embers spat out of the exhaust while the nitro is lit
      if (pose.isBoosting && this.fxRand() < (0.55 + surge * 0.35)) {
        const { fx, fz } = forwardFromYaw(pose.yaw);
        this.spawnPuff(
          pose.x - fx * 2.9 + (this.fxRand() - 0.5) * 0.7,
          0.42 + this.fxRand() * 0.22,
          pose.z - fz * 2.9 + (this.fxRand() - 0.5) * 0.7,
          surge > 0.35 ? 0x67e8f9 : this.fxRand() < 0.5 ? 0xffb347 : 0xff6a1a,
          0.22 + this.fxRand() * 0.24,
          1.1 + this.fxRand() * 1.5,
          -fx * (7.5 + surge * 3.5) + (this.fxRand() - 0.5) * 3.2,
          -fz * (7.5 + surge * 3.5) + (this.fxRand() - 0.5) * 3.2,
          -3.5,
          0.44,
        );
      }

      if (rig.nitroLight) {
        rig.nitroLight.intensity = flameIntensity * (16 + surge * 9 + Math.sin(timeSec * 56) * 3.8);
      }

      for (const pm of rig.paintMaterials) {
        pm.emissive.setHex(r.hitFlash > 0.05 ? 0xff7733 : 0x000000);
        pm.emissiveIntensity = r.hitFlash * 0.45;
      }

      const isBraking = r.isPlayer
        ? this.input.backward && r.speed > 0.4
        : Math.abs(pose.steerAngle) > 0.16;
      const isReversing = r.isPlayer ? r.speed < -0.5 : false;
      const turnDir =
        Math.abs(pose.steerAngle) > 0.08 ? (pose.steerAngle > 0 ? -1 : 1) : 0;
      const blinkOn = Math.sin(timeSec * 11.5) > 0;

      rig.tailLightMat.emissiveIntensity = isBraking ? 1.8 : flameIntensity > 0 ? 1.5 : 1.05;
      rig.brakeLightMat.emissiveIntensity = isBraking ? 3.8 : 0.32;
      rig.reverseLightMat.emissiveIntensity = isReversing ? 2.8 : 0.04;
      rig.turnLeftMat.emissiveIntensity = turnDir < 0 && blinkOn ? 2.6 : 0.04;
      rig.turnRightMat.emissiveIntensity = turnDir > 0 && blinkOn ? 2.6 : 0.04;
    }

    if (this.ghostRig) {
      const ms = this.state.modeState;
      const activeGhost =
        this.state.phase === 'playing' &&
        ms.mode === 'time-trial' &&
        ms.bestGhost.length > 1;
      if (activeGhost) {
        const gSample = sampleGhostAt(ms.bestGhost, Math.max(0, this.state.elapsed - ms.currentLapStart));
        if (gSample) {
          this.ghostRig.root.visible = true;
          this.ghostRig.root.position.set(gSample.x, 0.04, gSample.z);
          this.ghostRig.root.rotation.y = gSample.yaw;
          for (const fp of this.ghostRig.frontPivots) fp.rotation.y = gSample.steerAngle;
        } else {
          this.ghostRig.root.visible = false;
        }
      } else {
        this.ghostRig.root.visible = false;
      }
    }
  }

  private snapCamera(): void {
    const p = getPlayerRacer(this.state);
    this.smoothedCamYaw = p.yaw;
    this.camBankAngle = 0;

    if (this.state.phase === 'garage') {
      const dist = this.garageOrbitDist;
      const hDist = Math.cos(this.garageOrbitElev) * dist;
      this.camPos.set(
        Math.sin(this.garageOrbitAzim) * hDist,
        this.garageStage.deckY + 0.95 + Math.sin(this.garageOrbitElev) * dist,
        Math.cos(this.garageOrbitAzim) * hDist,
      );
      this.camLook.set(0, this.garageStage.deckY + 0.88, 0);
    } else if (this.state.phase === 'title') {
      this.camPos.set(p.x + 6.4, 3.05, p.z + 7.8);
      this.camLook.set(p.x - 0.3, 1.08, p.z - 1.2);
    } else {
      const { fx, fz } = forwardFromYaw(p.yaw);
      this.camPos.set(p.x - fx * 11.4, 5.1, p.z - fz * 11.4);
      this.camLook.set(p.x + fx * 14, 1.75, p.z + fz * 14);
    }
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateCamera(dt: number, timeSec: number): void {
    const p = getPlayerRacer(this.state);
    let targetFov = 58;

    if (this.state.phase === 'garage') {
      if (this.garageCameraPreset === 'interior') {
        const spec = getCarSpec(this.selectedCarId);
        const baseWinY =
          spec.bodyStyle === 'trophy'
            ? 1.26
            : spec.bodyStyle === 'baja'
            ? 1.16
            : spec.bodyStyle === 'rally-sedan'
            ? 0.99
            : spec.bodyStyle === 'muscle'
            ? 0.96
            : spec.bodyStyle === 'prototype'
            ? 0.81
            : spec.bodyStyle === 'hyper-ev'
            ? 0.82
            : spec.bodyStyle === 'supercar'
            ? 0.88
            : 0.94;
        const spin = this.garageAutoSpinAngle;
        const { fx, fz } = forwardFromYaw(spin);
        const nx = -fz;
        const nz = fx;
        // Inside cabin just right of driver's shoulder looking toward glowing OLED cluster & steering wheel
        this._desiredPos.set(
          -fx * 0.14 - nx * 0.12,
          this.garageStage.deckY + baseWinY + 0.21,
          -fz * 0.14 - nz * 0.12,
        );
        this._desiredLook.set(
          fx * 0.68 - nx * 0.28,
          this.garageStage.deckY + baseWinY + 0.04,
          fz * 0.68 - nz * 0.28,
        );
        targetFov = 62;
        this.camBankAngle *= Math.exp(-8 * dt);
      } else {
        if (!this.isDraggingOrbit) {
          this.garageAutoSpinAngle += dt * 0.24;
        }
        this.garageOrbitAzim += (this.garageTargetAzim - this.garageOrbitAzim) * (1 - Math.exp(-9 * dt));
        this.garageOrbitElev += (this.garageTargetElev - this.garageOrbitElev) * (1 - Math.exp(-9 * dt));
        this.garageOrbitDist += (this.garageTargetDist - this.garageOrbitDist) * (1 - Math.exp(-9 * dt));

        const dist = this.garageOrbitDist;
        const hDist = Math.cos(this.garageOrbitElev) * dist;
        this._desiredPos.set(
          Math.sin(this.garageOrbitAzim) * hDist,
          this.garageStage.deckY + 0.92 + Math.sin(this.garageOrbitElev) * dist,
          Math.cos(this.garageOrbitAzim) * hDist,
        );
        this._desiredLook.set(0, this.garageStage.deckY + 0.88, 0);
        targetFov = 43;
        this.camBankAngle *= Math.exp(-8 * dt);
      }
    } else if (this.state.phase === 'title') {
      const angle = 0.62 + Math.sin(timeSec * 0.34) * 0.5;
      const dist = 9.2;
      this._desiredPos.set(
        p.x + Math.sin(angle) * dist,
        2.85 + Math.sin(timeSec * 0.5) * 0.14,
        p.z + Math.cos(angle) * dist,
      );
      this._desiredLook.set(p.x, 1.12, p.z - 1.3);
      targetFov = 46;
      this.camBankAngle *= Math.exp(-8 * dt);
    } else if (this.state.phase === 'gameover') {
      const angle = timeSec * 0.55;
      this._desiredPos.set(p.x + Math.sin(angle) * 10.6, 4.35, p.z + Math.cos(angle) * 10.6);
      this._desiredLook.set(p.x, 1.25, p.z);
      targetFov = 54;
      this.camBankAngle *= Math.exp(-8 * dt);
    } else if (this.state.phase === 'photo') {
      this.photoAzim += (this.photoTargetAzim - this.photoAzim) * (1 - Math.exp(-10 * dt));
      this.photoElev += (this.photoTargetElev - this.photoElev) * (1 - Math.exp(-10 * dt));
      this.photoDist += (this.photoTargetDist - this.photoDist) * (1 - Math.exp(-10 * dt));
      const hDist = Math.cos(this.photoElev) * this.photoDist;
      const focusPose =
        this.replayReturnPhase === 'gameover' || this.photoReturnPhase === 'replay'
          ? (this.replayRecorder.sampleAtTime(this.replayTime)?.racers.find((rp) => rp.id === p.id) ?? p)
          : p;
      this._desiredPos.set(
        focusPose.x + Math.sin(this.photoAzim) * hDist,
        1.1 + Math.sin(this.photoElev) * this.photoDist,
        focusPose.z + Math.cos(this.photoAzim) * hDist,
      );
      this._desiredLook.set(focusPose.x, 1.05, focusPose.z);
      targetFov = this.photoFov;
      this.camBankAngle *= Math.exp(-8 * dt);
    } else if (this.state.phase === 'replay') {
      const rpSample = this.replayRecorder.sampleAtTime(this.replayTime);
      const rp = rpSample?.racers.find((item) => item.id === p.id) ?? p;
      const { fx, fz } = forwardFromYaw(rp.yaw);
      if (this.replayCameraAngle === 'orbit') {
        const ang = timeSec * 0.45;
        this._desiredPos.set(rp.x + Math.sin(ang) * 10.5, 4.2, rp.z + Math.cos(ang) * 10.5);
        this._desiredLook.set(rp.x, 1.3, rp.z);
        targetFov = 50;
      } else if (this.replayCameraAngle === 'trackside') {
        const nx = -fz;
        const nz = fx;
        this._desiredPos.set(rp.x + fx * 18 + nx * 9.5, 3.2, rp.z + fz * 18 + nz * 9.5);
        this._desiredLook.set(rp.x, 1.15, rp.z);
        targetFov = 42;
      } else if (this.replayCameraAngle === 'hood') {
        this._desiredPos.set(rp.x + fx * 0.85, 1.48, rp.z + fz * 0.85);
        this._desiredLook.set(rp.x + fx * 22, 1.3, rp.z + fz * 22);
        targetFov = 68;
      } else {
        this._desiredPos.set(rp.x - fx * 10.8, 4.4, rp.z - fz * 10.8);
        this._desiredLook.set(rp.x + fx * 14, 1.65, rp.z + fz * 14);
        targetFov = 58;
      }
      this.camBankAngle *= Math.exp(-8 * dt);
    } else if (
      this.state.phase === 'playing' &&
      this.countdownRemaining > 0 &&
      this.chaseCameraPreset !== 'cockpit' &&
      this.chaseCameraPreset !== 'hood' &&
      this.chaseCameraPreset !== 'bumper'
    ) {
      // Dramatic 3-2-1 starting grid flyover sweeping smoothly behind the car
      const prog = 1 - Math.max(0, Math.min(1, this.countdownRemaining / 3.0));
      const { fx, fz } = forwardFromYaw(p.yaw);
      const nx = -fz;
      const nz = fx;
      const sweep = (1 - prog) * (1 - prog);
      this._desiredPos.set(
        p.x - fx * (11.2 - sweep * 4.5) + nx * (sweep * 9.5),
        4.7 + sweep * 3.8,
        p.z - fz * (11.2 - sweep * 4.5) + nz * (sweep * 9.5),
      );
      this._desiredLook.set(p.x + fx * (14 * prog), 1.4 + sweep * 0.4, p.z + fz * (14 * prog));
      targetFov = 50 + prog * 7;
      this.camBankAngle *= Math.exp(-8 * dt);
    } else {
      // OVER-REALISTICALLY REACTIVE CHASE CAMERA:
      // Smoothly follows actual world velocity direction blended with car yaw so A/D taps NEVER microbump!
      const speedNorm = Math.min(1.5, Math.abs(p.speed) / NORMAL_MAX_SPEED);
      const targetCamYaw = Math.abs(p.speed) > 6 ? lerpAngle(p.moveYaw, p.yaw, 0.28) : p.yaw;
      this.smoothedCamYaw = lerpAngle(this.smoothedCamYaw, targetCamYaw, 1 - Math.exp(-7.2 * dt));

      const { fx, fz } = forwardFromYaw(this.smoothedCamYaw);
      const nx = -fz;
      const nz = fx;

      if (this.gearShiftKick > 0) {
        this.gearShiftKick = Math.max(0, this.gearShiftKick - dt * 3.8);
      }

      const baseFovOffset = this.cameraFovBase - 62;
      const surgeFov = p.isBoosting ? 9.5 + p.boostSurge * 4.5 : 0;

      // 6 distinct camera perspectives with smooth critically-damped transitions
      if (this.chaseCameraPreset === 'hood') {
        const { fx: carFx, fz: carFz } = forwardFromYaw(p.yaw);
        this._desiredPos.set(p.x + carFx * 0.9, 1.46 + p.bodyHeave, p.z + carFz * 0.9);
        this._desiredLook.set(p.x + carFx * 24, 1.32, p.z + carFz * 24);
        this.camBankAngle *= Math.exp(-8 * dt);
        targetFov = 64 + baseFovOffset + Math.min(1, speedNorm) * 7.5 + surgeFov * 0.9 + this.gearShiftKick * 2.4;
      } else if (this.chaseCameraPreset === 'cockpit') {
        const spec = getCarSpec(this.selectedCarId);
        const cockOff =
          spec.bodyStyle === 'trophy'
            ? 0.28
            : spec.bodyStyle === 'baja'
            ? 0.18
            : spec.bodyStyle === 'rally-sedan'
            ? 0.04
            : spec.bodyStyle === 'openwheel'
            ? -0.14
            : spec.bodyStyle === 'supercar' || spec.bodyStyle === 'hyper-ev'
            ? -0.05
            : 0;
        const { fx: carFx, fz: carFz } = forwardFromYaw(p.yaw);
        const carNx = -carFz;
        const carNz = carFx;
        const eyeX = spec.bodyStyle === 'openwheel' ? 0 : -0.35;
        this._desiredPos.set(
          p.x - carFx * 0.06 + carNx * eyeX,
          1.21 + cockOff + p.bodyHeave * 0.85,
          p.z - carFz * 0.06 + carNz * eyeX,
        );
        this._desiredLook.set(
          p.x + carFx * 22 + carNx * (eyeX * 0.72 + p.steerAngle * 3.0),
          1.05 + cockOff + p.bodyPitch * 1.4,
          p.z + carFz * 22 + carNz * (eyeX * 0.72 + p.steerAngle * 3.0),
        );
        const cockpitBank = THREE.MathUtils.clamp(-p.bodyRoll * 0.65 - p.driftAngle * 0.06, -0.08, 0.08);
        this.camBankAngle += (cockpitBank - this.camBankAngle) * (1 - Math.exp(-8.5 * dt));
        targetFov = 70 + baseFovOffset + Math.min(1, speedNorm) * 7.0 + surgeFov * 0.82 + this.gearShiftKick * 2.0;
      } else if (this.chaseCameraPreset === 'bumper') {
        const { fx: carFx, fz: carFz } = forwardFromYaw(p.yaw);
        this._desiredPos.set(p.x + carFx * 2.25, 0.78 + p.bodyHeave * 0.4, p.z + carFz * 2.25);
        this._desiredLook.set(p.x + carFx * 28, 0.92, p.z + carFz * 28);
        this.camBankAngle *= Math.exp(-9 * dt);
        targetFov = 68 + baseFovOffset + Math.min(1, speedNorm) * 9.0 + surgeFov + this.gearShiftKick * 2.8;
      } else if (this.chaseCameraPreset === 'cinematic') {
        const sway = Math.sin(timeSec * 0.55) * 3.8 + p.driftAngle * 5.2;
        const dist = 12.6 + Math.cos(timeSec * 0.4) * 1.4 + (p.isBoosting ? 2.2 : 0);
        this._desiredPos.set(
          p.x - fx * dist + nx * sway,
          3.35 + Math.sin(timeSec * 0.7) * 0.45,
          p.z - fz * dist + nz * sway,
        );
        this._desiredLook.set(p.x + fx * 11, 1.45, p.z + fz * 11);
        const cineBank = THREE.MathUtils.clamp(-p.driftAngle * 0.14 - Math.sin(timeSec * 0.55) * 0.03, -0.12, 0.12);
        this.camBankAngle += (cineBank - this.camBankAngle) * (1 - Math.exp(-5.0 * dt));
        targetFov = 54 + baseFovOffset + Math.min(1, speedNorm) * 8.0 + surgeFov * 1.15;
      } else {
        const isFar = this.chaseCameraPreset === 'far';
        const driftSwing = p.driftAngle * (isFar ? 4.0 : 3.4) * Math.min(1, speedNorm * 1.1);
        const dist =
          (isFar ? 13.8 : 10.8) +
          speedNorm * 1.1 +
          (p.isBoosting ? 1.55 + p.boostSurge * 0.65 : 0) +
          this.gearShiftKick * 0.65;
        const camH = (isFar ? 5.65 : 4.65) - speedNorm * 0.35 + (p.inWater ? 0.25 : 0);

        this._desiredPos.set(
          p.x - fx * dist + nx * driftSwing,
          camH,
          p.z - fz * dist + nz * driftSwing,
        );
        this._desiredLook.set(
          p.x + fx * (15 + speedNorm * 2.5) - nx * driftSwing * 0.22,
          1.72,
          p.z + fz * (15 + speedNorm * 2.5) - nz * driftSwing * 0.22,
        );

        const desiredBank = THREE.MathUtils.clamp(-p.driftAngle * 0.095 - p.steerAngle * 0.045 * speedNorm, -0.09, 0.09);
        this.camBankAngle += (desiredBank - this.camBankAngle) * (1 - Math.exp(-6.5 * dt));

        targetFov =
          (isFar ? 60 : 56) +
          baseFovOffset +
          Math.min(1, speedNorm) * 6.5 +
          surgeFov +
          Math.min(3.5, Math.abs(p.driftAngle) * 5.0) +
          this.gearShiftKick * 2.8;
      }
    }

    const smoothRate = this.state.phase === 'garage' ? 20 : 9.2 * this.cameraSmoothScale;
    const alpha = 1 - Math.exp(-smoothRate * dt);
    this.camPos.lerp(this._desiredPos, alpha);
    this.camLook.lerp(this._desiredLook, alpha);

    // Clamp above ground surface (allow low bumper/cockpit & garage interior cam inside cabin!)
    const isLowView =
      (this.state.phase === 'playing' &&
        (this.chaseCameraPreset === 'bumper' || this.chaseCameraPreset === 'cockpit')) ||
      (this.state.phase === 'garage' && this.garageCameraPreset === 'interior');
    const minCamY = isLowView ? 0.55 : 1.75;
    if (this.camPos.y < minCamY) this.camPos.y = minCamY;

    // Technique #2: Texel-snapped shadow caching — only re-render shadow map when moving meaningfully
    if (!this.isSoftwareGl && this.state.phase !== 'garage') {
      const texel = 80 / 1024;
      const sx = Math.round(p.x / texel) * texel;
      const sz = Math.round(p.z / texel) * texel;
      this.sunLight.target.position.set(sx, 0, sz);
      this.sunLight.position.set(
        sx + this.sunDir.x * 110,
        this.sunDir.y * 110,
        sz + this.sunDir.z * 110,
      );
      this.shadowFrameCounter++;
      const moved = Number.isNaN(this.lastShadowX) || Math.hypot(sx - this.lastShadowX, sz - this.lastShadowZ) > 3.5;
      if (moved || (this.state.phase === 'playing' && Math.abs(p.speed) > 0.6 && this.shadowFrameCounter % 2 === 0)) {
        this.shadowDirty = true;
        this.lastShadowX = sx;
        this.lastShadowZ = sz;
      }
    }

    // Subtle suspension micro-feel at extreme speeds & crash/water/nitro surge trauma
    const speedMag = this.state.phase === 'playing' ? Math.max(0, (Math.abs(p.speed) - 24) / 30) : 0;
    const nitroBuzz = this.state.phase === 'playing' && p.isBoosting ? 0.022 + p.boostSurge * 0.04 : 0;
    const roadJitter = (speedMag * speedMag * 0.028 + nitroBuzz) * this.cameraShakeScale;
    if (this.shakeTrauma > 0 || roadJitter > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.6);
      const s = this.shakeTrauma * this.shakeTrauma * 0.65 * this.cameraShakeScale + roadJitter;
      this.camera.position.set(
        this.camPos.x + (this.fxRand() - 0.5) * s,
        this.camPos.y + (this.fxRand() - 0.5) * s * 0.75,
        this.camPos.z + (this.fxRand() - 0.5) * s,
      );
    } else {
      this.camera.position.copy(this.camPos);
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-8.5 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Apply banking roll cleanly around the active forward look vector regardless of track heading
    const camFwd = this._desiredLook.copy(this.camLook).sub(this.camera.position).normalize();
    this.camera.up.set(0, 1, 0).applyAxisAngle(camFwd, this.camBankAngle);
    this.camera.lookAt(this.camLook);

    // Keep volumetric sand-fog layers smoothly tracking around camera XZ
    if (this.state.phase !== 'garage') {
      this.sandFogGroup.position.set(this.camPos.x, 0, this.camPos.z);
    }
  }

  private emitHud(): void {
    const p = getPlayerRacer(this.state);
    const ms = this.state.modeState;
    const mph = speedToMph(p.speed);
    const { gear, rpmNorm: rpmBase } = computeGearFromMph(mph);
    const rpmSpike =
      (p.isBoosting ? 0.14 : 0) +
      (p.inWater ? 0.08 : 0) +
      Math.min(0.12, Math.abs(p.driftAngle) * 0.2) +
      p.hitFlash * 0.18;
    const rpmNorm = Math.min(1.12, rpmBase + rpmSpike);
    const driftDegrees = Math.round((Math.abs(p.driftAngle) * 180) / Math.PI);

    const replayStart = this.replayRecorder.getStartTime();
    const replayDur = this.replayRecorder.getDuration();
    const replayRel = Math.max(0, this.replayTime - replayStart);

    if (this._racerDotsScratch.length !== this.state.racers.length) {
      this._racerDotsScratch = this.state.racers.map((r) => ({
        x: r.x,
        z: r.z,
        yaw: r.yaw,
        isPlayer: r.isPlayer,
        eliminated: r.eliminated,
      }));
    } else {
      for (let i = 0; i < this.state.racers.length; i++) {
        const r = this.state.racers[i];
        const dot = this._racerDotsScratch[i];
        dot.x = r.x;
        dot.z = r.z;
        dot.yaw = r.yaw;
        dot.isPlayer = r.isPlayer;
        dot.eliminated = r.eliminated;
      }
    }

    if (this._leaderboardScratch.length !== this.state.racers.length) {
      this._leaderboardScratch = this.state.racers.map((r) => ({
        id: r.id,
        tag: r.isPlayer ? 'YOU' : RACER_NUMBER_TAGS[r.id] ?? `#${r.name.slice(0, 3).toUpperCase()}`,
        position: r.position,
        isPlayer: r.isPlayer,
        eliminated: r.eliminated,
      }));
    } else {
      for (let i = 0; i < this.state.racers.length; i++) {
        const r = this.state.racers[i];
        const entry = this._leaderboardScratch[i];
        entry.id = r.id;
        entry.tag = r.isPlayer ? 'YOU' : RACER_NUMBER_TAGS[r.id] ?? `#${r.name.slice(0, 3).toUpperCase()}`;
        entry.position = r.position;
        entry.isPlayer = r.isPlayer;
        entry.eliminated = r.eliminated;
      }
    }
    this._leaderboardScratch.sort((a, b) => a.position - b.position);

    this.callbacks.onHudTick({
      position: p.position,
      totalRacers: this.state.racers.length,
      mph,
      boostFuel: p.boostFuel,
      boostLocked: p.boostLocked,
      boostSurge: p.boostSurge,
      isBoosting: p.isBoosting,
      inWater: p.inWater,
      waterSplashPulse: this.waterSplashPulse,
      rpmNorm,
      gear,
      hitShake: Math.min(1, this.shakeTrauma + p.hitFlash * 0.65),
      driftDegrees,
      driftHoldRatio: ms.activeDriftPoints > 0 ? Math.max(0, Math.min(1, ms.driftHoldTimer / 1.65)) : 0,
      progress: Math.max(0, Math.min(1, p.progress)),
      elapsed: this.state.elapsed,
      countdownRemaining: this.countdownRemaining,
      goBannerActive: this.goBannerTimer > 0,
      replayProgress: replayDur > 0.001 ? Math.max(0, Math.min(1, replayRel / replayDur)) : 0,
      replayTime: replayRel,
      replayDuration: replayDur,
      cameraPreset: this.chaseCameraPreset,
      avgSpeedMph: this.state.speedSamples > 0 ? Math.round(this.state.speedSum / this.state.speedSamples) : 0,
      peakDriftDeg: Math.round(this.state.peakDriftDeg),
      boostTimeSec: this.state.boostTimeSec,
      crashCount: this.state.crashCount,
      perf: this.perfMonitor.getMetrics(),
      racerDots: this._racerDotsScratch,
      leaderboard: this._leaderboardScratch,
      modeStatus: {
        mode: ms.mode,
        lap: Math.min(ms.totalLaps, p.lapsCompleted + 1),
        totalLaps: ms.totalLaps,
        lapTime: Math.max(0, this.state.elapsed - ms.currentLapStart),
        bestLapTime: ms.bestLapTime,
        checkpointIndex: ms.checkpointIndex,
        checkpointsTotal: ms.checkpointsPerLap,
        checkpointTimer: ms.checkpointTimer,
        eliminationTimer: ms.eliminationTimer,
        activeRacersCount: this.state.racers.filter((r) => !r.eliminated).length,
        eliminated: p.eliminated,
        driftScore: ms.driftScore,
        activeDriftPoints: Math.round(ms.activeDriftPoints),
        driftMultiplier: ms.driftMultiplier,
        driftTarget: ms.driftTarget,
        countdownRemaining: this.countdownRemaining,
        shortcutActive: p.onShortcut,
        offTrackWarning: p.surface === 'sand',
        surface: p.surface,
        sprintTargetSeconds: ms.sprintTargetSeconds,
      },
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawFrameMs = Math.max(0.5, now - this.lastTime);
    const dt = Math.min(0.05, Math.max(0.001, rawFrameMs / 1000));
    this.lastTime = now;
    const timeSec = now * 0.001;
    let simTimeMs = 0;

    const gpSample = this.gamepadPoller.poll();
    this.gamepadInput.forward = gpSample.input.forward;
    this.gamepadInput.backward = gpSample.input.backward;
    this.gamepadInput.left = gpSample.input.left;
    this.gamepadInput.right = gpSample.input.right;
    this.gamepadInput.boost = gpSample.input.boost;
    this.syncMergedInput();
    if (gpSample.pauseJustPressed && (this.state.phase === 'playing' || this.state.phase === 'paused')) {
      this.togglePause();
    }

    if (this.waterSplashPulse > 0) {
      this.waterSplashPulse = Math.max(0, this.waterSplashPulse - dt * 1.15);
    }

    // Animate volumetric clouds, windblown trees/grass, water caustics, sun shafts, sand-fog & hazard beacons
    this.skyMat.uniforms.uTime.value = timeSec;
    vegetationWindUniform.value = timeSec;
    for (const sm of this.sandFogMats) sm.uniforms.uTime.value = timeSec;
    for (const wm of this.waterMaterials) wm.uniforms.uTime.value = timeSec;
    for (const ft of this.riverFoamTextures) {
      ft.offset.x = (timeSec * 0.16) % 1;
    }
    for (const gm of this.godRayMaterials) gm.uniforms.uTime.value = timeSec;
    const pulse = 1.1 + 1.9 * Math.max(0, Math.sin(timeSec * 6.5));
    for (const bm of this.beaconMaterials) bm.emissiveIntensity = pulse;

    if (this.weatherMesh && this.weatherMesh.visible) {
      const wType = this.activeEffectiveWeather;
      const d = this.weatherDummy;
      for (let i = 0; i < this.weatherSeeds.length; i++) {
        const seed = this.weatherSeeds[i];
        let xOff = seed.ox;
        let yOff = seed.oy;
        let zOff = seed.oz;
        if (wType === 'rain') {
          yOff = ((seed.oy - timeSec * 52 * seed.speed) % 28 + 28) % 28;
          xOff = ((seed.ox - timeSec * 9.5) % 90 + 135) % 90 - 45;
          zOff = ((seed.oz + timeSec * 3.4) % 90 + 135) % 90 - 45;
          d.scale.set(0.16, 2.6, 0.16);
          d.rotation.set(0.08, 0, -0.22);
        } else if (wType === 'snow') {
          yOff = ((seed.oy - timeSec * 6.5 * seed.speed) % 28 + 28) % 28;
          xOff = seed.ox + Math.sin(timeSec * 1.4 + i) * 3.5;
          d.scale.set(1.6, 0.28, 1.6);
          d.rotation.set(timeSec + i, timeSec * 0.7, 0);
        } else {
          // sandstorm gust particles
          xOff = ((seed.ox + timeSec * 26 * seed.speed) % 90 + 135) % 90 - 45;
          yOff = 0.5 + (seed.oy % 12);
          d.scale.set(2.2, 0.16, 0.35);
          d.rotation.set(0, 0.2, 0.05);
        }
        d.position.set(this.camPos.x + xOff, yOff, this.camPos.z + zOff);
        d.updateMatrix();
        this.weatherMesh.setMatrixAt(i, d.matrix);
      }
      this.weatherMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.state.phase === 'garage') {
      this.garageStage.turntable.rotation.y = this.garageAutoSpinAngle;
    }

    if (this.goBannerTimer > 0) {
      this.goBannerTimer = Math.max(0, this.goBannerTimer - dt);
    }

    if (this.state.phase === 'replay' && this.replayPlaying) {
      const end = this.replayRecorder.getEndTime();
      const start = this.replayRecorder.getStartTime();
      this.replayTime += dt * this.replaySpeed;
      if (this.replayTime >= end) {
        this.replayTime = start;
      }
    }

    if (this.state.phase === 'playing' && this.countdownRemaining > 0) {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - dt);
      const curInt = Math.ceil(this.countdownRemaining);
      if (curInt > 0 && curInt !== this.lastCountdownInt) {
        this.lastCountdownInt = curInt;
        this.sound.playCountdownBeep(false);
      } else if (this.countdownRemaining <= 0) {
        this.lastCountdownInt = 0;
        this.goBannerTimer = 0.7;
        this.sound.playCountdownBeep(true);
      }
      const p = getPlayerRacer(this.state);
      const revReady = this.input.forward ? 0.55 : 0.14;
      this.sound.updateEngine(revReady, false, true, 0, false);
      p.isBoosting = false;
    } else if (this.state.phase === 'playing') {
      const simStart = performance.now();
      const FIXED_DT = 1 / 60;
      let simScale = 1.0;
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        simScale = 0.22; // Punchy brief slow-motion shatter impact feel!
      }
      this.fixedAccumulator = Math.min(0.1, this.fixedAccumulator + dt * simScale);
      if (this.fixedAccumulator < FIXED_DT) {
        // Ensure smooth progression even on high-refresh displays
        this.fixedAccumulator = FIXED_DT;
      }
      let ev = stepRace(this.state, this.track, this.input, FIXED_DT);
      this.fixedAccumulator = Math.max(0, this.fixedAccumulator - FIXED_DT);
      while (this.fixedAccumulator >= FIXED_DT && !ev.finishedRace) {
        const subEv = stepRace(this.state, this.track, this.input, FIXED_DT);
        this.fixedAccumulator -= FIXED_DT;
        ev.enteredWater = ev.enteredWater || subEv.enteredWater;
        ev.rockHitIntensity = Math.max(ev.rockHitIntensity, subEv.rockHitIntensity);
        ev.blockadeHitIntensity = Math.max(ev.blockadeHitIntensity, subEv.blockadeHitIntensity);
        ev.buggyBump = ev.buggyBump || subEv.buggyBump;
        if (subEv.overtakeDir !== 0) ev.overtakeDir = subEv.overtakeDir;
        ev.finishedRace = ev.finishedRace || subEv.finishedRace;
        ev.driftIntensity = Math.max(ev.driftIntensity, subEv.driftIntensity);
        ev.gearShiftUp = ev.gearShiftUp || subEv.gearShiftUp;
        ev.lapCompleted = ev.lapCompleted || subEv.lapCompleted;
        ev.checkpointPassed = ev.checkpointPassed || subEv.checkpointPassed;
        ev.driftBanked += subEv.driftBanked;
        ev.driftLost = ev.driftLost || subEv.driftLost;
        for (const bid of subEv.destroyedBlockades) ev.destroyedBlockades.push(bid);
        for (const oid of subEv.destroyedObstacles) ev.destroyedObstacles.push(oid);
        for (const dh of subEv.destructionHits) ev.destructionHits.push(dh);
      }
      simTimeMs = performance.now() - simStart;

      const p = getPlayerRacer(this.state);

      // Watchdog: never let the player stay pinned against geometry while holding throttle.
      if (this.input.forward && Math.abs(p.speed) < 0.6 && !p.inWater && !p.finished) {
        this.stuckTimer += dt;
        if (this.stuckTimer > 3.0) {
          this.recoverPlayer();
          this.stuckTimer = 0;
        }
      } else {
        this.stuckTimer = 0;
      }

      this.replayRecorder.record(this.state.elapsed, this.state.racers);
      this.sound.updateEngine(
        Math.abs(p.speed) / NORMAL_MAX_SPEED,
        p.isBoosting,
        true,
        ev.driftIntensity,
        p.inWater,
      );

      if (ev.gearShiftUp) {
        this.gearShiftKick = 1.0;
        this.sound.playGearShift();
      }

      for (const blkId of ev.destroyedBlockades) {
        const mesh = this.blockadeMeshes.get(blkId);
        if (mesh) {
          mesh.visible = false;
          this.spawnDebrisBurst(mesh.position.x, mesh.position.z, 'blockade', 14);
          this.spawnVolumetricBlast(mesh.position.x, 1.1, mesh.position.z, true, 1.25, p.vx, p.vz);
          this.spawnVolumetricBlast(mesh.position.x + 1.1, 1.4, mesh.position.z - 0.8, false, 1.1, p.vx, p.vz);
          this.spawnSparkBurst(mesh.position.x, 1.0, mesh.position.z, 18, p.vx, p.vz);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
          this.gearShiftKick = Math.max(this.gearShiftKick, 0.85);
        }
      }
      for (const obId of ev.destroyedObstacles) {
        const handle = this.obstacleMeshes.get(obId);
        if (handle) {
          handle.setVisible(false);
          this.spawnDebrisBurst(handle.x, handle.z, 'rock', 12);
          this.spawnVolumetricBlast(handle.x, 0.95, handle.z, false, 1.15, p.vx, p.vz);
          this.spawnSparkBurst(handle.x, 0.85, handle.z, 12, p.vx, p.vz);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.036);
        }
      }

      for (const hit of ev.destructionHits) {
        this.spawnSparkBurst(hit.x, 0.85, hit.z, hit.kind === 'car' ? 8 : 12, hit.vx ?? 0, hit.vz ?? 0);
        const dustCount = hit.kind === 'rock' ? 6 : 4;
        for (let k = 0; k < dustCount; k++) {
          const ang = this.fxRand() * Math.PI * 2;
          const spd = 5 + this.fxRand() * 11;
          this.spawnPuff(
            hit.x,
            0.75,
            hit.z,
            hit.kind === 'rock' ? 0xc28a6b : 0xffaa44,
            hit.kind === 'rock' ? 0.95 : 0.42,
            3.5 + this.fxRand() * 4.5,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            14,
            0.46,
          );
        }
      }

      if (ev.rockHitIntensity > 0 || ev.blockadeHitIntensity > 0) {
        const hit = Math.max(ev.rockHitIntensity, ev.blockadeHitIntensity);
        if (hit > 0.45) this.playerHeavyCrashCount += 1;
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.62 + hit * 0.42);
        this.sound.playBonk(hit);
      } else if (ev.buggyBump) {
        this.shakeTrauma = Math.min(0.45, this.shakeTrauma + 0.24);
        this.sound.playBonk(0.35);
      }

      if (ev.overtakeDir !== 0) this.sound.playOvertake(ev.overtakeDir > 0);

      if (ev.enteredWater) {
        this.waterSplashPulse = 1.0;
        this.sound.playWaterSplash();
        this.spawnSplashRing(p.x, p.z, 1.45);
        this.spawnSplashRing(p.x, p.z, 0.95);
        for (let k = 0; k < 14; k++) {
          const ang = this.fxRand() * Math.PI * 2;
          const spd = 5 + this.fxRand() * 10;
          this.spawnPuff(
            p.x + Math.cos(ang) * 1.1,
            0.4,
            p.z + Math.sin(ang) * 1.1,
            k % 2 === 0 ? 0xe6fbff : 0x7ae8ff,
            0.95 + this.fxRand() * 0.7,
            6.5 + this.fxRand() * 5.5,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            22,
            0.62,
          );
        }
      }

      // Continuous water spray + wake while hydroplaning across a river
      if (p.inWater && Math.abs(p.speed) > 5) {
        this.waterSprayTimer += dt;
        const spd = Math.abs(p.speed);
        if (this.waterSprayTimer > 0.028) {
          this.waterSprayTimer = 0;
          const { fx, fz } = forwardFromYaw(p.yaw);
          const nx = -fz;
          const nz = fx;
          for (const side of [-1.05, 1.05]) {
            this.spawnPuff(
              p.x - fx * 1.7 + nx * side,
              0.28,
              p.z - fz * 1.7 + nz * side,
              this.fxRand() < 0.5 ? 0xdff8ff : 0x9be9ff,
              0.55 + this.fxRand() * 0.5,
              3.2 + this.fxRand() * 3.4,
              -fx * spd * 0.28 + (this.fxRand() - 0.5) * 4.2,
              -fz * spd * 0.28 + (this.fxRand() - 0.5) * 4.2,
              14,
              0.5,
            );
          }
          this.spawnPuff(
            p.x - fx * 1.2,
            0.5,
            p.z - fz * 1.2,
            0xffffff,
            0.9,
            2.0,
            (this.fxRand() - 0.5) * 2,
            (this.fxRand() - 0.5) * 2,
            8,
            0.4,
          );
        }
        this.wakeTimer += dt;
        if (this.wakeTimer > 0.22) {
          this.wakeTimer = 0;
          this.spawnSplashRing(p.x, p.z, 0.65 + Math.min(1.4, spd * 0.018));
        }
      }

      // Continuous Drift Tire Skid Marks & Tire Smoke Plumes!
      this.skidTimer += dt;
      if (Math.abs(p.driftAngle) > 0.13 && !p.inWater && Math.abs(p.speed) > 10 && this.skidTimer > 0.032) {
        this.skidTimer = 0;
        this.spawnSkidPair(p.x, p.z, p.moveYaw, p.yaw);
        const { fx, fz } = forwardFromYaw(p.yaw);
        const nx = -fz;
        const nz = fx;
        for (const side of [-1.05, 1.05]) {
          this.spawnPuff(
            p.x - fx * 1.8 + nx * side,
            0.34,
            p.z - fz * 1.8 + nz * side,
            0xe5e9f0,
            0.65 + ev.driftIntensity * 0.55,
            1.6 + ev.driftIntensity * 1.4,
            -fx * 2.2 + (this.fxRand() - 0.5) * 2.4,
            -fz * 2.2 + (this.fxRand() - 0.5) * 2.4,
            0,
            0.52,
          );
        }
      }

      // Exhaust embers, sand wake, and dual V-shaped river rooster tails
      this.puffTimer += dt;
      const rate = p.inWater ? 0.032 : p.isBoosting ? 0.032 : 0.11;
      if (Math.abs(p.speed) > 6 && this.puffTimer > rate) {
        this.puffTimer = 0;
        const { fx, fz } = forwardFromYaw(p.yaw);
        const nx = -fz;
        const nz = fx;
        if (p.inWater) {
          this.waterSplashPulse = Math.max(this.waterSplashPulse, 0.45);
          const spdNorm = Math.min(1.5, Math.abs(p.speed) / NORMAL_MAX_SPEED);
          for (const side of [-1.25, 1.25]) {
            this.spawnPuff(
              p.x + nx * side - fx * 1.1,
              0.42,
              p.z + nz * side - fz * 1.1,
              this.fxRand() > 0.35 ? 0xdffbff : 0x74e7ff,
              1.15 + spdNorm * 0.45,
              4.8 + spdNorm * 4.5,
              nx * side * 3.8 - fx * 4.0,
              nz * side * 3.8 - fz * 4.0,
              20,
              0.55,
            );
          }
          if (this.fxRand() < 0.35) this.spawnSplashRing(p.x, p.z, 0.9);
        } else if (p.isBoosting) {
          const emberColor = this.fxRand() > 0.35 ? 0xff7b1c : 0xff3a00;
          const sideOff = this.fxRand() > 0.5 ? 0.58 : -0.58;
          this.spawnPuff(
            p.x - fx * 3.25 + nx * sideOff,
            0.46,
            p.z - fz * 3.25 + nz * sideOff,
            emberColor,
            0.22,
            0.9,
            (this.fxRand() - 0.5) * 2.5 - fx * 4.2,
            (this.fxRand() - 0.5) * 2.5 - fz * 4.2,
            0,
            0.28,
          );
        } else {
          this.spawnPuff(
            p.x - fx * 2.7 + nx * (this.fxRand() - 0.5) * 1.5,
            0.35,
            p.z - fz * 2.7 + nz * (this.fxRand() - 0.5) * 1.5,
            this.track.mapConfig.sandFogColor,
            0.55,
            1.1,
          );
        }
      }

      this.aiWaterTimer += dt;
      if (this.aiWaterTimer >= 0.08) {
        this.aiWaterTimer = 0;
        for (const r of this.state.racers) {
          if (r.isPlayer || !r.inWater || Math.abs(r.speed) < 8) continue;
          const { fx, fz } = forwardFromYaw(r.yaw);
          const nx = -fz;
          const nz = fx;
          if (!r.wasInWater) this.spawnSplashRing(r.x, r.z, 1.2);
          for (const side of [-1.2, 1.2]) {
            this.spawnPuff(
              r.x + nx * side - fx * 1.0,
              0.42,
              r.z + nz * side - fz * 1.0,
              0xd9fbff,
              1.1,
              4.8,
              nx * side * 3.4 - fx * 3.2,
              nz * side * 3.4 - fz * 3.2,
              20,
              0.5,
            );
          }
        }
      }

      if (ev.checkpointPassed || ev.lapCompleted || ev.driftBanked > 0) {
        this.sound.playOvertake(true);
      } else if (ev.driftLost) {
        this.sound.playBonk(0.42);
      }

      if (ev.finishedRace) {
        const ms = this.state.modeState;
        const modeDef = getModeDefinition(ms.mode);
        const won =
          ms.failedReason === null &&
          (ms.mode === 'quick-race' || ms.mode === 'elimination' || ms.mode === 'championship' || ms.mode === 'sprint-race'
            ? p.position === 1
            : ms.mode === 'drift-challenge'
            ? ms.driftScore >= ms.driftTarget
            : true);

        this.replayRecorder.record(this.state.elapsed, this.state.racers, true);
        this.sound.updateEngine(0, false, false);
        this.sound.playFinish(won);
        document.body.dataset.state = 'gameover';
        const summaryPayload: FinishSummary = {
          position: p.position,
          totalRacers: this.state.racers.length,
          elapsed: p.finishTime || this.state.elapsed,
          topSpeedMph: this.state.topSpeedMph,
          avgSpeedMph: this.state.speedSamples > 0 ? Math.round(this.state.speedSum / this.state.speedSamples) : 0,
          peakDriftDeg: Math.round(this.state.peakDriftDeg),
          boostTimeSec: this.state.boostTimeSec,
          crashCount: this.state.crashCount,
          lapTimes: [...ms.lapTimes],
          sprintTargetSeconds: ms.sprintTargetSeconds,
          carName: getCarSpec(p.carId).name,
          mapName: this.track.mapConfig.name,
          mode: ms.mode,
          modeName: modeDef.name,
          lapsCompleted: p.lapsCompleted,
          totalLaps: ms.totalLaps,
          bestLapTime: ms.bestLapTime,
          driftScore: ms.driftScore,
          bestDriftChain: ms.bestDriftChain,
          driftTarget: ms.driftTarget,
          checkpointsCleared: ms.checkpointsCleared,
          failedReason: ms.failedReason,
          won,
          ghostFrames: ms.bestGhost,
          distanceKm: ((p.lapsCompleted + Math.max(0, p.lapProgress)) * this.track.totalLength) / 1000,
          blockadesShattered: this.state.destroyedBlockadeIds.size,
          rocksShattered: this.state.destroyedObstacleIds.size,
          cleanRace: this.playerHeavyCrashCount === 0,
        };
        this.lastFinishSummary = summaryPayload;
        this.callbacks.onPhaseChange('gameover', summaryPayload);
      }
    }

    for (let i = 0; i < this.puffs.length; i++) {
      const pf = this.puffs[i];
      if (pf.life <= 0) continue;
      pf.life -= dt;
      if (pf.life <= 0) {
        this.puffInst.setMatrixAt(i, this._fxZeroMat);
        this.puffDirty = true;
        continue;
      }
      pf.vy -= pf.g * dt;
      pf.x += pf.vx * dt;
      pf.y = Math.max(0.12, pf.y + pf.vy * dt);
      pf.z += pf.vz * dt;
      const ratio = pf.life / pf.maxLife;
      this._fxDummy.position.set(pf.x, pf.y, pf.z);
      this._fxDummy.rotation.set(0, 0, 0);
      this._fxDummy.scale.setScalar(ratio * pf.baseScale);
      this._fxDummy.updateMatrix();
      this.puffInst.setMatrixAt(i, this._fxDummy.matrix);
      this.puffDirty = true;
    }
    if (this.puffDirty) {
      this.puffInst.instanceMatrix.needsUpdate = true;
      this.puffDirty = false;
    }

    for (let i = 0; i < this.skidMarks.length; i++) {
      const sk = this.skidMarks[i];
      if (sk.life <= 0) continue;
      sk.life -= dt;
      if (sk.life <= 0) {
        this.skidInst.setMatrixAt(i, this._fxZeroMat);
        this.skidDirty = true;
        continue;
      }
      const ratio = sk.life / sk.maxLife;
      if (ratio < 0.45) {
        const taper = ratio / 0.45;
        this._fxDummy.position.set(sk.x, 0.062, sk.z);
        this._fxDummy.rotation.set(0, sk.yaw, 0);
        this._fxDummy.scale.set(taper, 1, taper);
        this._fxDummy.updateMatrix();
        this.skidInst.setMatrixAt(i, this._fxDummy.matrix);
        this.skidDirty = true;
      }
    }
    if (this.skidDirty) {
      this.skidInst.instanceMatrix.needsUpdate = true;
      this.skidDirty = false;
    }

    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) {
        this.debrisInst.setMatrixAt(i, this._fxZeroMat);
        this.debrisDirty = true;
        continue;
      }
      d.vy -= 26 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < 0.22) {
        d.y = 0.22;
        d.vy = Math.abs(d.vy) * 0.42;
        d.vx *= 0.72;
        d.vz *= 0.72;
      }
      d.rotX += d.rx * dt;
      d.rotY += d.ry * dt;
      d.rotZ += d.rz * dt;
      if (d.life < 0.35) {
        d.sx *= 0.92;
        d.sy *= 0.92;
        d.sz *= 0.92;
      }
      this._fxDummy.position.set(d.x, d.y, d.z);
      this._fxDummy.rotation.set(d.rotX, d.rotY, d.rotZ);
      this._fxDummy.scale.set(d.sx, d.sy, d.sz);
      this._fxDummy.updateMatrix();
      this.debrisInst.setMatrixAt(i, this._fxDummy.matrix);
      this.debrisDirty = true;
    }
    if (this.debrisDirty) {
      this.debrisInst.instanceMatrix.needsUpdate = true;
      this.debrisDirty = false;
    }

    for (const sr of this.splashRings) {
      if (sr.life <= 0) continue;
      sr.life -= dt;
      if (sr.life <= 0) {
        sr.mesh.visible = false;
        continue;
      }
      const prog = 1 - sr.life / sr.maxLife;
      sr.mat.uniforms.uProgress.value = prog;
      sr.mesh.scale.setScalar(sr.baseScale * (0.45 + prog * 2.35));
    }

    // Update explosion dynamic point light decay
    if (this.explosionLightTimer > 0) {
      this.explosionLightTimer = Math.max(0, this.explosionLightTimer - dt);
      const t = this.explosionLightTimer / 0.28;
      this.explosionLight.intensity = t * t * 28;
    } else if (this.explosionLight.intensity > 0) {
      this.explosionLight.intensity = 0;
    }

    // Spawn high-speed wingtip vapor trails & hard-turn condensation ribbons (Technique #8)
    this.vaporTimer += dt;
    if (this.state.phase === 'playing' && this.vaporTimer >= 0.028) {
      this.vaporTimer = 0;
      const p = getPlayerRacer(this.state);
      const pRig = this.rigs.get(p.id);
      const spdNorm = Math.abs(p.speed) / NORMAL_MAX_SPEED;
      const driftAbs = Math.abs(p.driftAngle);
      if (pRig && (spdNorm > 0.68 || driftAbs > 0.14)) {
        const tipOp = Math.min(0.42, Math.max(0, (spdNorm - 0.62) * 0.62 + (p.isBoosting ? 0.16 : 0)));
        const anchors = [...pRig.vaporAnchors, ...pRig.edgeVaporAnchors];
        for (let ai = 0; ai < anchors.length; ai++) {
          const isEdge = ai >= 2;
          const activeOp = isEdge ? Math.min(0.32, Math.max(0, (driftAbs - 0.12) * 0.95)) : tipOp;
          anchors[ai].getWorldPosition(this._tmpWorldPos);
          const prev = this._prevTipPos[ai];
          if (activeOp > 0.04 && prev) {
            this.spawnVaporSegment(prev, this._tmpWorldPos, activeOp, isEdge ? 1.55 : 0.85);
          }
          if (!this._prevTipPos[ai]) this._prevTipPos[ai] = this._tmpWorldPos.clone();
          else this._prevTipPos[ai]!.copy(this._tmpWorldPos);
        }
      } else {
        this._prevTipPos[0] = null;
        this._prevTipPos[1] = null;
        this._prevTipPos[2] = null;
        this._prevTipPos[3] = null;
      }
    }

    // Animate volumetric fireballs & billowing smoke clouds
    for (const b of this.volumetricBlasts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.mesh.visible = false;
        continue;
      }
      const prog = 1 - b.life / b.maxLife;
      b.mat.uniforms.uTime.value = timeSec;
      b.mat.uniforms.uProgress.value = prog;
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.y += b.vy * dt;
      b.mesh.position.z += b.vz * dt;
      b.vy *= Math.exp(-1.8 * dt);
      const sc = b.startScale + (b.endScale - b.startScale) * Math.pow(prog, 0.55);
      b.mesh.scale.setScalar(sc);
    }

    // Animate instanced elongated incandescent spark streaks aligned to velocity vector
    let sparkColorDirty = false;
    for (let i = 0; i < this.sparkStreaks.length; i++) {
      const s = this.sparkStreaks[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        this.sparkInst.setMatrixAt(i, this._fxZeroMat);
        this.sparkDirty = true;
        continue;
      }
      s.vy -= 26 * dt;
      const nx = s.x + s.vx * dt;
      const ny = Math.max(0.08, s.y + s.vy * dt);
      const nz = s.z + s.vz * dt;
      if (ny <= 0.08) {
        s.vy = Math.abs(s.vy) * 0.45;
        s.vx *= 0.78;
        s.vz *= 0.78;
      }
      this._fxLookObj.position.set(nx, ny, nz);
      this._fxLookObj.lookAt(s.x, s.y, s.z);
      this._fxLookObj.scale.set(1, 1, 1);
      this._fxLookObj.updateMatrix();
      this.sparkInst.setMatrixAt(i, this._fxLookObj.matrix);
      s.x = nx;
      s.y = ny;
      s.z = nz;
      const ratio = s.life / s.maxLife;
      this._fxColor.setRGB(s.r * ratio, s.g * ratio, s.b * ratio);
      this.sparkInst.setColorAt(i, this._fxColor);
      sparkColorDirty = true;
      this.sparkDirty = true;
    }
    if (this.sparkDirty) {
      this.sparkInst.instanceMatrix.needsUpdate = true;
      this.sparkDirty = false;
    }
    if (sparkColorDirty && this.sparkInst.instanceColor) {
      this.sparkInst.instanceColor.needsUpdate = true;
    }

    // Taper & fade instanced wingtip vapor trail ribbon segments
    for (let i = 0; i < this.vaporSegments.length; i++) {
      const v = this.vaporSegments[i];
      if (v.life <= 0) continue;
      v.life -= dt;
      if (v.life <= 0) {
        this.vaporInst.setMatrixAt(i, this._fxZeroMat);
        this.vaporDirty = true;
        continue;
      }
      const ratio = v.life / v.maxLife;
      this._fxPos.set(v.mx, v.my, v.mz);
      this._fxQuat.set(v.qx, v.qy, v.qz, v.qw);
      this._fxScale.set(v.sx * ratio, v.sy * ratio, v.sz);
      this._fxMat4.compose(this._fxPos, this._fxQuat, this._fxScale);
      this.vaporInst.setMatrixAt(i, this._fxMat4);
      this.vaporDirty = true;
    }
    if (this.vaporDirty) {
      this.vaporInst.instanceMatrix.needsUpdate = true;
      this.vaporDirty = false;
    }

    this.syncRigs(timeSec, dt);
    this.updateCamera(dt, timeSec);

    // Technique #3: Update 3-level procedural LODs with hysteresis based on camera distance
    if (this.state.phase !== 'garage') {
      this.lodManager.update(this.camera.position);
    }

    // Update subtle edge-only motion blur & film grain grading uniforms
    if (this.motionBlurPass) {
      const p = getPlayerRacer(this.state);
      const speedNorm = this.state.phase === 'playing' ? Math.max(0, (Math.abs(p.speed) - 18) / 42) : 0;
      const targetBlur = Math.min(1.0, speedNorm * 0.72 + (p.isBoosting ? 0.34 : 0) + this.shakeTrauma * 0.25);
      this.motionBlurPass.uniforms.uBlurAmount.value +=
        (targetBlur - this.motionBlurPass.uniforms.uBlurAmount.value) * (1 - Math.exp(-8 * dt));
    }
    if (this.colorGradePass) {
      this.colorGradePass.uniforms.uTime.value = timeSec;
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.06) {
      this.hudTimer = 0;
      this.emitHud();
    }

    this.renderNow();

    this.perfStatsFrame++;
    if (this.perfStatsFrame % 12 === 1) {
      const mem = estimateSceneStats(this.scene);
      const lod = this.lodManager.getSummary();
      this.cachedPerfStats = {
        triangles: this.lastMainTris,
        geometryBytes: mem.geometryBytes,
        textureBytes: mem.textureBytes,
        activeInstances: mem.activeInstances,
        uniqueMaterials: mem.uniqueMaterials,
        shadowUpdates: this.shadowUpdateCount,
        lodSummary: `${lod.lod0}/${lod.lod1}/${lod.lod2}`,
      };
    } else {
      this.cachedPerfStats.triangles = this.lastMainTris;
      this.cachedPerfStats.shadowUpdates = this.shadowUpdateCount;
    }
    this.perfMonitor.recordFrame(rawFrameMs, simTimeMs, this.lastMainCalls, this.cachedPerfStats);

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  private renderFogHalfRes(): boolean {
    if (!this.sandFogGroup.visible) {
      if (this.fogCompositePass) this.fogCompositePass.uniforms.uFogEnabled.value = 0.0;
      return false;
    }
    this.fogCamera.copy(this.camera);
    this.fogCamera.layers.set(FOG_LAYER);
    this.fogCamera.updateMatrixWorld();

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    const prevClearAlpha = this.renderer.getClearAlpha();
    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    this.renderer.getClearColor(this._fxColor);

    this.scene.background = null;
    this.scene.fog = null;
    this.renderer.setRenderTarget(this.fogRT);
    this.renderer.autoClear = true;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.scene, this.fogCamera);

    this.scene.background = prevBg;
    this.scene.fog = prevFog;
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setClearColor(this._fxColor, prevClearAlpha);
    this.renderer.autoClear = prevAutoClear;
    if (this.fogCompositePass) this.fogCompositePass.uniforms.uFogEnabled.value = 1.0;
    return true;
  }

  private renderNow(): void {
    if (this.disposed) return;

    // Technique #4: Render volumetric sand-fog layers at half resolution first (never triggers shadow pass!)
    const hasFog = this.renderFogHalfRes();

    // Technique #2: Conditional cached shadow map update
    if (!this.isSoftwareGl && this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
      this.shadowUpdateCount++;
    }

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
      this.lastMainCalls = this.renderer.info.render.calls;
      this.lastMainTris = this.renderer.info.render.triangles;
    } else {
      this.renderer.render(this.scene, this.camera);
      this.lastMainCalls = this.renderer.info.render.calls;
      this.lastMainTris = this.renderer.info.render.triangles;
      if (hasFog) {
        const prevAutoClear = this.renderer.autoClear;
        this.renderer.autoClear = false;
        this.renderer.render(this.fogOverlayScene, this.fogOverlayCam);
        this.renderer.autoClear = prevAutoClear;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('wheel', this.handleWheel);
    document.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.resizeObserver.disconnect();
    const protectedMats = sharedMaterialPool.getProtectedSet();
    disposeObject3DTree(this.scene, this.protectedTextures, protectedMats);
    disposeObject3DTree(this.fogOverlayScene, this.protectedTextures, protectedMats);
    this.fogRT.dispose();
    sharedMaterialPool.disposeAll();
    this.sound.dispose();
    this.textures.disposeAll();
    this.composer?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
