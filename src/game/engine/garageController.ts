import {
  getPaintFinishSpec,
  getRimFinish,
  getWindowTintSpec,
  RimFinishId,
} from '../cars';
import { ForzaCarRig } from '../carBuilder';
import {
  ExhaustStyle,
  GarageCameraPreset,
  LiveryPattern,
  PaintFinish,
  SpoilerStyle,
  WheelStyle,
  WindowTint,
} from '../types';
import * as THREE from 'three';

export interface GarageCameraTarget {
  azim: number;
  elev: number;
  dist: number;
}

export function getGarageCameraTarget(preset: GarageCameraPreset): GarageCameraTarget {
  switch (preset) {
    case 'front':
      return { azim: Math.PI - 0.15, elev: 0.16, dist: 7.4 };
    case 'rear':
      return { azim: 0.22, elev: 0.22, dist: 7.6 };
    case 'wheel':
      return { azim: 1.65, elev: 0.11, dist: 6.0 };
    case 'top':
      return { azim: 2.38, elev: 0.66, dist: 9.4 };
    case 'interior':
      return { azim: Math.PI - 0.28, elev: 0.14, dist: 5.4 };
    case 'hero':
    default:
      return { azim: 2.38, elev: 0.22, dist: 8.4 };
  }
}

export function applyPaintColorToRig(rig: ForzaCarRig | undefined, color: number): void {
  if (!rig) return;
  rig.paintMaterials.forEach((m) => m.color.setHex(color));
}

export function applyPaintFinishToRig(rig: ForzaCarRig | undefined, finish: PaintFinish): void {
  if (!rig) return;
  const spec = getPaintFinishSpec(finish);
  rig.paintMaterials.forEach((m) => {
    m.metalness = spec.metalness;
    m.roughness = spec.roughness;
    m.clearcoat = spec.clearcoat;
    m.clearcoatRoughness = spec.clearcoatRoughness;
    m.normalScale.set(finish === 'matte' ? 0.05 : 0.025, finish === 'matte' ? 0.05 : 0.025);
    m.reflectivity = finish === 'matte' ? 0.36 : 0.88;
  });
}

export function applyRimFinishToRig(rig: ForzaCarRig | undefined, finish: RimFinishId): void {
  if (!rig) return;
  const spec = getRimFinish(finish);
  rig.rimMaterials.forEach((m) => {
    m.color.setHex(spec.color);
    m.metalness = spec.metalness;
    m.roughness = spec.roughness;
  });
}

export function applyWheelStyleToRig(rig: ForzaCarRig | undefined, style: WheelStyle): void {
  if (!rig) return;
  for (const grpMap of rig.wheelStyleGroups) {
    (Object.keys(grpMap) as WheelStyle[]).forEach((k) => {
      grpMap[k].visible = k === style;
    });
  }
}

export function applyWindowTintToRig(rig: ForzaCarRig | undefined, tint: WindowTint): void {
  if (!rig) return;
  const spec = getWindowTintSpec(tint);
  rig.glassMaterials.forEach((m) => {
    m.color.setHex(spec.color);
    m.opacity = spec.opacity;
  });
}

export function applyCaliperColorToRig(rig: ForzaCarRig | undefined, color: number): void {
  if (!rig) return;
  rig.caliperMaterials.forEach((m) => {
    m.color.setHex(color);
    m.emissive.setHex(color);
  });
}

export function applyExhaustStyleToRig(rig: ForzaCarRig | undefined, style: ExhaustStyle): void {
  if (!rig) return;
  (Object.keys(rig.exhaustGroups) as ExhaustStyle[]).forEach((k) => {
    rig.exhaustGroups[k].visible = k === style;
  });
}

export function applySpoilerStyleToRig(rig: ForzaCarRig | undefined, style: SpoilerStyle): void {
  if (!rig) return;
  (Object.keys(rig.spoilerGroups) as SpoilerStyle[]).forEach((k) => {
    rig.spoilerGroups[k].visible = k === style;
  });
}

export function applyLiveryPatternToRig(rig: ForzaCarRig | undefined, pattern: LiveryPattern): void {
  if (!rig) return;
  (Object.keys(rig.liveryGroups) as LiveryPattern[]).forEach((k) => {
    rig.liveryGroups[k].visible = k === pattern;
  });
}

export function applyUnderglowToRig(rig: ForzaCarRig | undefined, color: number | null): void {
  if (!rig) return;
  if (rig.underglowLight) {
    rig.underglowLight.intensity = color !== null ? 2.4 : 0;
    if (color !== null) rig.underglowLight.color.setHex(color);
  }
  if (rig.underglowMesh) {
    rig.underglowMesh.visible = color !== null;
    if (color !== null) {
      (rig.underglowMesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    }
  }
}
