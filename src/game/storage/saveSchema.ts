import {
  CAR_CATALOG,
  createDefaultUpgrades,
  createDefaultVisualConfig,
  getCarSpec,
  INFINITE_CREDITS,
} from '../cars';
import { GhostFrame } from '../modes/modeManager';
import {
  CarId,
  CarSavedConfig,
  CarUpgrades,
  ExhaustStyle,
  LiveryPattern,
  MapId,
  PaintFinish,
  RimFinishId,
  SpoilerStyle,
  WheelStyle,
  WindowTint,
} from '../types';

export const SAVE_VERSION = 2;

export interface CareerStats {
  racesStarted: number;
  racesWon: number;
  podiums: number;
  championshipsWon: number;
  sprintsWon: number;
  totalDistanceKm: number;
  totalDriftScore: number;
  blockadesShattered: number;
  rocksShattered: number;
  bestTopSpeedMph: number;
  cleanRaces: number;
}

export interface TrackRecord {
  bestRaceTime: number | null;
  bestLapTime: number | null;
  bestDriftScore: number;
  bestGhost: GhostFrame[];
}

export interface AchievementProgress {
  unlockedAt: number | null;
  progress: number;
}

export interface DailyProgressState {
  dateKey: string;
  progressById: Record<string, number>;
  completedIds: string[];
}

export interface SaveDataV2 {
  version: 2;
  updatedAt: number;
  xp: number;
  level: number;
  credits: number;
  selectedCarId: CarId;
  selectedMapId: MapId;
  selectedTitleId: string;
  unlockedCars: CarId[];
  carConfigs: Record<CarId, CarSavedConfig>;
  trackRecords: Partial<Record<MapId, TrackRecord>>;
  achievements: Record<string, AchievementProgress>;
  daily: DailyProgressState;
  stats: CareerStats;
}

const VALID_CAR_IDS: CarId[] = CAR_CATALOG.map((c) => c.id);
const VALID_MAP_IDS: MapId[] = [
  'red-canyon',
  'obsidian-coast',
  'golden-dunes',
  'alpine-circuit',
  'neon-district',
  'emerald-valley',
  'amber-mesa',
  'jade-harbor',
  'kalahari-desert',
  'verdant-wasteland',
  'golden-farmland',
  'cloudpeak-pass',
  'pacific-highway',
  'redwood-canopy',
  'vermilion-gorge',
  'frostveil-tundra',
  'iron-foundry',
  'willow-countryside',
];
const VALID_RIMS: RimFinishId[] = ['silver', 'gold', 'carbon'];
const VALID_WHEEL_STYLES: WheelStyle[] = ['y-spoke', '5-spoke', 'multi-mesh', 'deep-dish', 'turbofan', 'aero-disc'];
const VALID_PAINT_FINISHES: PaintFinish[] = ['metallic', 'gloss', 'matte', 'satin'];
const VALID_WINDOW_TINTS: WindowTint[] = ['clear', 'smoke', 'dark', 'blue-tint'];
const VALID_EXHAUST_STYLES: ExhaustStyle[] = ['dual-ti', 'quad-sport', 'center-f1', 'side-dump'];
const VALID_SPOILERS: SpoilerStyle[] = ['gt', 'ducktail', 'twin-blade'];
const VALID_LIVERIES: LiveryPattern[] = ['clean', 'racing-stripe', 'rally-slash'];

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function computeLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, xp);
  return Math.floor(Math.sqrt(safeXp / 250)) + 1;
}

export function xpRequiredForLevel(level: number): number {
  const lvl = Math.max(1, Math.floor(level));
  return (lvl - 1) * (lvl - 1) * 250;
}

