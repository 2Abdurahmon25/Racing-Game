import { CAR_CATALOG, getCarSpec, UPGRADE_DEFS } from '../cars';
import { GhostFrame } from '../modes/modeManager';
import { computeLevelFromXp, SaveDataV2 } from '../storage/saveSchema';
import { CarId, DifficultyLevel, MapId, RaceMode, UpgradeKey } from '../types';

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardCredits: number;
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
    rewardCredits: 350,
    getValue: (s) => s.stats.racesWon,
  },
  {
    id: 'podium_trio',
    title: 'Podium Fixture',
    description: 'Finish 3 races on the podium (Top 3).',
    target: 3,
    rewardCredits: 500,
    getValue: (s) => s.stats.podiums,
  },
  {
    id: 'legend_victor',
    title: 'Apex Predator',
    description: 'Win a race on Legend AI difficulty.',
    target: 1,
    rewardCredits: 1000,
    getValue: (s, ctx) =>
      (s.achievements.legend_victor?.unlockedAt ? 1 : 0) ||
      (ctx && ctx.won && ctx.difficulty === 'legend' && (ctx.mode === 'quick-race' || ctx.mode === 'elimination')
        ? 1
        : 0),
  },
  {
    id: 'drift_apprentice',
    title: 'Sideways Initiation',
    description: 'Score 5,000+ points in a Drift Attack session.',
    target: 5000,
    rewardCredits: 400,
    getValue: (s, ctx) =>
      Math.max(s.achievements.drift_apprentice?.progress ?? 0, ctx?.mode === 'drift-challenge' ? ctx.driftScore : 0),
  },
  {
    id: 'drift_king',
    title: 'Smoke & Angles',
    description: 'Accumulate 25,000 career drift points.',
    target: 25000,
    rewardCredits: 800,
    getValue: (s) => s.stats.totalDriftScore,
  },
  {
    id: 'speed_demon',
    title: '140 MPH Club',
    description: 'Hit 140 MPH or faster during an event.',
    target: 140,
    rewardCredits: 450,
    getValue: (s) => s.stats.bestTopSpeedMph,
  },
  {
    id: 'blockade_breaker',
    title: 'Barrier Smasher',
    description: 'Shatter 15 river blockades at speed.',
    target: 15,
    rewardCredits: 450,
    getValue: (s) => s.stats.blockadesShattered,
  },
  {
    id: 'clean_racer',
    title: 'Surgical Precision',
    description: 'Complete an event with zero heavy crashes.',
    target: 1,
    rewardCredits: 350,
    getValue: (s) => s.stats.cleanRaces,
  },
  {
    id: 'tuner_lv3',
    title: 'Stage 3 Built',
    description: 'Install any Stage 3 performance upgrade.',
    target: 1,
    rewardCredits: 500,
    getValue: (s) => hasAnyLevel3Upgrade(s),
  },
  {
    id: 'collector_all',
    title: 'Full Showroom',
    description: `Unlock all ${CAR_CATALOG.length} machines in the 3D Garage.`,
    target: CAR_CATALOG.length,
    rewardCredits: 1200,
    getValue: (s) => s.unlockedCars.length,
  },
  {
    id: 'time_attack',
    title: 'Ghost Chaser',
    description: 'Complete a Time Trial ghost session.',
    target: 1,
    rewardCredits: 300,
    getValue: (s, ctx) =>
      (s.achievements.time_attack?.unlockedAt ? 1 : 0) ||
      (ctx && ctx.mode === 'time-trial' && !ctx.failedReason ? 1 : 0),
  },
  {
    id: 'checkpoint_ace',
    title: 'Beat the Clock',
    description: 'Clear a Checkpoint Rush event before time expires.',
    target: 1,
    rewardCredits: 400,
    getValue: (s, ctx) =>
      (s.achievements.checkpoint_ace?.unlockedAt ? 1 : 0) ||
      (ctx && ctx.mode === 'checkpoint-challenge' && ctx.won ? 1 : 0),
  },
  {
    id: 'survivor',
    title: 'Last One Standing',
    description: 'Win an Elimination knockout event.',
    target: 1,
    rewardCredits: 600,
    getValue: (s, ctx) =>
      (s.achievements.survivor?.unlockedAt ? 1 : 0) ||
      (ctx && ctx.mode === 'elimination' && ctx.won ? 1 : 0),
  },
  {
    id: 'veteran_10',
    title: 'Road Veteran',
    description: 'Complete 10 events across any circuits.',
    target: 10,
    rewardCredits: 900,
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
      save.credits += def.rewardCredits;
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

  const isPackMode = input.mode === 'quick-race' || input.mode === 'elimination';
  if (isPackMode && !input.failedReason) {
    if (input.position === 1) next.stats.racesWon += 1;
    if (input.position <= 3) next.stats.podiums += 1;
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

  // Economy payout formula
  const diffMult =
    input.difficulty === 'rookie' ? 0.85 : input.difficulty === 'pro' ? 1.0 : input.difficulty === 'ace' ? 1.25 : 1.55;

  let baseCredits = 160;
  if (input.failedReason) {
    baseCredits = 90;
  } else if (isPackMode) {
    const placeTable = [650, 460, 340, 250, 190, 140];
    baseCredits = placeTable[Math.min(placeTable.length - 1, Math.max(0, input.position - 1))];
  } else if (input.mode === 'time-trial') {
    baseCredits = 340 + (newBestLap ? 180 : 0);
  } else if (input.mode === 'checkpoint-challenge') {
    baseCredits = input.won ? 480 : 120;
  } else if (input.mode === 'drift-challenge') {
    baseCredits = input.won ? 540 : 210;
  }

  const difficultyBonus = Math.round(baseCredits * Math.max(0, diffMult - 1));
  const cleanBonus = input.cleanRace && !input.failedReason ? 120 : 0;
  const driftBonus = Math.min(280, Math.floor(input.driftScore / 45));

  const xpEarned = Math.round((baseCredits * 0.48 + difficultyBonus * 0.35 + (input.won ? 90 : 30)));
  const prevLevel = next.level;
  next.xp += xpEarned;
  next.level = computeLevelFromXp(next.xp);
  const leveledUp = next.level > prevLevel;

  next.credits += baseCredits + difficultyBonus + cleanBonus + driftBonus;

  const newlyUnlocked = evaluateAndUnlockAchievements(next, {
    mode: input.mode,
    difficulty: input.difficulty,
    won: input.won,
    topSpeedMph: input.topSpeedMph,
    driftScore: input.driftScore,
    cleanRace: input.cleanRace,
    failedReason: input.failedReason,
  });

  const achievementBonus = newlyUnlocked.reduce((sum, a) => sum + a.rewardCredits, 0);
  const totalCredits = baseCredits + difficultyBonus + cleanBonus + driftBonus + achievementBonus;

  return {
    nextSave: next,
    rewards: {
      baseCredits,
      difficultyBonus,
      cleanBonus,
      driftBonus,
      achievementBonus,
      totalCredits,
      xpEarned,
      leveledUp,
      newLevel: next.level,
      newlyUnlockedAchievements: newlyUnlocked,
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
  if (prevSave.unlockedCars.includes(carId)) {
    return { ok: true, nextSave: prevSave };
  }
  const spec = getCarSpec(carId);
  if (prevSave.level < spec.unlockLevel) {
    return {
      ok: false,
      nextSave: prevSave,
      reason: `Requires Driver Level ${spec.unlockLevel}`,
    };
  }
  if (prevSave.credits < spec.unlockCost) {
    return {
      ok: false,
      nextSave: prevSave,
      reason: `Need ${spec.unlockCost.toLocaleString()} CR`,
    };
  }

  const next: SaveDataV2 = structuredClone(prevSave);
  next.credits -= spec.unlockCost;
  next.unlockedCars.push(carId);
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
  const cost = def.costs[currentLevel];
  if (prevSave.credits < cost) {
    return {
      ok: false,
      nextSave: prevSave,
      nextLevel: currentLevel,
      cost,
      reason: `Need ${cost.toLocaleString()} CR`,
    };
  }

  const next: SaveDataV2 = structuredClone(prevSave);
  next.credits -= cost;
  next.carConfigs[carId].upgrades[key] = currentLevel + 1;
  evaluateAndUnlockAchievements(next);
  return { ok: true, nextSave: next, nextLevel: currentLevel + 1, cost };
}
