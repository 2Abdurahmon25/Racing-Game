import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import { GameTextures } from '../textures';

/**
 * Creates a Three.js GLTFLoader configured with meshoptimizer's MeshoptDecoder
 * for fast loading of compressed .glb vehicles, wheels, spoilers, and props.
 */
export function createOptimizedGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

/**
 * Safely disposes native/WASM subsystems (e.g., JoltPhysicsBackend) so
 * heap allocations are reclaimed alongside Three.js scene resources.
 */
export function disposePhysicsResource(resource: { dispose: () => void } | null | undefined): void {
  if (!resource) return;
  try {
    resource.dispose();
  } catch {
    // Ignore teardown errors during shutdown
  }
}

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'aoMap',
  'bumpMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
] as const;

export function collectProtectedTextures(textures: GameTextures): Set<THREE.Texture> {
  const set = new Set<THREE.Texture>();
  const packs = [textures.sand, textures.road, textures.rock];
  for (const p of packs) {
    set.add(p.map);
    set.add(p.normalMap);
    set.add(p.roughnessMap);
    set.add(p.aoMap);
  }
  set.add(textures.carbon.map);
  set.add(textures.carbon.normalMap);
  set.add(textures.carbon.roughnessMap);
  set.add(textures.carPaint.normalMap);
  set.add(textures.carPaint.roughnessMap);
  set.add(textures.carPaint.aoMap);
  set.add(textures.tireTread.normalMap);
  set.add(textures.tireTread.roughnessMap);
  set.add(textures.barrier);
  set.add(textures.contactShadow);
  set.add(textures.brakeRotor.map);
  set.add(textures.brakeRotor.roughnessMap);
  set.add(textures.dashboard);
  set.add(textures.broadleaf);
  set.add(textures.wheatCrop);
  set.add(textures.wildflower);
  set.add(textures.signs.speed);
  set.add(textures.signs.curve);
  set.add(textures.signs.crossing);
  set.add(textures.signs.highway);
  return set;
}

function disposeMaterial(mat: THREE.Material, protectedTextures?: Set<THREE.Texture>): void {
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const val = rec[key];
    if (val instanceof THREE.Texture && !protectedTextures?.has(val)) {
      val.dispose();
    }
  }
  mat.dispose();
}

export function disposeObject3DTree(
  root: THREE.Object3D,
  protectedTextures?: Set<THREE.Texture>,
  protectedMaterials?: Set<THREE.Material>,
): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    const anyObj = obj as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
      dispose?: () => void;
    };

    if (obj !== root && typeof anyObj.dispose === 'function') {
      try {
        anyObj.dispose();
      } catch {
        // Ignore special object dispose errors
      }
    }

    if (anyObj.geometry && !seenGeos.has(anyObj.geometry)) {
      seenGeos.add(anyObj.geometry);
      const bvhGeo = anyObj.geometry as THREE.BufferGeometry & { disposeBoundsTree?: () => void };
      if (typeof bvhGeo.disposeBoundsTree === 'function') {
        try {
          bvhGeo.disposeBoundsTree();
        } catch {
          // Ignore if no bounds tree attached
        }
      }
      anyObj.geometry.dispose();
    }

    const mat = anyObj.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m && !seenMats.has(m) && !protectedMaterials?.has(m)) {
          seenMats.add(m);
          disposeMaterial(m, protectedTextures);
        }
      }
    } else if (mat && !seenMats.has(mat) && !protectedMaterials?.has(mat)) {
      seenMats.add(mat);
      disposeMaterial(mat, protectedTextures);
    }
  });
}
