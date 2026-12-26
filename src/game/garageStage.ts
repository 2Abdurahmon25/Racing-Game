import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

export interface GarageStage {
  group: THREE.Group;
  turntable: THREE.Group;
  ledRingMat: THREE.MeshStandardMaterial;
  deckY: number;
}

function createShowroomFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#151923';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural tile seams + micro speckle
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  for (let i = 0; i < 2400; i++) {
    const x = (i * 197) % 512;
    const y = (i * 331) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return tex;
}

/**
 * Builds an automotive architectural showroom pavilion with brushed metal turntable,
 * LED perimeter ring, ribbed rotunda walls, overhead softbox light bays, and studio rim lighting.
 */
export function buildGarageStage(isSoftwareGl: boolean): GarageStage {
  const group = new THREE.Group();
  group.visible = false;

  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
  }

  // Dark satin architectural showroom floor (controlled roughness so studio lights never mirror-blowout)
  const floorTex = createShowroomFloorTexture();
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xb0b8c6,
    map: floorTex,
    roughness: 0.58,
    metalness: 0.12,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Rotating Turntable Assembly (car sits at y = 0.14)
  const deckY = 0.14;
  const turntable = new THREE.Group();

  const outerBevel = new THREE.Mesh(
    new THREE.CylinderGeometry(4.65, 4.95, 0.12, 48),
    new THREE.MeshStandardMaterial({ color: 0x1a1f2b, metalness: 0.55, roughness: 0.46 }),
  );
  outerBevel.position.y = 0.06;
  outerBevel.receiveShadow = true;
  turntable.add(outerBevel);

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x202633,
    metalness: 0.42,
    roughness: 0.46,
  });
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(4.38, 4.45, deckY, 48), deckMat);
  deck.position.y = deckY * 0.5;
  deck.receiveShadow = true;
  turntable.add(deck);

  // Satin alloy center stripe markings on turntable
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x485266, metalness: 0.55, roughness: 0.42 });
  for (const sx of [-1.25, 1.25]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 6.2), stripeMat);
    line.position.set(sx, deckY + 0.008, 0);
    turntable.add(line);
  }

  // Warm orange LED perimeter ring separating outer bezel from turntable deck (below bloom washout threshold)
  const ledRingMat = new THREE.MeshStandardMaterial({
    color: 0xd96818,
    emissive: 0xe65510,
    emissiveIntensity: 0.92,
    roughness: 0.35,
  });
  const ledRing = new THREE.Mesh(new THREE.TorusGeometry(4.46, 0.036, 10, 64), ledRingMat);
  ledRing.rotation.x = Math.PI / 2;
  ledRing.position.y = deckY + 0.005;
  turntable.add(ledRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.3, 0.015, 6, 48),
    new THREE.MeshStandardMaterial({ color: 0x3b4454, metalness: 0.72, roughness: 0.35 }),
  );
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = deckY + 0.004;
  turntable.add(innerRing);

  group.add(turntable);

  // Curved Architectural Pavilion Backdrop & Ribbed Pillars
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x151924, roughness: 0.82, metalness: 0.12 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x202736, roughness: 0.64, metalness: 0.25 });
  const rotunda = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 24, 15, 36, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x11151e, roughness: 0.85, metalness: 0.08, side: THREE.BackSide }),
  );
  rotunda.position.y = 7.4;
  group.add(rotunda);

  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 14, 1.35), i % 2 === 0 ? pillarMat : wallMat);
    pillar.position.set(Math.cos(ang) * 23.1, 7.0, Math.sin(ang) * 23.1);
    pillar.rotation.y = -ang;
    group.add(pillar);
  }

  // Overhead Softbox Light Canopy Bays (calibrated softly so no haze or whiteout occurs)
  const canopyFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f131b, metalness: 0.7, roughness: 0.35 });
  const warmSoftboxMat = new THREE.MeshStandardMaterial({
    color: 0xc2b9ae,
    emissive: 0xc9b091,
    emissiveIntensity: 0.56,
    roughness: 0.48,
  });
  const coolSoftboxMat = new THREE.MeshStandardMaterial({
    color: 0x9fb8c9,
    emissive: 0x5c96b8,
    emissiveIntensity: 0.52,
    roughness: 0.48,
  });

  const lightBars: Array<{ x: number; z: number; ry: number; cool: boolean }> = [
    { x: -3.4, z: -1.6, ry: 0.2, cool: false },
    { x: 3.4, z: 1.6, ry: 0.2, cool: true },
    { x: 0, z: 0, ry: Math.PI / 2, cool: false },
  ];
  for (const lb of lightBars) {
    const bar = new THREE.Group();
    bar.position.set(lb.x, 7.8, lb.z);
    bar.rotation.y = lb.ry;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 10.5), canopyFrameMat);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 9.8),
      lb.cool ? coolSoftboxMat : warmSoftboxMat,
    );
    panel.rotation.x = Math.PI / 2;
    panel.position.y = -0.15;
    bar.add(frame, panel);
    group.add(bar);
  }

  // Three-Point Studio Lighting calibrated for crisp car contours without acne or blowout
  const keySpot = new THREE.SpotLight(0xffe6c8, 28, 38, Math.PI / 3.8, 0.72, 1.35);
  keySpot.position.set(-7.5, 9.6, 7.8);
  keySpot.target.position.set(0, 0.8, 0);
  if (!isSoftwareGl) {
    keySpot.castShadow = true;
    keySpot.shadow.mapSize.set(1024, 1024);
    keySpot.shadow.bias = -0.0002;
    keySpot.shadow.normalBias = 0.045;
  }
  group.add(keySpot, keySpot.target);

  const rimSpot = new THREE.SpotLight(0x7ac8f2, 22, 38, Math.PI / 3.8, 0.72, 1.35);
  rimSpot.position.set(8.2, 7.2, -8.5);
  rimSpot.target.position.set(0, 0.8, 0);
  group.add(rimSpot, rimSpot.target);

  const frontFill = new THREE.DirectionalLight(0xd6e0ec, 0.92);
  frontFill.position.set(4.5, 4.8, 9.5);
  group.add(frontFill);

  const studioHemi = new THREE.HemisphereLight(0x9fb8db, 0x262d3d, 0.78);
  group.add(studioHemi);

  if (!isSoftwareGl) {
    const softWarm = new THREE.RectAreaLight(0xebd4b6, 0.58, 1.5, 10.0);
    softWarm.position.set(-3.4, 7.55, -1.6);
    softWarm.lookAt(0, 0, 0);
    const softCool = new THREE.RectAreaLight(0x78b2d4, 0.52, 1.5, 10.0);
    softCool.position.set(3.4, 7.55, 1.6);
    softCool.lookAt(0, 0, 0);
    group.add(softWarm, softCool);
  }

  return { group, turntable, ledRingMat, deckY };
}
