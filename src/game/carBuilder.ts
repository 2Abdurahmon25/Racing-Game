import * as THREE from 'three';
import {
  CarId,
  createDefaultVisualConfig,
  getCarSpec,
  getPaintFinishSpec,
  getRimFinish,
  getWindowTintSpec,
  RimFinishId,
} from './cars';
import { applyFresnelAndSSS, createNitroFlameMaterial } from './shaders';
import { GameTextures } from './textures';
import {
  ExhaustStyle,
  LiveryPattern,
  PaintFinish,
  SpoilerStyle,
  WheelStyle,
  WindowTint,
} from './types';

export interface BuildCarOptions {
  wheelStyle?: WheelStyle;
  paintFinish?: PaintFinish;
  windowTint?: WindowTint;
  caliperColor?: number;
  exhaustStyle?: ExhaustStyle;
  spoilerStyle?: SpoilerStyle;
  liveryPattern?: LiveryPattern;
  underglowColor?: number | null;
}

export interface ForzaCarRig {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  flameMeshes: THREE.Mesh[];
  flameMaterials: THREE.ShaderMaterial[];
  tailLightMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  turnLeftMat: THREE.MeshStandardMaterial;
  turnRightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  boreGlowMat: THREE.MeshStandardMaterial;
  nitroLight?: THREE.PointLight;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  glassMaterials: THREE.MeshPhysicalMaterial[];
  rimMaterials: THREE.MeshStandardMaterial[];
  caliperMaterials: THREE.MeshStandardMaterial[];
  wheelStyleGroups: Record<WheelStyle, THREE.Group>[];
  exhaustGroups: Record<ExhaustStyle, THREE.Group>;
  spoilerGroups: Record<SpoilerStyle, THREE.Group>;
  liveryGroups: Record<LiveryPattern, THREE.Group>;
  steeringWheelMesh?: THREE.Object3D;
  interiorGroup?: THREE.Group;
  vaporAnchors: THREE.Object3D[];
  edgeVaporAnchors: THREE.Object3D[];
  underglowLight?: THREE.PointLight;
  underglowMesh?: THREE.Mesh;
}

type BodyStyle =
  | 'gt'
  | 'baja'
  | 'supercar'
  | 'prototype'
  | 'openwheel'
  | 'trophy'
  | 'hyper-ev'
  | 'muscle'
  | 'rally-sedan';

