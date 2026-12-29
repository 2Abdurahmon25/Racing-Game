import * as THREE from 'three';
import {
  acceleratedRaycast,
  computeBoundsTree,
  disposeBoundsTree,
} from 'three-mesh-bvh';

let bvhPatched = false;

/**
 * Registers three-mesh-bvh acceleration methods onto Three.js BufferGeometry & Mesh
 * prototypes once, enabling fast wheel-to-ground, barrier, and AI line-of-sight raycasts.
 */
export function ensureBvhInstalled(): void {
  if (bvhPatched) return;
  bvhPatched = true;
  (THREE.BufferGeometry.prototype as unknown as { computeBoundsTree: typeof computeBoundsTree }).computeBoundsTree =
    computeBoundsTree;
  (THREE.BufferGeometry.prototype as unknown as { disposeBoundsTree: typeof disposeBoundsTree }).disposeBoundsTree =
    disposeBoundsTree;
  THREE.Mesh.prototype.raycast = acceleratedRaycast;
}

/**
 * Builds a BVH bounds tree for a static terrain/road/barrier geometry.
 */
export function attachStaticBvh(geometry: THREE.BufferGeometry): void {
  ensureBvhInstalled();
  const geo = geometry as THREE.BufferGeometry & {
    boundsTree?: unknown;
    computeBoundsTree?: () => void;
  };
  if (!geo.boundsTree && typeof geo.computeBoundsTree === 'function') {
    try {
      geo.computeBoundsTree();
    } catch {
      // Safe fallback for non-indexed or empty helper geometries
    }
  }
}
