import * as THREE from 'three';

/**
 * Salmon Drift — Atmospheric Sky System
 * -------------------------------------
 * A single-pass procedural sky dome that replaces the old flat three-stop gradient with:
 *
 *  • Rayleigh/Mie inspired scattering gradient whose hue is driven by sun elevation,
 *    so dawn, noon, sunset and night all read as distinct lighting conditions.
 *  • An HDR sun disc + corona that feeds the bloom pass (the sun actually glows).
 *  • Moon disc with a soft blue halo for night racing.
 *  • A twinkling star field with a faint galactic band.
 *  • Drifting cumulus clouds with sun-side silver lining and a self-shadow term.
 *  • Aerial-perspective haze band that fuses the dome into the terrain horizon.
 *
 * Output is linear HDR so the EffectComposer's OutputPass performs the single
 * tone-mapping step (no double tone-mapping).
 */

export interface SkyPalette {
  topColor?: number;
  midColor?: number;
  horizonColor?: number;
  sunColor?: number;
  cloudLitColor?: number;
  cloudShadeColor?: number;
}

export interface SkyDomeUniforms {
  uSunDir: { value: THREE.Vector3 };
  uMoonDir: { value: THREE.Vector3 };
  uTime: { value: number };
  uTopColor: { value: THREE.Color };
  uMidColor: { value: THREE.Color };
  uHorizonColor: { value: THREE.Color };
  uSunColor: { value: THREE.Color };
  uCloudLit: { value: THREE.Color };
  uCloudShade: { value: THREE.Color };
  uNight: { value: number };
  uCloudCover: { value: number };
  uCloudSpeed: { value: number };
  uHaze: { value: number };
  uSunIntensity: { value: number };
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = wp.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * wp;
    gl_Position.z = gl_Position.w; // push to far plane
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  precision highp float;

  varying vec3 vWorldDir;

  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uTime;
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShade;
  uniform float uNight;
  uniform float uCloudCover;
  uniform float uCloudSpeed;
  uniform float uHaze;
  uniform float uSunIntensity;

  // ---------------------------------------------------------------- hashing
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 5; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.03 + vec2(11.3, 7.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);
    float h = d.y;
    float sunDot = dot(d, sunDir);
    float sunUp = clamp(sunDir.y, 0.0, 1.0);

    // ---------------------------------------------------------- base gradient
    float elev = pow(clamp(h, 0.0, 1.0), 0.46);
    vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.30, elev));
    sky = mix(sky, uTopColor, smoothstep(0.22, 0.92, elev));

    // Rayleigh-style forward scattering: the sky warms toward the sun's azimuth
    // and near the horizon, exactly as it does during golden hour.
    float azimuthWarm = pow(max(sunDot, 0.0), 2.2);
    float lowBand = 1.0 - smoothstep(0.0, 0.55, elev);
    sky += uHorizonColor * azimuthWarm * lowBand * 0.34;
    sky += uSunColor * pow(max(sunDot, 0.0), 5.0) * 0.10 * lowBand;

    // ------------------------------------------------------------- the sun
    float sunVisible = smoothstep(-0.06, 0.05, sunDir.y);
    float disc = smoothstep(0.99955, 0.99985, sunDot);
    float corona = pow(max(sunDot, 0.0), 320.0) * 2.4
                 + pow(max(sunDot, 0.0), 42.0) * 0.42
                 + pow(max(sunDot, 0.0), 8.0) * 0.10;
    sky += uSunColor * corona * sunVisible * uSunIntensity;
    sky += uSunColor * disc * 34.0 * sunVisible;

    // ------------------------------------------------------------- clouds
    float cloudMask = 0.0;
    if (h > 0.004) {
      vec2 cuv = d.xz / (h + 0.16);
      vec2 drift = vec2(uTime * uCloudSpeed * 0.55, uTime * uCloudSpeed * 0.22);
      vec2 p = cuv * 0.85 + drift;

      float base = fbm(p);
      float detail = fbm(p * 2.7 + vec2(4.7, -2.3));
      float shape = base * 0.78 + detail * 0.22;

      float coverLo = 0.50 - uCloudCover * 0.26;
      float coverHi = 0.80 - uCloudCover * 0.10;
      cloudMask = smoothstep(coverLo, coverHi, shape);

      // fade clouds into the horizon so they never form a hard edge
      cloudMask *= smoothstep(0.004, 0.10, h);
      cloudMask *= 1.0 - smoothstep(0.62, 1.0, h) * 0.55;

      if (cloudMask > 0.002) {
        // sample toward the sun to fake self-shadowing / silver lining
        vec2 sunOff = normalize(sunDir.xz + vec2(0.0001, 0.0001)) * 0.10;
        float lit = fbm((cuv + sunOff) * 0.85 + drift);
        float silver = clamp(0.55 + (base - lit) * 6.0, 0.0, 1.0);

        vec3 cloudCol = mix(uCloudShade, uCloudLit, silver);
        // tops catch the sun, bases stay cool
        float topLight = smoothstep(0.25, 0.95, h);
        cloudCol = mix(cloudCol * 0.82, cloudCol * 1.18, topLight);
        cloudCol += uSunColor * pow(max(sunDot, 0.0), 10.0) * silver * 0.55;

        // atmospheric perspective: distant clouds melt into the horizon tint
        cloudCol = mix(cloudCol, uHorizonColor * 1.02, (1.0 - smoothstep(0.0, 0.28, h)) * 0.45);
        sky = mix(sky, cloudCol, cloudMask * 0.94);
      }
    }

    // ------------------------------------------------------------- stars
    if (uNight > 0.002 && h > -0.02) {
      vec3 sp = d * 190.0;
      vec3 cell = floor(sp);
      float starSeed = hash13(cell);
      float star = smoothstep(0.9965, 1.0, starSeed);
      float twinkle = 0.55 + 0.45 * sin(uTime * 2.2 + starSeed * 87.0);
      float horizonFade = smoothstep(-0.02, 0.30, h);
      sky += vec3(0.86, 0.92, 1.0) * star * twinkle * uNight * horizonFade * (1.0 - cloudMask) * 2.4;

      // faint galactic band
      float band = exp(-pow((dot(d, normalize(vec3(0.35, 0.55, -0.75)))) * 3.4, 2.0));
      float dust = fbm(d.xz * 6.0 + 3.0);
      sky += vec3(0.32, 0.38, 0.55) * band * dust * uNight * 0.22 * (1.0 - cloudMask);
    }

    // ------------------------------------------------------------- moon
    float moonDot = dot(d, normalize(uMoonDir));
    float moonDisc = smoothstep(0.99935, 0.99972, moonDot);
    float moonHalo = pow(max(moonDot, 0.0), 90.0);
    sky += vec3(0.92, 0.95, 1.0) * moonDisc * 3.4 * uNight;
    sky += vec3(0.42, 0.56, 0.86) * moonHalo * 0.55 * uNight;

    // ------------------------------------------------------------- horizon
    float haze = exp(-max(h, 0.0) * 6.5);
    sky = mix(sky, uHorizonColor * 1.06, haze * uHaze);

    // below the horizon: ground haze, never pure black
    float below = smoothstep(0.0, -0.14, h);
    sky = mix(sky, uHorizonColor * 0.28, below * 0.9);

    gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
  }
