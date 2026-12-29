import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { MapConfig } from '../maps';
import { buildRoadSurfaceAndDetails, RoadWetnessHandle } from '../roadSurface';
import { createCausticWaterMaterial, createGodRayMaterial } from '../shaders';
import { GameTextures } from '../textures';
import { TrackData } from '../track';
import { TimeOfDay, WeatherType } from '../types';
import { buildMotorsportGantry } from '../worldProps';

/**
 * Soft, balanced automotive reflection environment (avoids RoomEnvironment's 10x HDR light boxes
 * that cause specular & bloom whiteouts on real GPUs).
 */
export function createSoftAutoEnvScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1c2434);

  const skyBand = new THREE.Mesh(
    new THREE.SphereGeometry(20, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x3b4c68, side: THREE.BackSide }),
  );
  envScene.add(skyBand);

  const warmStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 4),
    new THREE.MeshBasicMaterial({ color: 0xa89278, side: THREE.DoubleSide }),
  );
  warmStrip.position.set(-6, 8, 5);
  warmStrip.lookAt(0, 0, 0);
  envScene.add(warmStrip);

  const coolStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 4),
    new THREE.MeshBasicMaterial({ color: 0x6b8aa8, side: THREE.DoubleSide }),
  );
  coolStrip.position.set(7, 7, -6);
  coolStrip.lookAt(0, 0, 0);
  envScene.add(coolStrip);

  const groundBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 28),
    new THREE.MeshBasicMaterial({ color: 0x262022, side: THREE.DoubleSide }),
  );
  groundBounce.rotation.x = -Math.PI / 2;
  groundBounce.position.y = -4;
  envScene.add(groundBounce);

  return envScene;
}

export interface EffectiveAtmosphere {
  effectiveWeather: 'clear' | 'sandstorm' | 'rain' | 'snow';
  weatherGripMult: number;
  sunDir: [number, number, number];
  skyTopColor: number;
  skyMidColor: number;
  skyHorizonColor: number;
  skySunColor: number;
  fogColor: number;
  fogDensity: number;
  sandFogColor: number;
  sandFogOpacity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  sunLightColor: number;
  sunLightIntensity: number;
}