export function createDefaultSaveData(): SaveDataV2 {
  const carConfigs = {} as Record<CarId, CarSavedConfig>;
  for (const spec of CAR_CATALOG) {
    carConfigs[spec.id] = {
      visual: createDefaultVisualConfig(spec.id),
      upgrades: createDefaultUpgrades(),
    };
  }

  return {
    version: SAVE_VERSION,
    updatedAt: Date.now(),
    xp: 0,
    level: 1,
    credits: INFINITE_CREDITS,
    selectedCarId: 'apex',
    selectedMapId: 'red-canyon',
    selectedTitleId: 'rookie_driver',
    unlockedCars: [...VALID_CAR_IDS],
    carConfigs,
    trackRecords: {},
    achievements: {},
    daily: {
      dateKey: getTodayDateKey(),
      progressById: {},
      completedIds: [],
    },
    stats: {
      racesStarted: 0,
      racesWon: 0,
      podiums: 0,
      championshipsWon: 0,
      sprintsWon: 0,
      totalDistanceKm: 0,
      totalDriftScore: 0,
      blockadesShattered: 0,
      rocksShattered: 0,
      bestTopSpeedMph: 0,
      cleanRaces: 0,
    },
  };
}

function sanitizeUpgrades(raw: unknown): CarUpgrades {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    engine: clampInt(obj.engine, 0, 3, 0),
    nitro: clampInt(obj.nitro, 0, 3, 0),
    tires: clampInt(obj.tires, 0, 3, 0),
    suspension: clampInt(obj.suspension, 0, 3, 0),
    aero: clampInt(obj.aero, 0, 3, 0),
  };
}

function sanitizeGhost(raw: unknown): GhostFrame[] {
  if (!Array.isArray(raw)) return [];
  const out: GhostFrame[] = [];
  const limit = Math.min(raw.length, 3500);
  for (let i = 0; i < limit; i++) {
    const f = raw[i];
    if (
      typeof f === 'object' &&
      f !== null &&
      typeof (f as GhostFrame).t === 'number' &&
      typeof (f as GhostFrame).x === 'number' &&
      typeof (f as GhostFrame).z === 'number' &&
      typeof (f as GhostFrame).yaw === 'number'
    ) {
      out.push({
        t: (f as GhostFrame).t,
        x: (f as GhostFrame).x,
        z: (f as GhostFrame).z,
        yaw: (f as GhostFrame).yaw,
        steerAngle: typeof (f as GhostFrame).steerAngle === 'number' ? (f as GhostFrame).steerAngle : 0,
      });
    }
  }
  return out;
}

