import { DifficultyLevel, RaceMode } from '../types';

export interface GhostFrame {
  t: number;
  x: number;
  z: number;
  yaw: number;
  steerAngle: number;
}

export interface ModeState {
  mode: RaceMode;
  totalLaps: number;
  difficulty: DifficultyLevel;
  // Time Trial & Lap Telemetry
  currentLapStart: number;
  bestLapTime: number | null;
  lapTimes: number[];
  recordingGhost: GhostFrame[];
  bestGhost: GhostFrame[];
  ghostSampleTimer: number;
  // Checkpoint Challenge
  checkpointIndex: number;
  checkpointsPerLap: number;
  checkpointsCleared: number;
  checkpointTimer: number;
  nextCheckpointRel: number;
  // Elimination
  eliminationTimer: number;
  eliminationInterval: number;
  eliminationCount: number;
  playerEliminated: boolean;
  lastEliminatedName: string | null;
  // Drift Challenge
  driftScore: number;
  activeDriftPoints: number;
  driftMultiplier: number;
  driftHoldTimer: number;
  driftTarget: number;
  bestDriftChain: number;
  // Sprint Race
  sprintTargetSeconds: number;
  sprintMedal: 'gold' | 'silver' | 'bronze' | null;
  // Outcome metadata
  failedReason: string | null;
}

export const CHAMPIONSHIP_POINTS = [25, 18, 15, 12, 10, 8];

export interface ModeDefinition {
  id: RaceMode;
  name: string;
  shortTag: string;
  description: string;
  defaultLaps: number;
  allowOpponents: boolean;
}

export const RACE_MODES: ModeDefinition[] = [
  {
    id: 'quick-race',
    name: 'Circuit Race',
    shortTag: 'PACK BATTLE',
    description: '6-car pack battle across multi-lap circuits with smart AI rivals.',
    defaultLaps: 2,
    allowOpponents: true,
  },
  {
    id: 'time-trial',
    name: 'Time Trial',
    shortTag: 'GHOST LAP',
    description: 'Solo hot-lapping against your recorded holographic ghost car.',
    defaultLaps: 3,
    allowOpponents: false,
  },
  {
    id: 'checkpoint-challenge',
    name: 'Checkpoint Rush',
    shortTag: 'BEAT THE CLOCK',
    description: 'Hit 8 sector gates per lap before the countdown hits zero.',
    defaultLaps: 2,
    allowOpponents: false,
  },
  {
    id: 'elimination',
    name: 'Elimination',
    shortTag: 'KNOCKOUT',
    description: 'Last place is knocked out every 18 seconds until one driver stands.',
    defaultLaps: 5,
    allowOpponents: true,
  },
  {
    id: 'drift-challenge',
    name: 'Drift Attack',
    shortTag: 'STYLE POINTS',
    description: 'Chain high-angle slides for multipliers; bank clean drifts, avoid crashes.',
    defaultLaps: 2,
    allowOpponents: false,
  },
  {
    id: 'championship',
    name: 'Championship',
    shortTag: '4-ROUND SERIES',
    description: 'Four distinct circuits, F1-style points standings, one grand champion trophy.',
    defaultLaps: 2,
    allowOpponents: true,
  },
  {
    id: 'sprint-race',
    name: 'Sprint Race',
    shortTag: 'ONE-LAP DUEL',
    description: 'Flat-out single-lap shootout against top rivals and a tight target time.',
    defaultLaps: 1,
    allowOpponents: true,
  },
];

export function getModeDefinition(mode: RaceMode): ModeDefinition {
  return RACE_MODES.find((m) => m.id === mode) ?? RACE_MODES[0];
}

