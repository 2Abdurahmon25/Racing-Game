/**
 * Pure fixed-timestep frame accumulator used by DesertRaceEngine.
 * Extracted so frame-rate independence, catch-up clamping, hit-stop scaling,
 * and render interpolation alpha can be unit-tested without Three.js.
 */

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;
export const MAX_STEPS_PER_FRAME = 5;
export const HITSTOP_SIM_SCALE = 0.22;

export interface FrameLoopState {
  accumulator: number;
  hitstopTimer: number;
  hitstopEaseTimer: number;
}

export interface FrameLoopResult {
  steps: number;
  simDt: number;
  alpha: number;
  simScale: number;
  droppedRemainder: boolean;
}

export function createFrameLoopState(): FrameLoopState {
  return {
    accumulator: 0,
    hitstopTimer: 0,
    hitstopEaseTimer: 0,
  };
}

export function triggerHitstop(state: FrameLoopState, durationSec: number, reduceMotion = false): void {
  if (reduceMotion || durationSec <= 0) return;
  state.hitstopTimer = Math.max(state.hitstopTimer, durationSec);
  state.hitstopEaseTimer = 0.12;
}

export function advanceFrameLoop(
  state: FrameLoopState,
  rawDtSec: number,
  options?: { reduceMotion?: boolean },
): FrameLoopResult {
  const clampedDt = Math.min(MAX_FRAME_DT, Math.max(0, Number.isFinite(rawDtSec) ? rawDtSec : 0));

  let simScale = 1.0;
  if (options?.reduceMotion) {
    state.hitstopTimer = 0;
    state.hitstopEaseTimer = 0;
  } else if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - clampedDt);
    simScale = HITSTOP_SIM_SCALE;
  } else if (state.hitstopEaseTimer > 0) {
    state.hitstopEaseTimer = Math.max(0, state.hitstopEaseTimer - clampedDt);
    const t = 1 - state.hitstopEaseTimer / 0.12;
    simScale = HITSTOP_SIM_SCALE + (1 - HITSTOP_SIM_SCALE) * t;
  }

  state.accumulator += clampedDt * simScale;

  let steps = 0;
  let droppedRemainder = false;
  while (state.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
    state.accumulator -= FIXED_DT;
    steps += 1;
  }

  if (state.accumulator >= FIXED_DT) {
    // Discard excess catch-up backlog so slow frames cannot spiral into death.
    state.accumulator = state.accumulator % FIXED_DT;
    droppedRemainder = true;
  }

  const alpha = Math.max(0, Math.min(0.9999, state.accumulator / FIXED_DT));
  return {
    steps,
    simDt: FIXED_DT,
    alpha,
    simScale,
    droppedRemainder,
  };
}
