import type { SolidCollider } from '../track';
import {
  PhysicsBackend,
  PhysicsBackendDiagnostics,
  PhysicsBackendKind,
  PhysicsBodyPose,
  StandardPhysicsBackend,
  VehicleBodySync,
} from './physicsBackend';

const LAYER_NON_MOVING = 0;
const LAYER_MOVING = 1;
const NUM_OBJECT_LAYERS = 2;
const NUM_BP_LAYERS = 2;

type JoltModule = typeof import('jolt-physics/wasm') extends { default: () => Promise<infer M> }
  ? M
  : any;

type JoltInstanceRef = {
  jolt: JoltModule;
  joltInterface: any;
  physicsSystem: any;
  bodyInterface: any;
  bpInterface: any;
  objVsBpFilter: any;
  objPairFilter: any;
  settings: any;
  staticBodyIds: any[];
  dynamicBodies: Map<string, any>;
  groundBodyId: any | null;
  stuntBodyId: any | null;
};

let cachedJoltPromise: Promise<JoltModule> | null = null;

async function loadJoltModule(): Promise<JoltModule> {
  if (!cachedJoltPromise) {
    cachedJoltPromise = (async () => {
      const [{ default: initJolt }, { default: wasmUrl }] = await Promise.all([
        import('jolt-physics/wasm'),
        import('jolt-physics/jolt-physics.wasm.wasm?url'),
      ]);
      return initJolt({
        locateFile: (fileName: string) => (fileName.endsWith('.wasm') ? wasmUrl : fileName),
      });
    })();
    cachedJoltPromise.catch(() => {
      cachedJoltPromise = null;
    });
  }
  return cachedJoltPromise;
}

/**
 * Opt-in WebAssembly Jolt Physics adapter.
 * Lazy-loads the WASM binary only when `init()` is called and strictly
 * tracks/destroys every Jolt body and settings allocation inside `dispose()`.
 */
export class JoltPhysicsBackend implements PhysicsBackend {
  public readonly kind: PhysicsBackendKind = 'jolt-wasm';
  private ref: JoltInstanceRef | null = null;
  private disposed = false;
  private initTimeMs = 0;
  private lastStepMs = 0;
  private fallbackReason: string | null = null;
  private pendingColliders: { colliders: SolidCollider[]; groundY: number } | null = null;
  private pendingStuntTris: Float32Array | null = null;

  public isReady(): boolean {
    return this.ref !== null && !this.disposed;
  }

