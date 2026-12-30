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

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

/**
 * Smoothly interpolates the camera's up-vector toward the vehicle's local surface
 * normal using shortest-arc axis-angle rotation, preventing gimbal lock on loops,
 * corkscrews, and 180° twisted ribbons.
 */
export function computeStuntCameraUp(
  currentUp: Vec3Tuple,
  targetUp: Vec3Tuple,
  dt: number,
  rate = 7.5,
  bankAngle = 0,
  camFwd?: Vec3Tuple,
): Vec3Tuple {
  const cLen = Math.hypot(currentUp.x, currentUp.y, currentUp.z) || 1;
  const cx = currentUp.x / cLen;
  const cy = currentUp.y / cLen;
  const cz = currentUp.z / cLen;

  const tLen = Math.hypot(targetUp.x, targetUp.y, targetUp.z) || 1;
  const tx = targetUp.x / tLen;
  const ty = targetUp.y / tLen;
  const tz = targetUp.z / tLen;

  const alpha = Math.max(0, Math.min(1, 1 - Math.exp(-rate * Math.max(0, dt))));
  const dot = Math.max(-1, Math.min(1, cx * tx + cy * ty + cz * tz));

  let ux: number;
  let uy: number;
  let uz: number;
  if (dot > 0.9999) {
    ux = tx;
    uy = ty;
    uz = tz;
  } else if (dot < -0.9999) {
    // Antiparallel fallback: pick an orthogonal axis (prefer camera forward if given)
    const ax = camFwd ? camFwd.x : Math.abs(cx) < 0.9 ? 1 : 0;
    const ay = camFwd ? camFwd.y : Math.abs(cx) < 0.9 ? 0 : 1;
    const az = camFwd ? camFwd.z : 0;
    let rx = cy * az - cz * ay;
    let ry = cz * ax - cx * az;
    let rz = cx * ay - cy * ax;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;
    const angle = Math.PI * alpha;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ux = cx * cos + (ry * cz - rz * cy) * sin;
    uy = cy * cos + (rz * cx - rx * cz) * sin;
    uz = cz * cos + (rx * cy - ry * cx) * sin;
  } else {
    // Shortest-arc slerp on the unit sphere
    const theta = Math.acos(dot);
    const sinT = Math.sin(theta) || 1;
    const w0 = Math.sin((1 - alpha) * theta) / sinT;
    const w1 = Math.sin(alpha * theta) / sinT;
    ux = cx * w0 + tx * w1;
    uy = cy * w0 + ty * w1;
    uz = cz * w0 + tz * w1;
  }

  if (camFwd && Math.abs(bankAngle) > 1e-5) {
    const fLen = Math.hypot(camFwd.x, camFwd.y, camFwd.z) || 1;
    const fx = camFwd.x / fLen;
    const fy = camFwd.y / fLen;
    const fz = camFwd.z / fLen;
    const cos = Math.cos(bankAngle);
    const sin = Math.sin(bankAngle);
    const d = fx * ux + fy * uy + fz * uz;
    const crx = fy * uz - fz * uy;
    const cry = fz * ux - fx * uz;
    const crz = fx * uy - fy * ux;
    ux = ux * cos + crx * sin + fx * d * (1 - cos);
    uy = uy * cos + cry * sin + fy * d * (1 - cos);
    uz = uz * cos + crz * sin + fz * d * (1 - cos);
  }

  const outLen = Math.hypot(ux, uy, uz) || 1;
  return { x: ux / outLen, y: uy / outLen, z: uz / outLen };
}