`;

export function createSkyDomeMaterial(
  sunDir: THREE.Vector3,
  palette?: SkyPalette,
): THREE.ShaderMaterial {
  const uniforms: SkyDomeUniforms = {
    uSunDir: { value: sunDir.clone().normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.35, 0.62, -0.7).normalize() },
    uTime: { value: 0 },
    uTopColor: { value: new THREE.Color(palette?.topColor ?? 0x165ab8) },
    uMidColor: { value: new THREE.Color(palette?.midColor ?? 0x69b2f0) },
    uHorizonColor: { value: new THREE.Color(palette?.horizonColor ?? 0xffc69e) },
    uSunColor: { value: new THREE.Color(palette?.sunColor ?? 0xfff0c4) },
    uCloudLit: { value: new THREE.Color(palette?.cloudLitColor ?? 0xfff3e2) },
    uCloudShade: { value: new THREE.Color(palette?.cloudShadeColor ?? 0x6d7d9c) },
    uNight: { value: 0 },
    uCloudCover: { value: 0.52 },
    uCloudSpeed: { value: 0.012 },
    uHaze: { value: 0.38 },
    uSunIntensity: { value: 1 },
  };

  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [uniform: string]: THREE.IUniform },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: false,
  });
}

/**
 * Derives the night factor and cloud cover for a given time-of-day / weather pair so the
 * sky dome, stars and moon stay in sync with the scene lighting.
 */
export function resolveSkyState(
  timeOfDay: 'auto' | 'dawn' | 'noon' | 'sunset' | 'night',
  weather: 'clear' | 'sandstorm' | 'rain' | 'snow',
): { night: number; cloudCover: number; haze: number; sunIntensity: number } {
  const night = timeOfDay === 'night' ? 1 : timeOfDay === 'sunset' ? 0.18 : timeOfDay === 'dawn' ? 0.1 : 0;
  let cloudCover = 0.52;
  let haze = 0.38;
  let sunIntensity = 1;

  if (weather === 'sandstorm') {
    cloudCover = 0.78;
    haze = 0.85;
    sunIntensity = 0.35;
  } else if (weather === 'rain') {
    cloudCover = 0.86;
    haze = 0.72;
    sunIntensity = 0.45;
  } else if (weather === 'snow') {
    cloudCover = 0.72;
    haze = 0.78;
    sunIntensity = 0.55;
  } else if (timeOfDay === 'night') {
    cloudCover = 0.42;
  }

  return { night, cloudCover, haze, sunIntensity };
}