  public async init(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.ref) return true;

    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    try {
      const Jolt = await loadJoltModule();
      if (this.disposed) return false;

      const objPairFilter = new Jolt.ObjectLayerPairFilterTable(NUM_OBJECT_LAYERS);
      objPairFilter.EnableCollision(LAYER_NON_MOVING, LAYER_MOVING);
      objPairFilter.EnableCollision(LAYER_MOVING, LAYER_MOVING);

      const bpInterface = new Jolt.BroadPhaseLayerInterfaceTable(
        NUM_OBJECT_LAYERS,
        NUM_BP_LAYERS,
      );
      bpInterface.MapObjectToBroadPhaseLayer(
        LAYER_NON_MOVING,
        new Jolt.BroadPhaseLayer(LAYER_NON_MOVING),
      );
      bpInterface.MapObjectToBroadPhaseLayer(
        LAYER_MOVING,
        new Jolt.BroadPhaseLayer(LAYER_MOVING),
      );

      const objVsBpFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(
        bpInterface,
        NUM_BP_LAYERS,
        objPairFilter,
        NUM_OBJECT_LAYERS,
      );

      const settings = new Jolt.JoltSettings();
      settings.mMaxBodies = 4096;
      settings.mMaxBodyPairs = 4096;
      settings.mMaxContactConstraints = 2048;
      settings.mObjectLayerPairFilter = objPairFilter;
      settings.mBroadPhaseLayerInterface = bpInterface;
      settings.mObjectVsBroadPhaseLayerFilter = objVsBpFilter;

      const joltInterface = new Jolt.JoltInterface(settings);
      const physicsSystem = joltInterface.GetPhysicsSystem();
      const bodyInterface = physicsSystem.GetBodyInterface();

      this.ref = {
        jolt: Jolt,
        joltInterface,
        physicsSystem,
        bodyInterface,
        bpInterface,
        objVsBpFilter,
        objPairFilter,
        settings,
        staticBodyIds: [],
        dynamicBodies: new Map(),
        groundBodyId: null,
        stuntBodyId: null,
      };
      this.fallbackReason = null;
      this.initTimeMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;

      if (this.pendingColliders) {
        const pending = this.pendingColliders;
        this.pendingColliders = null;
        this.loadTrackColliders(pending.colliders, pending.groundY);
      }
      if (this.pendingStuntTris) {
        const tris = this.pendingStuntTris;
        this.pendingStuntTris = null;
        this.loadStuntTriangles(tris);
      }
      return true;
    } catch (err) {
      this.fallbackReason = err instanceof Error ? err.message : 'Failed to initialize Jolt WASM';
      return false;
    }
  }

  private clearStaticBodies(): void {
    if (!this.ref) return;
    const { bodyInterface, jolt, staticBodyIds } = this.ref;
    for (const id of staticBodyIds) {
      bodyInterface.RemoveBody(id);
      bodyInterface.DestroyBody(id);
      jolt.destroy(id);
    }
    staticBodyIds.length = 0;

    if (this.ref.groundBodyId) {
      bodyInterface.RemoveBody(this.ref.groundBodyId);
      bodyInterface.DestroyBody(this.ref.groundBodyId);
      jolt.destroy(this.ref.groundBodyId);
      this.ref.groundBodyId = null;
    }

    if (this.ref.stuntBodyId) {
      bodyInterface.RemoveBody(this.ref.stuntBodyId);
      bodyInterface.DestroyBody(this.ref.stuntBodyId);
      jolt.destroy(this.ref.stuntBodyId);
      this.ref.stuntBodyId = null;
    }
  }

  private clearDynamicBodies(): void {
    if (!this.ref) return;
    const { bodyInterface, jolt, dynamicBodies } = this.ref;
    for (const id of dynamicBodies.values()) {
      bodyInterface.RemoveBody(id);
      bodyInterface.DestroyBody(id);
      jolt.destroy(id);
    }
    dynamicBodies.clear();
  }

  public loadTrackColliders(colliders: readonly SolidCollider[], groundY = 0): void {
    if (this.disposed) return;
    if (!this.ref) {
      this.pendingColliders = { colliders: [...colliders], groundY };
      return;
    }

    this.clearStaticBodies();
    this.clearDynamicBodies();

    const { jolt: Jolt, bodyInterface } = this.ref;
    const identityQuat = new Jolt.Quat(0, 0, 0, 1);

    // Broad flat ground slab beneath the circuit plane
    const groundHalfExtents = new Jolt.Vec3(1200, 0.5, 1200);
    const groundShape = new Jolt.BoxShape(groundHalfExtents, 0.05);
    const groundPos = new Jolt.RVec3(0, groundY - 0.5, 0);
    const groundSettings = new Jolt.BodyCreationSettings(
      groundShape,
      groundPos,
      identityQuat,
      Jolt.EMotionType_Static,
      LAYER_NON_MOVING,
    );
    this.ref.groundBodyId = bodyInterface.CreateAndAddBody(
      groundSettings,
      Jolt.EActivation_DontActivate,
    );
    Jolt.destroy(groundSettings);
    Jolt.destroy(groundPos);
    Jolt.destroy(groundHalfExtents);

    // Static cylindrical colliders matching track.solidColliders
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const radius = Math.max(0.25, c.radius);
      const halfHeight = 3.0;
      const shape = new Jolt.CylinderShape(halfHeight, radius, Math.min(0.05, radius * 0.2));
      const pos = new Jolt.RVec3(c.x, groundY + halfHeight, c.z);
      const bodySettings = new Jolt.BodyCreationSettings(
        shape,
        pos,
        identityQuat,
        Jolt.EMotionType_Static,
        LAYER_NON_MOVING,
      );
      const bodyId = bodyInterface.CreateAndAddBody(bodySettings, Jolt.EActivation_DontActivate);
      this.ref.staticBodyIds.push(bodyId);
      Jolt.destroy(bodySettings);
      Jolt.destroy(pos);
    }

    Jolt.destroy(identityQuat);
  }

  public loadStuntTriangles(tris: Float32Array): void {
    if (this.disposed || tris.length < 9) return;
    if (!this.ref) {
      this.pendingStuntTris = tris;
      return;
    }

    const { jolt: Jolt, bodyInterface } = this.ref;
    if (this.ref.stuntBodyId) {
      bodyInterface.RemoveBody(this.ref.stuntBodyId);
      bodyInterface.DestroyBody(this.ref.stuntBodyId);
      Jolt.destroy(this.ref.stuntBodyId);
      this.ref.stuntBodyId = null;
    }

    try {
      const triList = new Jolt.TriangleList();
      const triCount = Math.floor(tris.length / 9);
      for (let i = 0; i < triCount; i++) {
        const o = i * 9;
        const v0 = new Jolt.Vec3(tris[o], tris[o + 1], tris[o + 2]);
        const v1 = new Jolt.Vec3(tris[o + 3], tris[o + 4], tris[o + 5]);
        const v2 = new Jolt.Vec3(tris[o + 6], tris[o + 7], tris[o + 8]);
        const t = new Jolt.Triangle(v0, v1, v2);
        triList.push_back(t);
        Jolt.destroy(t);
        Jolt.destroy(v2);
        Jolt.destroy(v1);
        Jolt.destroy(v0);
      }
      const meshSettings = new Jolt.MeshShapeSettings(triList);
      const shapeResult = meshSettings.Create();
      if (shapeResult && !shapeResult.HasError?.()) {
        const shape = shapeResult.Get();
        const origin = new Jolt.RVec3(0, 0, 0);
        const identity = new Jolt.Quat(0, 0, 0, 1);
        const bodySettings = new Jolt.BodyCreationSettings(
          shape,
          origin,
          identity,
          Jolt.EMotionType_Static,
          LAYER_NON_MOVING,
        );
        this.ref.stuntBodyId = bodyInterface.CreateAndAddBody(
          bodySettings,
          Jolt.EActivation_DontActivate,
        );
        Jolt.destroy(bodySettings);
        Jolt.destroy(identity);
        Jolt.destroy(origin);
      }
      Jolt.destroy(meshSettings);
      Jolt.destroy(triList);
    } catch (err) {
      this.fallbackReason =
        err instanceof Error ? `Stunt mesh error: ${err.message}` : 'Failed to build Jolt stunt mesh';
    }
  }

  public syncVehicleBody(state: VehicleBodySync): void {
    if (!this.ref || this.disposed) return;
    const { jolt: Jolt, bodyInterface, dynamicBodies } = this.ref;
    const halfY = state.halfHeight ?? 0.65;
    const pos = new Jolt.RVec3(state.x, state.y + halfY, state.z);
    const halfYaw = state.yaw * 0.5;
    const quat = new Jolt.Quat(0, Math.sin(halfYaw), 0, Math.cos(halfYaw));

    let bodyId = dynamicBodies.get(state.id);
    if (!bodyId) {
      const halfExtents = new Jolt.Vec3(
        state.halfWidth ?? 1.0,
        halfY,
        state.halfLength ?? 2.2,
      );
      const shape = new Jolt.BoxShape(halfExtents, 0.05);
      const settings = new Jolt.BodyCreationSettings(
        shape,
        pos,
        quat,
        Jolt.EMotionType_Kinematic,
        LAYER_MOVING,
      );
      bodyId = bodyInterface.CreateAndAddBody(settings, Jolt.EActivation_Activate);
      dynamicBodies.set(state.id, bodyId);
      Jolt.destroy(settings);
      Jolt.destroy(halfExtents);
    } else {
      bodyInterface.MoveKinematic(bodyId, pos, quat, 1 / 60);
    }

    const vel = new Jolt.Vec3(state.vx, 0, state.vz);
    bodyInterface.SetLinearVelocity(bodyId, vel);
    Jolt.destroy(vel);
    Jolt.destroy(quat);
    Jolt.destroy(pos);
  }

  public step(dt: number): void {
    if (!this.ref || this.disposed) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const clampedDt = Math.min(Math.max(dt, 1 / 240), 1 / 30);
    this.ref.joltInterface.Step(clampedDt, 1);
    this.lastStepMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  }

  public getBodyPosition(id: string): PhysicsBodyPose | null {
    if (!this.ref || this.disposed) return null;
    const bodyId = this.ref.dynamicBodies.get(id);
    if (!bodyId) return null;
    const pos = this.ref.bodyInterface.GetPosition(bodyId);
    const out: PhysicsBodyPose = { x: pos.GetX(), y: pos.GetY(), z: pos.GetZ() };
    this.ref.jolt.destroy(pos);
    return out;
  }

  public getDiagnostics(): PhysicsBackendDiagnostics {
    if (!this.ref || this.disposed) {
      return {
        backend: this.kind,
        initialized: false,
        initTimeMs: this.initTimeMs,
        lastStepMs: 0,
        staticBodyCount: this.pendingColliders?.colliders.length ?? 0,
        dynamicBodyCount: 0,
        freeMemoryBytes: null,
        totalMemoryBytes: null,
        fallbackReason: this.fallbackReason,
      };
    }

    const { joltInterface } = this.ref;
    return {
      backend: this.kind,
      initialized: true,
      initTimeMs: this.initTimeMs,
      lastStepMs: this.lastStepMs,
      staticBodyCount:
        this.ref.staticBodyIds.length +
        (this.ref.groundBodyId ? 1 : 0) +
        (this.ref.stuntBodyId ? 1 : 0),
      dynamicBodyCount: this.ref.dynamicBodies.size,
      freeMemoryBytes:
        typeof joltInterface.sGetFreeMemory === 'function' ? joltInterface.sGetFreeMemory() : null,
      totalMemoryBytes:
        typeof joltInterface.sGetTotalMemory === 'function'
          ? joltInterface.sGetTotalMemory()
          : null,
      fallbackReason: null,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pendingColliders = null;
    this.pendingStuntTris = null;
    if (!this.ref) return;

    this.clearDynamicBodies();
    this.clearStaticBodies();

    const { jolt: Jolt, joltInterface, settings, bpInterface, objVsBpFilter, objPairFilter } =
      this.ref;
    Jolt.destroy(joltInterface);
    Jolt.destroy(settings);
    Jolt.destroy(bpInterface);
    Jolt.destroy(objVsBpFilter);
    Jolt.destroy(objPairFilter);
    this.ref = null;
  }
}

export function createPhysicsBackend(kind: PhysicsBackendKind): PhysicsBackend {
  if (kind === 'jolt-wasm') {
    return new JoltPhysicsBackend();
  }
  return new StandardPhysicsBackend();
}

export function benchmarkPhysicsStep(
  backend: PhysicsBackend,
  iterations = 120,
  dt = 1 / 60,
): { backend: PhysicsBackendKind; iterations: number; avgMs: number; totalMs: number } {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  for (let i = 0; i < iterations; i++) {
    backend.step(dt);
  }
  const totalMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  return {
    backend: backend.kind,
    iterations,
    avgMs: iterations > 0 ? totalMs / iterations : 0,
    totalMs,
  };
}
