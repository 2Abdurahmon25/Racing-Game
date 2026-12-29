import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

export interface GameTextures {
  sand: PbrTextureSet;
  road: PbrTextureSet;
  rock: PbrTextureSet;
  carbon: {
    map: THREE.CanvasTexture;
    normalMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  };
  carPaint: {
    normalMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
    aoMap: THREE.CanvasTexture;
  };
  tireTread: {
    normalMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  };
  barrier: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  brakeRotor: {
    map: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  };
  dashboard: THREE.CanvasTexture;
  broadleaf: THREE.CanvasTexture;
  wheatCrop: THREE.CanvasTexture;
  wildflower: THREE.CanvasTexture;
  stormGrate: THREE.CanvasTexture;
  manhole: THREE.CanvasTexture;
  laneArrow: THREE.CanvasTexture;
  concreteWeathered: THREE.CanvasTexture;
  stoneMasonry: THREE.CanvasTexture;
  signs: {
    speed: THREE.CanvasTexture;
    curve: THREE.CanvasTexture;
    crossing: THREE.CanvasTexture;
    highway: THREE.CanvasTexture;
    clearance: THREE.CanvasTexture;
  };
  disposeAll: () => void;
}

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function tileableFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let val = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    val += amp * tileableValueNoise(u * p, v * p, p, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return val / norm;
}

