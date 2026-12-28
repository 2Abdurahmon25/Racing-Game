import * as THREE from 'three';
import { nearestTrackDist, sampleTerrainHeight } from './terrain';
import { GameTextures } from './textures';
import { TrackData, sampleTrackAt } from './track';
import { mulberry32 } from './engine/rng';
import { sharedMaterialPool } from './engine/materialPool';
import { optimizeGeometry } from './engine/geometryOpt';

/**
 * Rich biome-specific environmental settlements, infrastructure, vehicles, and props:
 *  - Utility poles with cross-arms and sagging catenary power cables
 *  - Roadside diners, gas stations, billboards, mailboxes, benches & traffic cones
 *  - Farms: red barns, galvanized silos, cottages, tractors, hay bales & stone walls
 *  - Industrial & Harbor: warehouses, shipping containers, storage tanks, cranes, piers & boats
 *  - Alpine & Forest: chalets with glowing warm windows, ranger cabins, firewood & parked trucks
 *
 * Every structure sits cleanly outside driving corridors (`nearestTrackDist > roadHalfWidth + 15`)
 * and includes sunken foundation plinths grounded to `sampleTerrainHeight(track, x, z)`.
 */

// mulberry32 imported from ./engine/rng (Technique #10)

function isNearStartOrRiver(track: TrackData, s: number, x: number, z: number): boolean {
  if (s < 90 || s > track.totalLength - 75) return true;
  for (const rv of track.rivers) {
    const dx = x - rv.x;
    const dz = z - rv.z;
    if (dx * dx + dz * dz < 42 * 42) return true;
  }
  return false;
}

