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

      // Multi-scale aggregate: per-pixel grit, fine gravel, coarse stone clusters.
      const grit = hash2D(x, y, 223);
      const gravel = tileableFbm(u, v, 48, 2, 311);
      const stone = tileableFbm(u, v, 13, 3, 77);
      const patch = tileableFbm(u, v, 3, 4, 71);
      const tar = tileableFbm(u, v, 7, 3, 913);

      // Two polished wheel paths where rubber has burnished the binder.
      const laneL = Math.exp(-Math.pow((u - 0.3) / 0.075, 2));
      const laneR = Math.exp(-Math.pow((u - 0.7) / 0.075, 2));
      const wear = Math.max(laneL, laneR);

      // Sand drift encroaching from both road edges.
      const edgeDist = Math.min(u, 1 - u);
      const dustMask = Math.max(0, 1 - edgeDist / 0.09);

      const h = gravel * 0.5 + stone * 0.34 + grit * 0.16;
      heights[y * size + x] = h;

      const idx = (y * size + x) * 4;

      // Sun-bleached desert asphalt: cool charcoal aggregate with warm dust film.
      const base = 66 + patch * 26 - wear * 6;
      let r = base + stone * 22 + grit * 13 + gravel * 6;
      let g = base * 0.985 + stone * 20 + grit * 12 + gravel * 6;
      let b = base * 1.015 + stone * 19 + grit * 11 + gravel * 7;

      // Bitumen-rich tar seams read darker and glossier.
      const tarSeam = Math.max(0, tar - 0.62) * 2.2;
      r -= tarSeam * 26;
      g -= tarSeam * 26;
      b -= tarSeam * 24;

      // Dust film lightens and warms the shoulders.
      r = r * (1 - dustMask * 0.62) + 196 * dustMask * 0.62;
      g = g * (1 - dustMask * 0.62) + 150 * dustMask * 0.62;
      b = b * (1 - dustMask * 0.62) + 116 * dustMask * 0.62;

      aImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      aImg.data[idx + 3] = 255;

      // Roughness: burnished wheel tracks are smoother, dust is matte.
      const rv = 214 - wear * 58 - tarSeam * 40 + grit * 18 + dustMask * 24;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(60, Math.min(255, Math.round(rv)));
      rImg.data[idx + 3] = 255;

      const ov = 196 + h * 52 - dustMask * 26;
      oImg.data[idx] = oImg.data[idx + 1] = oImg.data[idx + 2] = Math.max(120, Math.min(255, Math.round(ov)));
      oImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  oCtx.putImageData(oImg, 0, 0);
  const normC = heightToNormalCanvas(heights, size, 2.1);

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

  return {
    sand,
    road,
    rock,
    carbon,
    carPaint,
    tireTread,
    barrier,
    contactShadow,
    disposeAll: () => {
      [
        sand.map, sand.normalMap, sand.roughnessMap, sand.aoMap,
        road.map, road.normalMap, road.roughnessMap, road.aoMap,
        rock.map, rock.normalMap, rock.roughnessMap, rock.aoMap,
        carbon.map, carbon.normalMap, carbon.roughnessMap,
        carPaint.normalMap, carPaint.roughnessMap, carPaint.aoMap,
        tireTread.normalMap, tireTread.roughnessMap,
        barrier, contactShadow,
      ].forEach((t) => t.dispose());
    },
  };
}