interface StationSpec {
  z: number;         // -2.75 (nose) .. +2.75 (tail)
  halfW: number;     // lower rocker/fender half-width
  shoulderW: number; // beltline shoulder half-width
  deckW: number;     // upper hood / deck half-width
  yBottom: number;   // underbody clearance
  yMid: number;      // widest fender flare height
  yBelt: number;     // hood / beltline / rear deck height
  yCrown: number;    // centerline hood / deck crown height
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function gauss(x: number, center: number, width: number): number {
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

/**
 * Full-size automotive proportions (~5.28 - 5.72m long, ~2.45m wide, sculpted fender arches)
 * with distinct curves per BodyStyle.
 */
function sampleCarStation(style: BodyStyle, u: number): StationSpec {
  const len =
    style === 'prototype'
      ? 5.64
      : style === 'openwheel'
      ? 5.72
      : style === 'supercar' || style === 'hyper-ev'
      ? 5.54
      : style === 'trophy'
      ? 5.42
      : style === 'baja'
      ? 5.28
      : style === 'rally-sedan'
      ? 5.34
      : 5.46;
  const z = lerp(-len * 0.5, len * 0.5, u);

  if (style === 'openwheel') {
    const noseRamp = smoothstep(0.0, 0.34, u);
    const sidepodBulge = gauss(z, 0.25, 0.85) * 0.44 + gauss(z, 0.85, 0.65) * 0.22;
    const cokeBottle = 1.0 - smoothstep(0.62, 0.96, u) * 0.62;
    const halfW = (0.16 + 0.3 * noseRamp + sidepodBulge) * cokeBottle;
    const shoulderW = halfW * (0.94 + 0.08 * gauss(z, 0.1, 0.7));
    const deckW = halfW * 0.62;
    const yBottom = 0.18 + (1 - noseRamp) * 0.12 + smoothstep(0.84, 1.0, u) * 0.1;
    const yBelt = 0.42 + noseRamp * 0.28 + gauss(z, 0.4, 0.7) * 0.14 - smoothstep(0.75, 1.0, u) * 0.14;
    const yCrown = yBelt + 0.14 + gauss(z, 0.85, 0.55) * 0.12;
    return {
      z,
      halfW,
      shoulderW,
      deckW,
      yBottom,
      yMid: lerp(yBottom, yBelt, 0.52),
      yBelt,
      yCrown,
    };
  }

  const endTaper =
    style === 'muscle'
      ? Math.sin(Math.pow(u, 0.92) * Math.PI * 0.9 + 0.16) * 0.06 + 0.94
      : Math.sin(Math.pow(u, 0.86) * Math.PI * 0.94 + 0.1) * 0.11 + 0.89;
  const frontPinch = smoothstep(0.0, style === 'muscle' ? 0.09 : 0.14, u);
  const rearPinch = smoothstep(1.0, style === 'muscle' ? 0.91 : 0.86, u);

  const fFlare = gauss(z, -1.68, 0.56);
  const rFlare = gauss(z, 1.64, 0.62);
  const waistCinch = gauss(z, -0.05, 0.72);

  const baseHalfW =
    style === 'trophy'
      ? 1.24
      : style === 'baja'
      ? 1.18
      : style === 'muscle'
      ? 1.22
      : style === 'rally-sedan'
      ? 1.15
      : style === 'prototype'
      ? 1.18
      : style === 'hyper-ev'
      ? 1.19
      : 1.16;
  const flareAmt =
    style === 'trophy'
      ? 0.2
      : style === 'muscle'
      ? 0.2
      : style === 'baja' || style === 'rally-sedan'
      ? 0.17
      : style === 'prototype'
      ? 0.18
      : 0.16;
  const halfW =
    baseHalfW * (0.78 + 0.22 * Math.min(frontPinch, rearPinch)) * endTaper +
    fFlare * flareAmt * 0.95 +
    rFlare * flareAmt * 1.18 -
    waistCinch * (style === 'prototype' || style === 'supercar' || style === 'hyper-ev' ? 0.08 : 0.02);

  const shoulderW = halfW * (0.93 + 0.03 * (fFlare + rFlare));
  const deckW = halfW * (style === 'trophy' || style === 'baja' || style === 'muscle' ? 0.86 : 0.77);

  if (style === 'trophy') {
    const yBottom = 0.52 + (1 - frontPinch) * 0.12 + (1 - rearPinch) * 0.1;
    const bedCut = smoothstep(0.56, 0.72, u) * 0.08;
    const yBelt = 1.2 + fFlare * 0.09 + rFlare * 0.12 - bedCut;
    const yCrown = yBelt + 0.09 - bedCut * 0.8;
    return {
      z,
      halfW,
      shoulderW: halfW * 0.96,
      deckW: halfW * 0.88,
      yBottom,
      yMid: lerp(yBottom, yBelt, 0.52),
      yBelt,
      yCrown,
    };
  }

  if (style === 'baja') {
    const yBottom = 0.42 + (1 - frontPinch) * 0.1 + (1 - rearPinch) * 0.08;
    const yBelt = 1.08 + fFlare * 0.08 + rFlare * 0.1 + smoothstep(0.08, 0.78, u) * 0.14;
    const yCrown = yBelt + 0.08;
    return {
      z,
      halfW,
      shoulderW: halfW * 0.95,
      deckW: halfW * 0.86,
      yBottom,
      yMid: lerp(yBottom, yBelt, 0.52),
      yBelt,
      yCrown,
    };
  }

  if (style === 'muscle') {
    const yBottom = 0.25 + (1 - frontPinch) * 0.05 + smoothstep(0.86, 1.0, u) * 0.11;
    const haunchRise = smoothstep(0.45, 0.82, u) * 0.16;
    const yBelt = 0.78 + smoothstep(0.0, 0.18, u) * 0.16 + haunchRise + rFlare * 0.08;
    const yCrown = yBelt + 0.065 + gauss(z, -1.45, 0.55) * 0.045;
    return {
      z,
      halfW,
      shoulderW: halfW * 0.96,
      deckW: halfW * 0.85,
      yBottom,
      yMid: lerp(yBottom, yBelt, 0.54),
      yBelt,
      yCrown,
    };
  }

  if (style === 'rally-sedan') {
    const yBottom = 0.31 + (1 - frontPinch) * 0.06 + smoothstep(0.86, 1.0, u) * 0.12;
    const yBelt = 0.82 + smoothstep(0.0, 0.2, u) * 0.17 + fFlare * 0.07 + rFlare * 0.09;
    const yCrown = yBelt + 0.075;
    return {
      z,
      halfW,
      shoulderW: halfW * 0.95,
      deckW: halfW * 0.83,
      yBottom,
      yMid: lerp(yBottom, yBelt, 0.52),
      yBelt,
      yCrown,
    };
  }

  if (style === 'hyper-ev') {
    const yBottom = 0.19 + (1 - frontPinch) * 0.04 + smoothstep(0.84, 1.0, u) * 0.13;
    const yBelt = 0.56 + smoothstep(0.0, 0.22, u) * 0.24 + rFlare * 0.18 + fFlare * 0.12;
    const hoodDip = gauss(z, -1.75, 0.6) * 0.075;
    const yCrown = yBelt + 0.08 - hoodDip;
    return {
      z,
      halfW,
      shoulderW: halfW * 0.95,
      deckW: halfW * 0.73,
      yBottom,
      yMid: lerp(yBottom, yBelt, 0.46),
      yBelt,
      yCrown,
    };
  }

  if (style === 'supercar') {
    const yBottom = 0.21 + (1 - frontPinch) * 0.05 + smoothstep(0.84, 1.0, u) * 0.12;
    const yBelt = 0.64 + smoothstep(0.0, 0.24, u) * 0.25 + rFlare * 0.16 + fFlare * 0.1;
    const hoodDip = gauss(z, -1.7, 0.58) * 0.06;
    const yCrown = yBelt + 0.08 - hoodDip;
    return {
      z,
      halfW,
      shoulderW,
      deckW,
      yBottom,
      yMid: lerp(yBottom, yBelt, 0.48),
      yBelt,
      yCrown,
    };
  }

  if (style === 'prototype') {
    const yBottom = 0.19 + (1 - frontPinch) * 0.06 + smoothstep(0.82, 1.0, u) * 0.14;
    const yBelt = 0.58 + smoothstep(0.0, 0.22, u) * 0.22 + fFlare * 0.22 + rFlare * 0.24 - waistCinch * 0.1;
    const yCrown = yBelt + 0.05;
    return {
      z,
      halfW,
      shoulderW: halfW * 0.94,
      deckW: halfW * 0.72,
      yBottom,
      yMid: lerp(yBottom, yBelt, 0.55),
      yBelt,
      yCrown,
    };
  }

  const yBottom = 0.22 + (1 - frontPinch) * 0.05 + smoothstep(0.86, 1.0, u) * 0.11;
  const yBelt = 0.72 + smoothstep(0.0, 0.24, u) * 0.24 + fFlare * 0.09 + rFlare * 0.12;
  const yCrown = yBelt + 0.075 + gauss(z, -1.5, 0.52) * 0.035;
  return {
    z,
    halfW,
    shoulderW,
    deckW: halfW * 0.81,
    yBottom,
    yMid: lerp(yBottom, yBelt, 0.5),
    yBelt,
    yCrown,
  };
}

function buildSculptedBodyGeometry(style: BodyStyle): THREE.BufferGeometry {
  const numStations = 44;
  const ringPts = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const fWheelZ = style === 'openwheel' ? -1.86 : -1.68;
  const rWheelZ = style === 'openwheel' ? 1.72 : 1.64;
  const isTruck = style === 'baja' || style === 'trophy';
  const wheelArchR = style === 'trophy' ? 0.7 : style === 'baja' ? 0.62 : 0.54;
  const wheelCenterY = style === 'trophy' ? 0.64 : style === 'baja' ? 0.54 : 0.46;

  for (let i = 0; i < numStations; i++) {
    const u = i / (numStations - 1);
    const st = sampleCarStation(style, u);
    const hoodChannel =
      style === 'supercar' || style === 'prototype' || style === 'hyper-ev'
        ? gauss(st.z, -1.65, 0.45) * 0.038
        : 0;

    let archCutY = -1;
    let archBlend = 0;
    if (style !== 'openwheel') {
      const dzF = Math.abs(st.z - fWheelZ);
      const dzR = Math.abs(st.z - rWheelZ);
      if (dzF < wheelArchR) {
        archCutY = wheelCenterY + Math.sqrt(Math.max(0, wheelArchR * wheelArchR - dzF * dzF)) * 0.94;
        archBlend = smoothstep(wheelArchR, wheelArchR * 0.62, dzF);
      } else if (dzR < wheelArchR * 1.05) {
        const rr = wheelArchR * 1.05;
        archCutY = wheelCenterY + Math.sqrt(Math.max(0, rr * rr - dzR * dzR)) * 0.96;
        archBlend = smoothstep(rr, rr * 0.62, dzR);
      }
    }

    const tugIn = (rawX: number, ptY: number): number => {
      if (archCutY < 0 || ptY >= archCutY) return rawX;
      const depthBelow = smoothstep(archCutY, archCutY - 0.16, ptY);
      const innerBound = isTruck ? 0.8 : 0.78;
      return lerp(rawX, Math.min(rawX, innerBound), depthBelow * archBlend);
    };

    // Recess center cabin tub so hood/deck skin never slices through steering wheel & OLED dash
    const cabinDrop =
      style === 'openwheel'
        ? 0
        : smoothstep(-1.02, -0.78, st.z) * (1 - smoothstep(0.32, 0.56, st.z));
    const cabinTubY = st.yBottom + 0.08;
    const dropPointY = (yVal: number, factor = 1.0): number =>
      cabinDrop > 0 ? lerp(yVal, Math.min(yVal, cabinTubY), cabinDrop * factor) : yVal;

    const rawPts: Array<[number, number]> = [
      [0, st.yBottom],
      [st.halfW * 0.42, st.yBottom],
      [st.halfW * 0.78, st.yBottom + 0.025],
      [st.halfW * 0.97, st.yBottom + 0.09],
      [st.halfW * 1.04, st.yMid * 0.85 + st.yBottom * 0.15],
      [st.halfW * 1.045, lerp(st.yMid, st.yBelt, 0.35)],
      [st.halfW * 1.01, lerp(st.yMid, st.yBelt, 0.72)],
      [st.shoulderW, st.yBelt - 0.025],
      [st.deckW * 1.03, st.yBelt + 0.022],
      [st.deckW * 0.74, dropPointY(lerp(st.yBelt + 0.022, st.yCrown, 0.58), 0.92)],
      [st.deckW * 0.36, dropPointY(lerp(st.yBelt + 0.022, st.yCrown, 0.88) - hoodChannel, 1.0)],
      [0, dropPointY(st.yCrown - hoodChannel * 0.6, 1.0)],
      [-st.deckW * 0.36, dropPointY(lerp(st.yBelt + 0.022, st.yCrown, 0.88) - hoodChannel, 1.0)],
      [-st.deckW * 0.74, dropPointY(lerp(st.yBelt + 0.022, st.yCrown, 0.58), 0.92)],
      [-st.deckW * 1.03, st.yBelt + 0.022],
      [-st.shoulderW, st.yBelt - 0.025],
      [-st.halfW * 1.01, lerp(st.yMid, st.yBelt, 0.72)],
      [-st.halfW * 1.045, lerp(st.yMid, st.yBelt, 0.35)],
      [-st.halfW * 1.04, st.yMid * 0.85 + st.yBottom * 0.15],
      [-st.halfW * 0.97, st.yBottom + 0.09],
      [-st.halfW * 0.78, st.yBottom + 0.025],
      [-st.halfW * 0.42, st.yBottom],
      [-st.halfW * 0.16, st.yBottom],
      [st.halfW * 0.16, st.yBottom],
    ];

    for (let j = 0; j < ringPts; j++) {
      const rx = rawPts[j][0];
      const ry = rawPts[j][1];
      const sx = rx >= 0 ? tugIn(rx, ry) : -tugIn(-rx, ry);
      positions.push(sx, ry, st.z);
      uvs.push(j / ringPts, u);
    }
  }

  for (let i = 0; i < numStations - 1; i++) {
    const r0 = i * ringPts;
    const r1 = (i + 1) * ringPts;
    for (let j = 0; j < ringPts; j++) {
      const jn = (j + 1) % ringPts;
      const a = r0 + j;
      const b = r0 + jn;
      const c = r1 + j;
      const d = r1 + jn;
      indices.push(a, b, c, b, d, c);
    }
  }

  const frontCenterIdx = positions.length / 3;
  const s0 = sampleCarStation(style, 0);
  positions.push(0, lerp(s0.yBottom, s0.yCrown, 0.44), s0.z + 0.03);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringPts; j++) {
    const jn = (j + 1) % ringPts;
    indices.push(frontCenterIdx, jn, j);
  }

  const rearCenterIdx = positions.length / 3;
  const sl = sampleCarStation(style, 1);
  positions.push(0, lerp(sl.yBottom, sl.yCrown, 0.5), sl.z);
  uvs.push(0.5, 1);
  const lastRow = (numStations - 1) * ringPts;
  for (let j = 0; j < ringPts; j++) {
    const jn = (j + 1) % ringPts;
    indices.push(rearCenterIdx, lastRow + j, lastRow + jn);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildSculptedCanopyGeometry(style: BodyStyle, isRoofCap = false): THREE.BufferGeometry {
  const numStations = 14;
  const ringPts = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const isTruck = style === 'baja' || style === 'trophy';
  const zStart = isRoofCap
    ? isTruck
      ? -0.62
      : style === 'rally-sedan'
      ? -0.66
      : style === 'hyper-ev'
      ? -0.64
      : -0.52
    : style === 'trophy'
    ? -1.12
    : style === 'baja'
    ? -1.16
    : style === 'rally-sedan'
    ? -1.06
    : style === 'muscle'
    ? -1.04
    : style === 'prototype'
    ? -1.24
    : style === 'hyper-ev'
    ? -1.42
    : style === 'supercar'
    ? -1.32
    : -1.12;
  const zEnd = isRoofCap
    ? style === 'trophy'
      ? 0.38
      : style === 'baja'
      ? 0.56
      : style === 'rally-sedan'
      ? 0.72
      : 0.65
    : style === 'trophy'
    ? 0.52
    : style === 'baja'
    ? 0.78
    : style === 'rally-sedan'
    ? 1.28
    : style === 'muscle'
    ? 1.34
    : style === 'prototype'
    ? 1.04
    : style === 'hyper-ev'
    ? 1.18
    : style === 'supercar'
    ? 1.24
    : 1.18;
  const maxH =
    (style === 'trophy'
      ? 0.58
      : style === 'baja'
      ? 0.54
      : style === 'rally-sedan'
      ? 0.49
      : style === 'muscle'
      ? 0.44
      : style === 'prototype'
      ? 0.43
      : style === 'hyper-ev'
      ? 0.37
      : style === 'supercar'
      ? 0.39
      : 0.44) + (isRoofCap ? 0.024 : 0);
  const baseY =
    style === 'trophy'
      ? 1.26
      : style === 'baja'
      ? 1.16
      : style === 'rally-sedan'
      ? 0.99
      : style === 'muscle'
      ? 0.96
      : style === 'prototype'
      ? 0.8
      : style === 'hyper-ev'
      ? 0.82
      : style === 'supercar'
      ? 0.88
      : 0.94;
  const baseW =
    (style === 'trophy'
      ? 0.98
      : style === 'baja'
      ? 0.92
      : style === 'rally-sedan'
      ? 0.93
      : style === 'muscle'
      ? 0.9
      : style === 'prototype'
      ? 0.72
      : style === 'hyper-ev'
      ? 0.86
      : style === 'supercar'
      ? 0.88
      : 0.88) * (isRoofCap ? 0.95 : 1);

  const isBoxyCoupe = style === 'muscle' || style === 'rally-sedan';
  for (let i = 0; i < numStations; i++) {
    const u = i / (numStations - 1);
    const z = lerp(zStart, zEnd, u);
    const arch = isRoofCap
      ? 0.94 + 0.06 * Math.sin(u * Math.PI)
      : Math.pow(Math.sin(u * Math.PI), isTruck ? 0.42 : isBoxyCoupe ? 0.34 : 0.56);
    const rearSweep = u > 0.55 ? 1 - Math.pow((u - 0.55) / 0.45, 2) * (isTruck ? 0.12 : isBoxyCoupe ? 0.18 : 0.38) : 1;
    const h = maxH * arch;
    const w =
      baseW *
      (isRoofCap
        ? isBoxyCoupe
          ? 0.92
          : 0.88
        : isBoxyCoupe
        ? 0.84 + 0.16 * Math.sin(u * Math.PI)
        : 0.74 + 0.26 * Math.sin(u * Math.PI)) *
      rearSweep;
    const y0 = baseY + (u > 0.65 && !isRoofCap ? (u - 0.65) * 0.1 : 0);

    for (let j = 0; j < ringPts; j++) {
      const angStart = isRoofCap ? 0.21 * Math.PI : 0;
      const angEnd = isRoofCap ? 0.79 * Math.PI : Math.PI;
      const ang = lerp(angStart, angEnd, j / (ringPts - 1));
      const px = Math.cos(ang) * w;
      const py = y0 + Math.sin(ang) * h;
      positions.push(px, py, z);
      uvs.push(j / (ringPts - 1), u);
    }
  }

  for (let i = 0; i < numStations - 1; i++) {
    const r0 = i * ringPts;
    const r1 = (i + 1) * ringPts;
    for (let j = 0; j < ringPts - 1; j++) {
      const a = r0 + j;
      const b = r0 + j + 1;
      const c = r1 + j;
      const d = r1 + j + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildAirfoilWingGeometry(span: number, chord: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-chord * 0.5, 0.02);
  s.quadraticCurveTo(-chord * 0.32, thickness * 1.15, chord * 0.48, 0.08);
  s.lineTo(chord * 0.5, 0.03);
  s.quadraticCurveTo(-chord * 0.12, -thickness * 0.25, -chord * 0.5, 0.02);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: span,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  return geo;
}

function buildRealisticTireGeo(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const rimR = radius * 0.69;
  const profile = [
    new THREE.Vector2(rimR, -hw * 0.94),
    new THREE.Vector2(radius * 0.87, -hw),
    new THREE.Vector2(radius * 0.97, -hw * 0.92),
    new THREE.Vector2(radius, -hw * 0.64),
    new THREE.Vector2(radius * 0.992, -hw * 0.22),
    new THREE.Vector2(radius, -hw * 0.1),
    new THREE.Vector2(radius, hw * 0.1),
    new THREE.Vector2(radius * 0.992, hw * 0.22),
    new THREE.Vector2(radius, hw * 0.64),
    new THREE.Vector2(radius * 0.97, hw * 0.92),
    new THREE.Vector2(radius * 0.87, hw),
    new THREE.Vector2(rimR, hw * 0.94),
  ];
  const geo = new THREE.LatheGeometry(profile, 24);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildForgedWheel(
  radius: number,
  width: number,
  caliperMat: THREE.MeshStandardMaterial,
  tireMat: THREE.MeshStandardMaterial,
  alloyMat: THREE.MeshStandardMaterial,
  rotorMat: THREE.MeshStandardMaterial,
  carbonMat: THREE.MeshPhysicalMaterial,
  activeWheelStyle: WheelStyle,
  castShadow: boolean,
): { pivot: THREE.Group; spin: THREE.Group; styleGroups: Record<WheelStyle, THREE.Group> } {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();

  const tire = new THREE.Mesh(buildRealisticTireGeo(radius, width), tireMat);
  tire.castShadow = castShadow;
  tire.receiveShadow = true;
  spin.add(tire);

  const rimOuterGeo = new THREE.CylinderGeometry(radius * 0.69, radius * 0.69, width * 0.96, 24);
  rimOuterGeo.rotateZ(Math.PI / 2);
  const rimDark = new THREE.Mesh(
    rimOuterGeo,
    new THREE.MeshStandardMaterial({ color: 0x151820, roughness: 0.3, metalness: 0.78 }),
  );
  spin.add(rimDark);

  // Cross-drilled/slotted metallic brake rotor disc visible through wheel spokes
  const rotorDiscGeo = new THREE.CircleGeometry(radius * 0.54, 24);
  const rotorCoreGeo = new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, width * 0.72, 22).rotateZ(Math.PI / 2);
  const rotorCore = new THREE.Mesh(
    rotorCoreGeo,
    new THREE.MeshStandardMaterial({ color: 0x525a66, metalness: 0.85, roughness: 0.35 }),
  );
  spin.add(rotorCore);
  for (const side of [-1, 1]) {
    const discFace = new THREE.Mesh(rotorDiscGeo, rotorMat);
    discFace.position.x = side * (width * 0.365);
    discFace.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    spin.add(discFace);
  }

  // Rim outer flange lips
  const lipGeo = new THREE.TorusGeometry(radius * 0.688, radius * 0.044, 8, 24);
  lipGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(lipGeo, alloyMat);
    lip.position.x = side * width * 0.49;
    spin.add(lip);
  }

  const makeStyleGroup = (style: WheelStyle): THREE.Group => {
    const grp = new THREE.Group();
    grp.visible = style === activeWheelStyle;

    for (const side of [-1, 1]) {
      const fx = side * (width * 0.455);
      if (style === 'y-spoke') {
        const spokeGeo = new THREE.BoxGeometry(0.036, radius * 0.64, 0.046);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const sp = new THREE.Mesh(spokeGeo, alloyMat);
          sp.position.set(fx, Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
          sp.rotation.x = a + (i % 2 === 0 ? 0.16 : -0.16);
          grp.add(sp);
        }
      } else if (style === '5-spoke') {
        const spokeGeo = new THREE.BoxGeometry(0.044, radius * 0.64, 0.092);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const sp = new THREE.Mesh(spokeGeo, alloyMat);
          sp.position.set(fx, Math.cos(a) * radius * 0.31, Math.sin(a) * radius * 0.31);
          sp.rotation.x = a;
          grp.add(sp);
        }
      } else if (style === 'multi-mesh') {
        const meshSpokeGeo = new THREE.BoxGeometry(0.03, radius * 0.63, 0.028);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const sp = new THREE.Mesh(meshSpokeGeo, alloyMat);
          sp.position.set(fx * 0.96, Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
          sp.rotation.x = a + (i % 2 === 0 ? 0.24 : -0.24);
          grp.add(sp);
        }
      } else if (style === 'deep-dish') {
        const stepLip = new THREE.Mesh(
          new THREE.TorusGeometry(radius * 0.56, radius * 0.035, 8, 20).rotateY(Math.PI / 2),
          alloyMat,
        );
        stepLip.position.x = side * (width * 0.42);
        grp.add(stepLip);
        const spokeGeo = new THREE.BoxGeometry(0.04, radius * 0.54, 0.072);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const sp = new THREE.Mesh(spokeGeo, alloyMat);
          sp.position.set(side * (width * 0.39), Math.cos(a) * radius * 0.26, Math.sin(a) * radius * 0.26);
          sp.rotation.x = a;
          grp.add(sp);
        }
      } else if (style === 'turbofan') {
        const fanRing = new THREE.Mesh(
          new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, 0.032, 24).rotateZ(Math.PI / 2),
          alloyMat,
        );
        fanRing.position.x = fx;
        grp.add(fanRing);
        const vaneGeo = new THREE.BoxGeometry(0.042, radius * 0.22, 0.045);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const v = new THREE.Mesh(vaneGeo, carbonMat);
          v.position.set(fx + side * 0.008, Math.cos(a) * radius * 0.46, Math.sin(a) * radius * 0.46);
          v.rotation.x = a + 0.36;
          grp.add(v);
        }
      } else {
        // 'aero-disc'
        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.036, 24).rotateZ(Math.PI / 2),
          carbonMat,
        );
        disc.position.x = fx;
        const glowRing = new THREE.Mesh(
          new THREE.TorusGeometry(radius * 0.48, 0.016, 6, 24).rotateY(Math.PI / 2),
          caliperMat,
        );
        glowRing.position.x = side * (width * 0.475);
        grp.add(disc, glowRing);
      }

