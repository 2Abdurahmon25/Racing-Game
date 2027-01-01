import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  Effect,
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

const SPEED_OPTICS_FRAGMENT = /* glsl */ `
uniform float uRadialBlur;
uniform float uHeatHaze;
uniform float uDofStrength;
uniform float uTime;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 centered = uv - vec2(0.5);
  float dist = length(centered);

  // Subtle heat haze UV distortion strongest near lower-mid asphalt horizon
  vec2 hazeUv = uv;
  if (uHeatHaze > 0.001) {
    float horizonBand = smoothstep(0.05, 0.45, uv.y) * smoothstep(0.95, 0.42, uv.y);
    float wave = sin(uv.y * 42.0 - uTime * 7.5 + sin(uv.x * 16.0 + uTime * 3.1)) * 0.0014 * uHeatHaze * horizonBand;
    hazeUv.x = clamp(uv.x + wave, 0.001, 0.999);
    hazeUv.y = clamp(uv.y + wave * 0.45, 0.001, 0.999);
  }

  vec4 col = texture2D(inputBuffer, hazeUv);

  // Radial speed blur during nitro / high velocity
  if (uRadialBlur > 0.001) {
    float edgeMask = smoothstep(0.18, 0.72, dist);
    vec2 dir = centered * (uRadialBlur * 0.018 * edgeMask);
    vec4 acc = col * 0.40;
    acc += texture2D(inputBuffer, clamp(hazeUv - dir * 0.35, 0.001, 0.999)) * 0.22;
    acc += texture2D(inputBuffer, clamp(hazeUv - dir * 0.70, 0.001, 0.999)) * 0.20;
    acc += texture2D(inputBuffer, clamp(hazeUv - dir * 1.05, 0.001, 0.999)) * 0.18;
    col = mix(col, acc, 0.78);
  }

  // Lightweight horizon depth-of-field soften
  if (uDofStrength > 0.001) {
    float blurBand = smoothstep(0.32, 0.96, uv.y) * uDofStrength * 0.0018;
    if (blurBand > 0.0001) {
      vec4 dofAcc = col * 0.50;
      dofAcc += texture2D(inputBuffer, clamp(hazeUv + vec2(blurBand, 0.0), 0.001, 0.999)) * 0.125;
      dofAcc += texture2D(inputBuffer, clamp(hazeUv - vec2(blurBand, 0.0), 0.001, 0.999)) * 0.125;
      dofAcc += texture2D(inputBuffer, clamp(hazeUv + vec2(0.0, blurBand), 0.001, 0.999)) * 0.125;
      dofAcc += texture2D(inputBuffer, clamp(hazeUv - vec2(0.0, blurBand), 0.001, 0.999)) * 0.125;
      col = mix(col, dofAcc, 0.6);
    }
  }

  outputColor = col;
}
`;

export class SpeedOpticsEffect extends Effect {
  constructor() {
    super('SpeedOpticsEffect', SPEED_OPTICS_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['uRadialBlur', new THREE.Uniform(0)],
        ['uHeatHaze', new THREE.Uniform(0)],
        ['uDofStrength', new THREE.Uniform(0.22)],
        ['uTime', new THREE.Uniform(0)],
      ]),
    });
  }

  public setParams(radialBlur: number, heatHaze: number, dofStrength: number, timeSec: number): void {
    (this.uniforms.get('uRadialBlur') as THREE.Uniform<number>).value = Math.max(0, Math.min(1.5, radialBlur));
    (this.uniforms.get('uHeatHaze') as THREE.Uniform<number>).value = Math.max(0, Math.min(1.5, heatHaze));
    (this.uniforms.get('uDofStrength') as THREE.Uniform<number>).value = Math.max(0, Math.min(1, dofStrength));
    (this.uniforms.get('uTime') as THREE.Uniform<number>).value = timeSec;
  }
}

export function getTierPixelRatio(tier: ResolvedQualityTier, isSoftwareGl = false): number {
  if (isSoftwareGl) return 1;
  const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  if (tier === 'high') return Math.min(nativeDpr, 2);
  if (tier === 'medium') return Math.min(nativeDpr, 1.25);
  return 1;
}