export function createInitialModeState(
  mode: RaceMode,
  totalLaps: number,
  difficulty: DifficultyLevel,
  priorGhost?: GhostFrame[],
  priorBestLap?: number | null,
): ModeState {
  const diffTimerBonus =
    difficulty === 'rookie' ? 24 : difficulty === 'pro' ? 20 : difficulty === 'ace' ? 17 : 15;
  const driftTargetPerLap =
    difficulty === 'rookie' ? 3500 : difficulty === 'pro' ? 5000 : difficulty === 'ace' ? 6800 : 8500;

  return {
    mode,
    totalLaps: Math.max(1, Math.min(5, totalLaps)),
    difficulty,
    currentLapStart: 0,
    bestLapTime: priorBestLap ?? null,
    lapTimes: [],
    recordingGhost: [],
    bestGhost: priorGhost ? [...priorGhost] : [],
    ghostSampleTimer: 0,
    checkpointIndex: 0,
    checkpointsPerLap: 8,
    checkpointsCleared: 0,
    checkpointTimer: diffTimerBonus,
    nextCheckpointRel: 1 / 8,
    eliminationTimer: 22,
    eliminationInterval: 18,
    eliminationCount: 0,
    playerEliminated: false,
    lastEliminatedName: null,
    driftScore: 0,
    activeDriftPoints: 0,
    driftMultiplier: 1.0,
    driftHoldTimer: 0,
    driftTarget: driftTargetPerLap * Math.max(1, totalLaps),
    bestDriftChain: 0,
    sprintTargetSeconds:
      difficulty === 'rookie' ? 68 : difficulty === 'pro' ? 58 : difficulty === 'ace' ? 51 : 46,
    sprintMedal: null,
    failedReason: null,
  };
}

export function sampleGhostAt(
  frames: GhostFrame[],
  time: number,
): GhostFrame | null {
  if (frames.length === 0) return null;
  if (time <= frames[0].t) return frames[0];
  const last = frames[frames.length - 1];
  if (time >= last.t) return last;

  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= time) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const alpha = Math.max(0, Math.min(1, (time - a.t) / span));

  let yawDiff = b.yaw - a.yaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

  return {
    t: time,
    x: a.x + (b.x - a.x) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    yaw: a.yaw + yawDiff * alpha,
    steerAngle: a.steerAngle + (b.steerAngle - a.steerAngle) * alpha,
  };
}

export interface ModeTickResult {
  checkpointPassed: boolean;
  eliminatedRacerId: string | null;
  eliminatedIsPlayer: boolean;
  driftBanked: number;
  driftLost: boolean;
  endedByMode: boolean;
  playerWonByMode: boolean;
}

