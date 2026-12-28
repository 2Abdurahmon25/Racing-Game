import { CAR_CATALOG, INFINITE_CREDITS, UPGRADE_DEFS } from '../cars';
import { GhostFrame } from '../modes/modeManager';
import { computeLevelFromXp, getTodayDateKey, SaveDataV2 } from '../storage/saveSchema';
import { CarId, DailyChallenge, DifficultyLevel, MapId, RaceMode, UpgradeKey } from '../types';

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardCredits: number;
  xpReward: number;
  getValue: (save: SaveDataV2, context?: AchievementEventContext) => number;
}

export interface AchievementEventContext {
  mode: RaceMode;
  difficulty: DifficultyLevel;
  won: boolean;
  topSpeedMph: number;
  driftScore: number;
  cleanRace: boolean;
  failedReason: string | null;
  championshipWon?: boolean;
}

export interface DriverTitleReward {
  id: string;
  label: string;
  requirementText: string;
  isUnlocked: (save: SaveDataV2) => boolean;
}

export const DRIVER_TITLES: DriverTitleReward[] = [
  { id: 'rookie_driver', label: 'Paddock Newcomer', requirementText: 'Default', isUnlocked: () => true },
  { id: 'apex_hunter', label: 'Apex Hunter', requirementText: 'Win 1 race', isUnlocked: (s) => s.stats.racesWon >= 1 },
  { id: 'drift_artisan', label: 'Drift Artisan', requirementText: '25,000 career drift pts', isUnlocked: (s) => s.stats.totalDriftScore >= 25000 },
  { id: 'speed_breaker', label: 'Sound Barrier', requirementText: 'Hit 160 MPH', isUnlocked: (s) => s.stats.bestTopSpeedMph >= 160 },
  { id: 'legend_slayer', label: 'Legend Slayer', requirementText: 'Beat Legend AI', isUnlocked: (s) => Boolean(s.achievements.legend_victor?.unlockedAt) },
  { id: 'series_champion', label: 'Series Champion', requirementText: 'Win a Championship', isUnlocked: (s) => s.stats.championshipsWon >= 1 },
  { id: 'road_veteran', label: 'Grand Tourer', requirementText: 'Level 5 Driver', isUnlocked: (s) => s.level >= 5 },
  { id: 'clean_surgeon', label: 'Clean Surgeon', requirementText: '5 clean races', isUnlocked: (s) => s.stats.cleanRaces >= 5 },
];

export function getUnlockedTitles(save: SaveDataV2): DriverTitleReward[] {
  return DRIVER_TITLES.filter((t) => t.isUnlocked(save));
}

interface DailyTemplate {
  id: string;
  title: string;
  description: string;
  target: number;
  xpReward: number;
  increment: (input: RaceFinishInput) => number;
}

const DAILY_POOL: DailyTemplate[] = [
  {
    id: 'daily_podium',
    title: 'Podium Push',
    description: 'Finish in the top 3 in any pack race.',
    target: 1,
    xpReward: 260,
    increment: (i) =>
      !i.failedReason && (i.mode === 'quick-race' || i.mode === 'elimination' || i.mode === 'sprint-race' || i.mode === 'championship') && i.position <= 3
        ? 1
        : 0,
  },
  {
    id: 'daily_drift_4k',
    title: 'Sideways Quota',
    description: 'Rack up 4,000 drift points across races today.',
    target: 4000,
    xpReward: 300,
    increment: (i) => Math.max(0, Math.round(i.driftScore)),
  },
  {
    id: 'daily_speed_150',
    title: 'Terminal Velocity',
    description: 'Reach 150 MPH or faster in a single event.',
    target: 150,
    xpReward: 280,
    increment: (i) => i.topSpeedMph,
  },
  {
    id: 'daily_clean_run',
    title: 'Zero Scratches',
    description: 'Complete 2 clean races without heavy crashes.',
    target: 2,
    xpReward: 320,
    increment: (i) => (i.cleanRace && !i.failedReason ? 1 : 0),
  },
  {
    id: 'daily_distance_4',
    title: 'Seat Time',
    description: 'Drive 4 km across any circuits today.',
    target: 4,
    xpReward: 250,
    increment: (i) => Math.max(0, i.distanceKm),
  },
  {
    id: 'daily_sprint_win',
    title: 'Quick Draw',
    description: 'Win a Sprint Race or Time Trial session.',
    target: 1,
    xpReward: 290,
    increment: (i) => (!i.failedReason && i.won && (i.mode === 'sprint-race' || i.mode === 'time-trial') ? 1 : 0),
  },
];

function hashDateKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getDailyChallenges(save: SaveDataV2, dateKey = getTodayDateKey()): DailyChallenge[] {
  const seed = hashDateKey(dateKey);
  const picked: DailyTemplate[] = [];
  const used = new Set<number>();
  for (let i = 0; i < 3; i++) {
    let idx = (seed + i * 5) % DAILY_POOL.length;
    while (used.has(idx)) idx = (idx + 1) % DAILY_POOL.length;
    used.add(idx);
    picked.push(DAILY_POOL[idx]);
  }

  const state = save.daily.dateKey === dateKey ? save.daily : { dateKey, progressById: {}, completedIds: [] };
  return picked.map((tpl) => {
    const raw = state.progressById[tpl.id] ?? 0;
    const progress = Math.min(tpl.target, Math.round(raw * 10) / 10);
    return {
      id: tpl.id,
      title: tpl.title,
      description: tpl.description,
      target: tpl.target,
      progress,
      xpReward: tpl.xpReward,
      completed: state.completedIds.includes(tpl.id) || raw >= tpl.target,
    };
  });
}

function hasAnyLevel3Upgrade(save: SaveDataV2): number {
  for (const cfg of Object.values(save.carConfigs)) {
    for (const lv of Object.values(cfg.upgrades)) {
      if (lv >= 3) return 1;
    }
  }
  return 0;
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  {
    id: 'first_win',
    title: 'First Checkered Flag',
    description: 'Win a race event in first place.',
    target: 1,
    rewardCredits: 0,
    xpReward: 200,
    getValue: (s) => s.stats.racesWon,
  },
  {
    id: 'podium_trio',
    title: 'Podium Fixture',
    description: 'Finish 3 races on the podium (Top 3).',
    target: 3,
    rewardCredits: 0,
    xpReward: 260,
    getValue: (s) => s.stats.podiums,
  },
  {
    id: 'legend_victor',
    title: 'Apex Predator',
    description: 'Win a race on Legend AI difficulty.',
    target: 1,
    rewardCredits: 0,
    xpReward: 500,
    getValue: (s, ctx) =>
      (s.achievements.legend_victor?.unlockedAt ? 1 : 0) ||
      (ctx && ctx.won && ctx.difficulty === 'legend' && (ctx.mode === 'quick-race' || ctx.mode === 'elimination' || ctx.mode === 'sprint-race' || ctx.mode === 'championship')
        ? 1
        : 0),
  },
  {
    id: 'championship_gold',
    title: 'Series Champion',
    description: 'Win a 4-round Championship series.',
    target: 1,
    rewardCredits: 0,
    xpReward: 600,
    getValue: (s, ctx) =>
      (s.stats.championshipsWon >= 1 ? 1 : 0) || (ctx?.championshipWon ? 1 : 0),
  },
  {
    id: 'sprint_ace',
    title: 'Sprint Specialist',
    description: 'Win a high-speed Sprint Race.',
    target: 1,
    rewardCredits: 0,
    xpReward: 240,
    getValue: (s, ctx) =>
      (s.stats.sprintsWon >= 1 ? 1 : 0) || (ctx && ctx.mode === 'sprint-race' && ctx.won ? 1 : 0),
  },
  {
    id: 'drift_apprentice',
    title: 'Sideways Initiation',
    description: 'Score 5,000+ points in a Drift Challenge session.',
    target: 5000,
    rewardCredits: 0,
    xpReward: 280,
    getValue: (s, ctx) =>
      Math.max(s.achievements.drift_apprentice?.progress ?? 0, ctx?.mode === 'drift-challenge' ? ctx.driftScore : 0),
  },
  {
    id: 'drift_king',
    title: 'Smoke & Angles',
    description: 'Accumulate 25,000 career drift points.',
    target: 25000,
    rewardCredits: 0,
    xpReward: 420,
    getValue: (s) => s.stats.totalDriftScore,
  },
  {
    id: 'speed_demon',
    title: '160 MPH Club',
    description: 'Hit 160 MPH or faster during an event.',
    target: 160,
    rewardCredits: 0,
    xpReward: 320,
    getValue: (s) => s.stats.bestTopSpeedMph,
  },
  {
    id: 'blockade_breaker',
    title: 'Barrier Smasher',
    description: 'Shatter 15 river blockades at speed.',
    target: 15,
    rewardCredits: 0,
    xpReward: 250,
    getValue: (s) => s.stats.blockadesShattered,
  },
  {
    id: 'clean_racer',
    title: 'Surgical Precision',
    description: 'Complete an event with zero heavy crashes.',
    target: 1,
    rewardCredits: 0,
    xpReward: 220,
    getValue: (s) => s.stats.cleanRaces,
  },
  {
    id: 'tuner_lv3',
    title: 'Stage 3 Built',
    description: 'Install any Stage 3 performance upgrade.',
    target: 1,
    rewardCredits: 0,
    xpReward: 200,
    getValue: (s) => hasAnyLevel3Upgrade(s),
  },
  {
    id: 'collector_all',
    title: 'Full Showroom',
    description: `All ${CAR_CATALOG.length} machines unlocked in the 3D Garage.`,
    target: CAR_CATALOG.length,
    rewardCredits: 0,
    xpReward: 150,
    getValue: (s) => s.unlockedCars.length,
  },
  {
    id: 'time_attack',
    title: 'Ghost Chaser',
    description: 'Complete a Time Trial ghost session.',
    target: 1,
    rewardCredits: 0,
    xpReward: 200,
    getValue: (s, ctx) =>
      (s.achievements.time_attack?.unlockedAt ? 1 : 0) ||
      (ctx && ctx.mode === 'time-trial' && !ctx.failedReason ? 1 : 0),
  },
  {
    id: 'checkpoint_ace',
    title: 'Beat the Clock',
    description: 'Clear a Checkpoint Rush event before time expires.',
    target: 1,
    rewardCredits: 0,
    xpReward: 260,
    getValue: (s, ctx) =>
      (s.achievements.checkpoint_ace?.unlockedAt ? 1 : 0) ||
      (ctx && ctx.mode === 'checkpoint-challenge' && ctx.won ? 1 : 0),
  },
  {
    id: 'survivor',
    title: 'Last One Standing',
    description: 'Win an Elimination knockout event.',
    target: 1,
    rewardCredits: 0,
    xpReward: 340,
    getValue: (s, ctx) =>
      (s.achievements.survivor?.unlockedAt ? 1 : 0) ||
      (ctx && ctx.mode === 'elimination' && ctx.won ? 1 : 0),
  },
  {
    id: 'veteran_10',
    title: 'Road Veteran',
    description: 'Complete 10 events across any circuits.',
    target: 10,
    rewardCredits: 0,
    xpReward: 400,
    getValue: (s) => s.stats.racesStarted,
  },
];

