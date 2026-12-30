import type { SolidCollider } from '../track';

export type PhysicsBackendKind = 'standard' | 'jolt-wasm';

export interface VehicleBodySync {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  halfWidth?: number;
  halfHeight?: number;
  halfLength?: number;
}

export interface PhysicsBodyPose {
  x: number;
  y: number;
  z: number;
}

export interface PhysicsBackendDiagnostics {
  backend: PhysicsBackendKind;
  initialized: boolean;
  initTimeMs: number;
  lastStepMs: number;
  staticBodyCount: number;
  dynamicBodyCount: number;
  freeMemoryBytes: number | null;
  totalMemoryBytes: number | null;
  fallbackReason: string | null;
}

export interface DisposablePhysicsResource {
  dispose: () => void;
}

/**
 * Engine-agnostic contract separating race/vehicle physics integration
 * from the underlying rigid-body solver (default Pacejka drift vs Jolt WASM).
 */
export interface PhysicsBackend extends DisposablePhysicsResource {
  readonly kind: PhysicsBackendKind;
  isReady(): boolean;
  init(): Promise<boolean>;
  loadTrackColliders(colliders: readonly SolidCollider[], groundY?: number): void;
  loadStuntTriangles?(tris: Float32Array): void;
  syncVehicleBody(state: VehicleBodySync): void;
  step(dt: number): void;
  getBodyPosition(id: string): PhysicsBodyPose | null;
  getDiagnostics(): PhysicsBackendDiagnostics;
}

/**
 * Default zero-WASM backend backed by Salmon Drift's deterministic Pacejka
 * drift physics (`vehiclePhysics.ts`) and spatial solid-collider resolution.
 */
export class StandardPhysicsBackend implements PhysicsBackend {
  public readonly kind: PhysicsBackendKind = 'standard';
  private ready = false;
  private disposed = false;
  private staticCount = 0;
  private stuntTriCount = 0;
  private dynamicBodies = new Map<string, PhysicsBodyPose>();
  private lastStepMs = 0;

  public isReady(): boolean {
    return this.ready && !this.disposed;
  }

  public async init(): Promise<boolean> {
    if (this.disposed) return false;
    this.ready = true;
    return true;
  }

  public loadTrackColliders(colliders: readonly SolidCollider[]): void {
    if (this.disposed) return;
    this.staticCount = colliders.length;
    this.dynamicBodies.clear();
  }

  public loadStuntTriangles(tris: Float32Array): void {
    if (this.disposed) return;
    this.stuntTriCount = Math.floor(tris.length / 9);
    void this.stuntTriCount;
  }

  public syncVehicleBody(state: VehicleBodySync): void {
    if (this.disposed) return;
    this.dynamicBodies.set(state.id, { x: state.x, y: state.y, z: state.z });
  }

  public step(dt: number): void {
    if (!this.ready || this.disposed) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    // Standard drift integration executes synchronously in DesertRaceEngine / vehiclePhysics.ts
    void dt;
    this.lastStepMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  }

  public getBodyPosition(id: string): PhysicsBodyPose | null {
    return this.dynamicBodies.get(id) ?? null;
  }

  public getDiagnostics(): PhysicsBackendDiagnostics {
    return {
      backend: this.kind,
      initialized: this.ready && !this.disposed,
      initTimeMs: 0,
      lastStepMs: this.lastStepMs,
      staticBodyCount: this.staticCount,
      dynamicBodyCount: this.dynamicBodies.size,
      freeMemoryBytes: null,
      totalMemoryBytes: null,
      fallbackReason: null,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.ready = false;
    this.staticCount = 0;
    this.dynamicBodies.clear();
  }
}
