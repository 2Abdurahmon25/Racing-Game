import * as THREE from 'three';

/**
 * Sky dome shader with biome-configurable atmospheric gradient, Mie scattering glow,
 * bright glowing sun disc, and dynamic drifting volumetric clouds.
 */
export function createSkyDomeMaterial(
  sunDir: THREE.Vector3,
  palette?: {
    topColor?: number;
    midColor?: number;
    horizonColor?: number;
    sunColor?: number;
  },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(palette?.topColor ?? 0x165ab8) },
      uMidColor: { value: new THREE.Color(palette?.midColor ?? 0x69b2f0) },
      uHorizonColor: { value: new THREE.Color(palette?.horizonColor ?? 0xffc69e) },
      uSunColor: { value: new THREE.Color(palette?.sunColor ?? 0xfff0c4) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;

      float skyHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
          mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float skyFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * skyNoise(p);
          p = m * p * 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        vec3 sDir = normalize(uSunDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.3, h));
        col = mix(col, uTopColor, smoothstep(0.24, 0.88, h));

        float sunDot = max(0.0, dot(d, sDir));
        col += uSunColor * pow(sunDot, 6.5) * 0.28;
        col += vec3(0.78, 0.70, 0.58) * pow(sunDot, 52.0) * 0.42;
        col += vec3(0.88, 0.80, 0.66) * smoothstep(0.9968, 0.9993, sunDot);

        if (d.y > 0.025) {
          vec2 uvC = d.xz / (d.y + 0.16);
          vec2 drift = vec2(uTime * 0.012, uTime * 0.004);
          float n1 = skyFbm(uvC * 1.15 + drift);
          float n2 = skyFbm(uvC * 2.6 - drift * 0.7 + vec2(3.1, -1.7));
          float cloudDensity = smoothstep(0.46, 0.78, n1 * 0.76 + n2 * 0.24);
          cloudDensity *= smoothstep(0.025, 0.18, d.y) * smoothstep(0.98, 0.35, h);

          float litSample = skyFbm(uvC * 1.15 + drift + sDir.xz * 0.09);
          float silver = clamp(1.0 - (litSample - n1) * 4.2, 0.28, 1.0);
          vec3 shadowCloud = mix(vec3(0.38, 0.42, 0.54), uHorizonColor * 0.58, 0.25);
          vec3 brightCloud = mix(vec3(0.74, 0.71, 0.66), uSunColor * 0.78, pow(sunDot, 2.0) * 0.5);
          vec3 cloudCol = mix(shadowCloud, brightCloud, silver);
          cloudCol += uSunColor * pow(sunDot, 5.0) * 0.22 * (1.0 - cloudDensity * 0.4);

          col = mix(col, cloudCol, cloudDensity * 0.82);

          float cirrus = smoothstep(0.58, 0.88, skyFbm(uvC * vec2(0.7, 2.4) + drift * 0.45));
          col = mix(col, uHorizonColor * 0.96, cirrus * 0.14 * smoothstep(0.08, 0.35, d.y));
        }

        float haze = exp(-max(0.0, d.y) * 9.5);
        col = mix(col, uHorizonColor * 0.94, haze * 0.54);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Animated desert oasis / coastal water shader featuring dual-layer shimmering water caustics,
 * Fresnel sky reflection, flowing current ripples, and bank foam.
 */