      // Center lock nut + 5 lug studs
      const nut = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.12, radius * 0.12, 0.046, 6).rotateZ(Math.PI / 2),
        caliperMat,
      );
      nut.position.x = side * (width * 0.472);
      grp.add(nut);
    }

    return grp;
  };

  const styleGroups: Record<WheelStyle, THREE.Group> = {
    'y-spoke': makeStyleGroup('y-spoke'),
    '5-spoke': makeStyleGroup('5-spoke'),
    'multi-mesh': makeStyleGroup('multi-mesh'),
    'deep-dish': makeStyleGroup('deep-dish'),
    turbofan: makeStyleGroup('turbofan'),
    'aero-disc': makeStyleGroup('aero-disc'),
  };
  spin.add(
    styleGroups['y-spoke'],
    styleGroups['5-spoke'],
    styleGroups['multi-mesh'],
    styleGroups['deep-dish'],
    styleGroups.turbofan,
    styleGroups['aero-disc'],
  );

  // Sculpted brake caliper tucked cleanly behind spokes inside the rim barrel
  for (const side of [-1, 1]) {
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, radius * 0.3, radius * 0.19),
      caliperMat,
    );
    caliper.position.set(side * (width * 0.24), radius * 0.09, -radius * 0.32);
    pivot.add(caliper);
  }

  pivot.add(spin);
  return { pivot, spin, styleGroups };
}

