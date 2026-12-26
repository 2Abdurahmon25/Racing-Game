import { InputState } from '../raceLogic';

export interface GamepadSample {
  connected: boolean;
  input: InputState;
  pauseJustPressed: boolean;
}

export class GamepadPoller {
  private prevStartPressed = false;

  poll(): GamepadSample {
    const empty: GamepadSample = {
      connected: false,
      input: { forward: false, backward: false, left: false, right: false, boost: false },
      pauseJustPressed: false,
    };

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      this.prevStartPressed = false;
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
      return empty;
    }

    const steerAxis = pad.axes[0] ?? 0;
    const dpadLeft = pad.buttons[14]?.pressed ?? false;
    const dpadRight = pad.buttons[15]?.pressed ?? false;
    const rightTrigger = (pad.buttons[7]?.value ?? 0) > 0.18 || (pad.buttons[0]?.pressed ?? false);
    const leftTrigger = (pad.buttons[6]?.value ?? 0) > 0.18 || (pad.buttons[2]?.pressed ?? false);
    const boostBtn =
      (pad.buttons[1]?.pressed ?? false) ||
      (pad.buttons[4]?.pressed ?? false) ||
      (pad.buttons[5]?.pressed ?? false);
    const startBtn = pad.buttons[9]?.pressed ?? false;
    const pauseJustPressed = startBtn && !this.prevStartPressed;
    this.prevStartPressed = startBtn;

    return {
      connected: true,
      input: {
        left: steerAxis < -0.18 || dpadLeft,
        right: steerAxis > 0.18 || dpadRight,
        forward: rightTrigger,
        backward: leftTrigger,
        boost: boostBtn,
      },
      pauseJustPressed,
    };
  }
}
