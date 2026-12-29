import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { GraphicsQuality } from '../types';

export type ResolvedQualityTier = 'low' | 'medium' | 'high';

export interface PostFxHandle {
  composer: EffectComposer;
  bloomEffect: BloomEffect;
  vignetteEffect: VignetteEffect;
  setQuality: (tier: ResolvedQualityTier) => void;
  setBloomIntensity: (intensity: number) => void;
  setSize: (width: number, height: number) => void;
  render: () => void;
  dispose: () => void;
}

/**
 * Merged pmndrs/postprocessing pipeline using HalfFloatType buffers,
 * fullscreen triangle EffectPass, BloomEffect, SMAAEffect, VignetteEffect,
 * and ACES_FILMIC ToneMappingEffect.
 */
export function createPostProcessingPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  initialTier: ResolvedQualityTier,
): PostFxHandle {
  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
  });

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomEffect = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    mipmapBlur: true,
    luminanceThreshold: 1.02,
    intensity: 0.42,
  });

  const smaaEffect = new SMAAEffect();
  const vignetteEffect = new VignetteEffect({
    darkness: 0.34,
    offset: 0.38,
  });
  const toneMappingEffect = new ToneMappingEffect({
    mode: ToneMappingMode.ACES_FILMIC,
  });

  const effectPass = new EffectPass(
    camera,
    bloomEffect,
    vignetteEffect,
    smaaEffect,
    toneMappingEffect,
  );
  composer.addPass(effectPass);

  const setQuality = (tier: ResolvedQualityTier): void => {
    if (tier === 'high') {
      bloomEffect.intensity = 0.42;
      vignetteEffect.darkness = 0.34;
    } else if (tier === 'medium') {
      bloomEffect.intensity = 0.24;
      vignetteEffect.darkness = 0.26;
    } else {
      bloomEffect.intensity = 0.0;
      vignetteEffect.darkness = 0.16;
    }
  };

  setQuality(initialTier);

  return {
    composer,
    bloomEffect,
    vignetteEffect,
    setQuality,
    setBloomIntensity: (intensity: number) => {
      bloomEffect.intensity = Math.max(0, Math.min(2, intensity));
    },
    setSize: (width: number, height: number) => {
      composer.setSize(Math.max(1, width), Math.max(1, height));
    },
    render: () => {
      composer.render();
    },
    dispose: () => {
      composer.dispose();
    },
  };
}

/**
 * Hysteresis controller for Auto graphics quality tiering.
 * Prevents flickering by requiring sustained slow frames to step down
 * and sustained fast frames to step back up.
 */
export class AutoQualityController {
  private currentTier: ResolvedQualityTier;
  private slowAccumSec = 0;
  private fastAccumSec = 0;

  constructor(isSoftwareGl: boolean, preference: GraphicsQuality = 'auto') {
    if (preference !== 'auto') {
      this.currentTier = preference;
    } else {
      this.currentTier = isSoftwareGl ? 'low' : 'high';
    }
  }

  public getTier(): ResolvedQualityTier {
    return this.currentTier;
  }

  public setPreference(preference: GraphicsQuality, isSoftwareGl: boolean): ResolvedQualityTier {
    this.slowAccumSec = 0;
    this.fastAccumSec = 0;
    this.currentTier = preference === 'auto' ? (isSoftwareGl ? 'low' : 'high') : preference;
    return this.currentTier;
  }

  public update(
    dt: number,
    frameTimeMs: number,
    preference: GraphicsQuality,
    isSoftwareGl: boolean,
    targetFrameMs = 16.67,
  ): ResolvedQualityTier | null {
    if (preference !== 'auto' || isSoftwareGl) return null;

    const slowThreshold = Math.max(24, targetFrameMs * 1.55);
    const recoverThreshold = Math.max(15.5, targetFrameMs * 1.03);

    if (frameTimeMs > slowThreshold) {
      this.slowAccumSec += dt;
      this.fastAccumSec = 0;
      if (this.slowAccumSec >= 2.2) {
        this.slowAccumSec = 0;
        if (this.currentTier === 'high') {
          this.currentTier = 'medium';
          return this.currentTier;
        }
        if (this.currentTier === 'medium') {
          this.currentTier = 'low';
          return this.currentTier;
        }
      }
    } else if (frameTimeMs < recoverThreshold) {
      this.fastAccumSec += dt;
      this.slowAccumSec = 0;
      if (this.fastAccumSec >= 5.0) {
        this.fastAccumSec = 0;
        if (this.currentTier === 'low') {
          this.currentTier = 'medium';
          return this.currentTier;
        }
        if (this.currentTier === 'medium') {
          this.currentTier = 'high';
          return this.currentTier;
        }
      }
    } else {
      this.slowAccumSec = Math.max(0, this.slowAccumSec - dt * 0.5);
      this.fastAccumSec = Math.max(0, this.fastAccumSec - dt * 0.5);
    }

    return null;
  }
}
