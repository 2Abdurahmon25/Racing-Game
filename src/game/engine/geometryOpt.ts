import * as THREE from 'three';

/**
 * BufferGeometry Optimization Suite:
 *  - Technique #6: Vertex Indexing & deduplication (Uint16 if <65536 verts, else Uint32)
 *  - Technique #8: Vertex Attribute Quantization (Int8 normalized normals, Uint16 normalized
 *                  UVs when in [0,1], Uint8 normalized vertex colors)
 *  - Technique #9: Attribute Compression & stripping of unused channels + byte accounting
 */

export interface GeometryOptStats {
  geometriesOptimized: number;
  bytesBefore: number;
  bytesAfter: number;
  verticesBefore: number;
  verticesAfter: number;
  attributesStripped: number;
  indexedCount: number;
  quantizedCount: number;
}

export interface OptimizeOptions {
  /** Strip attributes not needed by the paired material (e.g. uv2, tangent, color). */
  stripUnusedUv1?: boolean;
  stripVertexColors?: boolean;
  stripTangent?: boolean;
  /** Quantize normal -> Int8Array(norm), uv (when in [0,1]) -> Uint16Array(norm), color -> Uint8Array(norm). */
  quantize?: boolean;
  /** Position welding tolerance for vertex indexing. Default 1e-4. */
  tolerance?: number;
}

const globalOptStats: GeometryOptStats = {
  geometriesOptimized: 0,
  bytesBefore: 0,
  bytesAfter: 0,
  verticesBefore: 0,
  verticesAfter: 0,
  attributesStripped: 0,
  indexedCount: 0,
  quantizedCount: 0,
};

export function resetGeometryOptStats(): void {
  globalOptStats.geometriesOptimized = 0;
  globalOptStats.bytesBefore = 0;
  globalOptStats.bytesAfter = 0;
  globalOptStats.verticesBefore = 0;
  globalOptStats.verticesAfter = 0;
  globalOptStats.attributesStripped = 0;
  globalOptStats.indexedCount = 0;
  globalOptStats.quantizedCount = 0;
}

export function getGeometryOptStats(): Readonly<GeometryOptStats> {
  return globalOptStats;
}

export function getGeometryByteSize(geo: THREE.BufferGeometry): number {
  let total = 0;
  for (const attr of Object.values(geo.attributes)) {
    if (attr && 'array' in attr && attr.array) {
      total += attr.array.byteLength;
    }
  }
  if (geo.index && geo.index.array) {
    total += geo.index.array.byteLength;
  }
  return total;
}

function quantizeFloatKey(v: number, invTol: number): number {
  return Math.round(v * invTol);
}

/**
 * Technique #6: Convert a geometry to indexed form, weld identical vertices
 * across position/normal/uv/color, and pick the smallest index type that fits
 * (Uint16Array if vertex count < 65,536, otherwise Uint32Array).
 */
