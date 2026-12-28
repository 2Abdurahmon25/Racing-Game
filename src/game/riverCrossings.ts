import * as THREE from 'three';
import { sampleTerrainHeight } from './terrain';
import { TrackData, sampleTrackAt } from './track';

/**
 * Ford-style river-crossing visuals:
 *  - Submerged concrete/cobble ford apron with darker wheel-rut tracks
 *  - Wet-asphalt entry/exit approach transitions + painted warning stripes
 *  - Graduated water-depth gauge posts flanking the open crossing lane
 *  - Upstream & downstream riverbank riprap boulders (InstancedMesh)
 *  - High-contrast ford warning signs positioned ahead of each river
 *  - Whitewater foam wake bands flanking the ford edges
 */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCobbleFordTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Damp slate concrete base
  ctx.fillStyle = '#3b464b';
  ctx.fillRect(0, 0, 256, 256);

  const rand = mulberry32(4291);
  // Interlocking concrete ford pavers & moss streaks
  const rows = 8;
  const cols = 6;
  const rh = 256 / rows;
  const cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const shade = 52 + Math.floor(rand() * 34);
      const greenBias = Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${shade}, ${shade + greenBias}, ${shade + 6})`;
      ctx.fillRect(col * cw + offset + 2, r * rh + 2, cw - 4, rh - 4);

      // Fine water-worn aggregate speckles
      for (let s = 0; s < 14; s++) {
        const px = col * cw + offset + 3 + rand() * (cw - 6);
        const py = r * rh + 3 + rand() * (rh - 6);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(200,225,220,0.14)' : 'rgba(18,26,28,0.22)';
        ctx.fillRect(px, py, 2, 2);
      }
    }
  }

  // Slight water-flow streaks
  ctx.strokeStyle = 'rgba(165, 224, 226, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const y = rand() * 256;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + (rand() - 0.5) * 6);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = 4;
  return tex;
}

function createDepthGaugeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f2f4f8';
  ctx.fillRect(0, 0, 64, 256);

  // High-visibility graduated water-depth bands (green -> amber -> red)
  const bands = [
    { y: 192, h: 64, color: '#0d9488' },
    { y: 128, h: 64, color: '#f59e0b' },
    { y: 64, h: 64, color: '#dc2626' },
    { y: 0, h: 64, color: '#111827' },
  ];
  for (const b of bands) {
    ctx.fillStyle = b.color;
    ctx.fillRect(0, b.y, 64, b.h);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, b.y + b.h - 4, 64, 4);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('0.3', 32, 232);
  ctx.fillText('0.6', 32, 168);
  ctx.fillText('0.9', 32, 104);
  ctx.fillText('M', 32, 42);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFordSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 236, 236);

  // Stylized wave stripes
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 12;
  for (const wy of [158, 194]) {
    ctx.beginPath();
    for (let x = 36; x <= 220; x += 8) {
      const y = wy + Math.sin(((x - 36) / 184) * Math.PI * 4) * 10;
      if (x === 36) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 58px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.fillText('FORD', 128, 76);
  ctx.font = '800 28px "Barlow Condensed", Arial, sans-serif';
  ctx.fillText('WATER CROSSING', 128, 120);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createFoamStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  const rand = mulberry32(9917);
  for (let i = 0; i < 60; i++) {
    const x = rand() * 256;
    const y = 16 + rand() * 32;
    const rx = 12 + rand() * 26;
    const ry = 4 + rand() * 9;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, 'rgba(232, 252, 255, 0.72)');
    g.addColorStop(0.55, 'rgba(182, 236, 245, 0.34)');
    g.addColorStop(1, 'rgba(182, 236, 245, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export interface RiverCrossingVisuals {
  foamTextures: THREE.CanvasTexture[];
  beaconMaterials: THREE.MeshStandardMaterial[];
}

export function buildRiverCrossingVisuals(
  track: TrackData,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
): RiverCrossingVisuals {
  const cfg = track.mapConfig;
  const rw = track.roadHalfWidth;
  const rand = mulberry32(cfg.seed ^ (track.variant.seed * 1103515245) ^ 0x3c6ef372);

  const cobbleTex = createCobbleFordTexture();
  const fordMat = new THREE.MeshStandardMaterial({
    map: cobbleTex,
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const wetApronMat = new THREE.MeshStandardMaterial({
    color: 0x1e252c,
    roughness: 0.24,
    metalness: 0.22,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf5b31a,
    roughness: 0.5,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const depthTex = createDepthGaugeTexture();
  const gaugeMat = new THREE.MeshStandardMaterial({
    map: depthTex,
    roughness: 0.45,
    metalness: 0.12,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x303744,
    roughness: 0.38,
    metalness: 0.78,
  });

  const amberBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xffc83b,
    emissive: 0xff9500,
    emissiveIntensity: 1.65,
    roughness: 0.22,
  });

  const fordSignTex = createFordSignTexture();
  const fordSignMat = new THREE.MeshStandardMaterial({
    map: fordSignTex,
    roughness: 0.48,
    metalness: 0.1,
  });

  const foamTex = createFoamStripeTexture();
  foamTex.repeat.set(3, 1);
  const foamMat = new THREE.MeshBasicMaterial({
    map: foamTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  const bankRockTint =
    cfg.id === 'obsidian-coast' || cfg.id === 'neon-district'
      ? 0x2f343e
      : cfg.id === 'alpine-circuit'
      ? 0x768594
      : cfg.id === 'emerald-valley' || cfg.id === 'jade-harbor'
      ? 0x5c665d
      : 0x7c614b;
  const rockMat = new THREE.MeshStandardMaterial({
    color: bankRockTint,
    roughness: 0.88,
    metalness: 0.04,
  });

  const boulderGeo = new THREE.DodecahedronGeometry(0.9, 1);
  const bPos = boulderGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    bPos.setY(i, Math.max(-0.45, bPos.getY(i) * 0.68));
  }
  boulderGeo.computeVertexNormals();

  const boulderMatrices: THREE.Matrix4[] = [];
  const boulderColors: THREE.Color[] = [];
  const dummy = new THREE.Object3D();
  const baseColor = new THREE.Color(bankRockTint);

  const gaugeGeo = new THREE.BoxGeometry(0.28, 2.35, 0.12);
  gaugeGeo.translate(0, 1.175, 0);
  const postGeo = new THREE.CylinderGeometry(0.09, 0.12, 2.6, 8);
  postGeo.translate(0, 1.3, 0);
  const signGeo = new THREE.BoxGeometry(1.75, 1.75, 0.09);

  for (const rv of track.rivers) {
    const rGroup = new THREE.Group();
    rGroup.position.set(rv.x, 0, rv.z);
    rGroup.rotation.y = Math.atan2(-rv.tx, -rv.tz);

    // 1. Submerged cobblestone ford slab across the road width
    const slabW = rw * 2 + 2.4;
    const slabGeo = new THREE.PlaneGeometry(slabW, rv.riverWidth + 1.2);
    slabGeo.rotateX(-Math.PI / 2);
    const slab = new THREE.Mesh(slabGeo, fordMat);
    slab.position.y = 0.09;
    slab.receiveShadow = true;
    rGroup.add(slab);

    // 2. Concrete side curb kerbs guiding drivers across the ford lane
    const kerbLen = rv.riverWidth + 0.8;
    const kerbGeo = new THREE.BoxGeometry(0.75, 0.34, kerbLen);
    const kerbMat = new THREE.MeshStandardMaterial({ color: 0x7e878c, roughness: 0.78 });
    for (const side of [-1, 1]) {
      const k = new THREE.Mesh(kerbGeo, kerbMat);
      k.position.set(rv.gapCenterLat + side * (rv.gapHalfWidth + 0.6), 0.18, 0);
      k.receiveShadow = true;
      k.castShadow = !isSoftwareGl;
      rGroup.add(k);
    }

    // 3. Wet asphalt entry & exit transition aprons + painted ford threshold stripes
    for (const dir of [-1, 1]) {
      const apronZ = dir * (rv.riverWidth * 0.5 + 4.8);
      const apronGeo = new THREE.PlaneGeometry(rw * 2 - 0.6, 8.6);
      apronGeo.rotateX(-Math.PI / 2);
      const apron = new THREE.Mesh(apronGeo, wetApronMat);
      apron.position.set(0, 0.055, apronZ);
      rGroup.add(apron);

      // Amber threshold warning strip right at the water edge
      const stripZ = dir * (rv.riverWidth * 0.5 + 0.8);
      const stripGeo = new THREE.BoxGeometry(rv.gapHalfWidth * 2 + 0.6, 0.04, 0.55);
      const strip = new THREE.Mesh(stripGeo, stripeMat);
      strip.position.set(rv.gapCenterLat, 0.08, stripZ);
      rGroup.add(strip);
    }

    // 4. Whitewater foam wake strips hugging upstream & downstream edges of the ford
    for (const dir of [-1, 1]) {
      const foamGeo = new THREE.PlaneGeometry(rv.riverSpan * 0.82, 2.2);
      foamGeo.rotateX(-Math.PI / 2);
      const foam = new THREE.Mesh(foamGeo, foamMat);
      foam.position.set(0, 0.215, dir * (rv.riverWidth * 0.48 - 0.6));
      rGroup.add(foam);
    }

    // 5. Graduated water-depth gauge posts flanking the ford gap & shoulders
    const gaugeCoords: Array<[number, number]> = [
      [rv.gapCenterLat - rv.gapHalfWidth - 0.35, -rv.riverWidth * 0.5 - 0.4],
      [rv.gapCenterLat + rv.gapHalfWidth + 0.35, -rv.riverWidth * 0.5 - 0.4],
      [rv.gapCenterLat - rv.gapHalfWidth - 0.35, rv.riverWidth * 0.5 + 0.4],
      [rv.gapCenterLat + rv.gapHalfWidth + 0.35, rv.riverWidth * 0.5 + 0.4],
      [-rw - 1.1, 0],
      [rw + 1.1, 0],
    ];
    for (const [gx, gz] of gaugeCoords) {
      const gauge = new THREE.Mesh(gaugeGeo, gaugeMat);
      gauge.position.set(gx, 0.04, gz);
      gauge.castShadow = !isSoftwareGl;
      rGroup.add(gauge);
    }

    // 6. Lightweight ford overhead warning marker frame spanning the open gap
    const bridgeSpan = rv.gapHalfWidth * 2 + 1.2;
    const beamY = 4.35;
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, beamY, 8), steelMat);
      leg.position.set(rv.gapCenterLat + side * (rv.gapHalfWidth + 0.55), beamY * 0.5, -rv.riverWidth * 0.45);
      leg.castShadow = !isSoftwareGl;
      rGroup.add(leg);
    }
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(bridgeSpan, 0.28, 0.24), steelMat);
    crossBeam.position.set(rv.gapCenterLat, beamY, -rv.riverWidth * 0.45);
    crossBeam.castShadow = !isSoftwareGl;
    rGroup.add(crossBeam);

    for (const ox of [-bridgeSpan * 0.3, 0, bridgeSpan * 0.3]) {
      const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.3), amberBeaconMat);
      beacon.position.set(rv.gapCenterLat + ox, beamY + 0.02, -rv.riverWidth * 0.45);
      rGroup.add(beacon);
    }

    // 6b. Concrete/stone wing-wall abutments with beveled coping caps & culvert pipes flanking both shoulders
    const stoneWingMat = new THREE.MeshStandardMaterial({ color: 0x6a6e74, roughness: 0.86, metalness: 0.06 });
    const capStoneMat = new THREE.MeshStandardMaterial({ color: 0x8e9399, roughness: 0.80, metalness: 0.04 });
    const culvertMat = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.68, metalness: 0.42 });
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.52, rv.riverWidth + 3.6), stoneWingMat);
      wing.position.set(side * (rw + 2.2), 0.68, 0);
      wing.castShadow = !isSoftwareGl;
      wing.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.24, rv.riverWidth + 3.95), capStoneMat);
      cap.position.set(side * (rw + 2.2), 1.52, 0);
      cap.castShadow = !isSoftwareGl;
      cap.receiveShadow = true;
      rGroup.add(wing, cap);

      const culvert = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 3.2, 12), culvertMat);
      culvert.rotation.z = Math.PI / 2;
      culvert.position.set(side * (rw + 1.8), 0.32, rv.riverWidth * 0.22);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.10, 6, 12), capStoneMat);
      collar.rotation.y = Math.PI / 2;
      collar.position.set(side * (rw + 3.38), 0.32, rv.riverWidth * 0.22);
      rGroup.add(culvert, collar);
    }

    // 6c. Rustic timber footbridge off-track in valley/rural/farmland/coastal rivers
    if (
      cfg.landmarkStyle === 'valley' ||
      cfg.landmarkStyle === 'rural' ||
      cfg.landmarkStyle === 'farmland' ||
      cfg.landmarkStyle === 'harbor' ||
      cfg.landmarkStyle === 'coast'
    ) {
      const fbMat = new THREE.MeshStandardMaterial({ color: 0x6f4d32, roughness: 0.9 });
      const fbSpan = rv.riverWidth + 4.8;
      const fbLat = rv.index % 2 === 0 ? rw + 18 : -(rw + 18);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, fbSpan), fbMat);
      deck.position.set(fbLat, 1.45, 0);
      deck.castShadow = !isSoftwareGl;
      rGroup.add(deck);
      for (const railSide of [-1.15, 1.15]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, fbSpan), fbMat);
        rail.position.set(fbLat + railSide, 2.28, 0);
        rGroup.add(rail);
        for (let p = -2; p <= 2; p++) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.75, 0.14), fbMat);
          post.position.set(fbLat + railSide, 1.35, p * (fbSpan * 0.22));
          rGroup.add(post);
        }
      }
    }

    // 7. Riverbank riprap boulder clusters extending naturally up the banks (instanced across all rivers)
    for (const side of [-1, 1]) {
      for (const bank of [-1, 1]) {
        const count = 15;
        for (let i = 0; i < count; i++) {
          const lat = side * (rw + 2.4 + i * 3.1 + (rand() - 0.5) * 1.1);
          const along = bank * (rv.riverWidth * 0.46 + (rand() - 0.5) * 1.6);
          const wx = rv.x + rv.nx * lat + rv.tx * along;
          const wz = rv.z + rv.nz * lat + rv.tz * along;
          const ty = sampleTerrainHeight(track, wx, wz);
          dummy.position.set(wx, ty + 0.14, wz);
          dummy.rotation.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.6);
          const sx = 0.8 + rand() * 1.25;
          const sy = 0.55 + rand() * 0.9;
          const sz = 0.8 + rand() * 1.2;
          dummy.scale.set(sx, sy, sz);
          dummy.updateMatrix();
          boulderMatrices.push(dummy.matrix.clone());
          const tint = 0.82 + rand() * 0.34;
          boulderColors.push(baseColor.clone().multiplyScalar(tint));
        }
      }
    }

    // Upstream/downstream stepping boulders inside the shallow margins outside the car gap
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const lat = side * (rw + 3.4 + k * 4.2);
        const along = (rand() - 0.5) * (rv.riverWidth * 0.5);
        dummy.position.set(rv.x + rv.nx * lat + rv.tx * along, 0.05, rv.z + rv.nz * lat + rv.tz * along);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        const s = 0.7 + rand() * 0.7;
        dummy.scale.set(s * 1.35, s * 0.48, s * 1.15);
        dummy.updateMatrix();
        boulderMatrices.push(dummy.matrix.clone());
        boulderColors.push(baseColor.clone().multiplyScalar(0.75 + rand() * 0.25));
      }
    }

    worldGroup.add(rGroup);

    // 8. Roadside "FORD WATER CROSSING" warning sign 32 m ahead of each river
    const warnSample = sampleTrackAt(track, rv.s - 34);
    for (const side of [-1, 1]) {
      const sg = new THREE.Group();
      const px = warnSample.x + warnSample.nx * side * (rw + 2.8);
      const pz = warnSample.z + warnSample.nz * side * (rw + 2.8);
      sg.position.set(px, 0, pz);
      sg.rotation.y = Math.atan2(-warnSample.tx, -warnSample.tz);
      const post = new THREE.Mesh(postGeo, steelMat);
      const sign = new THREE.Mesh(signGeo, fordSignMat);
      sign.position.set(0, 2.7, 0);
      sign.castShadow = !isSoftwareGl;
      sg.add(post, sign);
      worldGroup.add(sg);
    }
  }

  if (boulderMatrices.length > 0) {
    const inst = new THREE.InstancedMesh(boulderGeo, rockMat, boulderMatrices.length);
    for (let i = 0; i < boulderMatrices.length; i++) {
      inst.setMatrixAt(i, boulderMatrices[i]);
      inst.setColorAt(i, boulderColors[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = !isSoftwareGl;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    worldGroup.add(inst);
  }

  return {
    foamTextures: [foamTex],
    beaconMaterials: [amberBeaconMat],
  };
}