export function stepModeRules(params: {
  modeState: ModeState;
  elapsed: number;
  dt: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  playerSteerAngle: number;
  playerSpeedMph: number;
  playerDriftRad: number;
  playerInWater: boolean;
  playerLapProgress: number; // 0..1 within current lap
  playerLapCompleted: boolean;
  hardCrash: boolean;
  activeRacerRanking: Array<{ id: string; name: string; isPlayer: boolean; eliminated: boolean }>;
}): ModeTickResult {
  const { modeState: ms, dt } = params;
  const res: ModeTickResult = {
    checkpointPassed: false,
    eliminatedRacerId: null,
    eliminatedIsPlayer: false,
    driftBanked: 0,
    driftLost: false,
    endedByMode: false,
    playerWonByMode: false,
  };

  // Record ghost frame for Time Trial every ~0.08s
  if (ms.mode === 'time-trial') {
    ms.ghostSampleTimer += dt;
    if (ms.ghostSampleTimer >= 0.08) {
      ms.ghostSampleTimer = 0;
      ms.recordingGhost.push({
        t: params.elapsed - ms.currentLapStart,
        x: params.playerX,
        z: params.playerZ,
        yaw: params.playerYaw,
        steerAngle: params.playerSteerAngle,
      });
    }
  }

  // Handle lap completion (record split, update ghost if faster)
  if (params.playerLapCompleted) {
    const lapTime = Math.max(0.1, params.elapsed - ms.currentLapStart);
    ms.lapTimes.push(lapTime);
    if (ms.bestLapTime === null || lapTime < ms.bestLapTime) {
      ms.bestLapTime = lapTime;
      if (ms.mode === 'time-trial' && ms.recordingGhost.length > 5) {
        ms.bestGhost = [...ms.recordingGhost];
      }
    }
    ms.currentLapStart = params.elapsed;
    ms.recordingGhost = [];

    if (ms.mode === 'sprint-race') {
      const par = ms.sprintTargetSeconds;
      if (params.elapsed <= par * 0.92) {
        ms.sprintMedal = 'gold';
        res.playerWonByMode = true;
      } else if (params.elapsed <= par) {
        ms.sprintMedal = 'silver';
        res.playerWonByMode = true;
      } else if (params.elapsed <= par * 1.08) {
        ms.sprintMedal = 'bronze';
        res.playerWonByMode = false;
        ms.failedReason = null;
      } else {
        ms.sprintMedal = null;
        ms.failedReason = `Missed PAR (${par}s)`;
        res.playerWonByMode = false;
      }
      res.endedByMode = true;
      return res;
    }
  }

  // Checkpoint Challenge timer & sector gate checks
  if (ms.mode === 'checkpoint-challenge') {
    ms.checkpointTimer = Math.max(0, ms.checkpointTimer - dt);
    const sectorSize = 1 / ms.checkpointsPerLap;
    const expectedIdx = ms.checkpointIndex;
    const targetRel = ((expectedIdx + 1) % ms.checkpointsPerLap) * sectorSize;
    // Detect passing sector threshold cleanly (including wrap near finish line when idx === 7)
    const passed =
      expectedIdx < ms.checkpointsPerLap - 1
        ? params.playerLapProgress >= targetRel && params.playerLapProgress < targetRel + 0.25
        : params.playerLapCompleted || (params.playerLapProgress < 0.15 && ms.checkpointsCleared > 0 && params.playerLapProgress >= 0);

    if (passed) {
      ms.checkpointIndex = (ms.checkpointIndex + 1) % ms.checkpointsPerLap;
      ms.checkpointsCleared += 1;
      ms.nextCheckpointRel = ((ms.checkpointIndex + 1) % ms.checkpointsPerLap) * sectorSize;
      const bonus =
        ms.difficulty === 'rookie' ? 8.5 : ms.difficulty === 'pro' ? 7.2 : ms.difficulty === 'ace' ? 6.2 : 5.4;
      ms.checkpointTimer = Math.min(45, ms.checkpointTimer + bonus);
      res.checkpointPassed = true;
    }

    if (ms.checkpointTimer <= 0) {
      ms.failedReason = 'Out of Time';
      res.endedByMode = true;
      res.playerWonByMode = false;
      return res;
    }
  }

  // Elimination Knockout Countdown
  if (ms.mode === 'elimination') {
    const alive = params.activeRacerRanking.filter((r) => !r.eliminated);
    if (alive.length > 1) {
      ms.eliminationTimer -= dt;
      if (ms.eliminationTimer <= 0) {
        const last = alive[alive.length - 1];
        res.eliminatedRacerId = last.id;
        res.eliminatedIsPlayer = last.isPlayer;
        ms.lastEliminatedName = last.name;
        ms.eliminationCount += 1;
        ms.eliminationTimer = ms.eliminationInterval;
        if (last.isPlayer) {
          ms.playerEliminated = true;
          ms.failedReason = 'Eliminated in Last Place';
          res.endedByMode = true;
          res.playerWonByMode = false;
          return res;
        }
        // Check if only player remains!
        const remainingAfter = alive.filter((r) => r.id !== last.id);
        if (remainingAfter.length === 1 && remainingAfter[0].isPlayer) {
          res.endedByMode = true;
          res.playerWonByMode = true;
          return res;
        }
      }
    }
  }

  // Live drift scoring & combo chains across all modes
  {
    const drifting =
      Math.abs(params.playerDriftRad) >= 0.11 &&
      params.playerSpeedMph >= 20 &&
      !params.playerInWater;

    if (params.hardCrash && ms.activeDriftPoints > 0) {
      ms.activeDriftPoints = 0;
      ms.driftMultiplier = 1.0;
      ms.driftHoldTimer = 0;
      res.driftLost = true;
    } else if (drifting) {
      const angleFactor = Math.min(2.2, Math.abs(params.playerDriftRad) / 0.25);
      const speedFactor = Math.min(2.0, params.playerSpeedMph / 48);
      const rate = 420 * angleFactor * speedFactor;
      ms.activeDriftPoints += rate * dt;
      ms.driftHoldTimer = 1.65;
      ms.driftMultiplier = Math.min(4.0, 1.0 + Math.floor(ms.activeDriftPoints / 450) * 0.5);
    } else if (ms.activeDriftPoints > 0) {
      ms.driftHoldTimer -= dt;
      if (ms.driftHoldTimer <= 0) {
        const banked = Math.round(ms.activeDriftPoints * ms.driftMultiplier);
        ms.driftScore += banked;
        if (banked > ms.bestDriftChain) ms.bestDriftChain = banked;
        ms.activeDriftPoints = 0;
        ms.driftMultiplier = 1.0;
        res.driftBanked = banked;
      }
    }
  }

  return res;
}