export function createCausticWaterMaterial(
  sunDir: THREE.Vector3,
  semiTransparent: boolean,
  colors?: { deep?: number; shallow?: number; sky?: number },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uDeepColor: { value: new THREE.Color(colors?.deep ?? 0x0c6b8a) },
      uShallowColor: { value: new THREE.Color(colors?.shallow ?? 0x28c7cf) },
      uSkyColor: { value: new THREE.Color(colors?.sky ?? 0x9bd7ff) },
      uOpacity: { value: semiTransparent ? 0.72 : 0.88 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float w1 = sin(pos.x * 0.45 + uTime * 2.4) * 0.055;
        float w2 = cos(pos.y * 0.65 - uTime * 1.9) * 0.04;
        pos.z += w1 + w2;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(vec3(
          -cos(pos.x * 0.45 + uTime * 2.4) * 0.09,
          1.0,
          sin(pos.y * 0.65 - uTime * 1.9) * 0.08
        ));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float voronoi(vec2 x) {
        vec2 n = floor(x);
        vec2 f = fract(x);
        float md = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = vec2(hash(n + g), hash(n + g + vec2(17.3, 4.1)));
            o = 0.5 + 0.42 * sin(uTime * 1.8 + 6.2831 * o);
            vec2 r = g + o - f;
            float d = dot(r, r);
            md = min(md, d);
          }
        }
        return sqrt(md);
      }

      void main() {
        vec2 flowUv = vUv * vec2(14.0, 4.5) + vec2(uTime * 0.36, 0.0);
        float c1 = voronoi(flowUv);
        float c2 = voronoi(flowUv * 1.65 - vec2(uTime * 0.26, uTime * 0.14));
        float caustics = pow(clamp((c1 + c2) * 0.55, 0.0, 1.0), 3.1) * 2.1;

        // Multi-directional fine capillary ripples for lifelike flowing river surface
        float rA = wNoise(vWorldPos.xz * 0.42 + vec2(uTime * 1.15, -uTime * 0.38));
        float rB = wNoise(vWorldPos.xz * 0.85 - vec2(uTime * 0.72, uTime * 0.65));
        float ripple = (rA * 0.6 + rB * 0.4) * 2.0 - 1.0;

        float edgeDist = min(vUv.y, 1.0 - vUv.y);
        float shallowMask = 1.0 - smoothstep(0.0, 0.34, edgeDist);
        float foamNoise = wNoise(vec2(vUv.x * 38.0 + uTime * 1.8, vUv.y * 12.0));
        float bankFoam = (1.0 - smoothstep(0.0, 0.115, edgeDist + foamNoise * 0.032))
          * (0.62 + 0.38 * sin(vUv.x * 58.0 + uTime * 4.2));
        float crestFoam = smoothstep(0.72, 0.94, rA * 0.55 + rB * 0.45) * 0.18;

        vec3 baseCol = mix(uDeepColor, uShallowColor, shallowMask * 0.8 + 0.2);
        baseCol += vec3(0.42, 0.88, 0.98) * caustics * (0.5 + shallowMask * 0.55);

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vNormalW + vec3(caustics * 0.12 - 0.06 + ripple * 0.16, 0.0, (c1 - c2) * 0.16 + ripple * 0.14));
        float fresnel = pow(1.0 - max(0.0, dot(V, N)), 3.0);
        // Canyon-tinted sky mirror reflection (warm sandstone cliffs + cool zenith)
        vec3 canyonTint = vec3(0.68, 0.46, 0.34);
        vec3 reflCol = mix(uSkyColor * 0.9, canyonTint, clamp(1.0 - V.y * 1.8, 0.0, 0.55));
        baseCol = mix(baseCol, reflCol, fresnel * 0.68);

        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(0.0, dot(N, H)), 92.0);
        baseCol += vec3(0.88, 0.78, 0.64) * spec * 0.48;

        float totalFoam = clamp(bankFoam + crestFoam, 0.0, 1.0);
        baseCol = mix(baseCol, vec3(0.78, 0.83, 0.86), totalFoam * 0.76);
        gl_FragColor = vec4(baseCol, clamp(uOpacity + fresnel * 0.22 + totalFoam * 0.28, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Volumetric-style additive sun shaft light cone shader.
 */
export function createGodRayMaterial(color = 0xffe4b8, opacity = 0.09): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      void main() {
        vUv = uv;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;

      float grHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        float vertical = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
        float edge = pow(abs(vNormalV.z), 1.8);
        // Procedural cliff-shadow streaks carving crepuscular shafts through dusty canyon air
        float shafts = 0.55 + 0.45 * sin(vUv.x * 28.0 + uTime * 0.25) * cos(vUv.x * 13.0 - uTime * 0.15);
        float dustMotes = smoothstep(0.86, 0.99, grHash(floor(vUv * vec2(42.0, 96.0) + vec2(0.0, uTime * 2.2))));
        float alpha = vertical * edge * shafts * (uOpacity + dustMotes * 0.045);
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
}

/**
 * Ground-hugging animated windblown desert sand-fog veil shader.
 * Sweeps translucent wind-carved sand curtains laterally across terrain and track curves
 * without blocking visibility of the car or road lines.
 */
export function createSandFogMaterial(color = 0xf2a57a, opacity = 0.28): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uWorldOffset: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform vec2 uWorldOffset;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float sHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float sNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
          mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float sFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.86, 0.5, -0.5, 0.86);
        for (int i = 0; i < 4; i++) {
          v += a * sNoise(p);
          p = rot * p * 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        // World-space drifting sand gusts (long wind-carved sand curtains sweeping laterally)
        vec2 worldXZ = vWorldPos.xz;
        vec2 gustUv = worldXZ * vec2(0.014, 0.046) + vec2(-uTime * 0.62, uTime * 0.18);
        float w1 = sFbm(gustUv);
        float w2 = sFbm(gustUv * 2.1 - vec2(uTime * 0.95, 2.7));
        float streaks = smoothstep(0.30, 0.74, w1 * 0.62 + w2 * 0.38);

        vec2 centered = (vUv - 0.5) * 2.0;
        float r = length(centered);
        float radialMask = smoothstep(1.0, 0.35, r);
        float nearCarClear = smoothstep(0.02, 0.095, r);

        float alpha = streaks * radialMask * (0.22 + 0.78 * nearCarClear) * uOpacity;
        if (alpha < 0.008) discard;

        vec3 col = mix(uColor * 0.94, uColor * 1.26, w2);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.64));
      }
    `,
  });
}

/**
 * Super-realistic volumetric combustion afterburner fire shader:
 * - Calibrated HDR blackbody palette so overlap NEVER clips to flat solid white cones!
 * - Ragged swirling FBM flame tongues with translucent cutouts along tail & perimeter
 * - Crisp tight blue-violet Mach diamond shock rings confined strictly near exhaust nozzle
 */
export function createNitroFlameMaterial(
  coreColor: number,
  outerColor: number,
  isInnerCore = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uCore: { value: new THREE.Color(coreColor) },
      uOuter: { value: new THREE.Color(outerColor) },
      uIsCore: { value: isInnerCore ? 1.0 : 0.0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uIsCore;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec3 p = position;
        float distNorm = 1.0 - uv.y; // 0 = exhaust nozzle, 1 = tail tip
        float turbAmp = mix(0.28, 0.055, uIsCore) * smoothstep(0.06, 0.92, distNorm) * uIntensity;
        float waveA = sin(uTime * 74.0 - distNorm * 16.0 + position.x * 9.0);
        float waveB = cos(uTime * 61.0 - distNorm * 13.0 + position.y * 8.0);
        p.x += waveA * turbAmp;
        p.y += waveB * turbAmp * 0.9;
        // Organic turbulent flame flutter along plume
        float billow = 1.0 + sin(distNorm * 3.14159) * (0.34 + 0.22 * sin(uTime * 48.0 - distNorm * 6.0)) * uIntensity;
        p.x *= billow;
        p.y *= billow;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uCore;
      uniform vec3 uOuter;
      uniform float uIsCore;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      float fHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float fNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
          mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fFbm(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 4; i++) {
          v += a * fNoise(p);
          p *= 2.15;
          a *= 0.48;
        }
        return v;
      }

      void main() {
        float y = vUv.y; // 1 = exhaust nozzle throat, 0 = ragged flame tip
        float downstream = 1.0 - y;

        // Cylindrical volumetric edge softness so cones never look rigid
        vec3 V = normalize(vViewPos);
        float rim = abs(dot(normalize(vNormalV), V));
        float volMask = pow(clamp(rim, 0.0, 1.0), mix(1.85, 1.25, uIsCore));

        // High-velocity domain-warped combustion turbulence for real licking flame tongues
        vec2 baseUv = vec2(vUv.x * 8.5, downstream * 5.2 - uTime * 13.5);
        float warp = fNoise(baseUv * 1.4 + vec2(0.0, uTime * 4.0)) * 0.42;
        float turb = fFbm(baseUv + vec2(warp, -warp * 0.6));
        float fineLicks = fNoise(baseUv * 2.8 - vec2(warp * 0.8, uTime * 18.0));
        float combined = turb * 0.68 + fineLicks * 0.32;

        // Crisp translucent flame tongue cutout: opens dark transparent pockets inside outer flame!
        float tongueCut = smoothstep(mix(0.38, 0.24, uIsCore), mix(0.84, 0.68, uIsCore), combined + smoothstep(0.55, 0.98, y) * 0.35);

        // Dual supersonic Mach shock-diamond pressure rings with crisp harmonic snap
        float shockPrimary = pow(0.5 + 0.5 * cos(downstream * 30.0 - uTime * 30.0), 6.0);
        float shockHarmonic = pow(0.5 + 0.5 * cos(downstream * 18.0 - uTime * 22.0 + 1.1), 4.0);
        float machDiamonds = (shockPrimary + shockHarmonic * 0.45) * smoothstep(0.62, 0.04, downstream);

        float tipFade = smoothstep(0.05, 0.64 + combined * 0.26, y);
        float nozzleBlend = smoothstep(1.0, 0.92, y);
        float axialFade = tipFade * nozzleBlend;

        float fireDensity = axialFade * volMask * tongueCut * 1.28;
        fireDensity += machDiamonds * volMask * mix(0.16, 0.85, uIsCore);

        // Rich high-contrast HDR combustion ramp (deep ember -> molten orange -> solar gold -> cyan-blue plasma)
        vec3 deepCrimson = vec3(0.95, 0.12, 0.02);
        vec3 moltenOrange = mix(vec3(1.32, 0.38, 0.04), uOuter * 1.25, 0.42);
        vec3 amberGold = vec3(1.48, 0.82, 0.18);
        vec3 nozzleBlue = mix(vec3(0.32, 0.82, 1.65), uCore * 1.35, 0.48);

        float heatZone = smoothstep(0.14, 0.72, y + combined * 0.22);
        vec3 col = mix(deepCrimson, moltenOrange, heatZone);
        col = mix(col, amberGold, smoothstep(0.5, 0.94, y) * 0.86);

        // Focused cyan-white plasma throat & shock-diamond peaks for cinema-grade afterburner bloom
        float blueZone = smoothstep(0.7, 0.98, y) * uIsCore + machDiamonds * 0.62 * uIsCore;
        col = mix(col, nozzleBlue, clamp(blueZone, 0.0, 0.94));

        if (uIsCore > 0.5) {
          col = mix(moltenOrange, amberGold, smoothstep(0.28, 0.78, y));
          col = mix(col, nozzleBlue, clamp(smoothstep(0.62, 0.96, y) * 0.84 + machDiamonds * 0.58, 0.0, 0.95));
        }

        // High-energy HDR bloom emission
        float strengthScale = mix(1.75, 2.25, uIsCore);
        float alpha = clamp(fireDensity * uIntensity * strengthScale, 0.0, 0.98);
        if (alpha < 0.012) discard;

        // Blazing white-cyan hot filament down center axis
        float coreGlow = pow(clamp(rim, 0.0, 1.0), 4.5) * smoothstep(0.35, 1.0, y) * (1.85 + machDiamonds * 0.55);
        col += vec3(0.95, 0.96, 1.0) * coreGlow * uIntensity;

        // Subtle outer fiery ember halo near tip
        float halo = pow(1.0 - rim, 2.0) * (1.0 - uIsCore) * axialFade * 0.45;
        col += vec3(1.2, 0.36, 0.04) * halo * uIntensity;

        gl_FragColor = vec4(col * alpha * 1.85, alpha);
      }
    `,
  });
}

