import { TUNING } from '../physics/tuning';
import { ChaseCameraPreset } from '../types';

export const CAMERA_LIMITS = TUNING.camera;

export const CHASE_CAMERA_ORDER: ChaseCameraPreset[] = [
  'chase',
  'far',
  'hood',
  'cockpit',
  'bumper',
  'cinematic',
];

export function nextChaseCameraPreset(current: ChaseCameraPreset): ChaseCameraPreset {
  const idx = CHASE_CAMERA_ORDER.indexOf(current);
  return CHASE_CAMERA_ORDER[(idx + 1) % CHASE_CAMERA_ORDER.length];
}

export function isCloseCameraPreset(preset: ChaseCameraPreset): boolean {
  return preset === 'cockpit' || preset === 'hood' || preset === 'bumper';
}

export function clampCameraSettings(settings: {
  fov?: number;
  shake?: number;
  smoothness?: number;
}): {
  fov?: number;
  shake?: number;
  smoothness?: number;
} {
  return {
    fov: settings.fov !== undefined ? Math.max(CAMERA_LIMITS.fovMin, Math.min(CAMERA_LIMITS.fovMax, settings.fov)) : undefined,
    shake: settings.shake !== undefined ? Math.max(CAMERA_LIMITS.shakeMin, Math.min(CAMERA_LIMITS.shakeMax, settings.shake)) : undefined,
    smoothness:
      settings.smoothness !== undefined
        ? Math.max(CAMERA_LIMITS.smoothMin, Math.min(CAMERA_LIMITS.smoothMax, settings.smoothness))
        : undefined,
  };
}

export function clampPhotoFov(fov: number): number {
  return Math.max(28, Math.min(85, fov));
}

export function clampReplaySpeed(speed: number): number {
  return Math.max(0.25, Math.min(4, speed));
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function captureCanvasScreenshot(
  domElement: HTMLCanvasElement,
  renderNow: () => void,
): string {
  renderNow();
  return domElement.toDataURL('image/png');
}
