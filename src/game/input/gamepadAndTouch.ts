import { InputState } from '../raceLogic';

export interface GamepadSettings {
  deadzone: number;
  sensitivity: number;
  curve: 'linear' | 'exponential';
}

export const DEFAULT_GAMEPAD_SETTINGS: GamepadSettings = {
  deadzone: 0.12,
  sensitivity: 1.0,
  curve: 'linear',
};

export interface GamepadSample {
  connected: boolean;
  input: InputState;
  pauseJustPressed: boolean;
  resetJustPressed: boolean;
}

export function applyStickDeadzoneAndCurve(
  raw: number,
  settings: GamepadSettings = DEFAULT_GAMEPAD_SETTINGS,
): number {
  const dz = Math.max(0, Math.min(0.4, settings.deadzone));
  const abs = Math.abs(raw);
  if (abs <= dz) return 0;
  const norm = Math.min(1, (abs - dz) / Math.max(0.001, 1 - dz));
  const shaped = settings.curve === 'exponential' ? norm * norm : norm;
  const scaled = Math.min(1, shaped * Math.max(0.4, Math.min(1.6, settings.sensitivity)));
  return Math.sign(raw) * scaled;
}

export class GamepadPoller {
  private prevStartPressed = false;
  private prevBackPressed = false;
  private settings: GamepadSettings = { ...DEFAULT_GAMEPAD_SETTINGS };

  setSettings(partial: Partial<GamepadSettings>): void {
    this.settings = { ...this.settings, ...partial };
  }

  poll(): GamepadSample {
    const empty: GamepadSample = {
      connected: false,
      input: {
        forward: false,
        backward: false,
        left: false,
        right: false,
        boost: false,
        handbrake: false,
      },
      pauseJustPressed: false,
      resetJustPressed: false,
    };

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      this.prevStartPressed = false;
      this.prevBackPressed = false;
      return empty;
    }

    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) {
        pad = pads[i];
        break;
      }
    }

    if (!pad) {
      this.prevStartPressed = false;
      this.prevBackPressed = false;
      return empty;
    }

    const rawSteer = pad.axes[0] ?? 0;
    const analogSteer = applyStickDeadzoneAndCurve(rawSteer, this.settings);
    const dpadLeft = pad.buttons[14]?.pressed ?? false;
    const dpadRight = pad.buttons[15]?.pressed ?? false;

    const rtVal = pad.buttons[7]?.value ?? 0;
    const ltVal = pad.buttons[6]?.value ?? 0;
    const aPressed = pad.buttons[0]?.pressed ?? false;
    const xPressed = pad.buttons[2]?.pressed ?? false;

    const analogThrottle = aPressed ? 1 : rtVal > 0.04 ? Math.min(1, rtVal) : undefined;
    const analogBrake = xPressed ? 1 : ltVal > 0.04 ? Math.min(1, ltVal) : undefined;

    // Boost on B (1) or LB (4); Handbrake on RB (5) or Y (3)
    const boostBtn = (pad.buttons[1]?.pressed ?? false) || (pad.buttons[4]?.pressed ?? false);
    const handbrakeBtn = (pad.buttons[5]?.pressed ?? false) || (pad.buttons[3]?.pressed ?? false);

    const startBtn = pad.buttons[9]?.pressed ?? false;
    const pauseJustPressed = startBtn && !this.prevStartPressed;
    this.prevStartPressed = startBtn;

    const backBtn = pad.buttons[8]?.pressed ?? false;
    const resetJustPressed = backBtn && !this.prevBackPressed;
    this.prevBackPressed = backBtn;

    return {
      connected: true,
      input: {
        left: analogSteer < -0.05 || dpadLeft,
        right: analogSteer > 0.05 || dpadRight,
        forward: (analogThrottle ?? 0) > 0.12,
        backward: (analogBrake ?? 0) > 0.12,
        boost: boostBtn,
        handbrake: handbrakeBtn,
        analogSteer: dpadLeft ? -1 : dpadRight ? 1 : analogSteer,
        analogThrottle,
        analogBrake,
      },
      pauseJustPressed,
      resetJustPressed,
    };
  }
}
