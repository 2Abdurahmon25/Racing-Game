import * as THREE from 'three';

/**
 * Shared Material Variant Pool (Technique #7).
 *
 * Deduplicates identical MeshStandardMaterial / MeshPhysicalMaterial /
 * MeshBasicMaterial instances across tracks, scenery, landmarks, and props so
 * GPU shader programs and material state switches stay minimal.
 *
 * Materials returned by this pool are owned by the pool and MUST NOT be
 * disposed individually by disposeObject3DTree — call pool.disposeAll() only
 * when tearing down the engine (or pass pool.getProtectedSet() to disposers).
 */

export interface StandardMatSpec {
  color: number;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  side?: THREE.Side;
  vertexColors?: boolean;
  flatShading?: boolean;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  roughnessMap?: THREE.Texture | null;
  aoMap?: THREE.Texture | null;
  alphaTest?: number;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
  envMapIntensity?: number;
  toneMapped?: boolean;
  fog?: boolean;
  depthTest?: boolean;
  metalnessMap?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
}

export interface BasicMatSpec {
  color: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  side?: THREE.Side;
  vertexColors?: boolean;
  blending?: THREE.Blending;
  map?: THREE.Texture | null;
}

function quantNum(v: number | undefined, fallback: number): string {
  return (v ?? fallback).toFixed(3);
}

function texKey(t: THREE.Texture | null | undefined): string {
  return t ? String(t.uuid) : 'none';
}

export class MaterialPool {
  private readonly standardCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly basicCache = new Map<string, THREE.MeshBasicMaterial>();
  private readonly protectedSet = new Set<THREE.Material>();
  private requestedCount = 0;

  getStandard(spec: StandardMatSpec): THREE.MeshStandardMaterial {
    this.requestedCount++;
    const key = [
      'std',
      spec.color.toString(16),
      quantNum(spec.roughness, 0.8),
      quantNum(spec.metalness, 0.0),
      (spec.emissive ?? 0).toString(16),
      quantNum(spec.emissiveIntensity, 0.0),
      spec.transparent ? 1 : 0,
      quantNum(spec.opacity, 1.0),
      spec.depthWrite === false ? 0 : 1,
      spec.side ?? THREE.FrontSide,
      spec.vertexColors ? 1 : 0,
      spec.flatShading ? 1 : 0,
      texKey(spec.map),
      texKey(spec.normalMap),
      texKey(spec.roughnessMap),
      texKey(spec.aoMap),
      quantNum(spec.alphaTest, 0),
      spec.polygonOffset ? 1 : 0,
      spec.polygonOffsetFactor ?? 0,
      spec.polygonOffsetUnits ?? 0,
      quantNum(spec.envMapIntensity, 1.0),
      spec.toneMapped === false ? 0 : 1,
      spec.fog === false ? 0 : 1,
      spec.depthTest === false ? 0 : 1,
      texKey(spec.metalnessMap),
      texKey(spec.emissiveMap),
    ].join('|');

    const cached = this.standardCache.get(key);
    if (cached) return cached;

    const mat = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.roughness ?? 0.8,
      metalness: spec.metalness ?? 0.0,
      emissive: spec.emissive ?? 0x000000,
      emissiveIntensity: spec.emissiveIntensity ?? 0.0,
      transparent: spec.transparent ?? false,
      opacity: spec.opacity ?? 1.0,
      depthWrite: spec.depthWrite ?? true,
      depthTest: spec.depthTest ?? true,
      side: spec.side ?? THREE.FrontSide,
      vertexColors: spec.vertexColors ?? false,
      flatShading: spec.flatShading ?? false,
      map: spec.map ?? null,
      normalMap: spec.normalMap ?? null,
      roughnessMap: spec.roughnessMap ?? null,
      aoMap: spec.aoMap ?? null,
      metalnessMap: spec.metalnessMap ?? null,
      emissiveMap: spec.emissiveMap ?? null,
      alphaTest: spec.alphaTest ?? 0,
      polygonOffset: spec.polygonOffset ?? false,
      polygonOffsetFactor: spec.polygonOffsetFactor ?? 0,
      polygonOffsetUnits: spec.polygonOffsetUnits ?? 0,
      envMapIntensity: spec.envMapIntensity ?? 1.0,
      toneMapped: spec.toneMapped ?? true,
      fog: spec.fog ?? true,
    });

    this.standardCache.set(key, mat);
    this.protectedSet.add(mat);
    return mat;
  }

  getBasic(spec: BasicMatSpec): THREE.MeshBasicMaterial {
    this.requestedCount++;
    const key = [
      'bas',
      spec.color.toString(16),
      spec.transparent ? 1 : 0,
      quantNum(spec.opacity, 1.0),
      spec.depthWrite === false ? 0 : 1,
      spec.side ?? THREE.FrontSide,
      spec.vertexColors ? 1 : 0,
      spec.blending ?? THREE.NormalBlending,
      texKey(spec.map),
    ].join('|');

    const cached = this.basicCache.get(key);
    if (cached) return cached;

    const mat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: spec.transparent ?? false,
      opacity: spec.opacity ?? 1.0,
      depthWrite: spec.depthWrite ?? true,
      side: spec.side ?? THREE.FrontSide,
      vertexColors: spec.vertexColors ?? false,
      blending: spec.blending ?? THREE.NormalBlending,
      map: spec.map ?? null,
    });

    this.basicCache.set(key, mat);
    this.protectedSet.add(mat);
    return mat;
  }

  getProtectedSet(): Set<THREE.Material> {
    return this.protectedSet;
  }

  getStats(): { uniqueMaterials: number; requestedCount: number; dedupedCount: number } {
    const uniqueMaterials = this.standardCache.size + this.basicCache.size;
    return {
      uniqueMaterials,
      requestedCount: this.requestedCount,
      dedupedCount: Math.max(0, this.requestedCount - uniqueMaterials),
    };
  }

  disposeAll(): void {
    for (const m of this.standardCache.values()) m.dispose();
    for (const m of this.basicCache.values()) m.dispose();
    this.standardCache.clear();
    this.basicCache.clear();
    this.protectedSet.clear();
    this.requestedCount = 0;
  }
}