export interface RaceFinishInput {
  mapId: MapId;
  mode: RaceMode;
  difficulty: DifficultyLevel;
  position: number;
  totalRacers: number;
  elapsed: number;
  bestLapTime: number | null;
  topSpeedMph: number;
  driftScore: number;
  won: boolean;
  failedReason: string | null;
  ghostFrames: GhostFrame[];
  distanceKm: number;
  blockadesShattered: number;
  rocksShattered: number;
  cleanRace: boolean;
  championshipWon?: boolean;
}

export interface RacePayoutSummary {
  baseCredits: number;
  difficultyBonus: number;
  cleanBonus: number;
  driftBonus: number;
  achievementBonus: number;
  totalCredits: number;
  xpEarned: number;
  leveledUp: boolean;
  newLevel: number;
  newlyUnlockedAchievements: AchievementDefinition[];
  newlyCompletedDailies: DailyChallenge[];
  newBestTime: boolean;
  newBestLap: boolean;
  newBestDrift: boolean;
}

export function evaluateAndUnlockAchievements(
  save: SaveDataV2,
  ctx?: AchievementEventContext,
): AchievementDefinition[] {
  const unlockedNow: AchievementDefinition[] = [];
  const now = Date.now();

  for (const def of ACHIEVEMENT_CATALOG) {
    const prev = save.achievements[def.id] ?? { unlockedAt: null, progress: 0 };
    const val = Math.max(prev.progress, def.getValue(save, ctx));
    const capped = Math.min(def.target, val);

    if (prev.unlockedAt === null && val >= def.target) {
      save.achievements[def.id] = { unlockedAt: now, progress: def.target };
      save.xp += def.xpReward;
      save.level = computeLevelFromXp(save.xp);
      unlockedNow.push(def);
    } else {
      save.achievements[def.id] = {
        unlockedAt: prev.unlockedAt,
        progress: prev.unlockedAt !== null ? def.target : capped,
      };
    }
  }

  return unlockedNow;
}