export function buildForzaCar(
  carId: CarId,
  paintColor: number,
  textures: GameTextures,
  sunDir: THREE.Vector3,
  castShadow: boolean,
  isPlayer: boolean,
  rimFinish: RimFinishId = 'silver',
  options?: BuildCarOptions,
): ForzaCarRig {
  const spec = getCarSpec(carId);
  const defVisual = createDefaultVisualConfig(carId);
  const rimSpec = getRimFinish(rimFinish);
  const activeWheelStyle: WheelStyle = options?.wheelStyle ?? defVisual.wheelStyle;
  const activePaintFinish: PaintFinish = options?.paintFinish ?? defVisual.paintFinish;
  const activeWindowTint: WindowTint = options?.windowTint ?? defVisual.windowTint;
  const activeCaliperColor: number = options?.caliperColor ?? defVisual.caliperColor;
  const activeExhaust: ExhaustStyle = options?.exhaustStyle ?? defVisual.exhaustStyle;
  const activeSpoiler: SpoilerStyle = options?.spoilerStyle ?? defVisual.spoilerStyle;
  const activeLivery: LiveryPattern = options?.liveryPattern ?? defVisual.liveryPattern;
  const activeUnderglow: number | null = options?.underglowColor ?? null;

  const paintSpec = getPaintFinishSpec(activePaintFinish);
  const tintSpec = getWindowTintSpec(activeWindowTint);

  const isTruck = spec.bodyStyle === 'baja' || spec.bodyStyle === 'trophy';
  const isOpenWheel = spec.bodyStyle === 'openwheel';
  const isEv = spec.bodyStyle === 'hyper-ev';

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Ground contact shadow beneath real-size chassis
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.85, 6.75),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.065;
  root.add(shadowPlane);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    metalness: paintSpec.metalness,
    roughness: paintSpec.roughness,
    normalMap: textures.carPaint.normalMap,
    normalScale: new THREE.Vector2(
      activePaintFinish === 'matte' ? 0.05 : 0.025,
      activePaintFinish === 'matte' ? 0.05 : 0.025,
    ),
    roughnessMap: textures.carPaint.roughnessMap,
    clearcoat: paintSpec.clearcoat,
    clearcoatRoughness: paintSpec.clearcoatRoughness,
    reflectivity: activePaintFinish === 'matte' ? 0.36 : 0.88,
  });
  applyFresnelAndSSS(paintMat, {
    rimColor: 0xd9c2a3,
    rimPower: 3.5,
    rimStrength: activePaintFinish === 'matte' ? 0.12 : 0.19,
    sssColor: paintColor,
    sssStrength: 0.04,
    sunDir,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.carbon.map,
    normalMap: textures.carbon.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: textures.carbon.roughnessMap,
    roughness: 0.5,
    metalness: 0.34,
    clearcoat: 0.65,
    clearcoatRoughness: 0.16,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: isEv && activeWindowTint === 'smoke' ? 0x08192b : tintSpec.color,
    metalness: 0.24,
    roughness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: tintSpec.opacity,
    side: THREE.FrontSide,
  });
  applyFresnelAndSSS(glassMat, {
    rimColor: isEv ? 0x56f0ff : 0x7ab4db,
    rimPower: 2.8,
    rimStrength: 0.28,
    sunDir,
  });

  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.9, metalness: 0.08 });
  const trimDarkMat = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.72, metalness: 0.26 });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: rimSpec.color,
    metalness: rimSpec.metalness,
    roughness: rimSpec.roughness,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x9aa9bd, metalness: 0.95, roughness: 0.24 });
  const burntBronzeMat = new THREE.MeshStandardMaterial({ color: 0x9b7242, metalness: 0.96, roughness: 0.22 });
  const burntPurpleMat = new THREE.MeshStandardMaterial({
    color: 0x6b4b9e,
    metalness: 0.96,
    roughness: 0.2,
    emissive: 0x2b164d,
    emissiveIntensity: 0.18,
  });
  const bluedTiMat = new THREE.MeshStandardMaterial({
    color: 0x4b74e6,
    metalness: 0.96,
    roughness: 0.16,
    emissive: 0x1c3a94,
    emissiveIntensity: 0.3,
  });
  const boreGlowMat = new THREE.MeshStandardMaterial({
    color: 0x09090d,
    emissive: spec.flameOuterColor,
    emissiveIntensity: 0.08,
    roughness: 0.5,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0xb0b8c4,
    map: textures.brakeRotor.map,
    roughnessMap: textures.brakeRotor.roughnessMap,
    metalness: 0.88,
    roughness: 0.34,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x17191f,
    normalMap: textures.tireTread.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.tireTread.roughnessMap,
    roughness: 0.88,
    metalness: 0.03,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: activeCaliperColor,
    metalness: 0.38,
    roughness: 0.26,
    emissive: activeCaliperColor,
    emissiveIntensity: isEv ? 0.38 : 0.12,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    metalness: 0.45,
    roughness: 0.22,
    emissive: spec.accentColor,
    emissiveIntensity: carId === 'ultra' ? 0.95 : isEv ? 0.52 : 0.22,
  });

  // Calibrated automotive light materials (running DRL/tail, dynamic brake, left/right signals, reverse)
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    emissive: 0xdbeafe,
    emissiveIntensity: 1.45,
    roughness: 0.12,
    metalness: 0.2,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: isEv ? 0x00d9ff : 0xd91c2a,
    emissive: isEv ? 0x00d9ff : 0xe61426,
    emissiveIntensity: 1.05,
    roughness: 0.18,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xff1e2d,
    emissive: 0xff1e2d,
    emissiveIntensity: 0.32,
    roughness: 0.16,
  });
  const turnLeftMat = new THREE.MeshStandardMaterial({
    color: 0xff9e00,
    emissive: 0xff8c00,
    emissiveIntensity: 0.04,
    roughness: 0.22,
  });
  const turnRightMat = new THREE.MeshStandardMaterial({
    color: 0xff9e00,
    emissive: 0xff8c00,
    emissiveIntensity: 0.04,
    roughness: 0.22,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xeef6ff,
    emissive: 0xe8f4ff,
    emissiveIntensity: 0.04,
    roughness: 0.18,
  });

  // 1. REAL-PROPORTION SCULPTED AUTOMOTIVE CHASSIS SHELL
  const hull = new THREE.Mesh(buildSculptedBodyGeometry(spec.bodyStyle), paintMat);
  hull.castShadow = castShadow;
  hull.receiveShadow = true;
  body.add(hull);

  if (!isOpenWheel) {
    const wellMat = new THREE.MeshBasicMaterial({ color: 0x090a0e });
    const wellR = spec.bodyStyle === 'trophy' ? 0.56 : spec.bodyStyle === 'baja' ? 0.5 : 0.42;
    const wellGeo = new THREE.CylinderGeometry(wellR, wellR, 0.28, 16).rotateZ(Math.PI / 2);
    const wellY = spec.bodyStyle === 'trophy' ? 0.64 : spec.bodyStyle === 'baja' ? 0.54 : 0.45;
    for (const sx of [-0.74, 0.74]) {
      for (const sz of [-1.68, 1.64]) {
        const well = new THREE.Mesh(wellGeo, wellMat);
        well.position.set(sx, wellY, sz);
        body.add(well);
      }
    }
  }

  // 2. Cockpit / Greenhouse + Detailed LHD Interior (with animated steering wheel)
  const interiorGroup = new THREE.Group();
  let steeringWheelMesh: THREE.Object3D | undefined;

  if (isOpenWheel) {
    const cockpitOpening = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.2, 1.15), interiorMat);
    cockpitOpening.position.set(0, 0.74, -0.1);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), accentMat);
    helmet.position.set(0, 0.94, 0.08);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.18), glassMat);
    visor.position.set(0, 0.96, -0.06);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 8, 20, Math.PI), titaniumMat);
    haloRing.rotation.x = Math.PI * 0.44;
    haloRing.position.set(0, 1.0, -0.08);
    const haloPillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.08), titaniumMat);
    haloPillar.position.set(0, 0.88, -0.4);
    haloPillar.rotation.x = 0.25;
    const airbox = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 0.95, 10).rotateX(Math.PI / 2), carbonMat);
    airbox.position.set(0, 1.08, 0.72);
    const dorsalFin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 1.2), paintMat);
    dorsalFin.position.set(0, 1.14, 1.48);
    body.add(cockpitOpening, helmet, visor, haloRing, haloPillar, airbox, dorsalFin);

    // Formula steering yoke inside open cockpit
    const yokePivot = new THREE.Group();
    yokePivot.position.set(0, 0.82, -0.34);
    yokePivot.rotation.x = -0.25;
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.035), carbonMat);
    const yokeScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.08),
      new THREE.MeshStandardMaterial({
        map: textures.dashboard,
        emissiveMap: textures.dashboard,
        emissive: 0xffffff,
        emissiveIntensity: 0.95,
      }),
    );
    yokeScreen.position.z = 0.02;
    yoke.add(yokeScreen);
    yokePivot.add(yoke);
    steeringWheelMesh = yoke;
    interiorGroup.add(yokePivot);
    body.add(interiorGroup);

    for (const side of [-1, 1]) {
      for (const az of [-1.86, 1.72]) {
        for (const ay of [0.34, 0.54]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.035, 0.065), carbonMat);
          arm.position.set(side * 0.66, ay, az);
          arm.rotation.z = side * (ay > 0.45 ? -0.14 : 0.06);
          body.add(arm);
        }
        const pushRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6), titaniumMat);
        pushRod.position.set(side * 0.62, 0.54, az + 0.08);
        pushRod.rotation.z = side * 0.98;
        body.add(pushRod);
      }
      const podMouth = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.14), interiorMat);
      podMouth.position.set(side * 0.52, 0.58, -0.45);
      const podFin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.36), carbonMat);
      podFin.position.set(side * 0.74, 0.56, -0.4);
      body.add(podMouth, podFin);
    }
  } else {
    const canopy = new THREE.Mesh(buildSculptedCanopyGeometry(spec.bodyStyle, false), glassMat);
    canopy.castShadow = castShadow;
    body.add(canopy);

    const roofCap = new THREE.Mesh(buildSculptedCanopyGeometry(spec.bodyStyle, true), paintMat);
    roofCap.castShadow = castShadow;
    body.add(roofCap);

    const baseWinY =
      spec.bodyStyle === 'trophy'
        ? 1.26
        : spec.bodyStyle === 'baja'
        ? 1.16
        : spec.bodyStyle === 'rally-sedan'
        ? 0.99
        : spec.bodyStyle === 'muscle'
        ? 0.96
        : spec.bodyStyle === 'prototype'
        ? 0.81
        : spec.bodyStyle === 'hyper-ev'
        ? 0.82
        : spec.bodyStyle === 'supercar'
        ? 0.88
        : 0.94;
    const roofPeakY =
      baseWinY +
      (spec.bodyStyle === 'trophy'
        ? 0.5
        : spec.bodyStyle === 'baja'
        ? 0.46
        : spec.bodyStyle === 'rally-sedan'
        ? 0.42
        : spec.bodyStyle === 'supercar' || isEv
        ? 0.33
        : 0.37);

    for (const sx of [-1, 1]) {
      const aCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.64, baseWinY + 0.01, -1.04),
        new THREE.Vector3(sx * 0.58, (baseWinY + roofPeakY) * 0.5, -0.76),
        new THREE.Vector3(sx * 0.51, roofPeakY - 0.03, -0.44),
      ]);
      const aPillar = new THREE.Mesh(new THREE.TubeGeometry(aCurve, 8, 0.028, 6, false), carbonMat);

      const cCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.51, roofPeakY - 0.03, spec.bodyStyle === 'trophy' ? 0.36 : 0.54),
        new THREE.Vector3(sx * 0.57, (baseWinY + roofPeakY) * 0.5, spec.bodyStyle === 'trophy' ? 0.48 : 0.84),
        new THREE.Vector3(sx * 0.61, baseWinY + 0.01, spec.bodyStyle === 'trophy' ? 0.58 : 1.06),
      ]);
      const cPillar = new THREE.Mesh(new THREE.TubeGeometry(cCurve, 8, 0.032, 6, false), carbonMat);
      body.add(aPillar, cPillar);

      // Sleek flush door handles
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.16), titaniumMat);
      handle.position.set(sx * 1.15, baseWinY - 0.08, 0.16);
      body.add(handle);
    }

    // Twin windshield wipers resting along cowl
    for (const wx of [-0.36, 0.24]) {
      const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.022, 0.025), trimDarkMat);
      wiper.position.set(wx, baseWinY + 0.015, -1.04);
      wiper.rotation.y = 0.22;
      wiper.rotation.z = 0.08;
      body.add(wiper);
    }

    // Detailed LHD Interior Assembly
    const seatBackGeo = new THREE.BoxGeometry(0.42, 0.42, 0.11);
    const seatCushionGeo = new THREE.BoxGeometry(0.4, 0.1, 0.42);
    const seatBolsterGeo = new THREE.BoxGeometry(0.075, 0.38, 0.16);
    for (const sx of [-0.36, 0.36]) {
      const seatGroup = new THREE.Group();
      const seatBack = new THREE.Mesh(seatBackGeo, interiorMat);
      seatBack.position.set(0, baseWinY + 0.04, 0.12);
      seatBack.rotation.x = -0.22;
      const cushion = new THREE.Mesh(seatCushionGeo, interiorMat);
      cushion.position.set(0, baseWinY - 0.12, -0.05);
      for (const bSide of [-0.19, 0.19]) {
        const bolster = new THREE.Mesh(seatBolsterGeo, carbonMat);
        bolster.position.set(bSide, baseWinY + 0.04, 0.09);
        bolster.rotation.x = -0.22;
        const harness = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 0.03), accentMat);
        harness.position.set(bSide * 0.42, baseWinY + 0.07, 0.055);
        harness.rotation.x = -0.22;
        seatGroup.add(bolster, harness);
      }
      seatGroup.position.x = sx;
      seatGroup.add(seatBack, cushion);
      interiorGroup.add(seatGroup);
    }

    // Center console tunnel + sequential shifter + handbrake
    const consoleTunnel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 1.05), carbonMat);
    consoleTunnel.position.set(0, baseWinY - 0.07, -0.18);
    const shifterStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.12, 8), titaniumMat);
    shifterStalk.position.set(-0.04, baseWinY + 0.03, -0.24);
    const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), accentMat);
    shiftKnob.position.set(-0.04, baseWinY + 0.095, -0.24);
    const handbrake = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.15, 6), accentMat);
    handbrake.position.set(0.05, baseWinY + 0.03, -0.13);
    handbrake.rotation.x = 0.45;
    interiorGroup.add(consoleTunnel, shifterStalk, shiftKnob, handbrake);

    // Sealed cabin floorpan & front firewall bulkhead so road/front tires never clip into cockpit
    const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 1.38), interiorMat);
    cabinFloor.position.set(0, baseWinY - 0.28, -0.18);
    const firewallBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.36, 0.1), interiorMat);
    firewallBulkhead.position.set(0, baseWinY - 0.12, -0.84);
    interiorGroup.add(cabinFloor, firewallBulkhead);

    // Sculpted dashboard kept cleanly below sightline + glowing OLED digital cluster
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.15, 0.34), interiorMat);
    dash.position.set(0, baseWinY - 0.005, -0.68);
    const dashCowl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.042, 0.24), carbonMat);
    dashCowl.position.set(-0.36, baseWinY + 0.112, -0.64);
    const gaugeScreenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.dashboard,
      emissiveMap: textures.dashboard,
      emissive: 0xffffff,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    const gaugeScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.11), gaugeScreenMat);
    gaugeScreen.position.set(-0.36, baseWinY + 0.068, -0.525);
    gaugeScreen.rotation.x = -0.1;
    const centerInfotainment = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.11), gaugeScreenMat);
    centerInfotainment.position.set(0, baseWinY + 0.05, -0.515);
    centerInfotainment.rotation.x = -0.08;
    interiorGroup.add(dash, dashCowl, gaugeScreen, centerInfotainment);

    // Driver footwell pedals
    for (const px of [-0.46, -0.36, -0.26]) {
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.02), titaniumMat);
      pedal.position.set(px, baseWinY - 0.18, -0.78);
      pedal.rotation.x = -0.35;
      interiorGroup.add(pedal);
    }

    // LHD Animated Steering Wheel on tilted steering column
    const steerPivot = new THREE.Group();
    steerPivot.position.set(-0.36, baseWinY + 0.065, -0.49);
    steerPivot.rotation.x = -0.28;

    const wheelGroup = new THREE.Group();
    const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.02, 8, 18), trimDarkMat);
    const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.044, 0.044), accentMat);
    topMarker.position.set(0, 0.132, 0);
    const centerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.036, 12).rotateX(Math.PI / 2), carbonMat);
    const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.028, 0.018), titaniumMat);
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.12, 0.018), titaniumMat);
    spokeV.position.y = -0.06;
    const hubAccent = new THREE.Mesh(new THREE.CircleGeometry(0.018, 10), accentMat);
    hubAccent.position.z = 0.02;
    wheelGroup.add(rimTorus, topMarker, centerHub, spokeH, spokeV, hubAccent);

    steerPivot.add(wheelGroup);
    steeringWheelMesh = wheelGroup;
    interiorGroup.add(steerPivot);

    // Interior rearview mirror & tucked rear rollbar
    const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.04), trimDarkMat);
    rvMirror.position.set(0, roofPeakY - 0.08, -0.48);
    const cageGeo = new THREE.TorusGeometry(isTruck ? 0.52 : 0.44, 0.022, 6, 14, Math.PI);
    const cage = new THREE.Mesh(cageGeo, interiorMat);
    cage.scale.set(1.0, 0.62, 1.0);
    cage.position.set(0, baseWinY - 0.02, 0.32);
    interiorGroup.add(rvMirror, cage);

    body.add(interiorGroup);
  }

  // 3. Front Aero Hardware, Grilles, Badges & Clear-Lens LED Headlights
  const frontZ =
    isOpenWheel
      ? -2.84
      : spec.bodyStyle === 'prototype'
      ? -2.78
      : spec.bodyStyle === 'supercar' || isEv
      ? -2.74
      : -2.68;

  if (isOpenWheel) {
    for (let el = 0; el < 3; el++) {
      const fw = new THREE.Mesh(
        buildAirfoilWingGeometry(2.38, 0.28 - el * 0.04, 0.055),
        el === 2 ? paintMat : carbonMat,
      );
      fw.position.set(0, 0.16 + el * 0.07, frontZ + 0.16 + el * 0.22);
      fw.rotation.x = 0.08 + el * 0.06;
      body.add(fw);
    }
    for (const sx of [-1, 1]) {
      const fEnd = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.72), paintMat);
      fEnd.position.set(sx * 1.2, 0.28, frontZ + 0.36);
      const fEndTrim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.74), accentMat);
      fEndTrim.position.set(sx * 1.2, 0.18, frontZ + 0.36);
      body.add(fEnd, fEndTrim);
    }
  } else {
    const splitter = new THREE.Mesh(
      new THREE.CylinderGeometry(1.08, 1.14, 0.055, 24, 1, false, -Math.PI * 0.5, Math.PI),
      spec.bodyStyle === 'trophy' ? titaniumMat : carbonMat,
    );
    splitter.scale.set(1.0, 1.0, 0.44);
    splitter.rotation.y = Math.PI;
    splitter.position.set(
      0,
      spec.bodyStyle === 'trophy' ? 0.48 : spec.bodyStyle === 'baja' ? 0.38 : 0.19,
      frontZ + 0.32,
    );
    body.add(splitter);

    for (const sx of [-0.46, 0.46]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6), titaniumMat);
      rod.position.set(sx, isTruck ? 0.56 : 0.31, frontZ + 0.04);
      rod.rotation.x = 0.34;
      body.add(rod);
    }
    const towHook = new THREE.Mesh(
      new THREE.TorusGeometry(0.055, 0.016, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xe62238, metalness: 0.4, roughness: 0.32 }),
    );
    towHook.rotation.x = Math.PI / 2;
    towHook.position.set(0.55, isTruck ? 0.52 : 0.28, frontZ - 0.03);
    body.add(towHook);

    const grilleY = spec.bodyStyle === 'trophy' ? 0.72 : spec.bodyStyle === 'baja' ? 0.62 : 0.4;
    const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.24, 0.16), interiorMat);
    frontGrille.position.set(0, grilleY, frontZ + 0.02);
    body.add(frontGrille);

    for (const gy of [-0.045, 0.045]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.022, 0.18), isEv ? accentMat : titaniumMat);
      slat.position.set(0, grilleY + gy, frontZ + 0.02);
      body.add(slat);
    }

    // Center front emblem badge
    const frontBadge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.03), accentMat);
    frontBadge.position.set(0, grilleY + 0.16, frontZ + 0.04);
    body.add(frontBadge);

    // Sculpted Clear-Lens Front Headlight Clusters + LED DRL Blades
    const headY =
      spec.bodyStyle === 'trophy'
        ? 1.0
        : spec.bodyStyle === 'baja'
        ? 0.9
        : spec.bodyStyle === 'muscle'
        ? 0.68
        : spec.bodyStyle === 'rally-sedan'
        ? 0.7
        : 0.58;
    for (const sx of [-1, 1]) {
      const hx = sx * 0.74;
      const hz = frontZ + 0.12;
      const hGroup = new THREE.Group();
      hGroup.position.set(hx, headY, hz);
      hGroup.rotation.y = sx * -0.22;

      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.12), interiorMat);
      hGroup.add(housing);

      if (spec.bodyStyle === 'muscle') {
        // Dual round muscle halo rings inside smoked bezel
        for (const ox of [-0.1, 0.1]) {
          const halo = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.012, 6, 16), headlightMat);
          halo.position.set(ox, 0, -0.055);
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), headlightMat);
          bulb.position.set(ox, 0, -0.052);
          hGroup.add(halo, bulb);
        }
      } else {
        // Twin angular LED projector optics + signature DRL light blade
        for (const ox of [-0.085, 0.065]) {
          const projector = new THREE.Mesh(
            new THREE.CylinderGeometry(0.034, 0.034, 0.04, 12).rotateX(Math.PI / 2),
            headlightMat,
          );
          projector.position.set(ox, 0.01, -0.048);
          hGroup.add(projector);
        }
        const drl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.022, 0.03), headlightMat);
        drl.position.set(0, -0.044, -0.056);
        drl.rotation.z = sx * -0.08;
        hGroup.add(drl);
      }

      // Clear polycarbonate lens cover
      const lensCover = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.145, 0.025), glassMat);
      lensCover.position.set(0, 0, -0.068);
      hGroup.add(lensCover);
      body.add(hGroup);
    }

    // Hood heat-extractor louvers for aggressive motorsport realism
    if (!isTruck) {
      for (const sx of [-0.36, 0.36]) {
        for (let lv = 0; lv < 3; lv++) {
          const vent = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.09), interiorMat);
          vent.position.set(sx, 0.87 - lv * 0.02, -1.48 - lv * 0.17);
          vent.rotation.x = 0.22;
          body.add(vent);
        }
      }
    }

    for (const sx of [-1, 1]) {
      const skirt = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.07, 2.34),
        carbonMat,
      );
      skirt.position.set(sx * 1.12, spec.bodyStyle === 'trophy' ? 0.54 : spec.bodyStyle === 'baja' ? 0.43 : 0.23, -0.02);
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.12, 0.22), carbonMat);
      winglet.position.set(sx * 1.14, spec.bodyStyle === 'trophy' ? 0.56 : 0.28, 0.86);
      body.add(skirt, winglet);

      const canard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.28), carbonMat);
      canard.position.set(sx * 1.16, isTruck ? 0.68 : 0.35, frontZ + 0.32);
      canard.rotation.set(0.14, 0, sx * -0.18);
      body.add(canard);

      const duct = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.3, 0.72), interiorMat);
      duct.position.set(sx * 1.14, isTruck ? 1.02 : 0.72, 0.56);
      duct.rotation.y = sx * 0.14;
      body.add(duct);

      if (!isTruck && spec.bodyStyle !== 'muscle' && spec.bodyStyle !== 'rally-sedan') {
        const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 1.08), paintMat);
        buttress.position.set(sx * 0.74, 1.06, 1.24);
        buttress.rotation.set(0.22, sx * -0.12, 0);
        body.add(buttress);
      }

      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.036, 0.055), carbonMat);
      stalk.position.set(sx * 1.08, isTruck ? 1.28 : 0.98, -0.82);
      stalk.rotation.z = sx * 0.24;
      const mirror = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), paintMat);
      mirror.scale.set(1.34, 0.66, 0.92);
      mirror.position.set(sx * 1.24, isTruck ? 1.33 : 1.02, -0.8);
      const mirrorGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.16, 0.09),
        new THREE.MeshStandardMaterial({
          color: 0x9fb6cc,
          metalness: 1.0,
          roughness: 0.05,
          envMapIntensity: 2.2,
        }),
      );
      mirrorGlass.position.set(sx * 1.24, isTruck ? 1.33 : 1.02, -0.735);
      mirrorGlass.rotation.y = sx < 0 ? 0.2 : -0.2;
      body.add(stalk, mirror, mirrorGlass);
    }
  }

  // Hood center duct + selectable Livery Patterns
  const liveryCleanGroup = new THREE.Group();
  const hoodVent = new THREE.Mesh(
    new THREE.BoxGeometry(isOpenWheel ? 0.12 : 0.34, 0.018, isTruck ? 0.65 : 0.72),
    carbonMat,
  );
  hoodVent.position.set(
    0,
    spec.bodyStyle === 'trophy' ? 1.26 : spec.bodyStyle === 'baja' ? 1.15 : isOpenWheel ? 0.6 : 0.87,
    -1.68,
  );
  hoodVent.rotation.x = isTruck ? 0.09 : 0.21;
  liveryCleanGroup.add(hoodVent);
  liveryCleanGroup.visible = activeLivery === 'clean';
  body.add(liveryCleanGroup);

  const liveryStripeGroup = new THREE.Group();
  if (!isOpenWheel) {
    const roofPeakForStripe =
      spec.bodyStyle === 'trophy'
        ? 1.78
        : spec.bodyStyle === 'baja'
        ? 1.66
        : spec.bodyStyle === 'supercar' || isEv
        ? 1.22
        : 1.35;
    for (const sx of [-0.21, 0.21]) {
      const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 1.62), accentMat);
      hoodStripe.position.set(sx, isTruck ? 1.22 : 0.9, -1.66);
      hoodStripe.rotation.x = isTruck ? 0.09 : 0.2;
      const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 1.08), accentMat);
      roofStripe.position.set(sx, roofPeakForStripe, 0.05);
      const deckStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 1.04), accentMat);
      deckStripe.position.set(sx, isTruck ? 1.22 : 1.01, 1.75);
      liveryStripeGroup.add(hoodStripe, roofStripe, deckStripe);
    }
  } else {
    const centerLine = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 2.2), accentMat);
    centerLine.position.set(0, 0.66, -1.55);
    centerLine.rotation.x = 0.16;
    liveryStripeGroup.add(centerLine);
  }
  liveryStripeGroup.visible = activeLivery === 'racing-stripe';
  body.add(liveryStripeGroup);

  const liveryRallyGroup = new THREE.Group();
  if (!isOpenWheel) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const slash = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.22, 1.32),
          k === 0 ? accentMat : carbonMat,
        );
        slash.position.set(side * 1.21, (isTruck ? 0.86 : 0.56) + k * 0.14, 0.08 + k * 0.36);
        slash.rotation.x = -0.34;
        liveryRallyGroup.add(slash);
      }
    }
    const rallyHood = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.026, 0.72), accentMat);
    rallyHood.position.set(0, isTruck ? 1.24 : 0.9, -1.68);
    rallyHood.rotation.x = isTruck ? 0.09 : 0.2;
    liveryRallyGroup.add(rallyHood);
  }
  liveryRallyGroup.visible = activeLivery === 'rally-slash';
  body.add(liveryRallyGroup);

  const liveryGroups: Record<LiveryPattern, THREE.Group> = {
    clean: liveryCleanGroup,
    'racing-stripe': liveryStripeGroup,
    'rally-slash': liveryRallyGroup,
  };

  // Car-specific Engine Bay & Signature Exterior Hardware
  if (spec.bodyStyle === 'supercar') {
    const deckGlass = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.045, 1.14), glassMat);
    deckGlass.position.set(0, 1.12, 1.54);
    deckGlass.rotation.x = -0.15;
    const enginePlenum = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.12, 0.86),
      spec.engineProfile === 'v12'
        ? new THREE.MeshStandardMaterial({ color: 0xca2c20, roughness: 0.38, metalness: 0.7 })
        : carbonMat,
    );
    enginePlenum.position.set(0, 0.98, 1.52);
    body.add(deckGlass, enginePlenum);
    for (const mx of [-0.22, 0.22]) {
      const bank = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.74), titaniumMat);
      bank.position.set(mx, 1.0, 1.52);
      body.add(bank);
    }
    // Bugatti quad horseshoe grille / Pagani quad central lamp cue
    if (carId === 'bugatti') {
      const horseshoe = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 8, 18), titaniumMat);
      horseshoe.position.set(0, 0.44, frontZ + 0.01);
      body.add(horseshoe);
    }
  }
  if (spec.bodyStyle === 'hyper-ev') {
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.22, 1.38), carbonMat);
    spine.position.set(0, 1.12, 1.48);
    const spineEdge = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.024, 1.36), accentMat);
    spineEdge.position.set(0, 1.23, 1.48);
    const coreDeck = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 1.02), glassMat);
    coreDeck.position.set(0, 1.05, 1.52);
    coreDeck.rotation.x = -0.16;
    const plasmaBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.78), accentMat);
    plasmaBar.position.set(0, 0.96, 1.52);
    body.add(spine, spineEdge, coreDeck, plasmaBar);
  }
  if (spec.bodyStyle === 'prototype') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 1.56), carbonMat);
    fin.position.set(0, 1.22, 1.62);
    const scoop = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.52, 10).rotateX(Math.PI / 2), carbonMat);
    scoop.position.set(0, 1.38, 0.22);
    body.add(fin, scoop);

    if (carId === 'ultra') {
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        metalness: 0.96,
        roughness: 0.16,
      });
      // Illuminated plasma dorsal crest & roof airbox trim
      const crestGlow = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.036, 1.6), accentMat);
      crestGlow.position.set(0, 1.45, 1.62);
      const scoopTrim = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 8, 18), accentMat);
      scoopTrim.position.set(0, 1.38, -0.04);
      body.add(crestGlow, scoopTrim);

      // Sweeping twin flying buttresses with glowing cyan edges
      for (const sx of [-1, 1]) {
        const buttressCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 0.44, 1.24, 0.55),
          new THREE.Vector3(sx * 0.62, 1.12, 1.45),
          new THREE.Vector3(sx * 0.72, 0.94, 2.28),
        ]);
        const buttress = new THREE.Mesh(
          new THREE.TubeGeometry(buttressCurve, 12, 0.068, 8, false),
          paintMat,
        );
        const buttressGlow = new THREE.Mesh(
          new THREE.TubeGeometry(buttressCurve, 12, 0.024, 6, false),
          accentMat,
        );
        buttressGlow.position.y = 0.058;
        body.add(buttress, buttressGlow);

        // Twin-deck front dive-plane canards edged in glowing cyan
        for (let ci = 0; ci < 2; ci++) {
          const canard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.026, 0.48), carbonMat);
          canard.position.set(sx * 1.18, 0.34 + ci * 0.14, -2.18 + ci * 0.12);
          canard.rotation.set(0.12, sx * -0.22, sx * -0.18);
          const canardEdge = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.014, 0.04), accentMat);
          canardEdge.position.set(sx * 1.18, 0.34 + ci * 0.14, -2.41 + ci * 0.12);
          canardEdge.rotation.set(0.12, sx * -0.22, sx * -0.18);
          body.add(canard, canardEdge);
        }

        // Illuminated side venturi aero blades along both lower flanks
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.028, 2.15), accentMat);
        blade.position.set(sx * 1.16, 0.24, -0.02);
        const goldStrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 1.9), goldMat);
        goldStrip.position.set(sx * 1.15, 0.29, -0.02);
        body.add(blade, goldStrip);

        // Roof vortex generators
        const vortex = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.075, 0.22), goldMat);
        vortex.position.set(sx * 0.28, 1.32, 0.85);
        body.add(vortex);

        // Rear gold titanium vertical diffuser outer fins
        const diffFin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.28, 0.56), goldMat);
        diffFin.position.set(sx * 0.96, 0.36, 2.66);
        body.add(diffFin);
      }

      // Exposed glowing fusion reactor bay beneath smoked glass engine cover
      const coreGlass = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.04, 1.18), glassMat);
      coreGlass.position.set(0, 1.09, 1.48);
      coreGlass.rotation.x = -0.14;
      const coreCell = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.72), accentMat);
      coreCell.position.set(0, 0.96, 1.48);
      body.add(coreGlass, coreCell);
      for (const rx of [-0.32, -0.16, 0.16, 0.32]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.12, 0.78), goldMat);
        rib.position.set(rx, 0.98, 1.48);
        body.add(rib);
      }

      // Full-width razor-thin glowing plasma halo front LED lightbar
      const haloBar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.032, 0.065), accentMat);
      haloBar.position.set(0, 0.48, -2.72);
      const splitterLip = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.024, 0.05), goldMat);
      splitterLip.position.set(0, 0.21, -2.74);
      body.add(haloBar, splitterLip);

      // Rear central pulsing plasma rain light & gold trim bar
      const rainBar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.26, 0.07), accentMat);
      rainBar.position.set(0, 0.56, 2.75);
      const rearGoldBar = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.024, 0.055), goldMat);
      rearGoldBar.position.set(0, 0.48, 2.74);
      body.add(rainBar, rearGoldBar);
    }
  }
  if (spec.bodyStyle === 'muscle') {
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 1.32), paintMat);
    dome.position.set(0, 0.92, -1.48);
    const intakeLip = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.07, 0.09), carbonMat);
    intakeLip.position.set(0, 0.95, -2.14);
    const scoopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.02, 0.04), accentMat);
    scoopTrim.position.set(0, 0.99, -2.13);
    body.add(dome, intakeLip, scoopTrim);
    if (carId === 'challenger' || carId === 'mustang') {
      // Exposed V8 supercharger blower butterfly scoop protruding slightly from cowl
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.44), titaniumMat);
      blower.position.set(0, 1.0, -1.42);
      body.add(blower);
    }
    for (let li = 0; li < 4; li++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.022, 0.12), carbonMat);
      slat.position.set(0, 1.18 - li * 0.055, 1.02 + li * 0.22);
      slat.rotation.x = 0.22;
      body.add(slat);
    }
  }
  if (spec.bodyStyle === 'rally-sedan') {
    const roofScoop = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.42), carbonMat);
    roofScoop.position.set(0, 1.44, -0.34);
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.05), accentMat);
    roofTrim.position.set(0, 1.45, -0.55);
    // Hood intercooler scoop
    const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.46), carbonMat);
    hoodScoop.position.set(0, 0.94, -1.42);
    body.add(roofScoop, roofTrim, hoodScoop);

    // Night-stage auxiliary rally pod lamps mounted on nose bumper
    for (const sx of [-0.28, -0.1, 0.1, 0.28]) {
      const rallyPod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.075, 0.08, 12).rotateX(Math.PI / 2),
        headlightMat,
      );
      rallyPod.position.set(sx, 0.72, frontZ + 0.01);
      body.add(rallyPod);
    }
    for (const sx of [-1, 1]) {
      const flapF = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.03), accentMat);
      flapF.position.set(sx * 1.06, 0.24, -1.22);
      const flapR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.03), accentMat);
      flapR.position.set(sx * 1.08, 0.25, 2.08);
      body.add(flapF, flapR);
    }
  }
  if (spec.bodyStyle === 'baja' || spec.bodyStyle === 'trophy') {
    const isTrophy = spec.bodyStyle === 'trophy';
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.11, 0.18), carbonMat);
    housing.position.set(0, isTrophy ? 1.86 : 1.74, -0.58);
    body.add(housing);
    const fairingTrim = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.035, 0.05), accentMat);
    fairingTrim.position.set(0, isTrophy ? 1.86 : 1.74, -0.665);
    body.add(fairingTrim);
    const spareCount = isTrophy ? 2 : 1;
    for (let sp = 0; sp < spareCount; sp++) {
      const spare = new THREE.Mesh(buildRealisticTireGeo(isTrophy ? 0.5 : 0.45, 0.3), tireMat);
      spare.rotation.z = Math.PI / 2;
      spare.rotation.x = isTrophy ? 0.42 : 0.28;
      const sx = spareCount === 2 ? (sp === 0 ? -0.44 : 0.44) : 0;
      spare.position.set(sx, isTrophy ? 1.44 : 1.36, 1.72);
      body.add(spare);
    }
    if (isTrophy) {
      const upVec = new THREE.Vector3(0, 1, 0);
      for (const sx of [-0.62, 0.62]) {
        const startPt = new THREE.Vector3(sx, 1.66, 0.42);
        const endPt = new THREE.Vector3(sx * 1.38, 1.1, 2.38);
        const dir = new THREE.Vector3().subVectors(endPt, startPt);
        const len = dir.length();
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, len, 8), titaniumMat);
        bar.position.copy(startPt).addScaledVector(dir, 0.5);
        bar.quaternion.setFromUnitVectors(upVec, dir.normalize());
        body.add(bar);
        const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.58, 8), accentMat);
        coil.position.set(sx * 1.24, 1.02, 1.66);
        body.add(coil);
      }
      const crossBrace = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 1.52, 8).rotateZ(Math.PI / 2),
        titaniumMat,
      );
      crossBrace.position.set(0, 1.35, 1.52);
      body.add(crossBrace);
      for (const bx of [-0.62, 0.62]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.08), carbonMat);
        bracket.position.set(bx, 1.76, -0.58);
        body.add(bracket);
      }
    }
  }

  // 4. Sculpted Carbon Rear Diffuser + Strakes
  const rearZ =
    isOpenWheel
      ? 2.78
      : spec.bodyStyle === 'prototype'
      ? 2.74
      : spec.bodyStyle === 'supercar' || isEv
      ? 2.7
      : spec.bodyStyle === 'trophy'
      ? 2.66
      : spec.bodyStyle === 'baja'
      ? 2.56
      : 2.66;
  const diffW = isOpenWheel ? 1.24 : 2.18;
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(diffW, 0.26, 0.44), carbonMat);
  diffuser.position.set(0, isTruck ? 0.56 : 0.35, rearZ - 0.12);
  body.add(diffuser);
  const strakeCount = isOpenWheel ? 2 : 3;
  for (let i = -strakeCount; i <= strakeCount; i++) {
    const strake = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.5), carbonMat);
    strake.position.set(i * (isOpenWheel ? 0.25 : 0.29), isTruck ? 0.56 : 0.35, rearZ - 0.08);
    body.add(strake);
  }

  // 5. Selectable Rear Aero Spoilers ('gt' | 'twin-blade' | 'ducktail')
  const wingY =
    isOpenWheel
      ? 1.32
      : spec.bodyStyle === 'trophy'
      ? 1.66
      : spec.bodyStyle === 'baja'
      ? 1.54
      : spec.bodyStyle === 'prototype'
      ? 1.44
      : 1.48;
  const wingSpan = isOpenWheel ? 1.98 : spec.bodyStyle === 'prototype' ? 2.64 : 2.52;

  const gtSpoilerGroup = new THREE.Group();
  const wingBlade = new THREE.Mesh(buildAirfoilWingGeometry(wingSpan, 0.5, 0.09), carbonMat);
  wingBlade.position.set(0, wingY, rearZ - 0.14);
  wingBlade.rotation.x = 0.13;
  wingBlade.castShadow = castShadow;
  gtSpoilerGroup.add(wingBlade);

  for (const sx of [-1, 1]) {
    const epShape = new THREE.Shape();
    epShape.moveTo(-0.3, -0.14);
    epShape.lineTo(0.34, -0.1);
    epShape.lineTo(0.3, 0.18);
    epShape.lineTo(-0.24, 0.14);
    epShape.closePath();
    const epGeo = new THREE.ExtrudeGeometry(epShape, { depth: 0.04, bevelEnabled: false });
    epGeo.center();
    epGeo.rotateY(Math.PI / 2);
    const ep = new THREE.Mesh(epGeo, paintMat);
    ep.position.set(sx * (wingSpan * 0.5 + 0.02), wingY - 0.02, rearZ - 0.12);
    const epTrim = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.56), accentMat);
    epTrim.position.set(sx * (wingSpan * 0.5 + 0.02), wingY + 0.12, rearZ - 0.1);
    gtSpoilerGroup.add(ep, epTrim);

    const pylonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * (isOpenWheel ? 0.24 : 0.54), wingY - 0.62, rearZ - 0.26),
      new THREE.Vector3(sx * (isOpenWheel ? 0.24 : 0.54), wingY - 0.22, rearZ - 0.38),
      new THREE.Vector3(sx * (isOpenWheel ? 0.24 : 0.54), wingY + 0.04, rearZ - 0.2),
    ]);
    const pylon = new THREE.Mesh(new THREE.TubeGeometry(pylonCurve, 8, 0.038, 6, false), carbonMat);
    gtSpoilerGroup.add(pylon);
  }
  gtSpoilerGroup.visible = activeSpoiler === 'gt';
  body.add(gtSpoilerGroup);

  const twinSpoilerGroup = new THREE.Group();
  for (let b = 0; b < 2; b++) {
    const blade = new THREE.Mesh(buildAirfoilWingGeometry(wingSpan * 0.96, 0.34, 0.07), carbonMat);
    blade.position.set(0, wingY - 0.06 + b * 0.2, rearZ - 0.16 + b * 0.14);
    blade.rotation.x = 0.16 + b * 0.08;
    blade.castShadow = castShadow;
    twinSpoilerGroup.add(blade);
  }
  for (const sx of [-0.74, 0.74]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.42), carbonMat);
    upright.position.set(sx * (isOpenWheel ? 0.4 : 1), wingY - 0.18, rearZ - 0.12);
    twinSpoilerGroup.add(upright);
  }
  twinSpoilerGroup.visible = activeSpoiler === 'twin-blade';
  body.add(twinSpoilerGroup);

  const ducktailSpoilerGroup = new THREE.Group();
  const duckLip = new THREE.Mesh(new THREE.BoxGeometry(isOpenWheel ? 1.4 : 2.14, 0.22, 0.36), paintMat);
  duckLip.position.set(0, wingY - 0.36, rearZ - 0.06);
  duckLip.rotation.x = -0.38;
  duckLip.castShadow = castShadow;
  const duckGurney = new THREE.Mesh(new THREE.BoxGeometry(isOpenWheel ? 1.42 : 2.16, 0.045, 0.06), carbonMat);
  duckGurney.position.set(0, wingY - 0.24, rearZ + 0.06);
  ducktailSpoilerGroup.add(duckLip, duckGurney);
  ducktailSpoilerGroup.visible = activeSpoiler === 'ducktail';
  body.add(ducktailSpoilerGroup);

  const spoilerGroups: Record<SpoilerStyle, THREE.Group> = {
    gt: gtSpoilerGroup,
    'twin-blade': twinSpoilerGroup,
    ducktail: ducktailSpoilerGroup,
  };

  // Wingtip & shoulder vapor trail anchors
  const vaporAnchors: THREE.Object3D[] = [];
  const edgeVaporAnchors: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const tip = new THREE.Object3D();
    tip.position.set(sx * (wingSpan * 0.5 + 0.03), wingY + 0.08, rearZ + 0.18);
    body.add(tip);
    vaporAnchors.push(tip);

    const edge = new THREE.Object3D();
    edge.position.set(sx * (isOpenWheel ? 0.8 : 1.18), isTruck ? 1.0 : 0.72, 1.15);
    body.add(edge);
    edgeVaporAnchors.push(edge);
  }

  // 6. Sculpted Front Brake-Cooling Intakes + Full Multi-Section Rear Lighting
  if (!isOpenWheel) {
    for (const sx of [-0.58, 0.58]) {
      const hy = spec.bodyStyle === 'trophy' ? 0.96 : spec.bodyStyle === 'baja' ? 0.86 : 0.38;
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.42, isEv ? 0.068 : 0.095, 0.08), interiorMat);
      intake.position.set(sx, hy, frontZ + 0.05);
      intake.rotation.y = sx < 0 ? 0.18 : -0.18;
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.09), carbonMat);
      louver.position.set(sx, hy, frontZ + 0.04);
      louver.rotation.y = sx < 0 ? 0.18 : -0.18;
      body.add(intake, louver);
    }
  }

  const tailY = isOpenWheel ? 0.52 : spec.bodyStyle === 'trophy' ? 1.14 : spec.bodyStyle === 'baja' ? 1.04 : 0.82;
  const rearPanel = new THREE.Mesh(
    new THREE.BoxGeometry(isOpenWheel ? 0.64 : 1.66, isTruck ? 0.36 : 0.28, 0.14),
    carbonMat,
  );
  rearPanel.position.set(0, tailY - 0.13, rearZ - 0.02);
  body.add(rearPanel);

  if (isOpenWheel) {
    const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.07), brakeLightMat);
    rainLight.position.set(0, tailY - 0.06, rearZ + 0.04);
    body.add(rainLight);
  } else {
    // Center running tail light bar
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.54, isEv ? 0.036 : 0.044, 0.06), tailLightMat);
    tailBar.position.set(0, tailY, rearZ + 0.04);
    body.add(tailBar);

    // High-mount third brake light strip
    const centerBrake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.026, 0.04), brakeLightMat);
    centerBrake.position.set(0, tailY + 0.09, rearZ - 0.16);
    body.add(centerBrake);

    for (const sx of [-1, 1]) {
      // Dedicated brake lamp pod (flares brightly under braking)
      const brakePod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.065, 0.07), brakeLightMat);
      brakePod.position.set(sx * 0.62, tailY - 0.048, rearZ + 0.038);
      brakePod.rotation.y = sx < 0 ? -0.14 : 0.14;
      body.add(brakePod);

      // Amber outer turn signal bar
      const turnLamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.055, 0.068),
        sx < 0 ? turnLeftMat : turnRightMat,
      );
      turnLamp.position.set(sx * 0.84, tailY - 0.042, rearZ + 0.028);
      turnLamp.rotation.y = sx < 0 ? -0.18 : 0.18;
      body.add(turnLamp);

      // White inner reverse lamp
      const revLamp = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.038, 0.065), reverseLightMat);
      revLamp.position.set(sx * 0.38, tailY - 0.055, rearZ + 0.042);
      body.add(revLamp);
    }
  }

  if (!isOpenWheel) {
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.16, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x202634, roughness: 0.35, metalness: 0.25 }),
    );
    plate.position.set(0, tailY - 0.18, rearZ + 0.04);
    const plateTrim = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.042, 0.02), accentMat);
    plateTrim.position.set(0, tailY - 0.18, rearZ + 0.068);
    body.add(plate, plateTrim);
  }

  // 7. Four Selectable Heat-Blued Titanium Exhaust Layouts + Combustion Flame Plumes
  const pipeGeo = new THREE.CylinderGeometry(0.108, 0.116, 0.5, 16).rotateX(Math.PI / 2);
  const boreGeo = new THREE.CircleGeometry(0.088, 14);
  const bronzeRingGeo = new THREE.TorusGeometry(0.11, 0.015, 6, 16);
  const purpleRingGeo = new THREE.TorusGeometry(0.108, 0.016, 6, 16);
  const bluedRingGeo = new THREE.TorusGeometry(0.102, 0.02, 8, 16);

  const outerFlameGeo = new THREE.CylinderGeometry(0.26, 0.055, 3.85, 18, 12, true);
  outerFlameGeo.rotateX(-Math.PI / 2);
  outerFlameGeo.translate(0, 0, 1.92);

  const innerCoreGeo = new THREE.CylinderGeometry(0.115, 0.02, 1.72, 14, 8, true);
  innerCoreGeo.rotateX(-Math.PI / 2);
  innerCoreGeo.translate(0, 0, 0.86);

  const flameMeshes: THREE.Mesh[] = [];
  const flameMaterials: THREE.ShaderMaterial[] = [];

  const buildExhaustLayout = (style: ExhaustStyle): THREE.Group => {
    const grp = new THREE.Group();
    grp.visible = style === activeExhaust;
    const baseY = isTruck ? 0.62 : isOpenWheel ? 0.44 : 0.42;

    const specs: Array<{ x: number; y: number; z: number; yaw: number; scale: number }> =
      style === 'dual-ti'
        ? [
            { x: -0.6, y: baseY, z: rearZ + 0.04, yaw: 0, scale: 1.05 },
            { x: 0.6, y: baseY, z: rearZ + 0.04, yaw: 0, scale: 1.05 },
          ]
        : style === 'quad-sport'
        ? [
            { x: -0.58, y: baseY, z: rearZ + 0.04, yaw: 0, scale: 0.88 },
            { x: -0.26, y: baseY, z: rearZ + 0.04, yaw: 0, scale: 0.88 },
            { x: 0.26, y: baseY, z: rearZ + 0.04, yaw: 0, scale: 0.88 },
            { x: 0.58, y: baseY, z: rearZ + 0.04, yaw: 0, scale: 0.88 },
          ]
        : style === 'center-f1'
        ? [{ x: 0, y: baseY + 0.02, z: rearZ + 0.06, yaw: 0, scale: 1.24 }]
        : [
            // 'side-dump'
            { x: -1.16, y: isTruck ? 0.54 : 0.27, z: 0.84, yaw: -0.42, scale: 0.88 },
            { x: 1.16, y: isTruck ? 0.54 : 0.27, z: 0.84, yaw: 0.42, scale: 0.88 },
          ];

    for (const ex of specs) {
      const tipUnit = new THREE.Group();
      tipUnit.position.set(ex.x, ex.y, ex.z);
      tipUnit.rotation.y = ex.yaw;
      tipUnit.scale.setScalar(ex.scale);

      const pipe = new THREE.Mesh(pipeGeo, titaniumMat);
      const bronzeBand = new THREE.Mesh(bronzeRingGeo, burntBronzeMat);
      bronzeBand.position.z = 0.1;
      const purpleBand = new THREE.Mesh(purpleRingGeo, burntPurpleMat);
      purpleBand.position.z = 0.17;
      const bluedTip = new THREE.Mesh(bluedRingGeo, bluedTiMat);
      bluedTip.position.z = 0.24;
      const bore = new THREE.Mesh(boreGeo, boreGlowMat);
      bore.position.z = 0.252;
      tipUnit.add(pipe, bronzeBand, purpleBand, bluedTip, bore);

      const outerMat = createNitroFlameMaterial(spec.flameCoreColor, spec.flameOuterColor, false);
      const outerFlame = new THREE.Mesh(outerFlameGeo, outerMat);
      outerFlame.position.z = 0.2;
      outerFlame.visible = false;
      tipUnit.add(outerFlame);
      flameMeshes.push(outerFlame);
      flameMaterials.push(outerMat);

      const coreMat = createNitroFlameMaterial(spec.flameCoreColor, spec.flameOuterColor, true);
      const coreFlame = new THREE.Mesh(innerCoreGeo, coreMat);
      coreFlame.position.z = 0.22;
      coreFlame.visible = false;
      tipUnit.add(coreFlame);
      flameMeshes.push(coreFlame);
      flameMaterials.push(coreMat);

      grp.add(tipUnit);
    }
    return grp;
  };

  const exhaustGroups: Record<ExhaustStyle, THREE.Group> = {
    'dual-ti': buildExhaustLayout('dual-ti'),
    'quad-sport': buildExhaustLayout('quad-sport'),
    'center-f1': buildExhaustLayout('center-f1'),
    'side-dump': buildExhaustLayout('side-dump'),
  };
  body.add(
    exhaustGroups['dual-ti'],
    exhaustGroups['quad-sport'],
    exhaustGroups['center-f1'],
    exhaustGroups['side-dump'],
  );

  let nitroLight: THREE.PointLight | undefined;
  if (isPlayer) {
    nitroLight = new THREE.PointLight(spec.flameOuterColor, 0, 32, 1.45);
    nitroLight.position.set(0, 0.72, rearZ + 1.35);
    body.add(nitroLight);
  }

  // 7b. Widebody fender arches
  if (!isOpenWheel && spec.bodyStyle !== 'muscle' && spec.bodyStyle !== 'rally-sedan') {
    const archMat = activePaintFinish === 'matte' ? paintMat : carbonMat;
    for (const [ax, az] of [
      [-1, -1.68],
      [1, -1.68],
      [-1, 1.64],
      [1, 1.64],
    ] as Array<[number, number]>) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.075, 8, 16, Math.PI), archMat);
      arch.position.set(
        ax * (spec.bodyStyle === 'trophy' || spec.bodyStyle === 'baja' ? 1.16 : 1.06),
        0.46,
        az,
      );
      arch.rotation.set(0, Math.PI / 2, 0);
      arch.scale.set(1.04, 1.06, 1.15);
      arch.castShadow = castShadow;
      body.add(arch);
    }
  }

  // 8. REAL-WORLD PROPORTION WHEELS (with 6 selectable WheelStyles + slotted Brake Rotors)
  const wheelR =
    spec.bodyStyle === 'trophy'
      ? 0.64
      : spec.bodyStyle === 'baja'
      ? 0.54
      : isOpenWheel
      ? 0.45
      : 0.46;
  const wheelW =
    spec.bodyStyle === 'trophy'
      ? 0.5
      : spec.bodyStyle === 'baja'
      ? 0.44
      : isOpenWheel
      ? 0.44
      : 0.39;
  const trackHalf = isOpenWheel ? 1.14 : isTruck ? 1.16 : 1.13;
  const rearTrackHalf = isOpenWheel ? 1.18 : isTruck ? 1.2 : 1.17;
  const fZ = isOpenWheel ? -1.86 : -1.68;
  const rZ = isOpenWheel ? 1.72 : 1.64;

  const wheelPositions: Array<[number, number, number, boolean]> = [
    [-trackHalf, wheelR, fZ, true],
    [trackHalf, wheelR, fZ, true],
    [-rearTrackHalf, wheelR * 1.04, rZ, false],
    [rearTrackHalf, wheelR * 1.04, rZ, false],
  ];

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  const wheelStyleGroups: Record<WheelStyle, THREE.Group>[] = [];
  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const built = buildForgedWheel(
      isFront ? wheelR : wheelR * 1.04,
      isFront ? wheelW : wheelW * 1.12,
      caliperMat,
      tireMat,
      alloyMat,
      rotorMat,
      carbonMat,
      activeWheelStyle,
      castShadow,
    );
    built.pivot.position.set(wx, wy, wz);
    root.add(built.pivot);
    wheels.push(built.spin);
    wheelStyleGroups.push(built.styleGroups);
    if (isFront) frontPivots.push(built.pivot);
  }

  let underglowLight: THREE.PointLight | undefined;
  let underglowMesh: THREE.Mesh | undefined;
  if (isPlayer) {
    const ugColor = activeUnderglow ?? 0x00f5ff;
    underglowLight = new THREE.PointLight(ugColor, activeUnderglow !== null ? 2.4 : 0, 12, 1.8);
    underglowLight.position.set(0, 0.25, 0);
    body.add(underglowLight);

    const ugGeo = new THREE.PlaneGeometry(2.65, 4.95);
    ugGeo.rotateX(-Math.PI / 2);
    const ugMat = new THREE.MeshBasicMaterial({
      color: ugColor,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    underglowMesh = new THREE.Mesh(ugGeo, ugMat);
    underglowMesh.position.y = 0.078;
    underglowMesh.visible = activeUnderglow !== null;
    root.add(underglowMesh);
  }

  return {
    root,
    body,
    wheels,
    frontPivots,
    flameMeshes,
    flameMaterials,
    tailLightMat,
    brakeLightMat,
    turnLeftMat,
    turnRightMat,
    reverseLightMat,
    headlightMat,
    boreGlowMat,
    nitroLight,
    paintMaterials: [paintMat],
    glassMaterials: [glassMat],
    rimMaterials: [alloyMat],
    caliperMaterials: [caliperMat],
    wheelStyleGroups,
    exhaustGroups,
    spoilerGroups,
    liveryGroups,
    steeringWheelMesh,
    interiorGroup,
    vaporAnchors,
    edgeVaporAnchors,
    underglowLight,
    underglowMesh,
  };
}