/**
 * Expanding radial water shockwave & froth ripple material for river entries & rooster-tail wakes.
 */
export function createSplashRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0.9 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float rippleMod = sin(ang * 14.0 + uProgress * 8.0) * 0.03;
        float ring1 = exp(-pow((r - (0.35 + uProgress * 0.55) + rippleMod) / 0.085, 2.0));
        float ring2 = exp(-pow((r - (0.18 + uProgress * 0.42)) / 0.06, 2.0)) * 0.65;
        float foamMask = (ring1 + ring2) * smoothstep(1.0, 0.72, r) * (1.0 - uProgress);
        vec3 col = mix(vec3(0.42, 0.80, 0.92), vec3(0.78, 0.86, 0.89), ring1);
        float alpha = clamp(foamMask * uOpacity, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Injects Fresnel rim lighting and backlit Subsurface Scattering (SSS) directly
 * into a standard/physical PBR material using onBeforeCompile.
 */
export function applyFresnelAndSSS(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  options: {
    rimColor?: number;
    rimPower?: number;
    rimStrength?: number;
    sssColor?: number;
    sssStrength?: number;
    sunDir?: THREE.Vector3;
  },
): void {
  const rimCol = new THREE.Color(options.rimColor ?? 0xffe0b5);
  const rimPower = options.rimPower ?? 3.2;
  const rimStrength = options.rimStrength ?? 0.5;
  const sssCol = new THREE.Color(options.sssColor ?? 0xff9a52);
  const sssStrength = options.sssStrength ?? 0.0;
  const sunDir = (options.sunDir ?? new THREE.Vector3(0.45, 0.65, -0.55)).clone().normalize();

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimPower = { value: rimPower };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uSssColor = { value: sssCol };
    shader.uniforms.uSssStrength = { value: sssStrength };
    shader.uniforms.uSunDirW = { value: sunDir };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRimWorldPos;
         varying vec3 vRimWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 rimWp = modelMatrix * vec4(transformed, 1.0);
         vRimWorldPos = rimWp.xyz;
         vRimWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uRimColor;
         uniform float uRimPower;
         uniform float uRimStrength;
         uniform vec3 uSssColor;
         uniform float uSssStrength;
         uniform vec3 uSunDirW;
         varying vec3 vRimWorldPos;
         varying vec3 vRimWorldNormal;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 _vDir = normalize(cameraPosition - vRimWorldPos);
         vec3 _nDir = normalize(vRimWorldNormal);
         float _fresnel = pow(1.0 - max(0.0, dot(_vDir, _nDir)), uRimPower);
         gl_FragColor.rgb += uRimColor * _fresnel * uRimStrength;
         if (uSssStrength > 0.001) {
           float _back = pow(clamp(dot(-_vDir, normalize(uSunDirW)), 0.0, 1.0), 2.5);
           float _wrap = clamp(0.45 - dot(_nDir, normalize(uSunDirW)), 0.0, 1.0);
           gl_FragColor.rgb += uSssColor * (_back * 0.8 + _wrap * 0.35) * uSssStrength;
         }
         #include <dithering_fragment>`,
      );
  };
  material.customProgramCacheKey = () =>
    `fr_${rimCol.getHexString()}_${sssStrength.toFixed(2)}_${rimPower.toFixed(1)}`;
}