export function ensureIndexedGeometry(
  geo: THREE.BufferGeometry,
  tolerance = 1e-4,
): { changed: boolean; indexType: 'Uint16' | 'Uint32'; vertsBefore: number; vertsAfter: number } {
  const posAttr = geo.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    return { changed: false, indexType: 'Uint16', vertsBefore: 0, vertsAfter: 0 };
  }

  // Already indexed with minimal index array? Check if we can shrink Uint32 -> Uint16.
  if (geo.index) {
    const vCount = posAttr.count;
    if (vCount < 65536 && geo.index.array instanceof Uint32Array) {
      const u16 = new Uint16Array(geo.index.count);
      u16.set(geo.index.array);
      geo.setIndex(new THREE.BufferAttribute(u16, 1));
      return { changed: true, indexType: 'Uint16', vertsBefore: vCount, vertsAfter: vCount };
    }
    return {
      changed: false,
      indexType: vCount < 65536 ? 'Uint16' : 'Uint32',
      vertsBefore: vCount,
      vertsAfter: vCount,
    };
  }

  const vCount = posAttr.count;
  // Don't weld geometries that use non-standard custom attributes to keep shaders 100% safe
  const attrNames = Object.keys(geo.attributes);
  const supported = new Set(['position', 'normal', 'uv', 'color']);
  if (attrNames.some((n) => !supported.has(n))) {
    const idxArr = vCount < 65536 ? new Uint16Array(vCount) : new Uint32Array(vCount);
    for (let i = 0; i < vCount; i++) idxArr[i] = i;
    geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
    return {
      changed: true,
      indexType: vCount < 65536 ? 'Uint16' : 'Uint32',
      vertsBefore: vCount,
      vertsAfter: vCount,
    };
  }

  const normAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');
  const colAttr = geo.getAttribute('color');
  const invTol = 1 / tolerance;

  const map = new Map<string, number>();
  const keptIndices: number[] = [];
  const newIndices = new Array<number>(vCount);

  for (let i = 0; i < vCount; i++) {
    let key = `${quantizeFloatKey(posAttr.getX(i), invTol)},${quantizeFloatKey(posAttr.getY(i), invTol)},${quantizeFloatKey(posAttr.getZ(i), invTol)}`;
    if (normAttr) {
      key += `|${quantizeFloatKey(normAttr.getX(i), 200)},${quantizeFloatKey(normAttr.getY(i), 200)},${quantizeFloatKey(normAttr.getZ(i), 200)}`;
    }
    if (uvAttr) {
      key += `|${quantizeFloatKey(uvAttr.getX(i), 1000)},${quantizeFloatKey(uvAttr.getY(i), 1000)}`;
    }
    if (colAttr) {
      key += `|${quantizeFloatKey(colAttr.getX(i), 255)},${quantizeFloatKey(colAttr.getY(i), 255)},${quantizeFloatKey(colAttr.getZ(i), 255)}`;
    }

    let mapped = map.get(key);
    if (mapped === undefined) {
      mapped = keptIndices.length;
      map.set(key, mapped);
      keptIndices.push(i);
    }
    newIndices[i] = mapped;
  }

  const outCount = keptIndices.length;
  // Only rebuild vertex arrays if we actually saved vertices OR added an index buffer
  if (outCount < vCount) {
    const newPos = new Float32Array(outCount * 3);
    for (let k = 0; k < outCount; k++) {
      const src = keptIndices[k];
      newPos[k * 3] = posAttr.getX(src);
      newPos[k * 3 + 1] = posAttr.getY(src);
      newPos[k * 3 + 2] = posAttr.getZ(src);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(newPos, 3));

    if (normAttr) {
      const newNorm = new Float32Array(outCount * 3);
      for (let k = 0; k < outCount; k++) {
        const src = keptIndices[k];
        newNorm[k * 3] = normAttr.getX(src);
        newNorm[k * 3 + 1] = normAttr.getY(src);
        newNorm[k * 3 + 2] = normAttr.getZ(src);
      }
      geo.setAttribute('normal', new THREE.BufferAttribute(newNorm, 3));
    }

    if (uvAttr) {
      const newUv = new Float32Array(outCount * 2);
      for (let k = 0; k < outCount; k++) {
        const src = keptIndices[k];
        newUv[k * 2] = uvAttr.getX(src);
        newUv[k * 2 + 1] = uvAttr.getY(src);
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(newUv, 2));
    }

    if (colAttr) {
      const itemSize = colAttr.itemSize;
      const newCol = new Float32Array(outCount * itemSize);
      for (let k = 0; k < outCount; k++) {
        const src = keptIndices[k];
        newCol[k * itemSize] = colAttr.getX(src);
        newCol[k * itemSize + 1] = colAttr.getY(src);
        newCol[k * itemSize + 2] = colAttr.getZ(src);
        if (itemSize > 3) newCol[k * itemSize + 3] = colAttr.getW(src);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(newCol, itemSize));
    }
  }

  const indexArr = outCount < 65536 ? new Uint16Array(vCount) : new Uint32Array(vCount);
  for (let i = 0; i < vCount; i++) indexArr[i] = newIndices[i];
  geo.setIndex(new THREE.BufferAttribute(indexArr, 1));

  return {
    changed: true,
    indexType: outCount < 65536 ? 'Uint16' : 'Uint32',
    vertsBefore: vCount,
    vertsAfter: outCount,
  };
}