function heightToNormalCanvas(
  heights: Float32Array,
  size: number,
  strength: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const sample = (x: number, y: number) =>
    heights[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const t = sample(x, y - 1);
      const b = sample(x, y + 1);
      let nx = (l - r) * strength;
      let ny = (t - b) * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function configureTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildSandSet(size: number, anisotropy: number): PbrTextureSet {
  const heights = new Float32Array(size * size);
  const albedoC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const aoC = document.createElement('canvas');
  albedoC.width = roughC.width = aoC.width = size;
  albedoC.height = roughC.height = aoC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const oCtx = aoC.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const oImg = oCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = tileableFbm(u, v, 4, 4, 17);
      const n2 = tileableFbm(u, v, 11, 3, 53);
      const grain = hash2D(x, y, 101);
      // Wind ripples: noise-warped so they never read as a repeating corduroy
      const warp = tileableFbm(u, v, 3, 2, 29) * 2.4;
      const ripple = 0.5 + 0.5 * Math.sin((u * 9 + v * 5 + warp + n * 1.6) * Math.PI * 2);
      const h = ripple * 0.26 + n * 0.44 + n2 * 0.2 + grain * 0.1;
      heights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      // Warm coral-salmon sunlit desert sand palette
      const lum = 0.82 + h * 0.22;
      aImg.data[idx] = Math.min(255, Math.round(228 * lum + grain * 10));
      aImg.data[idx + 1] = Math.min(255, Math.round(158 * lum + grain * 8));
      aImg.data[idx + 2] = Math.min(255, Math.round(128 * lum + grain * 6));
      aImg.data[idx + 3] = 255;

      // Roughness: quartz sparkle on crests, matte in troughs
      const rv = Math.round(188 + (1 - ripple) * 52 - grain * 24);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(120, Math.min(255, rv));
      rImg.data[idx + 3] = 255;

      // Ambient occlusion: soft darkening in dune troughs
      const ov = Math.round(165 + h * 90);
      oImg.data[idx] = oImg.data[idx + 1] = oImg.data[idx + 2] = Math.max(120, Math.min(255, ov));
      oImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  oCtx.putImageData(oImg, 0, 0);
  const normC = heightToNormalCanvas(heights, size, 3.2);

  return {
    map: configureTex(albedoC, 65, 65, true, anisotropy),
    normalMap: configureTex(normC, 65, 65, false, anisotropy),
    roughnessMap: configureTex(roughC, 65, 65, false, anisotropy),
    aoMap: configureTex(aoC, 65, 65, false, anisotropy),
  };
}

function buildRoadSet(size: number, anisotropy: number): PbrTextureSet {
  const heights = new Float32Array(size * size);
  const albedoC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const aoC = document.createElement('canvas');
  albedoC.width = roughC.width = aoC.width = size;
  albedoC.height = roughC.height = aoC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const oCtx = aoC.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const oImg = oCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;

      // Clean neutral multi-scale crushed aggregate — macro patches, cracks, wheel wear,
      // and biome edge creep are injected procedurally in world space so ZERO tiling shows.
      const grit = hash2D(x, y, 223);
      const chip = hash2D(Math.floor(x / 2), Math.floor(y / 2), 487);
      const fine = tileableFbm(u, v, 32, 2, 311);
      const med = tileableFbm(u, v, 12, 3, 77);
      const microPore = grit < 0.08 ? -0.28 : chip > 0.90 ? 0.24 : 0;

      // Occasional pale quartz / dark basalt stone flecks for crisp close-up realism
      const quartz = chip > 0.92 ? 26 : 0;
      const basalt = chip < 0.09 ? -18 : 0;

      const h = Math.max(0, Math.min(1, fine * 0.42 + med * 0.28 + grit * 0.30 + microPore));
      heights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const base = 76 + med * 20 + fine * 14 + grit * 16 + quartz + basalt;
      aImg.data[idx] = Math.max(24, Math.min(255, Math.round(base * 1.01)));
      aImg.data[idx + 1] = Math.max(24, Math.min(255, Math.round(base)));
      aImg.data[idx + 2] = Math.max(24, Math.min(255, Math.round(base * 1.02)));
      aImg.data[idx + 3] = 255;

      // Dry aggregate roughness: matte binder (206..244) with slightly smoother exposed stone tips
      const rv = 226 - (quartz > 0 ? 34 : 0) + (basalt < 0 ? 14 : 0) + (grit - 0.5) * 26 - med * 14;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(150, Math.min(255, Math.round(rv)));
      rImg.data[idx + 3] = 255;

      // Micro-crevice ambient occlusion between stones
      const ov = 188 + h * 67;
      oImg.data[idx] = oImg.data[idx + 1] = oImg.data[idx + 2] = Math.max(120, Math.min(255, Math.round(ov)));
      oImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  oCtx.putImageData(oImg, 0, 0);
  const normC = heightToNormalCanvas(heights, size, 1.45);

  return {
    map: configureTex(albedoC, 4, 4, true, anisotropy),
    normalMap: configureTex(normC, 4, 4, false, anisotropy),
    roughnessMap: configureTex(roughC, 4, 4, false, anisotropy),
    aoMap: configureTex(aoC, 4, 4, false, anisotropy),
  };
}

function buildRockSet(size: number, anisotropy: number): PbrTextureSet {
  const heights = new Float32Array(size * size);
  const albedoC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const aoC = document.createElement('canvas');
  albedoC.width = roughC.width = aoC.width = size;
  albedoC.height = roughC.height = aoC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const oCtx = aoC.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const oImg = oCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = tileableFbm(u, v, 4, 4, 53);
      const strata = 0.5 + 0.5 * Math.sin((v * 9 + warp * 1.1) * Math.PI * 2);
      const detail = tileableFbm(u, v, 8, 3, 97);
      const cracks = Math.abs(tileableFbm(u, v, 5, 3, 131) - 0.5) < 0.03 ? -0.35 : 0;
      const h = Math.max(0, Math.min(1, strata * 0.5 + detail * 0.5 + cracks));
      heights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const r = 138 + strata * 68 + detail * 28 + cracks * 90;
      const g = 78 + strata * 42 + detail * 18 + cracks * 55;
      const b = 52 + strata * 26 + detail * 12 + cracks * 35;

      aImg.data[idx] = Math.max(25, Math.min(255, Math.round(r)));
      aImg.data[idx + 1] = Math.max(18, Math.min(255, Math.round(g)));
      aImg.data[idx + 2] = Math.max(14, Math.min(255, Math.round(b)));
      aImg.data[idx + 3] = 255;

      const rv = 190 + (1 - h) * 58;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(140, Math.min(255, Math.round(rv)));
      rImg.data[idx + 3] = 255;

      const ov = 130 + h * 125;
      oImg.data[idx] = oImg.data[idx + 1] = oImg.data[idx + 2] = Math.max(70, Math.min(255, Math.round(ov)));
      oImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  oCtx.putImageData(oImg, 0, 0);
  const normC = heightToNormalCanvas(heights, size, 4.2);

  return {
    map: configureTex(albedoC, 2, 2, true, anisotropy),
    normalMap: configureTex(normC, 2, 2, false, anisotropy),
    roughnessMap: configureTex(roughC, 2, 2, false, anisotropy),
    aoMap: configureTex(aoC, 2, 2, false, anisotropy),
  };
}

function buildCarbonFiberSet(size: number, anisotropy: number) {
  const heights = new Float32Array(size * size);
  const albedoC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  albedoC.width = roughC.width = size;
  albedoC.height = roughC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const cell = 8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const lx = (x % cell) / cell;
      const ly = (y % cell) / cell;
      const twill = ((cx + cy) % 4) < 2;
      const fiber = twill ? Math.sin(lx * Math.PI) : Math.sin(ly * Math.PI);
      const h = 0.2 + fiber * 0.8;
      heights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const tone = twill ? 28 + fiber * 36 : 16 + fiber * 24;
      aImg.data[idx] = aImg.data[idx + 1] = Math.round(tone);
      aImg.data[idx + 2] = Math.round(tone + 4);
      aImg.data[idx + 3] = 255;

      const rv = twill ? 78 + (1 - fiber) * 52 : 120 + (1 - fiber) * 52;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.round(rv);
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normC = heightToNormalCanvas(heights, size, 3.0);

  return {
    map: configureTex(albedoC, 6, 6, true, anisotropy),
    normalMap: configureTex(normC, 6, 6, false, anisotropy),
    roughnessMap: configureTex(roughC, 6, 6, false, anisotropy),
  };
}

function buildBarrierTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d4d7dc';
  ctx.fillRect(0, 0, 256, 128);

  // Grime & concrete speckles
  for (let i = 0; i < 650; i++) {
    const x = hash2D(i, 1, 9) * 256;
    const y = hash2D(i, 2, 9) * 128;
    const a = 0.08 + hash2D(i, 3, 9) * 0.14;
    ctx.fillStyle = `rgba(40,42,48,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // High-vis diagonal orange/white chevron warning band
  ctx.fillStyle = '#ff5400';
  ctx.fillRect(0, 14, 256, 48);
  ctx.fillStyle = '#fff5ea';
  for (let x = -64; x < 320; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 62);
    ctx.lineTo(x + 28, 62);
    ctx.lineTo(x + 56, 14);
    ctx.lineTo(x + 28, 14);
    ctx.closePath();
    ctx.fill();
  }

  // Bottom concrete splash darkening
  const grad = ctx.createLinearGradient(0, 80, 0, 128);
  grad.addColorStop(0, 'rgba(30,28,26,0)');
  grad.addColorStop(1, 'rgba(30,28,26,0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 80, 256, 48);

  return configureTex(c, 2, 1, true, anisotropy);
}

function buildContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(18, 10, 8, 0.72)');
  grad.addColorStop(0.55, 'rgba(18, 10, 8, 0.36)');
  grad.addColorStop(1, 'rgba(18, 10, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCarPaintSet(size: number, anisotropy: number) {
  const heights = new Float32Array(size * size);
  const roughC = document.createElement('canvas');
  const aoC = document.createElement('canvas');
  roughC.width = aoC.width = size;
  roughC.height = aoC.height = size;
  const rCtx = roughC.getContext('2d')!;
  const oCtx = aoC.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const oImg = oCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size; // wraps around body cross-section (0.5 = top crown)
      const v = y / size; // 0 (front nose) -> 1 (rear tail)

      // Subtle automotive metallic flake shimmer
      const flake = hash2D(x, y, 409) * 0.08;

      // Realistic shut-lines: hood crease, door seams, side vents & rear deck louvers
      const hoodSeam = Math.exp(-Math.pow((v - 0.34) / 0.0045, 2));
      const doorSeam = Math.exp(-Math.pow((v - 0.67) / 0.0045, 2));
      const beltCrease =
        Math.exp(-Math.pow((Math.abs(u - 0.5) - 0.24) / 0.006, 2)) * (v > 0.14 && v < 0.86 ? 1 : 0);
      const hoodVents =
        v > 0.14 && v < 0.28 && Math.abs(Math.abs(u - 0.5) - 0.11) < 0.035
          ? 0.5 + 0.5 * Math.sin(v * Math.PI * 42)
          : 0;

      const seamDepth = Math.min(1, hoodSeam + doorSeam + beltCrease * 0.55 + hoodVents * 0.45);
      heights[y * size + x] = 1.0 - seamDepth * 0.85 + flake;

      const idx = (y * size + x) * 4;
      // Mirror-gloss paint (roughness ~0.16), matte dark inside panel shut-lines
      const rv = Math.round(40 + seamDepth * 175 + flake * 160);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.min(255, rv);
      rImg.data[idx + 3] = 255;

      const ov = Math.round(255 - seamDepth * 155);
      oImg.data[idx] = oImg.data[idx + 1] = oImg.data[idx + 2] = Math.max(80, ov);
      oImg.data[idx + 3] = 255;
    }
  }

  rCtx.putImageData(rImg, 0, 0);
  oCtx.putImageData(oImg, 0, 0);
  const normC = heightToNormalCanvas(heights, size, 3.5);

  return {
    normalMap: configureTex(normC, 1, 1, false, anisotropy),
    roughnessMap: configureTex(roughC, 1, 1, false, anisotropy),
    aoMap: configureTex(aoC, 1, 1, false, anisotropy),
  };
}

function buildTireTreadSet(size: number, anisotropy: number) {
  const heights = new Float32Array(size * size);
  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const chevron = Math.sin((u * 10 + Math.abs(v - 0.5) * 8) * Math.PI * 2);
      const rib = Math.sin(v * Math.PI * 10);
      const groove = chevron < -0.55 || rib < -0.78 ? 0.15 : 0.92;
      const grain = hash2D(x, y, 719) * 0.12;
      heights[y * size + x] = groove + grain;

      const idx = (y * size + x) * 4;
      const rv = groove < 0.5 ? 235 : 195 + Math.round(grain * 180);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.min(255, rv);
      rImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  const normC = heightToNormalCanvas(heights, size, 3.8);

  return {
    normalMap: configureTex(normC, 4, 2, false, anisotropy),
    roughnessMap: configureTex(roughC, 4, 2, false, anisotropy),
  };
}

function buildBrakeRotorSet(size: number, anisotropy: number) {
  const c = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = rc.width = size;
  c.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const rctx = rc.getContext('2d')!;
  const half = size * 0.5;

  // Brushed metallic base
  ctx.fillStyle = '#8b929c';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#5a5a5a';
  rctx.fillRect(0, 0, size, size);

  // Inner anodized rotor hat
  ctx.fillStyle = '#232830';
  ctx.beginPath();
  ctx.arc(half, half, half * 0.44, 0, Math.PI * 2);
  ctx.fill();
  rctx.fillStyle = '#888888';
  rctx.beginPath();
  ctx.arc(half, half, half * 0.44, 0, Math.PI * 2);
  rctx.fill();

  // Concentric swept steel turning grooves on friction ring
  for (let r = half * 0.48; r < half * 0.96; r += 2.2) {
    const shade = 135 + Math.round(Math.sin(r * 1.4) * 28);
    ctx.strokeStyle = `rgb(${shade},${shade + 4},${shade + 9})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.stroke();

    const rShade = 72 + Math.round(Math.cos(r * 1.7) * 22);
    rctx.strokeStyle = `rgb(${rShade},${rShade},${rShade})`;
    rctx.beginPath();
    rctx.arc(half, half, r, 0, Math.PI * 2);
    rctx.stroke();
  }

  // Cross-drilled ventilation holes & spiral cooling slots
  for (let arm = 0; arm < 16; arm++) {
    const baseAngle = (arm / 16) * Math.PI * 2;
    for (let dot = 0; dot < 3; dot++) {
      const dist = half * (0.56 + dot * 0.14);
      const ang = baseAngle + dot * 0.11;
      const hx = half + Math.cos(ang) * dist;
      const hy = half + Math.sin(ang) * dist;
      ctx.fillStyle = '#181b20';
      ctx.beginPath();
      ctx.arc(hx, hy, size * 0.022, 0, Math.PI * 2);
      ctx.fill();
      rctx.fillStyle = '#d4d4d4';
      rctx.beginPath();
      rctx.arc(hx, hy, size * 0.022, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  return {
    map: configureTex(c, 1, 1, true, anisotropy),
    roughnessMap: configureTex(rc, 1, 1, false, anisotropy),
  };
}

function buildDashboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#060a12';
  ctx.fillRect(0, 0, 512, 192);

  // Subtle brushed bezel & panel dividers
  ctx.strokeStyle = '#1a273d';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 500, 180);

  // Left tachometer dial
  const drawDial = (cx: number, cy: number, radius: number, activeSegs: number, label: string, val: string) => {
    ctx.strokeStyle = '#16253b';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, Math.PI * 0.78, Math.PI * 2.22);
    ctx.stroke();

    for (let s = 0; s < 16; s++) {
      const t = s / 15;
      const a0 = Math.PI * (0.8 + t * 1.4);
      const a1 = a0 + 0.065;
      ctx.strokeStyle = s >= 13 ? '#ff4438' : s >= 10 ? '#ffaa28' : s <= activeSegs ? '#2ee6ff' : '#1b2d45';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, a0, a1);
      ctx.stroke();
    }

    ctx.fillStyle = '#e8f6ff';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(val, cx, cy + 6);
    ctx.fillStyle = '#6da0c9';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(label, cx, cy + 26);
  };

  drawDial(98, 102, 62, 11, 'RPM x1000', '7.4');
  drawDial(414, 102, 62, 13, 'BOOST BAR', '1.8');

  // Center telemetry & gear cluster
  ctx.fillStyle = '#0c1626';
  ctx.fillRect(184, 20, 144, 152);
  ctx.strokeStyle = '#254266';
  ctx.lineWidth = 2;
  ctx.strokeRect(184, 20, 144, 152);

  ctx.fillStyle = '#2ee6ff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SPORT+ TELEMETRY', 256, 40);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px monospace';
  ctx.fillText('M4', 256, 98);

  // Boost charge bar
  ctx.fillStyle = '#182b44';
  ctx.fillRect(204, 118, 104, 12);
  const bGrad = ctx.createLinearGradient(204, 0, 308, 0);
  bGrad.addColorStop(0, '#00d4ff');
  bGrad.addColorStop(1, '#ff7b00');
  ctx.fillStyle = bGrad;
  ctx.fillRect(204, 118, 86, 12);

  ctx.fillStyle = '#92b8d8';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('248 KM/H  N2O RDY', 256, 154);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildBroadleafTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  const leaves = [
    [64, 58, 22, 34, 0.1, '#4b8634', '#72af4c'],
    [42, 48, 18, 28, -0.55, '#3b7429', '#5e9b3f'],
    [88, 50, 19, 30, 0.58, '#417d2d', '#67a545'],
    [32, 76, 18, 26, -0.95, '#356a25', '#58933c'],
    [96, 78, 18, 26, 0.92, '#3c752a', '#619f41'],
    [62, 30, 17, 26, 0.02, '#57963c', '#82bf58'],
    [52, 86, 19, 28, -0.28, '#386e26', '#569039'],
    [76, 86, 18, 27, 0.34, '#447f30', '#69a748'],
    [64, 62, 16, 25, -0.15, '#5b9a3e', '#84c25a'],
  ] as const;

  for (const [cx, cy, rx, ry, rot, darkCol, lightCol] of leaves) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    const g = ctx.createLinearGradient(0, -ry, 0, ry);
    g.addColorStop(0, lightCol);
    g.addColorStop(1, darkCol);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,220,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -ry * 0.85);
    ctx.lineTo(0, ry * 0.85);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildWheatCropTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  for (let i = 0; i < 16; i++) {
    const x0 = 10 + i * 7 + (hash2D(i, 4, 17) - 0.5) * 4;
    const sway = (hash2D(i, 9, 31) - 0.5) * 20;
    const topY = 14 + hash2D(i, 12, 47) * 28;
    ctx.strokeStyle = i % 2 === 0 ? '#a88432' : '#c69d40';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x0, 128);
    ctx.quadraticCurveTo(x0 + sway * 0.4, 74, x0 + sway, topY);
    ctx.stroke();

    // Wheat ear head
    ctx.fillStyle = i % 3 === 0 ? '#f0ca62' : '#dfb44c';
    for (let k = 0; k < 5; k++) {
      const py = topY + k * 5.2;
      const px = x0 + sway * (1 - k * 0.08);
      ctx.beginPath();
      ctx.ellipse(px - 2.2, py, 2.4, 4.2, -0.35, 0, Math.PI * 2);
      ctx.ellipse(px + 2.2, py + 1.5, 2.4, 4.2, 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildWildflowerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  for (let i = 0; i < 20; i++) {
    const x0 = 8 + i * 6;
    const lean = (hash2D(i, 3, 73) - 0.5) * 24;
    const topY = 26 + hash2D(i, 7, 89) * 34;
    ctx.strokeStyle = i % 2 === 0 ? '#3d7c2c' : '#53993b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, 128);
    ctx.quadraticCurveTo(x0 + lean * 0.4, 84, x0 + lean, topY);
    ctx.stroke();
  }

  const flowerCols = ['#fff8e6', '#ffd23f', '#ff6e54', '#c996ff', '#ffffff'];
  for (let f = 0; f < 9; f++) {
    const fx = 16 + hash2D(f, 1, 91) * 96;
    const fy = 22 + hash2D(f, 2, 91) * 52;
    ctx.fillStyle = flowerCols[f % flowerCols.length];
    for (let p = 0; p < 5; p++) {
      const ang = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(ang) * 4.5, fy + Math.sin(ang) * 4.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f2a418';
    ctx.beginPath();
    ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildStormGrateTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  // Concrete curb collar frame
  ctx.fillStyle = '#6c7278';
  ctx.fillRect(0, 0, 128, 192);
  // Dark recessed iron frame
  ctx.fillStyle = '#20242a';
  ctx.fillRect(10, 10, 108, 172);
  // Slotted cast-iron bars
  ctx.fillStyle = '#3b414a';
  ctx.fillRect(16, 16, 96, 160);
  ctx.fillStyle = '#090b0e';
  for (let row = 0; row < 10; row++) {
    const y = 22 + row * 15.2;
    ctx.fillRect(20, y, 40, 8);
    ctx.fillRect(68, y, 40, 8);
  }
  // Rust & grit speckles
  for (let i = 0; i < 160; i++) {
    const x = hash2D(i, 3, 55) * 128;
    const y = hash2D(i, 7, 55) * 192;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(110,72,42,0.22)' : 'rgba(200,206,214,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }
  return configureTex(c, 1, 1, true, anisotropy);
}

function buildManholeTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  // Outer asphalt collar shadow
  ctx.fillStyle = 'rgba(18, 20, 24, 0.72)';
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  // Cast iron lid
  ctx.fillStyle = '#32363d';
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.fill();
  // Concentric anti-slip rings
  ctx.strokeStyle = '#1f2329';
  ctx.lineWidth = 4;
  for (const r of [46, 34, 20]) {
    ctx.beginPath();
    ctx.arc(64, 64, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Embossed waffle studs
  ctx.fillStyle = '#474c56';
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(64 + Math.cos(ang) * 40, 64 + Math.sin(ang) * 40, 2.5, 0, Math.PI * 2);
    ctx.fill();
    if (a % 2 === 0) {
      ctx.beginPath();
      ctx.arc(64 + Math.cos(ang) * 27, 64 + Math.sin(ang) * 27, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Pick slots
  ctx.fillStyle = '#14171c';
  ctx.fillRect(59, 44, 10, 4);
  ctx.fillRect(59, 80, 10, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function buildLaneArrowTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);
  ctx.fillStyle = 'rgba(235, 232, 224, 0.88)';
  ctx.beginPath();
  ctx.moveTo(64, 16);
  ctx.lineTo(116, 104);
  ctx.lineTo(80, 104);
  ctx.lineTo(80, 240);
  ctx.lineTo(48, 240);
  ctx.lineTo(48, 104);
  ctx.lineTo(12, 104);
  ctx.closePath();
  ctx.fill();
  // Subtle tire wear chipping
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 140; i++) {
    const x = hash2D(i, 1, 777) * 128;
    const y = hash2D(i, 2, 777) * 256;
    const r = 1 + hash2D(i, 3, 777) * 3.8;
    ctx.fillStyle = `rgba(0,0,0,${0.12 + hash2D(i, 4, 777) * 0.22})`;
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function buildWeatheredConcreteTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = tileableFbm(u, v, 6, 4, 307);
      const grit = hash2D(x, y, 613);
      // Formwork vertical panel seam & subtle bottom splash darkening
      const seam = x % 64 < 2 ? -24 : 0;
      const splash = v > 0.72 ? -((v - 0.72) / 0.28) * 34 : 0;
      const tone = 148 + n * 42 + grit * 14 + seam + splash;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(40, Math.min(240, Math.round(tone * 1.01)));
      img.data[idx + 1] = Math.max(40, Math.min(240, Math.round(tone)));
      img.data[idx + 2] = Math.max(40, Math.min(240, Math.round(tone * 0.98)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Tie-rod form holes
  ctx.fillStyle = 'rgba(42, 44, 48, 0.55)';
  for (const py of [size * 0.28, size * 0.62]) {
    for (let px = 32; px < size; px += 64) {
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return configureTex(c, 2, 1, true, anisotropy);
}

function buildStoneMasonryTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4f514e';
  ctx.fillRect(0, 0, size, size);
  const rows = 8;
  const cols = 4;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const h = hash2D(col + 10, r + 10, 881);
      const tone = Math.round(98 + h * 54);
      const warm = Math.round((hash2D(col + 3, r + 7, 991) - 0.5) * 18);
      ctx.fillStyle = `rgb(${tone + warm},${tone},${tone - Math.round(warm * 0.5)})`;
      ctx.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      // Slight bevel top highlight
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(col * cw + off + 2, r * rh + rh - 5, cw - 4, 3);
    }
  }
  return configureTex(c, 3, 2, true, anisotropy);
}

function buildRoadSignTextures(anisotropy: number) {
  const make = (draw: (ctx: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    draw(ctx);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  const speed = make((ctx) => {
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#c81e1e';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(128, 128, 102, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#14181e';
    ctx.font = 'bold 82px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('110', 128, 134);
  });

  const curve = make((ctx) => {
    ctx.fillStyle = '#f4b41a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 16;
    ctx.strokeRect(14, 14, 228, 228);
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 28;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(92, 206);
    ctx.quadraticCurveTo(88, 138, 152, 114);
    ctx.quadraticCurveTo(192, 98, 172, 54);
    ctx.stroke();
    ctx.fillStyle = '#141414';
    ctx.beginPath();
    ctx.moveTo(172, 30);
    ctx.lineTo(136, 74);
    ctx.lineTo(202, 78);
    ctx.closePath();
    ctx.fill();
  });

  const crossing = make((ctx) => {
    ctx.fillStyle = '#f4b41a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 16;
    ctx.strokeRect(14, 14, 228, 228);
    ctx.fillStyle = '#14181e';
    ctx.font = 'bold 104px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 128, 118);
    ctx.fillStyle = '#0c5b82';
    ctx.fillRect(48, 184, 160, 20);
  });

  const highway = make((ctx) => {
    ctx.fillStyle = '#0f5c3a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#eef5f0';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 232, 232);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NEXT SECTOR', 128, 86);
    ctx.font = 'bold 48px monospace';
    ctx.fillText('EXIT 1.2KM', 128, 152);
    ctx.fillStyle = '#f5c542';
    ctx.fillRect(48, 188, 160, 22);
  });

  const clearance = make((ctx) => {
    ctx.fillStyle = '#f4b41a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.fillStyle = '#141414';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('CLEARANCE', 128, 66);
    ctx.font = '900 76px monospace';
    ctx.fillText('5.5M', 128, 146);
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('▲   ▼', 128, 208);
  });

  return { speed, curve, crossing, highway, clearance };
}

export function createGameTextures(anisotropy: number): GameTextures {
  const cap = Math.max(1, Math.min(8, anisotropy));
  const sand = buildSandSet(256, cap);
  const road = buildRoadSet(256, cap);
  const rock = buildRockSet(256, cap);
  const carbon = buildCarbonFiberSet(128, cap);
  const carPaint = buildCarPaintSet(256, cap);
  const tireTread = buildTireTreadSet(128, cap);
  const barrier = buildBarrierTexture(cap);
  const contactShadow = buildContactShadowTexture();
  const brakeRotor = buildBrakeRotorSet(128, cap);
  const dashboard = buildDashboardTexture();
  const broadleaf = buildBroadleafTexture();
  const wheatCrop = buildWheatCropTexture();
  const wildflower = buildWildflowerTexture();
  const stormGrate = buildStormGrateTexture(cap);
  const manhole = buildManholeTexture(cap);
  const laneArrow = buildLaneArrowTexture(cap);
  const concreteWeathered = buildWeatheredConcreteTexture(256, cap);
  const stoneMasonry = buildStoneMasonryTexture(256, cap);
  const signs = buildRoadSignTextures(cap);

  return {
    sand,
    road,
    rock,
    carbon,
    carPaint,
    tireTread,
    barrier,
    contactShadow,
    brakeRotor,
    dashboard,
    broadleaf,
    wheatCrop,
    wildflower,
    stormGrate,
    manhole,
    laneArrow,
    concreteWeathered,
    stoneMasonry,
    signs,
    disposeAll: () => {
      [
        sand.map, sand.normalMap, sand.roughnessMap, sand.aoMap,
        road.map, road.normalMap, road.roughnessMap, road.aoMap,
        rock.map, rock.normalMap, rock.roughnessMap, rock.aoMap,
        carbon.map, carbon.normalMap, carbon.roughnessMap,
        carPaint.normalMap, carPaint.roughnessMap, carPaint.aoMap,
        tireTread.normalMap, tireTread.roughnessMap,
        barrier, contactShadow,
        brakeRotor.map, brakeRotor.roughnessMap,
        dashboard, broadleaf, wheatCrop, wildflower,
        stormGrate, manhole, laneArrow, concreteWeathered, stoneMasonry,
        signs.speed, signs.curve, signs.crossing, signs.highway, signs.clearance,
      ].forEach((t) => t.dispose());
    },
  };
}

/**
 * Optionally hydrates an external Material Maker PBR texture set from public/textures/.
 * Automatically falls back to the provided procedural textures if any file is absent.
 */
export function loadOptionalPbrSet(
  basePath: string,
  fallback: {
    map: THREE.Texture;
    normalMap: THREE.Texture;
    roughnessMap: THREE.Texture;
  },
  onHydrated?: (loaded: Partial<typeof fallback>) => void,
): void {
  if (typeof window === 'undefined') return;
  const loader = new THREE.TextureLoader();
  const tryLoad = (suffix: string, target: keyof typeof fallback) => {
    loader.load(
      `${basePath}_${suffix}.webp`,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        if (target === 'map') tex.colorSpace = THREE.SRGBColorSpace;
        onHydrated?.({ [target]: tex });
      },
      undefined,
      () => {
        // File absent — keep procedural fallback silently
      },
    );
  };
  tryLoad('albedo', 'map');
  tryLoad('normal', 'normalMap');
  tryLoad('roughness', 'roughnessMap');
}