export function applyRaceResultToSave(
  prevSave: SaveDataV2,
  input: RaceFinishInput,
): { nextSave: SaveDataV2; rewards: RacePayoutSummary } {
  const next: SaveDataV2 = structuredClone(prevSave);
  next.credits = INFINITE_CREDITS;

  next.stats.racesStarted += 1;
  next.stats.totalDistanceKm = Math.round((next.stats.totalDistanceKm + Math.max(0, input.distanceKm)) * 100) / 100;
  next.stats.totalDriftScore += Math.max(0, Math.round(input.driftScore));
  next.stats.blockadesShattered += Math.max(0, input.blockadesShattered);
  next.stats.rocksShattered += Math.max(0, input.rocksShattered);
  if (input.topSpeedMph > next.stats.bestTopSpeedMph) {
    next.stats.bestTopSpeedMph = input.topSpeedMph;
  }
  if (input.cleanRace && !input.failedReason) {
    next.stats.cleanRaces += 1;
  }

  const isPackMode =
    input.mode === 'quick-race' ||
    input.mode === 'elimination' ||
    input.mode === 'sprint-race' ||
    input.mode === 'championship';
  if (isPackMode && !input.failedReason) {
    if (input.position === 1) next.stats.racesWon += 1;
    if (input.position <= 3) next.stats.podiums += 1;
    if (input.mode === 'sprint-race' && input.position === 1) next.stats.sprintsWon += 1;
    if (input.championshipWon) next.stats.championshipsWon += 1;
  } else if (input.won && !input.failedReason) {
    next.stats.podiums += 1;
  }

  // Track records + ghost updates
  const existingRec = next.trackRecords[input.mapId] ?? {
    bestRaceTime: null,
    bestLapTime: null,
    bestDriftScore: 0,
    bestGhost: [],
  };

  let newBestTime = false;
  let newBestLap = false;
  let newBestDrift = false;

  if (!input.failedReason && input.elapsed > 1) {
    if (existingRec.bestRaceTime === null || input.elapsed < existingRec.bestRaceTime) {
      existingRec.bestRaceTime = input.elapsed;
      newBestTime = true;
    }
  }
  if (input.bestLapTime !== null && input.bestLapTime > 1) {
    if (existingRec.bestLapTime === null || input.bestLapTime < existingRec.bestLapTime) {
      existingRec.bestLapTime = input.bestLapTime;
      if (input.ghostFrames.length > 5) {
        existingRec.bestGhost = input.ghostFrames.slice(0, 3500);
      }
      newBestLap = true;
    }
  }
  if (input.driftScore > existingRec.bestDriftScore) {
    existingRec.bestDriftScore = Math.round(input.driftScore);
    newBestDrift = true;
  }
  next.trackRecords[input.mapId] = existingRec;

  // XP progression (infinite currency stays ∞, XP/Level/Achievements/Daily drive progression)
  const diffMult =
    input.difficulty === 'rookie' ? 0.85 : input.difficulty === 'pro' ? 1.0 : input.difficulty === 'ace' ? 1.25 : 1.55;

  let baseXp = 110;
  if (input.failedReason) {
    baseXp = 55;
  } else if (isPackMode) {
    const placeTable = [320, 235, 180, 135, 105, 80];
    baseXp = placeTable[Math.min(placeTable.length - 1, Math.max(0, input.position - 1))];
  } else if (input.mode === 'time-trial') {
    baseXp = 190 + (newBestLap ? 110 : 0);
  } else if (input.mode === 'checkpoint-challenge') {
    baseXp = input.won ? 260 : 80;
  } else if (input.mode === 'drift-challenge') {
    baseXp = input.won ? 280 : 120;
  }

  const difficultyXp = Math.round(baseXp * Math.max(0, diffMult - 1));
  const cleanXp = input.cleanRace && !input.failedReason ? 65 : 0;
  const driftXp = Math.min(140, Math.floor(input.driftScore / 70));

  const prevLevel = next.level;
  let totalXpEarned = baseXp + difficultyXp + cleanXp + driftXp;
  next.xp += totalXpEarned;

  // Update Daily Challenges
  const today = getTodayDateKey();
  if (next.daily.dateKey !== today) {
    next.daily = { dateKey: today, progressById: {}, completedIds: [] };
  }
  const activeDailiesBefore = getDailyChallenges(next, today);
  const newlyCompletedDailies: DailyChallenge[] = [];
  for (const d of activeDailiesBefore) {
    const tpl = DAILY_POOL.find((t) => t.id === d.id);
    if (!tpl || next.daily.completedIds.includes(d.id)) continue;
    const inc = tpl.increment(input);
    const prevVal = next.daily.progressById[d.id] ?? 0;
    const nextVal = tpl.id === 'daily_speed_150' ? Math.max(prevVal, inc) : prevVal + inc;
    next.daily.progressById[d.id] = nextVal;
    if (nextVal >= tpl.target) {
      next.daily.completedIds.push(d.id);
      next.xp += tpl.xpReward;
      totalXpEarned += tpl.xpReward;
      newlyCompletedDailies.push({ ...d, progress: tpl.target, completed: true });
    }
  }

  next.level = computeLevelFromXp(next.xp);

  const newlyUnlocked = evaluateAndUnlockAchievements(next, {
    mode: input.mode,
    difficulty: input.difficulty,
    won: input.won,
    topSpeedMph: input.topSpeedMph,
    driftScore: input.driftScore,
    cleanRace: input.cleanRace,
    failedReason: input.failedReason,
    championshipWon: input.championshipWon,
  });

  const achXp = newlyUnlocked.reduce((sum, a) => sum + a.xpReward, 0);
  totalXpEarned += achXp;
  const leveledUp = next.level > prevLevel;

  return {
    nextSave: next,
    rewards: {
      baseCredits: 0,
      difficultyBonus: 0,
      cleanBonus: 0,
      driftBonus: 0,
      achievementBonus: 0,
      totalCredits: 0,
      xpEarned: totalXpEarned,
      leveledUp,
      newLevel: next.level,
      newlyUnlockedAchievements: newlyUnlocked,
      newlyCompletedDailies,
      newBestTime,
      newBestLap,
      newBestDrift,
    },
  };
}