export interface PostFxHandle {
  composer: EffectComposer;
  bloomEffect: BloomEffect;
  vignetteEffect: VignetteEffect;
  speedOpticsEffect: SpeedOpticsEffect;
  setQuality: (tier: ResolvedQualityTier) => void;
  setBloomIntensity: (intensity: number) => void;
  setSpeedOptics: (radialBlur: number, heatHaze: number, dofStrength: number, timeSec: number) => void;
  setSize: (width: number, height: number) => void;
  render: () => void;
  dispose: () => void;
}

/**
 * Tiered pmndrs/postprocessing pipeline:
 * - high: HalfFloatType composer with SpeedOptics + mipmap Bloom + Vignette + SMAA + ACES Filmic
 * - medium: HalfFloatType composer with lighter Bloom + Vignette + ACES Filmic (SMAA & DoF off)
 * - low: bypasses the HalfFloat composer entirely and renders directly to the backbuffer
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

  const speedOpticsEffect = new SpeedOpticsEffect();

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

  const highPass = new EffectPass(
    camera,
    speedOpticsEffect,
    bloomEffect,
    vignetteEffect,
    smaaEffect,
    toneMappingEffect,
  );
  const mediumBloomEffect = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    mipmapBlur: true,
    luminanceThreshold: 1.08,
    intensity: 0.22,
  });
  const mediumVignetteEffect = new VignetteEffect({
    darkness: 0.26,
    offset: 0.4,
  });
  const mediumToneMappingEffect = new ToneMappingEffect({
    mode: ToneMappingMode.ACES_FILMIC,
  });
  const mediumPass = new EffectPass(
    camera,
    mediumBloomEffect,
    mediumVignetteEffect,
    mediumToneMappingEffect,
  );
  composer.addPass(highPass);
  composer.addPass(mediumPass);

  let currentTier: ResolvedQualityTier = initialTier;

  const setQuality = (tier: ResolvedQualityTier): void => {
    currentTier = tier;
    if (tier === 'high') {
      highPass.enabled = true;
      mediumPass.enabled = false;
      bloomEffect.intensity = 0.42;
      vignetteEffect.darkness = 0.34;
      renderer.toneMapping = THREE.NoToneMapping;
    } else if (tier === 'medium') {
      highPass.enabled = false;
      mediumPass.enabled = true;
      mediumBloomEffect.intensity = 0.22;
      mediumVignetteEffect.darkness = 0.26;
      speedOpticsEffect.setParams(0, 0, 0, 0);
      renderer.toneMapping = THREE.NoToneMapping;
    } else {
      // Bypass all fullscreen post-processing passes & HalfFloat bandwidth on low tier
      highPass.enabled = false;
      mediumPass.enabled = false;
      bloomEffect.intensity = 0.0;
      mediumBloomEffect.intensity = 0.0;
      vignetteEffect.darkness = 0.0;
      mediumVignetteEffect.darkness = 0.0;
      speedOpticsEffect.setParams(0, 0, 0, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
    }
  };

  setQuality(initialTier);

  return {
    composer,
    bloomEffect,
    vignetteEffect,
    speedOpticsEffect,
    setQuality,
    setBloomIntensity: (intensity: number) => {
      const clamped = Math.max(0, Math.min(2, intensity));
      bloomEffect.intensity = clamped;
      mediumBloomEffect.intensity = clamped * 0.55;
    },
    setSpeedOptics: (radialBlur: number, heatHaze: number, dofStrength: number, timeSec: number) => {
      if (currentTier !== 'high') {
        speedOpticsEffect.setParams(0, 0, 0, timeSec);
        return;
      }
      speedOpticsEffect.setParams(radialBlur, heatHaze, dofStrength, timeSec);
    },
    setSize: (width: number, height: number) => {
      composer.setSize(Math.max(1, width), Math.max(1, height));
    },
    render: () => {
      if (currentTier === 'low') {
        renderer.render(scene, camera);
        return;
      }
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