/**
 * Technique #8: Quantize eligible vertex attributes to compact normalized
 * integer formats with zero visible quality loss:
 *  - normal -> Int8Array normalized (12 bytes -> 3 bytes per vertex, 4x smaller)
 *  - uv     -> Uint16Array normalized ONLY if all values fit in [0, 1] (8 -> 4 bytes)
 *  - color  -> Uint8Array normalized ONLY if all values fit in [0, 1] (12 -> 3 bytes)
 */
export function quantizeGeometry(geo: THREE.BufferGeometry): boolean {
  let didQuantize = false;

  const normAttr = geo.getAttribute('normal');
  if (normAttr && normAttr.array instanceof Float32Array && normAttr.itemSize === 3) {
    const q = new Int8Array(normAttr.count * 3);
    for (let i = 0; i < normAttr.count * 3; i++) {
      q[i] = Math.max(-127, Math.min(127, Math.round(normAttr.array[i] * 127)));
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(q, 3, true));
    didQuantize = true;
  }

  const uvAttr = geo.getAttribute('uv');
  if (uvAttr && uvAttr.array instanceof Float32Array && uvAttr.itemSize === 2) {
    let inUnit = true;
    for (let i = 0; i < uvAttr.array.length; i++) {
      const v = uvAttr.array[i];
      if (v < 0 || v > 1) {
        inUnit = false;
        break;
      }
    }
    if (inUnit) {
      const q = new Uint16Array(uvAttr.count * 2);
      for (let i = 0; i < uvAttr.array.length; i++) {
        q[i] = Math.max(0, Math.min(65535, Math.round(uvAttr.array[i] * 65535)));
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(q, 2, true));
      didQuantize = true;
    }
  }

  const colAttr = geo.getAttribute('color');
  if (colAttr && colAttr.array instanceof Float32Array) {
    let inUnit = true;
    for (let i = 0; i < colAttr.array.length; i++) {
      const v = colAttr.array[i];
      if (v < 0 || v > 1) {
        inUnit = false;
        break;
      }
    }
    if (inUnit) {
      const q = new Uint8Array(colAttr.array.length);
      for (let i = 0; i < colAttr.array.length; i++) {
        q[i] = Math.max(0, Math.min(255, Math.round(colAttr.array[i] * 255)));
      }
      geo.setAttribute('color', new THREE.BufferAttribute(q, colAttr.itemSize, true));
      didQuantize = true;
    }
  }

  return didQuantize;
}

/**
 * Technique #9: Strip unused attributes + index + quantize a BufferGeometry,
 * tracking exact byte/vertex savings in the global stats registry.
 */
export function optimizeGeometry(
  geo: THREE.BufferGeometry,
  options: OptimizeOptions = {},
): THREE.BufferGeometry {
  if (geo.userData.__sdOptimized) return geo;
  geo.userData.__sdOptimized = true;

  const bytesBefore = getGeometryByteSize(geo);
  const posAttr = geo.getAttribute('position');
  const vertsBefore = posAttr ? posAttr.count : 0;

  let stripped = 0;
  if (options.stripTangent && geo.getAttribute('tangent')) {
    geo.deleteAttribute('tangent');
    stripped++;
  }
  if (options.stripUnusedUv1 && geo.getAttribute('uv1')) {
    geo.deleteAttribute('uv1');
    stripped++;
  }
  if (options.stripVertexColors && geo.getAttribute('color')) {
    geo.deleteAttribute('color');
    stripped++;
  }

  const idxRes = ensureIndexedGeometry(geo, options.tolerance ?? 1e-4);
  const qDone = options.quantize === false ? false : quantizeGeometry(geo);

  const bytesAfter = getGeometryByteSize(geo);
  const vertsAfter = geo.getAttribute('position')?.count ?? vertsBefore;

  globalOptStats.geometriesOptimized++;
  globalOptStats.bytesBefore += bytesBefore;
  globalOptStats.bytesAfter += bytesAfter;
  globalOptStats.verticesBefore += vertsBefore;
  globalOptStats.verticesAfter += vertsAfter;
  globalOptStats.attributesStripped += stripped;
  if (idxRes.changed) globalOptStats.indexedCount++;
  if (qDone) globalOptStats.quantizedCount++;

  return geo;
}

