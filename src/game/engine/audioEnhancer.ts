import { Howl, Howler } from 'howler';

export interface SpatialPassByOptions {
  x: number;
  y: number;
  z: number;
  volume?: number;
  rate?: number;
}

/**
 * Howler.js companion layer for optional sampled SFX (turbo flutter,
 * gravel/sand scrub, UI clicks, ambient rain) and 3D spatialized AI pass-bys.
 * Gracefully no-ops if optional files under public/audio/ are not present.
 */
export class HowlerAudioLayer {
  private samples = new Map<string, Howl>();
  private muted = false;
  private masterVolume = 0.85;
  private sfxVolume = 0.9;

  public unlock(): void {
    try {
      if (Howler.ctx && Howler.ctx.state === 'suspended') {
        void Howler.ctx.resume();
      }
    } catch {
      // Ignore Web Audio autoplay restrictions until next gesture
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
  }

  public setVolumes(masterVolume: number, sfxVolume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, masterVolume));
    this.sfxVolume = Math.max(0, Math.min(1, sfxVolume));
    Howler.volume(this.muted ? 0 : this.masterVolume);
  }

  public updateListener(
    x: number,
    y: number,
    z: number,
    forwardX: number,
    forwardZ: number,
  ): void {
    try {
      Howler.pos(x, y, z);
      Howler.orientation(forwardX, 0, forwardZ, 0, 1, 0);
    } catch {
      // Ignore if audio context not initialized
    }
  }

  public registerSample(key: string, src: string, loop = false): void {
    if (this.samples.has(key)) return;
    const howl = new Howl({
      src: [src],
      loop,
      preload: false,
      volume: this.sfxVolume,
      onloaderror: () => {
        // Sample is optional; built-in Web Audio synth stays active
      },
    });
    this.samples.set(key, howl);
  }

  public playSpatialPassBy(key: string, opts: SpatialPassByOptions): void {
    if (this.muted) return;
    const howl = this.samples.get(key);
    if (!howl || howl.state() !== 'loaded') return;
    const id = howl.play();
    howl.pos(opts.x, opts.y, opts.z, id);
    howl.pannerAttr(
      {
        panningModel: 'HRTF',
        distanceModel: 'inverse',
        refDistance: 6,
        maxDistance: 120,
        rolloffFactor: 1.5,
      },
      id,
    );
    howl.volume((opts.volume ?? 0.65) * this.sfxVolume, id);
    if (opts.rate) howl.rate(opts.rate, id);
  }

  public dispose(): void {
    for (const howl of this.samples.values()) {
      howl.unload();
    }
    this.samples.clear();
  }
}
