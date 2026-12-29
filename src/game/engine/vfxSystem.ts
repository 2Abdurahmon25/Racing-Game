import * as THREE from 'three';

export const PUFF_POOL_SIZE = 96;
export const SKID_POOL_SIZE = 160;
export const DEBRIS_POOL_SIZE = 36;
export const SPARK_POOL_SIZE = 64;
export const VAPOR_POOL_SIZE = 110;

export interface PuffParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

export interface DebrisChunk {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  sx: number;
  sy: number;
  sz: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

export interface SplashRing {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  life: number;
  maxLife: number;
  baseScale: number;
}

export interface SkidMark {
  x: number;
  z: number;
  yaw: number;
  life: number;
  maxLife: number;
}

export interface VolumetricBlast {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

export interface SparkStreak {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  life: number;
  maxLife: number;
}

export interface VaporSegment {
  mx: number;
  my: number;
  mz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  sx: number;
  sy: number;
  sz: number;
  life: number;
  maxLife: number;
  baseOpacity: number;
}


