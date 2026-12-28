import * as THREE from 'three';

/**
 * Spatial Chunk Partitioning for Frustum Culling (Technique #5).
 *
 * Splits large world-wide InstancedMesh sets (trees, boulders, grass, wildflowers)
 * into XZ spatial chunks so Three.js can cull entire off-camera zones with exact
 * bounding spheres instead of submitting every instance across the entire map.
 */

export interface ChunkInstanceEntry {
  matrix: THREE.Matrix4;
  tint?: THREE.Color;
}

const _pos = new THREE.Vector3();

/**
 * Partitions entries into grid cells of `chunkSize` meters and creates one
 * frustum-culled InstancedMesh per occupied cell with a tight bounding sphere.
 */
export function buildChunkedInstancedMeshes(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  entries: ChunkInstanceEntry[],
  chunkSize: number,
  opts: {
    castShadow?: boolean;
    receiveShadow?: boolean;
    customDepthMaterial?: THREE.Material;
    minChunkEntries?: number;
  } = {},
): THREE.InstancedMesh[] {
  if (entries.length === 0) return [];
  const minThreshold = opts.minChunkEntries ?? 24;

  // Small sets stay as 1 draw call to avoid unnecessary draw-call splitting.
  if (entries.length <= minThreshold) {
    const inst = new THREE.InstancedMesh(geo, mat, entries.length);
    for (let i = 0; i < entries.length; i++) {
      inst.setMatrixAt(i, entries[i].matrix);
      if (entries[i].tint) inst.setColorAt(i, entries[i].tint!);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = opts.castShadow ?? false;
    inst.receiveShadow = opts.receiveShadow ?? true;
    inst.frustumCulled = true;
    if (opts.customDepthMaterial) inst.customDepthMaterial = opts.customDepthMaterial;
    inst.computeBoundingBox();
    inst.computeBoundingSphere();
    return [inst];
  }

  const buckets = new Map<string, ChunkInstanceEntry[]>();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    _pos.setFromMatrixPosition(e.matrix);
    const cx = Math.floor(_pos.x / chunkSize);
    const cz = Math.floor(_pos.z / chunkSize);
    const key = `${cx},${cz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(e);
  }

  const meshes: THREE.InstancedMesh[] = [];
  for (const list of buckets.values()) {
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) {
      inst.setMatrixAt(i, list[i].matrix);
      if (list[i].tint) inst.setColorAt(i, list[i].tint!);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = opts.castShadow ?? false;
    inst.receiveShadow = opts.receiveShadow ?? true;
    inst.frustumCulled = true;
    if (opts.customDepthMaterial) inst.customDepthMaterial = opts.customDepthMaterial;
    inst.computeBoundingBox();
    inst.computeBoundingSphere();
    meshes.push(inst);
  }
  return meshes;
}

/**
 * 3-Level Distance LOD Manager with Hysteresis (Technique #3).
 *
 * Groups spatial chunks into LOD0 (high detail up close), LOD1 (medium detail
 * at mid-distance), and LOD2 (ultra-low-poly far silhouette). Switches cleanly
 * with hysteresis bands so objects never flicker at distance thresholds.
 */
export interface LodChunkGroup {
  center: THREE.Vector3;
  lod0: THREE.Object3D[];
  lod1: THREE.Object3D[];
  lod2: THREE.Object3D[];
  currentLevel: 0 | 1 | 2;
  /** Thresholds in meters (squared computed internally). */
  dist0to1: number;
  dist1to2: number;
  hysteresis: number;
}

export class ChunkLodManager {
  private readonly groups: LodChunkGroup[] = [];
  private activeLod0 = 0;
  private activeLod1 = 0;
  private activeLod2 = 0;

  clear(): void {
    this.groups.length = 0;
    this.activeLod0 = 0;
    this.activeLod1 = 0;
    this.activeLod2 = 0;
  }

  register(group: Omit<LodChunkGroup, 'currentLevel'>): void {
    const full: LodChunkGroup = { ...group, currentLevel: 0 };
    for (const o of full.lod0) o.visible = true;
    for (const o of full.lod1) o.visible = false;
    for (const o of full.lod2) o.visible = false;
    this.groups.push(full);
  }

  update(cameraPos: THREE.Vector3): void {
    let c0 = 0;
    let c1 = 0;
    let c2 = 0;

    for (let i = 0; i < this.groups.length; i++) {
      const g = this.groups[i];
      const dx = g.center.x - cameraPos.x;
      const dy = g.center.y - cameraPos.y;
      const dz = g.center.z - cameraPos.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      let next: 0 | 1 | 2 = g.currentLevel;
      const h = g.hysteresis;

      if (g.currentLevel === 0) {
        if (dist > g.dist1to2 + h) next = 2;
        else if (dist > g.dist0to1 + h) next = 1;
      } else if (g.currentLevel === 1) {
        if (dist < g.dist0to1 - h) next = 0;
        else if (dist > g.dist1to2 + h) next = 2;
      } else {
        if (dist < g.dist0to1 - h) next = 0;
        else if (dist < g.dist1to2 - h) next = 1;
      }

      if (next !== g.currentLevel) {
        g.currentLevel = next;
        for (const o of g.lod0) o.visible = next === 0;
        for (const o of g.lod1) o.visible = next === 1;
        for (const o of g.lod2) o.visible = next === 2;
      }

      if (next === 0) c0++;
      else if (next === 1) c1++;
      else c2++;
    }

    this.activeLod0 = c0;
    this.activeLod1 = c1;
    this.activeLod2 = c2;
  }

  getSummary(): { total: number; lod0: number; lod1: number; lod2: number } {
    return {
      total: this.groups.length,
      lod0: this.activeLod0,
      lod1: this.activeLod1,
      lod2: this.activeLod2,
    };
  }
}