/**
 * Volumetric FBM explosion fireball & billowing soot smoke sphere shader (Technique #6).
 * Evolves from bright molten ember core (progress ~ 0) into churning dark smoke cloud (progress -> 1).
 */
export function createVolumetricSmokeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uIsFire: { value: 1.0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uProgress;
      varying vec3 vNormalW;
      varying vec3 vLocalPos;
      varying vec3 vViewDir;

      float vsHash(vec3 p) {
        return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
      }

      void main() {
        vLocalPos = position;
        float billow = sin(position.x * 5.0 + uTime * 8.0) * cos(position.y * 4.5 - uTime * 6.0) * sin(position.z * 5.2 + uTime * 5.0);
        vec3 displaced = position * (1.0 + billow * (0.14 + uProgress * 0.22));
        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uProgress;
      uniform float uIsFire;
      varying vec3 vNormalW;
      varying vec3 vLocalPos;
      varying vec3 vViewDir;

      float sHash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float sNoise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(sHash2(i), sHash2(i + vec2(1.0, 0.0)), u.x),
          mix(sHash2(i + vec2(0.0, 1.0)), sHash2(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float sFbm2(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 4; i++) {
          v += a * sNoise2(p);
          p *= 2.08;
          a *= 0.48;
        }
        return v;
      }

      void main() {
        float ndotv = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
        float softEdge = pow(ndotv, 1.35);

        vec2 pUv = vLocalPos.xy * 1.9 + vec2(vLocalPos.z * 0.9, -uTime * 1.4 - uProgress * 2.2);
        float n = sFbm2(pUv);
        float density = smoothstep(0.28 + uProgress * 0.24, 0.85, n + ndotv * 0.42);

        float heat = clamp((1.0 - uProgress * 1.45) * uIsFire * (0.45 + n * 0.9), 0.0, 1.0);
        vec3 darkSoot = vec3(0.11, 0.10, 0.12);
        vec3 warmSmoke = vec3(0.32, 0.26, 0.22);
        vec3 ember = vec3(1.15, 0.34, 0.04);
        vec3 hotCore = vec3(1.45, 0.92, 0.32);

        vec3 col = mix(darkSoot, warmSmoke, n * 0.75);
        col = mix(col, ember, smoothstep(0.2, 0.65, heat));
        col = mix(col, hotCore, smoothstep(0.65, 1.0, heat) * ndotv);

        float fade = (1.0 - smoothstep(0.55, 1.0, uProgress)) * smoothstep(0.0, 0.08, uProgress);
        float alpha = clamp(softEdge * density * fade * 0.92, 0.0, 0.92);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Subtle edge-only radial motion blur ShaderPass (Technique #10).
 * Keeps the central hero car 100% razor sharp while gently smearing fast near-edge periphery.
 */
export function createRadialMotionBlurShader() {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uBlurAmount: { value: 0.0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uBlurAmount;
      uniform vec2 uCenter;
      varying vec2 vUv;

      void main() {
        vec2 toCenter = vUv - uCenter;
        float dist = length(toCenter * vec2(1.0, 0.85));
        // Dead-zone keeps the car & center horizon razor sharp!
        float edgeMask = smoothstep(0.30, 0.82, dist);
        float strength = uBlurAmount * edgeMask * 0.018;

        if (strength < 0.0004) {
          gl_FragColor = texture2D(tDiffuse, vUv);
          return;
        }

        vec2 dir = normalize(toCenter + vec2(0.00001)) * strength;
        vec4 sum = texture2D(tDiffuse, vUv) * 0.34;
        sum += texture2D(tDiffuse, vUv - dir * 0.45) * 0.22;
        sum += texture2D(tDiffuse, vUv - dir * 0.95) * 0.16;
        sum += texture2D(tDiffuse, vUv - dir * 1.45) * 0.12;
        sum += texture2D(tDiffuse, vUv - dir * 2.0) * 0.09;
        sum += texture2D(tDiffuse, vUv - dir * 2.6) * 0.07;
        gl_FragColor = sum;
      }
    `,
  };
}

/**
 * Filmic color grading ShaderPass (Technique #11):
 * Warm sunlit highlights, cool shaded troughs, deep S-curve contrast, subtle edge vignette,
 * and delicate animated film grain — tuned for eye comfort without washing out highlights.
 */
export function createColorGradingShader() {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0.0 },
      uGrain: { value: 0.018 },
      uVignette: { value: 0.24 },
      uWarmth: { value: 1.0 },
      uAberration: { value: 0.0016 },
      uSaturation: { value: 1.12 },
      uContrast: { value: 1.06 },
      uResolution: { value: new THREE.Vector2(1280, 720) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uGrain;
      uniform float uVignette;
      uniform float uWarmth;
      uniform float uAberration;
      uniform float uSaturation;
      uniform float uContrast;
      uniform vec2 uResolution;
      varying vec2 vUv;

      float cgHash(vec2 p) {
        return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main() {
        vec2 uv = vUv;
        vec2 centered = uv - 0.5;
        float r2 = dot(centered, centered);

        // Lens-style chromatic aberration: strongest toward the frame edges.
        vec2 caDir = centered * uAberration * (0.35 + r2 * 2.4);
        vec3 col;
        col.r = texture2D(tDiffuse, uv + caDir).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - caDir).b;

        // --- split toning: cool shadows, warm highlights -------------------
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 coolShadow = vec3(0.90, 0.97, 1.10);
        vec3 warmLight = vec3(1.09, 1.02, 0.93);
        vec3 grade = mix(coolShadow, warmLight, smoothstep(0.10, 0.78, lum));
        col *= mix(vec3(1.0), grade, uWarmth * 0.8);

        // --- contrast S-curve ------------------------------------------------
        col = clamp(col, 0.0, 1.0);
        col = mix(col, col * col * (3.0 - 2.0 * col), uContrast - 1.0 + 0.28);

        // --- saturation ------------------------------------------------------
        float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(l2), col, uSaturation);

        // --- filmic shoulder -------------------------------------------------
        col = col / (1.0 + col * 0.14);

        // --- vignette (aspect-corrected) -------------------------------------
        vec2 vUV = centered * vec2(uResolution.x / uResolution.y, 1.0);
        float vig = 1.0 - smoothstep(0.55, 1.35, length(vUV)) * uVignette;
        col *= vig;

        // --- grain, stronger in the mid-tones -------------------------------
        float grain = (cgHash(uv * uResolution * 0.62 + fract(uTime * 1.7)) - 0.5);
        col += grain * uGrain * (1.0 - abs(l2 * 2.0 - 1.0) * 0.6);

        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }
    `,
  };
}