export function purchaseCarUnlock(
  prevSave: SaveDataV2,
  carId: CarId,
): { ok: boolean; nextSave: SaveDataV2; reason?: string } {
  const next: SaveDataV2 = structuredClone(prevSave);
  next.credits = INFINITE_CREDITS;
  if (!next.unlockedCars.includes(carId)) {
    next.unlockedCars.push(carId);
  }
  next.selectedCarId = carId;
  evaluateAndUnlockAchievements(next);
  return { ok: true, nextSave: next };
}

export function purchaseUpgrade(
  prevSave: SaveDataV2,
  carId: CarId,
  key: UpgradeKey,
): { ok: boolean; nextSave: SaveDataV2; nextLevel: number; cost: number; reason?: string } {
  const currentLevel = prevSave.carConfigs[carId]?.upgrades[key] ?? 0;
  if (currentLevel >= 3) {
    return { ok: false, nextSave: prevSave, nextLevel: 3, cost: 0, reason: 'Max Stage 3 installed' };
  }
  const def = UPGRADE_DEFS.find((u) => u.key === key);
  if (!def) {
    return { ok: false, nextSave: prevSave, nextLevel: currentLevel, cost: 0, reason: 'Invalid upgrade' };
  }
  const next: SaveDataV2 = structuredClone(prevSave);
  next.credits = INFINITE_CREDITS;
  next.carConfigs[carId].upgrades[key] = currentLevel + 1;
  evaluateAndUnlockAchievements(next);
  return { ok: true, nextSave: next, nextLevel: currentLevel + 1, cost: 0 };
}