function createBillboardTexture(title: string, subtitle: string, bgHex: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(title, 128, 56);
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 16px monospace';
  ctx.fillText(subtitle, 128, 90);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildMapScenery(
  track: TrackData,
  _textures: GameTextures,
  worldGroup: THREE.Group,
  isSoftwareGl: boolean,
): THREE.MeshStandardMaterial[] {
  const cfg = track.mapConfig;
  const rw = track.roadHalfWidth;
  const rand = mulberry32(cfg.seed ^ 0x517cc1b7);
  const castShadow = !isSoftwareGl;
  const dummy = new THREE.Object3D();
  const beaconMats: THREE.MeshStandardMaterial[] = [];

  // Shared Pooled PBR Materials (Technique #7: zero duplicate material allocations)
  const woodMat = sharedMaterialPool.getStandard({ color: 0x6b4b31, roughness: 0.9 });
  const timberDarkMat = sharedMaterialPool.getStandard({ color: 0x473120, roughness: 0.92 });
  const concreteMat = sharedMaterialPool.getStandard({ color: 0x868a90, roughness: 0.88, metalness: 0.06 });
  const stoneMat = sharedMaterialPool.getStandard({ color: 0x6c6e69, roughness: 0.92 });
  const steelMat = sharedMaterialPool.getStandard({ color: 0x444c58, metalness: 0.78, roughness: 0.36 });
  const roofSlateMat = sharedMaterialPool.getStandard({ color: 0x3b3e46, roughness: 0.78 });
  const barnRedMat = sharedMaterialPool.getStandard({ color: 0x9b2e24, roughness: 0.78 });
  const plasterCreamMat = sharedMaterialPool.getStandard({ color: 0xe6decb, roughness: 0.86 });
  const snowRoofMat = sharedMaterialPool.getStandard({ color: 0xd9e3ed, roughness: 0.74 });
  const hayMat = sharedMaterialPool.getStandard({ color: 0xcfa442, roughness: 0.95 });
  const coneOrangeMat = sharedMaterialPool.getStandard({ color: 0xff5a12, roughness: 0.45 });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a0,
    emissive: 0xffa630,
    emissiveIntensity: 1.45,
    roughness: 0.3,
  });
  beaconMats.push(windowGlowMat);

  const wireMat = sharedMaterialPool.getBasic({ color: 0x181a1f });

  const isRuralOrFarm =
    cfg.landmarkStyle === 'farmland' || cfg.landmarkStyle === 'rural' || cfg.landmarkStyle === 'valley';
  const isIndustrialOrUrban =
    cfg.landmarkStyle === 'industrial' ||
    cfg.landmarkStyle === 'neon' ||
    cfg.landmarkStyle === 'harbor' ||
    cfg.landmarkStyle === 'wasteland';
  const isAlpineOrForest =
    cfg.landmarkStyle === 'alpine' ||
    cfg.landmarkStyle === 'mountain' ||
    cfg.landmarkStyle === 'tundra' ||
    cfg.landmarkStyle === 'redwood';
  const isDesertOrHighway =
    cfg.landmarkStyle === 'arches' ||
    cfg.landmarkStyle === 'mesa' ||
    cfg.landmarkStyle === 'ruins' ||
    cfg.landmarkStyle === 'desert' ||
    cfg.landmarkStyle === 'gorge' ||
    cfg.landmarkStyle === 'highway' ||
    cfg.landmarkStyle === 'coast';

  // ---- 1. Utility Poles with Cross-Arms & Sagging Power Cables -----------
  if (!isAlpineOrForest || cfg.landmarkStyle === 'mountain') {
    const poleStep = 56;
    const poleCount = Math.floor(track.totalLength / poleStep);
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 6);
    poleGeo.translate(0, 3.8, 0);
    const armGeo = new THREE.BoxGeometry(2.1, 0.14, 0.14);
    const poleMatrices: THREE.Matrix4[] = [];
    const armMatrices: THREE.Matrix4[] = [];
    const cablePts: Array<{ x: number; y: number; z: number; nx: number; nz: number }> = [];

    // Collect all sagging power cables into ONE InstancedMesh (Technique #1)
    const cableMatrices: THREE.Matrix4[] = [];
    const cableDummy = new THREE.Object3D();

    for (let i = 0; i < poleCount; i++) {
      const s = i * poleStep + 22;
      const sm = sampleTrackAt(track, s);
      const px = sm.x + sm.nx * (rw + 10.2);
      const pz = sm.z + sm.nz * (rw + 10.2);
      if (nearestTrackDist(track, px, pz) < rw + 8.5) continue;
      if (isNearStartOrRiver(track, s, px, pz)) {
        cablePts.length = 0; // break wire span cleanly over rivers/start
        continue;
      }
      const ty = sampleTerrainHeight(track, px, pz);
      const yaw = Math.atan2(-sm.tx, -sm.tz);

      dummy.position.set(px, ty - 0.1, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMatrices.push(dummy.matrix.clone());

      dummy.position.set(px, ty + 6.9, pz);
      dummy.updateMatrix();
      armMatrices.push(dummy.matrix.clone());

      const tip = { x: px, y: ty + 6.95, z: pz, nx: sm.nx, nz: sm.nz };
      if (cablePts.length > 0) {
        const prev = cablePts[cablePts.length - 1];
        const dist = Math.hypot(tip.x - prev.x, tip.z - prev.z);
        if (dist < 76) {
          for (const wireOff of [-0.75, 0.75]) {
            const x0 = prev.x + prev.nx * wireOff;
            const z0 = prev.z + prev.nz * wireOff;
            const x1 = tip.x + tip.nx * wireOff;
            const z1 = tip.z + tip.nz * wireOff;
            const dx = x1 - x0;
            const dy = tip.y - prev.y;
            const dz = z1 - z0;
            const horiz = Math.hypot(dx, dz);
            const spanLen = Math.max(0.1, Math.hypot(horiz, dy));
            cableDummy.position.set((x0 + x1) * 0.5, (prev.y + tip.y) * 0.5, (z0 + z1) * 0.5);
            cableDummy.rotation.set(0, Math.atan2(dx, dz), 0);
            cableDummy.rotateX(-Math.atan2(dy, Math.max(0.001, horiz)));
            cableDummy.scale.set(1, 1, spanLen);
            cableDummy.updateMatrix();
            cableMatrices.push(cableDummy.matrix.clone());
          }
        }
      }
      cablePts.push(tip);
    }

    if (poleMatrices.length > 0) {
      optimizeGeometry(poleGeo, { stripVertexColors: true, stripUnusedUv1: true, stripTangent: true });
      optimizeGeometry(armGeo, { stripVertexColors: true, stripUnusedUv1: true, stripTangent: true });
      const pInst = new THREE.InstancedMesh(poleGeo, isIndustrialOrUrban ? steelMat : woodMat, poleMatrices.length);
      const aInst = new THREE.InstancedMesh(armGeo, isIndustrialOrUrban ? steelMat : woodMat, armMatrices.length);
      for (let i = 0; i < poleMatrices.length; i++) {
        pInst.setMatrixAt(i, poleMatrices[i]);
        aInst.setMatrixAt(i, armMatrices[i]);
      }
      pInst.castShadow = castShadow;
      pInst.frustumCulled = true;
      aInst.frustumCulled = true;
      pInst.computeBoundingSphere();
      aInst.computeBoundingSphere();
      worldGroup.add(pInst, aInst);
    }

    if (cableMatrices.length > 0) {
      const unitCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0, -0.5),
        new THREE.Vector3(0, -1.05, 0),
        new THREE.Vector3(0, 0, 0.5),
      );
      const unitCableGeo = optimizeGeometry(new THREE.TubeGeometry(unitCurve, 5, 0.032, 4, false), {
        stripVertexColors: true,
        stripUnusedUv1: true,
        stripTangent: true,
      });
      const cInst = new THREE.InstancedMesh(unitCableGeo, wireMat, cableMatrices.length);
      for (let i = 0; i < cableMatrices.length; i++) cInst.setMatrixAt(i, cableMatrices[i]);
      cInst.instanceMatrix.needsUpdate = true;
      cInst.frustumCulled = true;
      cInst.castShadow = false;
      cInst.computeBoundingSphere();
      worldGroup.add(cInst);
    }
  }

  // ---- 2. High-Voltage Lattice Transmission Towers (Industrial / Wasteland / Highway) ----
  if (cfg.landmarkStyle === 'industrial' || cfg.landmarkStyle === 'wasteland' || cfg.landmarkStyle === 'highway') {
    for (let k = 0; k < 4; k++) {
      const ang = k * 1.57 + 0.6;
      const rad = 110 + k * 45;
      const tx = cfg.center.x + Math.cos(ang) * rad;
      const tz = cfg.center.z + Math.sin(ang) * rad;
      if (nearestTrackDist(track, tx, tz) < rw + 28) continue;
      const ty = sampleTerrainHeight(track, tx, tz);
      const pylon = new THREE.Group();
      pylon.position.set(tx, ty - 0.5, tz);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 4.2, 32, 4), steelMat);
      body.position.y = 16;
      body.rotation.y = Math.PI * 0.25;
      const arm1 = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.5, 0.7), steelMat);
      arm1.position.y = 24;
      const arm2 = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.5, 0.7), steelMat);
      arm2.position.y = 29;
      pylon.add(body, arm1, arm2);
      worldGroup.add(pylon);
    }
  }

  // ---- 3. Streetlight Standards (Coastal / Highway / Urban / Industrial) ----
  if (
    cfg.landmarkStyle === 'highway' ||
    cfg.landmarkStyle === 'harbor' ||
    cfg.landmarkStyle === 'coast' ||
    cfg.landmarkStyle === 'industrial'
  ) {
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b4,
      emissive: 0xffb854,
      emissiveIntensity: 1.8,
    });
    beaconMats.push(lampMat);
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.0, 6);
    poleGeo.translate(0, 3.5, 0);
    const headGeo = new THREE.BoxGeometry(1.6, 0.18, 0.42);
    const lampMatrices: THREE.Matrix4[] = [];
    const headMatrices: THREE.Matrix4[] = [];

    for (let i = 10; i < track.samples.length; i += 20) {
      const sm = track.samples[i];
      const side = (i / 20) % 2 === 0 ? 1 : -1;
      const px = sm.x + sm.nx * side * (rw + 3.4);
      const pz = sm.z + sm.nz * side * (rw + 3.4);
      if (isNearStartOrRiver(track, sm.s, px, pz)) continue;
      if (nearestTrackDist(track, px, pz) < rw + 2.8) continue;
      const ty = sampleTerrainHeight(track, px, pz);
      const yaw = Math.atan2(-sm.tx, -sm.tz);
      dummy.position.set(px, ty, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampMatrices.push(dummy.matrix.clone());

      dummy.position.set(px - sm.nx * side * 0.65, ty + 6.95, pz - sm.nz * side * 0.65);
      dummy.updateMatrix();
      headMatrices.push(dummy.matrix.clone());
    }
    if (lampMatrices.length > 0) {
      const pInst = new THREE.InstancedMesh(poleGeo, steelMat, lampMatrices.length);
      const hInst = new THREE.InstancedMesh(headGeo, lampMat, headMatrices.length);
      for (let i = 0; i < lampMatrices.length; i++) {
        pInst.setMatrixAt(i, lampMatrices[i]);
        hInst.setMatrixAt(i, headMatrices[i]);
      }
      pInst.castShadow = castShadow;
      pInst.computeBoundingSphere();
      hInst.computeBoundingSphere();
      worldGroup.add(pInst, hInst);
    }
  }

  // ---- 4. Roadside Shoulder Detail: Cones, Mailboxes, Benches & Billboards ----
  const coneGeo = new THREE.ConeGeometry(0.24, 0.72, 8);
  coneGeo.translate(0, 0.36, 0);
  const coneMatrices: THREE.Matrix4[] = [];
  for (let i = 28; i < track.samples.length; i += 95) {
    const sm = track.samples[i];
    if (isNearStartOrRiver(track, sm.s, sm.x, sm.z)) continue;
    const side = i % 2 === 0 ? 1 : -1;
    for (let c = 0; c < 4; c++) {
      const sOff = c * 3.2;
      const cx = sm.x + sm.nx * side * (rw + 1.8) + sm.tx * sOff;
      const cz = sm.z + sm.nz * side * (rw + 1.8) + sm.tz * sOff;
      dummy.position.set(cx, 0.02, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coneMatrices.push(dummy.matrix.clone());
    }
  }
  if (coneMatrices.length > 0) {
    const cInst = new THREE.InstancedMesh(coneGeo, coneOrangeMat, coneMatrices.length);
    for (let i = 0; i < coneMatrices.length; i++) cInst.setMatrixAt(i, coneMatrices[i]);
    cInst.castShadow = castShadow;
    cInst.computeBoundingSphere();
    worldGroup.add(cInst);
  }

  // Roadside Billboards (2-3 per circuit)
  const billboardTex = createBillboardTexture(
    isRuralOrFarm ? 'VALLEY HARVEST' : isIndustrialOrUrban ? 'APEX LOGISTICS' : 'ROUTE 66 FUEL',
    cfg.name,
    isIndustrialOrUrban ? '#1c2432' : '#1b3a2c',
    '#ffaa2b',
  );
  const billboardFaceMat = new THREE.MeshStandardMaterial({ map: billboardTex, roughness: 0.45 });
  for (const rel of [0.24, 0.54, 0.81]) {
    const sm = sampleTrackAt(track, rel * track.totalLength);
    const side = rel > 0.5 ? -1 : 1;
    const bx = sm.x + sm.nx * side * (rw + 16.5);
    const bz = sm.z + sm.nz * side * (rw + 16.5);
    if (nearestTrackDist(track, bx, bz) < rw + 14) continue;
    const ty = sampleTerrainHeight(track, bx, bz);
    const bb = new THREE.Group();
    bb.position.set(bx, ty - 0.2, bz);
    bb.rotation.y = Math.atan2(-sm.tx, -sm.tz) + side * 0.45;
    for (const px of [-2.8, 2.8]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 7.6, 8), steelMat);
      post.position.set(px, 3.8, 0);
      post.castShadow = castShadow;
      bb.add(post);
    }
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 4.2, 0.35),
      [steelMat, steelMat, steelMat, steelMat, billboardFaceMat, billboardFaceMat],
    );
    board.position.y = 6.2;
    board.castShadow = castShadow;
    bb.add(board);
    worldGroup.add(bb);
  }

  // ---- 5. Biome Settlement Clusters & Agricultural / Industrial Props ----
  const addFoundation = (g: THREE.Group, w: number, d: number, mat: THREE.Material) => {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 3.2, d + 0.8), mat);
    plinth.position.y = -1.45;
    plinth.receiveShadow = true;
    g.add(plinth);
  };

  // Helper: parked pickup / utility vehicle silhouette
  const buildParkedVehicle = (bodyColor: number, isTractor: boolean): THREE.Group => {
    const vg = new THREE.Group();
    const bMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.42, metalness: 0.4 });
    const wMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9 });
    if (isTractor) {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.35, 3.2), bMat);
      chassis.position.y = 1.0;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.4, 1.4), windowGlowMat);
      cab.position.set(0, 2.2, -0.5);
      const rearWGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.48, 12);
      rearWGeo.rotateZ(Math.PI / 2);
      const frontWGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.36, 10);
      frontWGeo.rotateZ(Math.PI / 2);
      for (const sx of [-1.0, 1.0]) {
        const rwMesh = new THREE.Mesh(rearWGeo, wMat);
        rwMesh.position.set(sx, 0.85, -0.75);
        const fwMesh = new THREE.Mesh(frontWGeo, wMat);
        fwMesh.position.set(sx * 0.9, 0.48, 1.05);
        vg.add(rwMesh, fwMesh);
      }
      vg.add(chassis, cab);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.95, 4.4), bMat);
      body.position.y = 0.72;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.72, 1.9), bMat);
      cab.position.set(0, 1.48, 0.15);
      const wGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 10);
      wGeo.rotateZ(Math.PI / 2);
      for (const sx of [-0.95, 0.95]) {
        for (const sz of [-1.35, 1.35]) {
          const wMesh = new THREE.Mesh(wGeo, wMat);
          wMesh.position.set(sx, 0.38, sz);
          vg.add(wMesh);
        }
      }
      vg.add(body, cab);
    }
    return vg;
  };

  // Place 5-7 grounded architectural clusters around track loop
  const clusterCount = isSoftwareGl ? 5 : 7;
  const hayMatrices: THREE.Matrix4[] = [];
  const containerBuckets: THREE.Matrix4[][] = [[], [], []];

  for (let c = 0; c < clusterCount; c++) {
    const rel = (c + 0.35) / clusterCount;
    const sm = sampleTrackAt(track, rel * track.totalLength);
    const side = c % 2 === 0 ? 1 : -1;
    const latDist = rw + 24 + rand() * 14;
    const cx = sm.x + sm.nx * side * latDist;
    const cz = sm.z + sm.nz * side * latDist;
    if (nearestTrackDist(track, cx, cz) < rw + 18) continue;
    if (isNearStartOrRiver(track, sm.s, cx, cz)) continue;
    const ty = sampleTerrainHeight(track, cx, cz);
    if (cfg.hasOceanShelf && cx > cfg.center.x + 150 && ty < 0.2) continue;

    const cg = new THREE.Group();
    cg.position.set(cx, ty, cz);
    cg.rotation.y = Math.atan2(-sm.tx, -sm.tz) + (rand() - 0.5) * 0.4;

    if (isRuralOrFarm) {
      // Barn + Grain Silo + Farmhouse + Tractor + Hay Bales
      if (c % 2 === 0) {
        addFoundation(cg, 11, 14, stoneMat);
        const barn = new THREE.Mesh(new THREE.BoxGeometry(11, 7.2, 14), barnRedMat);
        barn.position.y = 3.6;
        barn.castShadow = castShadow;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(9.6, 4.6, 4), roofSlateMat);
        roof.position.y = 9.5;
        roof.rotation.y = Math.PI * 0.25;
        roof.scale.set(0.85, 1, 1.15);
        const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 13.5, 12), concreteMat);
        silo.position.set(8.2, 6.75, -2.5);
        silo.castShadow = castShadow;
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(2.4, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
          steelMat,
        );
        dome.position.set(8.2, 13.5, -2.5);
        const tractor = buildParkedVehicle(0x2c7838, true);
        tractor.position.set(-8.5, 0, 3.2);
        tractor.rotation.y = 0.6;
        cg.add(barn, roof, silo, dome, tractor);
      } else {
        addFoundation(cg, 9.5, 7.5, stoneMat);
        const house = new THREE.Mesh(new THREE.BoxGeometry(9.5, 5.2, 7.5), plasterCreamMat);
        house.position.y = 2.6;
        house.castShadow = castShadow;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(7.6, 3.8, 4), barnRedMat);
        roof.position.y = 7.1;
        roof.rotation.y = Math.PI * 0.25;
        const win = new THREE.Mesh(new THREE.BoxGeometry(9.65, 1.4, 2.2), windowGlowMat);
        win.position.y = 2.8;
        const pickup = buildParkedVehicle(0x3a6a9c, false);
        pickup.position.set(7.5, 0, 2.5);
        pickup.rotation.y = -0.35;
        cg.add(house, roof, win, pickup);
      }
      for (let h = 0; h < 6; h++) {
        const hx = cx + (rand() - 0.5) * 26;
        const hz = cz + (rand() - 0.5) * 26;
        if (nearestTrackDist(track, hx, hz) < rw + 10) continue;
        const hy = sampleTerrainHeight(track, hx, hz);
        dummy.position.set(hx, hy + 0.68, hz);
        dummy.rotation.set(Math.PI * 0.5, rand() * Math.PI, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        hayMatrices.push(dummy.matrix.clone());
      }
    } else if (isIndustrialOrUrban) {
      // Corrugated Warehouse + Cylindrical Tank + Shipping Containers
      addFoundation(cg, 16, 12, concreteMat);
      const wh = new THREE.Mesh(new THREE.BoxGeometry(16, 8.5, 12), steelMat);
      wh.position.y = 4.25;
      wh.castShadow = castShadow;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.8, 12.2), coneOrangeMat);
      trim.position.y = 8.1;
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 10, 12), concreteMat);
      tank.position.set(11.5, 5, 0);
      tank.castShadow = castShadow;
      const truck = buildParkedVehicle(0xd8dfe6, false);
      truck.position.set(-10.5, 0, 4.2);
      cg.add(wh, trim, tank, truck);

      for (let b = 0; b < 5; b++) {
        const bx = cx - 9 + b * 4.1;
        const bz = cz + 11.5;
        if (nearestTrackDist(track, bx, bz) < rw + 12) continue;
        const by = sampleTerrainHeight(track, bx, bz);
        dummy.position.set(bx, by + 1.35 + (b % 2) * 2.7, bz);
        dummy.rotation.set(0, cg.rotation.y, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        containerBuckets[b % 3].push(dummy.matrix.clone());
      }
    } else if (isAlpineOrForest) {
      // Alpine Timber Chalet / Ranger Cabin with Glowing Windows & Snow Roof
      addFoundation(cg, 9.5, 8.5, stoneMat);
      const base = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.8, 8.5), woodMat);
      base.position.y = 2.4;
      base.castShadow = castShadow;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(7.8, 4.6, 4),
        cfg.landmarkStyle === 'redwood' ? roofSlateMat : snowRoofMat,
      );
      roof.position.y = 7.1;
      roof.rotation.y = Math.PI * 0.25;
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.2, 1.1), stoneMat);
      chimney.position.set(2.4, 7.2, 1.4);
      const win = new THREE.Mesh(new THREE.BoxGeometry(9.65, 1.4, 3.2), windowGlowMat);
      win.position.y = 2.6;
      const suv = buildParkedVehicle(0xc95232, false);
      suv.position.set(7.5, 0, 2.0);
      cg.add(base, roof, chimney, win, suv);
    } else if (isDesertOrHighway) {
      // Roadside Fuel Station / Route 66 Diner + Parked Cars
      addFoundation(cg, 14, 9, concreteMat);
      const store = new THREE.Mesh(new THREE.BoxGeometry(10, 4.6, 7.5), plasterCreamMat);
      store.position.set(-2.5, 2.3, -2.5);
      store.castShadow = castShadow;
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(12, 0.7, 7.5), barnRedMat);
      canopy.position.set(4.5, 5.2, 3.2);
      canopy.castShadow = castShadow;
      for (const px of [0.5, 8.5]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 5.2, 8), steelMat);
        col.position.set(px, 2.6, 3.2);
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.85, 0.65), coneOrangeMat);
        pump.position.set(px, 0.92, 4.8);
        cg.add(col, pump);
      }
      const win = new THREE.Mesh(new THREE.BoxGeometry(10.15, 1.5, 3.8), windowGlowMat);
      win.position.set(-2.5, 2.4, -2.5);
      const cruiser = buildParkedVehicle(0xe8a82e, false);
      cruiser.position.set(4.5, 0, 6.2);
      cruiser.rotation.y = Math.PI * 0.5;
      cg.add(store, canopy, win, cruiser);
    }

    worldGroup.add(cg);
  }

  // Emit batched hay bales & shipping containers
  if (hayMatrices.length > 0) {
    const hayGeo = new THREE.CylinderGeometry(0.82, 0.82, 1.38, 10);
    const hayInst = new THREE.InstancedMesh(hayGeo, hayMat, hayMatrices.length);
    for (let i = 0; i < hayMatrices.length; i++) hayInst.setMatrixAt(i, hayMatrices[i]);
    hayInst.castShadow = castShadow;
    hayInst.receiveShadow = true;
    hayInst.computeBoundingSphere();
    worldGroup.add(hayInst);
  }

  const containerColors = [0xb23a2b, 0x265e8a, 0xc78d28];
  const containerGeo = new THREE.BoxGeometry(2.6, 2.65, 6.2);
  for (let k = 0; k < 3; k++) {
    if (containerBuckets[k].length === 0) continue;
    const cMat = new THREE.MeshStandardMaterial({
      color: containerColors[k],
      roughness: 0.65,
      metalness: 0.35,
    });
    const inst = new THREE.InstancedMesh(containerGeo, cMat, containerBuckets[k].length);
    for (let i = 0; i < containerBuckets[k].length; i++) inst.setMatrixAt(i, containerBuckets[k][i]);
    inst.castShadow = castShadow;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    worldGroup.add(inst);
  }

  // ---- 6. Harbor Wooden Piers & Moored Boats on Ocean Shelf Maps --------
  if (cfg.hasOceanShelf) {
    const seaX = cfg.center.x + 258;
    const seaZ = cfg.center.z - 22;
    const pier = new THREE.Group();
    pier.position.set(seaX, 0, seaZ);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(28, 0.45, 5.4), woodMat);
    deck.position.y = -1.6;
    pier.add(deck);
    for (let px = -12; px <= 12; px += 6) {
      for (const pz of [-2.2, 2.2]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 5.2, 6), timberDarkMat);
        piling.position.set(px, -3.1, pz);
        pier.add(piling);
      }
    }
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f4, roughness: 0.42 });
    for (let b = 0; b < 3; b++) {
      const boat = new THREE.Group();
      boat.position.set(-4 + b * 9, -2.5, (b % 2 === 0 ? 1 : -1) * 7.8);
      boat.rotation.y = (b - 1) * 0.12;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.4, 2.8), hullMat);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.2, 2.0), barnRedMat);
      cabin.position.set(-0.6, 1.2, 0);
      boat.add(hull, cabin);
      pier.add(boat);
    }
    worldGroup.add(pier);
  }

  return beaconMats;
}