/**
 * Walks an Object3D subtree and optimizes every unique static BufferGeometry
 * based on what attributes its material(s) actually consume.
 */
export function optimizeObject3DTree(root: THREE.Object3D): GeometryOptStats {
  const seen = new Set<THREE.BufferGeometry>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry;
    if (seen.has(geo) || geo.userData.__sdOptimized) return;
    seen.add(geo);

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const usesVertexColors = mats.some((m) => (m as THREE.MeshStandardMaterial)?.vertexColors);
    const usesAoOrLightMap = mats.some((m) => {
      const std = m as THREE.MeshStandardMaterial;
      return Boolean(std?.aoMap || std?.lightMap);
    });
    const usesAnisotropy = mats.some((m) => {
      const phys = m as THREE.MeshPhysicalMaterial;
      return Boolean(phys?.anisotropy && phys.anisotropy > 0);
    });

    optimizeGeometry(geo, {
      stripVertexColors: !usesVertexColors,
      stripUnusedUv1: !usesAoOrLightMap,
      stripTangent: !usesAnisotropy,
      quantize: true,
    });
  });

  return { ...globalOptStats };
}

export interface SceneMemoryEstimate {
  geometryBytes: number;
  textureBytes: number;
  activeInstances: number;
  uniqueMaterials: number;
  meshCount: number;
  instancedMeshCount: number;
}

/**
 * Estimates live GPU memory, active instance count, and unique material count
 * across the entire Three.js scene (used by the toggleable debug overlay).
 */
export function estimateSceneStats(scene: THREE.Scene): SceneMemoryEstimate {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  const texKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'aoMap',
    'bumpMap',
    'metalnessMap',
    'emissiveMap',
    'alphaMap',
  ] as const;

  let geometryBytes = 0;
  let textureBytes = 0;
  let activeInstances = 0;
  let meshCount = 0;
  let instancedMeshCount = 0;

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!obj.visible) return;
    meshCount++;

    const inst = obj as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      instancedMeshCount++;
      activeInstances += inst.count;
      // Add instanceMatrix + instanceColor buffer sizes once per InstancedMesh
      geometryBytes += inst.instanceMatrix.array.byteLength;
      if (inst.instanceColor) geometryBytes += inst.instanceColor.array.byteLength;
    }

    if (mesh.geometry && !seenGeos.has(mesh.geometry)) {
      seenGeos.add(mesh.geometry);
      geometryBytes += getGeometryByteSize(mesh.geometry);
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || seenMats.has(m)) continue;
      seenMats.add(m);
      const rec = m as unknown as Record<string, unknown>;
      for (const k of texKeys) {
        const tex = rec[k];
        if (tex instanceof THREE.Texture && !seenTex.has(tex)) {
          seenTex.add(tex);
          const img = tex.image as { width?: number; height?: number } | undefined;
          const w = img?.width ?? 0;
          const h = img?.height ?? 0;
          // RGBA8 * 1.333 mipmap overhead
          textureBytes += w * h * 4 * (tex.generateMipmaps ? 1.333 : 1);
        }
      }
    }
  });

  return {
    geometryBytes,
    textureBytes,
    activeInstances,
    uniqueMaterials: seenMats.size,
    meshCount,
    instancedMeshCount,
  };
}