export function migrateAndValidateSave(raw: unknown): {
  save: SaveDataV2;
  recovered: boolean;
  migratedFrom?: number;
} {
  const def = createDefaultSaveData();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { save: def, recovered: true };
  }

  const obj = raw as Record<string, unknown>;
  const ver = typeof obj.version === 'number' ? obj.version : 1;

  // Migrate v1 legacy shape if detected
  if (ver === 1) {
    const xp = clampInt(obj.xp, 0, 10_000_000, 0);
    const carId = VALID_CAR_IDS.includes(obj.selectedCar as CarId)
      ? (obj.selectedCar as CarId)
      : VALID_CAR_IDS.includes(obj.selectedCarId as CarId)
      ? (obj.selectedCarId as CarId)
      : 'apex';
    const mapId = VALID_MAP_IDS.includes(obj.selectedMap as MapId)
      ? (obj.selectedMap as MapId)
      : VALID_MAP_IDS.includes(obj.selectedMapId as MapId)
      ? (obj.selectedMapId as MapId)
      : 'red-canyon';

    const migrated = createDefaultSaveData();
    migrated.xp = xp;
    migrated.level = computeLevelFromXp(xp);
    migrated.credits = INFINITE_CREDITS;
    migrated.selectedCarId = carId;
    migrated.selectedMapId = mapId;
    migrated.unlockedCars = [...VALID_CAR_IDS];
    if (typeof obj.paint === 'number' && Number.isFinite(obj.paint)) {
      migrated.carConfigs[carId].visual.paintColor = Math.max(0, Math.min(0xffffff, Math.floor(obj.paint)));
    }
    return { save: migrated, recovered: false, migratedFrom: 1 };
  }

  if (ver !== SAVE_VERSION) {
    return { save: def, recovered: true };
  }

  const xp = clampInt(obj.xp, 0, 100_000_000, 0);
  const selectedCarId = VALID_CAR_IDS.includes(obj.selectedCarId as CarId)
    ? (obj.selectedCarId as CarId)
    : 'apex';
  const selectedMapId = VALID_MAP_IDS.includes(obj.selectedMapId as MapId)
    ? (obj.selectedMapId as MapId)
    : 'red-canyon';

  const rawConfigs =
    typeof obj.carConfigs === 'object' && obj.carConfigs !== null
      ? (obj.carConfigs as Record<string, unknown>)
      : {};

  const carConfigs = {} as Record<CarId, CarSavedConfig>;
  for (const cid of VALID_CAR_IDS) {
    const entry =
      typeof rawConfigs[cid] === 'object' && rawConfigs[cid] !== null
        ? (rawConfigs[cid] as Record<string, unknown>)
        : {};
    const vRaw =
      typeof entry.visual === 'object' && entry.visual !== null
        ? (entry.visual as Record<string, unknown>)
        : {};
    const spec = getCarSpec(cid);
    const defVis = createDefaultVisualConfig(cid);
    carConfigs[cid] = {
      visual: {
        paintColor: clampInt(vRaw.paintColor, 0, 0xffffff, spec.defaultColor),
        paintFinish: VALID_PAINT_FINISHES.includes(vRaw.paintFinish as PaintFinish)
          ? (vRaw.paintFinish as PaintFinish)
          : defVis.paintFinish,
        rimFinish: VALID_RIMS.includes(vRaw.rimFinish as RimFinishId)
          ? (vRaw.rimFinish as RimFinishId)
          : defVis.rimFinish,
        wheelStyle: VALID_WHEEL_STYLES.includes(vRaw.wheelStyle as WheelStyle)
          ? (vRaw.wheelStyle as WheelStyle)
          : defVis.wheelStyle,
        spoilerStyle: VALID_SPOILERS.includes(vRaw.spoilerStyle as SpoilerStyle)
          ? (vRaw.spoilerStyle as SpoilerStyle)
          : defVis.spoilerStyle,
        liveryPattern: VALID_LIVERIES.includes(vRaw.liveryPattern as LiveryPattern)
          ? (vRaw.liveryPattern as LiveryPattern)
          : defVis.liveryPattern,
        underglowColor:
          vRaw.underglowColor === null
            ? null
            : typeof vRaw.underglowColor === 'number' && Number.isFinite(vRaw.underglowColor)
            ? clampInt(vRaw.underglowColor, 0, 0xffffff, 0)
            : null,
        windowTint: VALID_WINDOW_TINTS.includes(vRaw.windowTint as WindowTint)
          ? (vRaw.windowTint as WindowTint)
          : defVis.windowTint,
        caliperColor: clampInt(vRaw.caliperColor, 0, 0xffffff, defVis.caliperColor),
        exhaustStyle: VALID_EXHAUST_STYLES.includes(vRaw.exhaustStyle as ExhaustStyle)
          ? (vRaw.exhaustStyle as ExhaustStyle)
          : defVis.exhaustStyle,
      },
      upgrades: sanitizeUpgrades(entry.upgrades),
    };
  }

  const trackRecords: Partial<Record<MapId, TrackRecord>> = {};
  if (typeof obj.trackRecords === 'object' && obj.trackRecords !== null) {
    const trObj = obj.trackRecords as Record<string, unknown>;
    for (const mid of VALID_MAP_IDS) {
      const rec = trObj[mid];
      if (typeof rec === 'object' && rec !== null) {
        const r = rec as Record<string, unknown>;
        trackRecords[mid] = {
          bestRaceTime:
            typeof r.bestRaceTime === 'number' && Number.isFinite(r.bestRaceTime) && r.bestRaceTime > 0
              ? r.bestRaceTime
              : null,
          bestLapTime:
            typeof r.bestLapTime === 'number' && Number.isFinite(r.bestLapTime) && r.bestLapTime > 0
              ? r.bestLapTime
              : null,
          bestDriftScore: clampInt(r.bestDriftScore, 0, 10_000_000, 0),
          bestGhost: sanitizeGhost(r.bestGhost),
        };
      }
    }
  }

  const achievements: Record<string, AchievementProgress> = {};
  if (typeof obj.achievements === 'object' && obj.achievements !== null) {
    const achObj = obj.achievements as Record<string, unknown>;
    for (const [k, val] of Object.entries(achObj)) {
      if (typeof val === 'object' && val !== null) {
        const a = val as Record<string, unknown>;
        achievements[k] = {
          unlockedAt:
            typeof a.unlockedAt === 'number' && Number.isFinite(a.unlockedAt)
              ? a.unlockedAt
              : null,
          progress: clampNum(a.progress, 0, 1_000_000, 0),
        };
      }
    }
  }

  const today = getTodayDateKey();
  const rawDaily = typeof obj.daily === 'object' && obj.daily !== null ? (obj.daily as Record<string, unknown>) : null;
  const daily: DailyProgressState =
    rawDaily && rawDaily.dateKey === today
      ? {
          dateKey: today,
          progressById:
            typeof rawDaily.progressById === 'object' && rawDaily.progressById !== null
              ? (rawDaily.progressById as Record<string, number>)
              : {},
          completedIds: Array.isArray(rawDaily.completedIds)
            ? rawDaily.completedIds.filter((id): id is string => typeof id === 'string')
            : [],
        }
      : { dateKey: today, progressById: {}, completedIds: [] };

  const rawStats =
    typeof obj.stats === 'object' && obj.stats !== null
      ? (obj.stats as Record<string, unknown>)
      : {};

  return {
    recovered: false,
    save: {
      version: SAVE_VERSION,
      updatedAt: clampInt(obj.updatedAt, 0, Number.MAX_SAFE_INTEGER, Date.now()),
      xp,
      level: computeLevelFromXp(xp),
      credits: INFINITE_CREDITS,
      selectedCarId,
      selectedMapId,
      selectedTitleId: typeof obj.selectedTitleId === 'string' ? obj.selectedTitleId : 'rookie_driver',
      unlockedCars: [...VALID_CAR_IDS], // All cars accessible with infinite currency
      carConfigs,
      trackRecords,
      achievements,
      daily,
      stats: {
        racesStarted: clampInt(rawStats.racesStarted, 0, 1_000_000, 0),
        racesWon: clampInt(rawStats.racesWon, 0, 1_000_000, 0),
        podiums: clampInt(rawStats.podiums, 0, 1_000_000, 0),
        championshipsWon: clampInt(rawStats.championshipsWon, 0, 1_000_000, 0),
        sprintsWon: clampInt(rawStats.sprintsWon, 0, 1_000_000, 0),
        totalDistanceKm: clampNum(rawStats.totalDistanceKm, 0, 1_000_000, 0),
        totalDriftScore: clampInt(rawStats.totalDriftScore, 0, 100_000_000, 0),
        blockadesShattered: clampInt(rawStats.blockadesShattered, 0, 1_000_000, 0),
        rocksShattered: clampInt(rawStats.rocksShattered, 0, 1_000_000, 0),
        bestTopSpeedMph: clampInt(rawStats.bestTopSpeedMph, 0, 450, 0),
        cleanRaces: clampInt(rawStats.cleanRaces, 0, 1_000_000, 0),
      },
    },
  };
}

export function exportSaveJson(save: SaveDataV2): string {
  return JSON.stringify(save, null, 2);
}

export function importSaveJson(
  jsonText: string,
): { ok: true; save: SaveDataV2 } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText);
    const res = migrateAndValidateSave(parsed);
    if (res.recovered) {
      return { ok: false, error: 'Unrecognized or corrupted save format.' };
    }
    return { ok: true, save: res.save };
  } catch {
    return { ok: false, error: 'Invalid JSON file.' };
  }
}