export function resolveEffectiveAtmosphere(
  cfg: MapConfig,
  tod: TimeOfDay,
  weather: WeatherType,
): EffectiveAtmosphere {
  const effectiveWeather: 'clear' | 'sandstorm' | 'rain' | 'snow' =
    weather === 'auto' ? cfg.defaultWeather : weather;
  const weatherGripMult =
    effectiveWeather === 'snow'
      ? 0.8
      : effectiveWeather === 'rain'
      ? 0.85
      : effectiveWeather === 'sandstorm'
      ? 0.94
      : 1.0;

  let sunDir: [number, number, number] = [...cfg.sunDir];
  let skyTopColor = cfg.skyTopColor;
  let skyMidColor = cfg.skyMidColor;
  let skyHorizonColor = cfg.skyHorizonColor;
  let skySunColor = cfg.skySunColor;
  let fogColor = cfg.fogColor;
  let fogDensity = cfg.fogDensity;
  let sandFogColor = cfg.sandFogColor;
  let sandFogOpacity = cfg.sandFogOpacity;
  let hemiSkyColor = cfg.hemiSkyColor;
  let hemiGroundColor = cfg.hemiGroundColor;
  let hemiIntensity = cfg.hemiIntensity;
  let sunLightColor = cfg.sunLightColor;
  let sunLightIntensity = cfg.sunLightIntensity;

  if (tod === 'dawn') {
    sunDir = [0.64, 0.24, -0.72];
    skyTopColor = 0x1b2b5c;
    skyMidColor = 0x6274a8;
    skyHorizonColor = 0xe8a58c;
    skySunColor = 0xffd7b0;
    fogColor = 0xc9968c;
    hemiSkyColor = 0x8aa2d8;
    hemiGroundColor = 0x6b4b46;
    hemiIntensity = 0.48;
    sunLightColor = 0xffc49c;
    sunLightIntensity = 1.06;
  } else if (tod === 'noon') {
    sunDir = [-0.22, 0.78, -0.58];
    skyTopColor = 0x1555ab;
    skyMidColor = 0x66a8e8;
    skyHorizonColor = 0xd6d2c8;
    skySunColor = 0xf8f0dc;
    fogColor = 0xd2c4b4;
    hemiSkyColor = 0x8bc0f4;
    hemiGroundColor = 0x8f6b54;
    hemiIntensity = 0.5;
    sunLightColor = 0xf5e9d4;
    sunLightIntensity = 1.22;
  } else if (tod === 'sunset') {
    sunDir = [-0.72, 0.19, -0.66];
    skyTopColor = 0x1b1d45;
    skyMidColor = 0x6b4875;
    skyHorizonColor = 0xe8895c;
    skySunColor = 0xffc278;
    fogColor = 0xc47e65;
    hemiSkyColor = 0x8c70a8;
    hemiGroundColor = 0x613d32;
    hemiIntensity = 0.45;
    sunLightColor = 0xffab6e;
    sunLightIntensity = 1.12;
  } else if (tod === 'night') {
    sunDir = [-0.45, 0.34, -0.82];
    skyTopColor = 0x070b18;
    skyMidColor = 0x152246;
    skyHorizonColor = 0x2e3b63;
    skySunColor = 0x7da2e0;
    fogColor = 0x141b30;
    fogDensity = Math.max(fogDensity, 0.0024);
    sandFogColor = 0x2a395c;
    hemiSkyColor = 0x4b6ba8;
    hemiGroundColor = 0x1d1a26;
    hemiIntensity = 0.52;
    sunLightColor = 0x8aaee8;
    sunLightIntensity = 0.92;
  }

  if (effectiveWeather === 'sandstorm') {
    fogDensity = Math.max(fogDensity, 0.0033);
    sandFogOpacity = Math.max(sandFogOpacity, 0.52);
  } else if (effectiveWeather === 'rain') {
    fogDensity = Math.max(fogDensity, 0.0027);
    sunLightIntensity *= 0.88;
  } else if (effectiveWeather === 'snow') {
    fogDensity = Math.max(fogDensity, 0.0028);
    sandFogColor = 0xb5c6d9;
    sandFogOpacity = Math.max(sandFogOpacity, 0.32);
  } else if (effectiveWeather === 'clear') {
    sandFogOpacity = Math.min(sandFogOpacity, 0.16);
  }

  return {
    effectiveWeather,
    weatherGripMult,
    sunDir,
    skyTopColor,
    skyMidColor,
    skyHorizonColor,
    skySunColor,
    fogColor,
    fogDensity,
    sandFogColor,
    sandFogOpacity,
    hemiSkyColor,
    hemiGroundColor,
    hemiIntensity,
    sunLightColor,
    sunLightIntensity,
  };
}

