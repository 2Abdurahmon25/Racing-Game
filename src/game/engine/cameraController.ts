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
  horizonLocked = false,
): Vec3Tuple {
  if (horizonLocked) {
    // Comfort mode keeps the horizon level with optional gentle banking roll
    const safeUp = { x: 0, y: 1, z: 0 };
    if (camFwd && Math.abs(bankAngle) > 1e-5) {
      const fLen = Math.hypot(camFwd.x, camFwd.y, camFwd.z);
      if (fLen > 1e-5) {
        const clampedBank = Math.max(-0.18, Math.min(0.18, bankAngle * 0.35));
        const fx = camFwd.x / fLen;
        const fy = camFwd.y / fLen;
        const fz = camFwd.z / fLen;
        const cos = Math.cos(clampedBank);
        const sin = Math.sin(clampedBank);
        const d = fy;
        const crx = -fz;
        const crz = fx;
        const ux = crx * sin + fx * d * (1 - cos);
        const uy = cos + fy * d * (1 - cos);
        const uz = crz * sin + fz * d * (1 - cos);
        const oLen = Math.hypot(ux, uy, uz);
        if (oLen > 1e-5) return { x: ux / oLen, y: uy / oLen, z: uz / oLen };
      }
    }
    return safeUp;
  }

  const cRawLen = Math.hypot(currentUp.x, currentUp.y, currentUp.z);
  const tRawLen = Math.hypot(targetUp.x, targetUp.y, targetUp.z);
  const cx = cRawLen > 1e-6 ? currentUp.x / cRawLen : 0;
  const cy = cRawLen > 1e-6 ? currentUp.y / cRawLen : 1;
  const cz = cRawLen > 1e-6 ? currentUp.z / cRawLen : 0;

  const tx = tRawLen > 1e-6 ? targetUp.x / tRawLen : 0;
  const ty = tRawLen > 1e-6 ? targetUp.y / tRawLen : 1;
  const tz = tRawLen > 1e-6 ? targetUp.z / tRawLen : 0;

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
    // Antiparallel 180-deg flip: prefer camFwd when non-collinear with currentUp,
    // otherwise fall back to a guaranteed non-collinear world axis so alpha=0.5 never returns zero.
    let rx = 0;
    let ry = 0;
    let rz = 0;
    if (camFwd) {
      const fLen = Math.hypot(camFwd.x, camFwd.y, camFwd.z);
      if (fLen > 1e-6) {
        const fx = camFwd.x / fLen;
        const fy = camFwd.y / fLen;
        const fz = camFwd.z / fLen;
        rx = cy * fz - cz * fy;
        ry = cz * fx - cx * fz;
        rz = cx * fy - cy * fx;
      }
    }
    if (Math.hypot(rx, ry, rz) < 1e-4) {
      const fbX = Math.abs(cx) < 0.85 ? 1 : 0;
      const fbY = Math.abs(cx) < 0.85 ? 0 : 1;
      const fbZ = 0;
      rx = cy * fbZ - cz * fbY;
      ry = cz * fbX - cx * fbZ;
      rz = cx * fbY - cy * fbX;
    }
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
    const fLen = Math.hypot(camFwd.x, camFwd.y, camFwd.z);
    if (fLen > 1e-6) {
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
  }

  const outLen = Math.hypot(ux, uy, uz);
  if (outLen < 1e-6) return { x: 0, y: 1, z: 0 };
  return { x: ux / outLen, y: uy / outLen, z: uz / outLen };
}