/**
 * Shared singleton material pool used by world/prop/landmark builders.
 */
export const sharedMaterialPool = new MaterialPool();

/**
 * Deduplicates identical non-custom materials inside an existing Object3D tree
 * in-place so existing procedural builders (cars, landmarks, props) share the
 * minimum number of GPU materials and shader programs without altering visuals.
 */
export function deduplicateTreeMaterials(
  root: THREE.Object3D,
  pool: MaterialPool = sharedMaterialPool,
): { before: number; after: number } {
  const seenBefore = new Set<THREE.Material>();
  const seenAfter = new Set<THREE.Material>();

  const canDedupe = (m: THREE.Material): boolean => {
    // Skip materials with custom shaders (onBeforeCompile / ShaderMaterial)
    if (m instanceof THREE.ShaderMaterial) return false;
    if (m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) return false;
    if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
    if (m.userData?.__noPool) return false;
    // Skip Physical materials (clearcoat/ior/transmission car paints) to preserve fidelity
    if (m instanceof THREE.MeshPhysicalMaterial) return false;
    // Skip emissive beacon materials mutated per-frame by night/weather atmosphere
    if ((m as THREE.MeshStandardMaterial).emissiveIntensity > 0) return false;
    return m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial;
  };

  const replaceMat = (m: THREE.Material): THREE.Material => {
    seenBefore.add(m);
    if (!canDedupe(m)) {
      seenAfter.add(m);
      return m;
    }
    if (m instanceof THREE.MeshStandardMaterial) {
      // Skip animated/special texture mats that aren't reusable
      const pooled = pool.getStandard({
        color: m.color.getHex(),
        roughness: m.roughness,
        metalness: m.metalness,
        emissive: m.emissive.getHex(),
        emissiveIntensity: m.emissiveIntensity,
        transparent: m.transparent,
        opacity: m.opacity,
        depthWrite: m.depthWrite,
        side: m.side,
        vertexColors: m.vertexColors,
        flatShading: m.flatShading,
        map: m.map,
        normalMap: m.normalMap,
        roughnessMap: m.roughnessMap,
        aoMap: m.aoMap,
        alphaTest: m.alphaTest,
        polygonOffset: m.polygonOffset,
        polygonOffsetFactor: m.polygonOffsetFactor,
        polygonOffsetUnits: m.polygonOffsetUnits,
        envMapIntensity: m.envMapIntensity,
        toneMapped: m.toneMapped,
        fog: m.fog,
        depthTest: m.depthTest,
        metalnessMap: m.metalnessMap,
        emissiveMap: m.emissiveMap,
      });
      if (pooled !== m) {
        m.dispose();
      }
      seenAfter.add(pooled);
      return pooled;
    }
    if (m instanceof THREE.MeshBasicMaterial) {
      const pooled = pool.getBasic({
        color: m.color.getHex(),
        transparent: m.transparent,
        opacity: m.opacity,
        depthWrite: m.depthWrite,
        side: m.side,
        vertexColors: m.vertexColors,
        blending: m.blending,
        map: m.map,
      });
      if (pooled !== m) {
        m.dispose();
      }
      seenAfter.add(pooled);
      return pooled;
    }
    seenAfter.add(m);
    return m;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => replaceMat(m));
    } else {
      mesh.material = replaceMat(mesh.material);
    }
  });

  return { before: seenBefore.size, after: seenAfter.size };
}