export function buildTrackAndRiverWorld(
  track: TrackData,
  textures: GameTextures,
  worldGroup: THREE.Group,
  sunDir: THREE.Vector3,
  isSoftwareGl: boolean,
  waterMaterials: THREE.ShaderMaterial[],
  beaconMaterials: THREE.MeshStandardMaterial[],
  godRayMaterials: THREE.ShaderMaterial[],
  roadHandlesOut: RoadWetnessHandle[],
  enableReflector = true,
): Map<number, THREE.Object3D> {
  const cfg = track.mapConfig;
  const blockadeMeshes = new Map<number, THREE.Object3D>();
  const roadSurface = buildRoadSurfaceAndDetails(track, textures, worldGroup, isSoftwareGl);
  for (const h of roadSurface.handles) roadHandlesOut.push(h);
  for (const bm of roadSurface.beaconMaterials) beaconMaterials.push(bm);

  worldGroup.add(buildMotorsportGantry(track, isSoftwareGl));

  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.barrier,
    roughness: 0.78,
    metalness: 0.08,
  });

  for (const rv of track.rivers) {
    const rGroup = new THREE.Group();
    rGroup.position.set(rv.x, 0, rv.z);
    rGroup.rotation.y = Math.atan2(-rv.tx, -rv.tz);

    const bedGeo = new THREE.PlaneGeometry(rv.riverSpan, rv.riverWidth + 1.6);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMat = new THREE.MeshStandardMaterial({
      color: cfg.waterDeepColor,
      roughness: 0.9,
      metalness: 0.0,
    });
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.position.y = 0.06;
    rGroup.add(bed);

    if (!isSoftwareGl && enableReflector) {
      const mirrorGeo = new THREE.PlaneGeometry(rv.riverSpan, rv.riverWidth);
      const mirror = new Reflector(mirrorGeo, {
        clipBias: 0.003,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x457387,
      });
      mirror.name = 'river-reflector';
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.y = 0.14;
      rGroup.add(mirror);
    }

    const waterGeo = new THREE.PlaneGeometry(rv.riverSpan, rv.riverWidth, 32, 12);
    const waterMat = createCausticWaterMaterial(sunDir, !isSoftwareGl, {
      deep: cfg.waterDeepColor,
      shallow: cfg.waterShallowColor,
      sky: cfg.waterSkyColor,
    });
    waterMaterials.push(waterMat);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0.18;
    rGroup.add(waterMesh);

    const guideMat = new THREE.MeshStandardMaterial({
      color: 0x00f5d4,
      emissive: 0x00e5c3,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    const pylonSteelMat = new THREE.MeshStandardMaterial({
      color: 0x262b36,
      metalness: 0.85,
      roughness: 0.3,
    });
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.2, 8), pylonSteelMat);
      pylon.position.set(rv.gapCenterLat + side * (rv.gapHalfWidth - 0.1), 1.1, 0);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), guideMat);
      cap.position.set(rv.gapCenterLat + side * (rv.gapHalfWidth - 0.1), 2.35, 0);
      rGroup.add(pylon, cap);
    }

    const rayMat = createGodRayMaterial(cfg.skySunColor, 0.085);
    godRayMaterials.push(rayMat);
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 16, 62, 14, 1, true), rayMat);
    ray.position.set(rv.gapCenterLat, 26, -6);
    ray.rotation.set(0.38, 0, -0.45);
    rGroup.add(ray);

    worldGroup.add(rGroup);

    for (const blk of rv.blockades) {
      const bGroup = new THREE.Group();
      bGroup.position.set(blk.x, 0, blk.z);
      bGroup.rotation.y = Math.atan2(-blk.tx, -blk.tz);

      const width = blk.halfWidth * 2;
      const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.65, blk.halfDepth * 2), barrierMat);
      base.position.y = 0.36;
      base.castShadow = !isSoftwareGl;
      base.receiveShadow = true;
      bGroup.add(base);

      const top = new THREE.Mesh(new THREE.BoxGeometry(width, 0.95, blk.halfDepth * 1.15), barrierMat);
      top.position.y = 1.08;
      top.castShadow = !isSoftwareGl;
      top.receiveShadow = true;
      bGroup.add(top);

      const beaconCount = Math.max(2, Math.floor(width / 3.4));
      for (let i = 0; i < beaconCount; i++) {
        const bx = -blk.halfWidth + (width / (beaconCount + 1)) * (i + 1);
        const bMat = new THREE.MeshStandardMaterial({
          color: 0xffaa00,
          emissive: 0xff6b00,
          emissiveIntensity: 2.6,
        });
        beaconMaterials.push(bMat);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), bMat);
        lamp.position.set(bx, 1.82, 0);
        bGroup.add(lamp);
      }

      worldGroup.add(bGroup);
      blockadeMeshes.set(blk.id, bGroup);
    }
  }

  if (cfg.hasOceanShelf) {
    const oceanGeo = new THREE.PlaneGeometry(520, 920, 36, 36);
    const oceanMat = createCausticWaterMaterial(sunDir, true, {
      deep: cfg.oceanColor,
      shallow: cfg.waterShallowColor,
      sky: cfg.waterSkyColor,
    });
    waterMaterials.push(oceanMat);
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.set(cfg.center.x + 365, -0.45, cfg.center.z);
    worldGroup.add(oceanMesh);
  }

  return blockadeMeshes;
}
