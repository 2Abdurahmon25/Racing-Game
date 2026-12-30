import { mulberry32 } from './engine/rng';
import { AudioSettings, SurfaceType } from './types';

export type EngineProfile = 'v8' | 'rally' | 'v12' | 'proto' | 'ev';

interface ProfileTuning {
  osc1Type: OscillatorType;
  osc2Type: OscillatorType;
  osc3Type: OscillatorType;
  ratio2: number;
  ratio3: number;
  baseHz: number;
  spanHz: number;
  filterHz: number;
}

const PROFILE_TUNINGS: Record<EngineProfile, ProfileTuning> = {
  v8: {
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc3Type: 'sawtooth',
    ratio2: 0.5,
    ratio3: 1.5,
    baseHz: 52,
    spanHz: 112,
    filterHz: 320,
  },
  rally: {
    osc1Type: 'square',
    osc2Type: 'sawtooth',
    osc3Type: 'triangle',
    ratio2: 1.5,
    ratio3: 0.5,
    baseHz: 62,
    spanHz: 138,
    filterHz: 420,
  },
  v12: {
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc3Type: 'triangle',
    ratio2: 1.98,
    ratio3: 2.97,
    baseHz: 68,
    spanHz: 175,
    filterHz: 560,
  },
  proto: {
    osc1Type: 'triangle',
    osc2Type: 'sawtooth',
    osc3Type: 'sawtooth',
    ratio2: 2.5,
    ratio3: 1.25,
    baseHz: 74,
    spanHz: 185,
    filterHz: 640,
  },
  ev: {
    osc1Type: 'sine',
    osc2Type: 'triangle',
    osc3Type: 'sine',
    ratio2: 3.0,
    ratio3: 4.5,
    baseHz: 130,
    spanHz: 440,
    filterHz: 1600,
  },
};

/**
 * Pure RPM-to-pitch mapper so audio frequency responds strictly to engine RPM
 * (dropping sharply on upshift and bouncing at redline) rather than vehicle speed.
 */
export function computeEnginePitchFromRpm(
  profile: EngineProfile,
  rpmNorm: number,
  boosting = false,
): number {
  const tuning = PROFILE_TUNINGS[profile];
  const r = Math.max(0.12, Math.min(1.12, rpmNorm));
  return tuning.baseHz + r * tuning.spanHz + (boosting ? 26 : 0);
}

const MUSIC_BPM = 132;
const SIXTEENTH_SEC = 60 / MUSIC_BPM / 4;
const LOOKAHEAD_SEC = 0.12;
const SCHEDULER_INTERVAL_MS = 25;

// 4-bar minor synthwave bass roots (Hz)
const BASS_ROOTS = [73.42, 73.42, 87.31, 98.0, 73.42, 73.42, 110.0, 98.0];
const LEAD_NOTES = [293.66, 349.23, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private engineBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private uiBus: GainNode | null = null;

  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineOsc3: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private tireNoiseSource: AudioBufferSourceNode | null = null;
  private tireFilter1: BiquadFilterNode | null = null;
  private tireFilter2: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private waterNoiseSource: AudioBufferSourceNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;

  private windNoiseSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private surfaceNoiseSource: AudioBufferSourceNode | null = null;
  private surfaceFilter: BiquadFilterNode | null = null;
  private surfaceGain: GainNode | null = null;

  private nitroNoiseSource: AudioBufferSourceNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;

  private profile: EngineProfile = 'v8';
  private audioSettings: AudioSettings = {
    muted: false,
    masterVolume: 0.8,
    sfxVolume: 0.85,
    engineVolume: 0.75,
    musicVolume: 0.45,
    musicEnabled: true,
  };

  private musicIntervalId = 0;
  private nextNoteTime = 0;
  private musicStep = 0;
  private musicActive = false;
  private musicIntensity: 1 | 2 | 3 = 1;
  private wasBoosting = false;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master chain: masterGain -> glue compressor -> brickwall limiter -> destination
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.audioSettings.muted ? 0 : this.audioSettings.masterVolume;

      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -18;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.008;
      this.compressor.release.value = 0.14;

      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -2;
      this.limiter.knee.value = 0;
      this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.001;
      this.limiter.release.value = 0.06;

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.limiter);
      this.limiter.connect(ctx.destination);

      // Dedicated mix buses
      this.engineBus = ctx.createGain();
      this.engineBus.gain.value = 0.9;
      this.engineBus.connect(this.masterGain);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 1.0;
      this.sfxBus.connect(this.masterGain);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.6;
      this.musicBus.connect(this.masterGain);

      this.uiBus = ctx.createGain();
      this.uiBus.gain.value = 0.8;
      this.uiBus.connect(this.masterGain);

      // Three-oscillator sculpted engine synth
      const tuning = PROFILE_TUNINGS[this.profile];
      this.engineOsc1 = ctx.createOscillator();
      this.engineOsc2 = ctx.createOscillator();
      this.engineOsc3 = ctx.createOscillator();
      this.engineFilter = ctx.createBiquadFilter();
      this.engineGain = ctx.createGain();

      this.engineOsc1.type = tuning.osc1Type;
      this.engineOsc2.type = tuning.osc2Type;
      this.engineOsc3.type = tuning.osc3Type;
      this.engineOsc1.frequency.value = tuning.baseHz;
      this.engineOsc2.frequency.value = tuning.baseHz * tuning.ratio2;
      this.engineOsc3.frequency.value = tuning.baseHz * tuning.ratio3;

      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = tuning.filterHz;
      this.engineFilter.Q.value = 1.6;
      this.engineGain.gain.value = 0;

      const osc2Mix = ctx.createGain();
      osc2Mix.gain.value = 0.42;
      const osc3Mix = ctx.createGain();
      osc3Mix.gain.value = 0.24;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(osc2Mix);
      osc2Mix.connect(this.engineFilter);
      this.engineOsc3.connect(osc3Mix);
      osc3Mix.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.engineBus);

      this.engineOsc1.start();
      this.engineOsc2.start();
      this.engineOsc3.start();

      // Deterministic seeded noise buffer for tires, water, wind, surface, nitro & impacts
      const sampleRate = ctx.sampleRate;
      const buf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buf.getChannelData(0);
      const noiseRand = mulberry32(0x51a5400d);
      for (let i = 0; i < data.length; i++) {
        data[i] = noiseRand() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Dual-resonant tire squeal (1.3 kHz + 2.4 kHz)
      this.tireNoiseSource = ctx.createBufferSource();
      this.tireNoiseSource.buffer = buf;
      this.tireNoiseSource.loop = true;
      this.tireFilter1 = ctx.createBiquadFilter();
      this.tireFilter1.type = 'bandpass';
      this.tireFilter1.frequency.value = 1300;
      this.tireFilter1.Q.value = 8.5;
      this.tireFilter2 = ctx.createBiquadFilter();
      this.tireFilter2.type = 'bandpass';
      this.tireFilter2.frequency.value = 2400;
      this.tireFilter2.Q.value = 10.5;
      this.tireGain = ctx.createGain();
      this.tireGain.gain.value = 0;
      this.tireNoiseSource.connect(this.tireFilter1);
      this.tireNoiseSource.connect(this.tireFilter2);
      this.tireFilter1.connect(this.tireGain);
      this.tireFilter2.connect(this.tireGain);
      this.tireGain.connect(this.sfxBus);
      this.tireNoiseSource.start();

      // Continuous water wake rush loop
      this.waterNoiseSource = ctx.createBufferSource();
      this.waterNoiseSource.buffer = buf;
      this.waterNoiseSource.loop = true;
      this.waterFilter = ctx.createBiquadFilter();
      this.waterFilter.type = 'bandpass';
      this.waterFilter.frequency.value = 520;
      this.waterFilter.Q.value = 0.9;
      this.waterGain = ctx.createGain();
      this.waterGain.gain.value = 0;
      this.waterNoiseSource.connect(this.waterFilter);
      this.waterFilter.connect(this.waterGain);
      this.waterGain.connect(this.sfxBus);
      this.waterNoiseSource.start();

      // High-speed aerodynamic wind loop
      this.windNoiseSource = ctx.createBufferSource();
      this.windNoiseSource.buffer = buf;
      this.windNoiseSource.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 380;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      this.windNoiseSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.sfxBus);
      this.windNoiseSource.start();

      // Off-road / ice / gravel surface scrub loop
      this.surfaceNoiseSource = ctx.createBufferSource();
      this.surfaceNoiseSource.buffer = buf;
      this.surfaceNoiseSource.loop = true;
      this.surfaceFilter = ctx.createBiquadFilter();
      this.surfaceFilter.type = 'bandpass';
      this.surfaceFilter.frequency.value = 920;
      this.surfaceFilter.Q.value = 1.6;
      this.surfaceGain = ctx.createGain();
      this.surfaceGain.gain.value = 0;
      this.surfaceNoiseSource.connect(this.surfaceFilter);
      this.surfaceFilter.connect(this.surfaceGain);
      this.surfaceGain.connect(this.sfxBus);
      this.surfaceNoiseSource.start();

      // Nitro hiss loop
      this.nitroNoiseSource = ctx.createBufferSource();
      this.nitroNoiseSource.buffer = buf;
      this.nitroNoiseSource.loop = true;
      this.nitroFilter = ctx.createBiquadFilter();
      this.nitroFilter.type = 'highpass';
      this.nitroFilter.frequency.value = 1900;
      this.nitroGain = ctx.createGain();
      this.nitroGain.gain.value = 0;
      this.nitroNoiseSource.connect(this.nitroFilter);
      this.nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.sfxBus);
      this.nitroNoiseSource.start();

      this.syncMusicLoop();
    } catch {
      this.ctx = null;
    }
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
    this.silenceLoops();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended' && !this.audioSettings.muted) {
      void this.ctx.resume();
    }
  }

  setEngineProfile(profile: EngineProfile): void {
    this.profile = profile;
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineOsc3 || !this.engineFilter) return;
    const tuning = PROFILE_TUNINGS[profile];
    this.engineOsc1.type = tuning.osc1Type;
    this.engineOsc2.type = tuning.osc2Type;
    this.engineOsc3.type = tuning.osc3Type;
    this.engineFilter.frequency.setTargetAtTime(tuning.filterHz, this.ctx.currentTime, 0.04);
  }

  setVolumes(settings: AudioSettings): void {
    this.audioSettings = { ...settings };
    if (this.ctx && this.masterGain) {
      const target = settings.muted ? 0 : Math.max(0, Math.min(1, settings.masterVolume));
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }
    this.syncMusicLoop();
  }

  updateSpatialListener(
    x: number,
    y: number,
    z: number,
    forwardX: number,
    forwardZ: number,
  ): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    if (!listener) return;
    const now = this.ctx.currentTime;
    try {
      if (listener.positionX) {
        listener.positionX.setTargetAtTime(x, now, 0.03);
        listener.positionY.setTargetAtTime(y, now, 0.03);
        listener.positionZ.setTargetAtTime(z, now, 0.03);
        listener.forwardX.setTargetAtTime(forwardX, now, 0.03);
        listener.forwardY.setTargetAtTime(0, now, 0.03);
        listener.forwardZ.setTargetAtTime(forwardZ, now, 0.03);
      }
    } catch {
      // Ignore unsupported listener automation
    }
  }

  playSpatialPassBy(x: number, y: number, z: number, speedNorm: number): void {
    if (!this.ctx || !this.sfxBus || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.02) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const panner = this.ctx.createPanner();
    const gain = this.ctx.createGain();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 8;
    panner.maxDistance = 60;
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;
    osc.type = 'sawtooth';
    const f = 95 + speedNorm * 140;
    osc.frequency.setValueAtTime(f * 1.15, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.78, now + 0.28);
    gain.gain.setValueAtTime(0.04 * sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.3);
    osc.connect(gain);
    gain.connect(panner);
    panner.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  setMuted(muted: boolean): void {
    this.audioSettings = { ...this.audioSettings, muted };
    if (this.ctx && this.masterGain) {
      const target = muted ? 0 : this.audioSettings.masterVolume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }
    if (muted) {
      this.silenceLoops();
    }
    this.syncMusicLoop();
  }

  isMuted(): boolean {
    return this.audioSettings.muted;
  }

  setMusicIntensity(level: 1 | 2 | 3): void {
    this.musicIntensity = level;
  }

  private silenceLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
    this.tireGain?.gain.setTargetAtTime(0, now, 0.05);
    this.waterGain?.gain.setTargetAtTime(0, now, 0.05);
    this.windGain?.gain.setTargetAtTime(0, now, 0.05);
    this.surfaceGain?.gain.setTargetAtTime(0, now, 0.05);
    this.nitroGain?.gain.setTargetAtTime(0, now, 0.05);
  }

  setMusicRaceActive(active: boolean): void {
    this.musicActive = active;
    this.musicIntensity = active ? Math.max(2, this.musicIntensity) as 2 | 3 : 1;
    this.syncMusicLoop();
  }

  private syncMusicLoop(): void {
    const shouldPlay =
      this.ctx !== null &&
      this.musicActive &&
      this.audioSettings.musicEnabled &&
      !this.audioSettings.muted &&
      this.audioSettings.musicVolume > 0.01 &&
      (typeof document === 'undefined' || !document.hidden);

    if (shouldPlay && this.musicIntervalId === 0 && this.ctx) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
      this.musicIntervalId = window.setInterval(() => {
        this.scheduleMusicLookahead();
      }, SCHEDULER_INTERVAL_MS);
    } else if (!shouldPlay && this.musicIntervalId !== 0) {
      clearInterval(this.musicIntervalId);
      this.musicIntervalId = 0;
    }
  }

  private scheduleMusicLookahead(): void {
    if (!this.ctx || !this.musicBus || this.audioSettings.muted || !this.audioSettings.musicEnabled) return;
    if (this.ctx.state !== 'running') return;
    if (typeof document !== 'undefined' && document.hidden) return;

    // Clamp drift if the main thread stalled
    if (this.nextNoteTime < this.ctx.currentTime - 0.1) {
      this.nextNoteTime = this.ctx.currentTime + 0.02;
    }

    while (this.nextNoteTime < this.ctx.currentTime + LOOKAHEAD_SEC) {
      this.scheduleMusicStep(this.musicStep, this.nextNoteTime);
      this.nextNoteTime += SIXTEENTH_SEC;
      this.musicStep = (this.musicStep + 1) % 128;
    }
  }

  private scheduleMusicStep(step: number, time: number): void {
    if (!this.ctx || !this.musicBus) return;
    const vol = this.audioSettings.musicVolume * 0.065;
    if (vol <= 0.001) return;

    const barIdx = Math.floor(step / 16) % BASS_ROOTS.length;
    const localStep = step % 16;

    // Bassline stem (every eighth)
    if (localStep % 2 === 0) {
      const freq = localStep % 4 === 0 ? BASS_ROOTS[barIdx] : BASS_ROOTS[barIdx] * 2;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(540, time);
      filter.frequency.exponentialRampToValueAtTime(175, time + SIXTEENTH_SEC * 1.7);
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.0008, time + SIXTEENTH_SEC * 1.8);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);
      osc.start(time);
      osc.stop(time + SIXTEENTH_SEC * 1.9);
    }

    // Drums stem (intensity >= 2)
    if (this.musicIntensity >= 2) {
      if (localStep % 4 === 0) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(135, time);
        kick.frequency.exponentialRampToValueAtTime(42, time + 0.09);
        kg.gain.setValueAtTime(vol * 1.4, time);
        kg.gain.exponentialRampToValueAtTime(0.0008, time + 0.12);
        kick.connect(kg);
        kg.connect(this.musicBus);
        kick.start(time);
        kick.stop(time + 0.13);
      }
      if ((localStep % 4 === 2 || (this.musicIntensity === 3 && localStep % 2 === 1)) && this.noiseBuffer) {
        const hat = this.ctx.createBufferSource();
        hat.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 4200;
        const hg = this.ctx.createGain();
        hg.gain.setValueAtTime(vol * 0.35, time);
        hg.gain.exponentialRampToValueAtTime(0.0005, time + 0.045);
        hat.connect(hp);
        hp.connect(hg);
        hg.connect(this.musicBus);
        hat.start(time);
        hat.stop(time + 0.05);
      }
    }

    // Lead arpeggio stem (intensity === 3)
    if (this.musicIntensity === 3 && localStep % 2 === 0) {
      const note = LEAD_NOTES[(Math.floor(step / 2)) % LEAD_NOTES.length];
      const lead = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      lead.type = 'triangle';
      lead.frequency.setValueAtTime(note, time);
      lg.gain.setValueAtTime(vol * 0.32, time);
      lg.gain.exponentialRampToValueAtTime(0.0008, time + SIXTEENTH_SEC * 1.6);
      lead.connect(lg);
      lg.connect(this.musicBus);
      lead.start(time);
      lead.stop(time + SIXTEENTH_SEC * 1.7);
    }
  }

  updateEngine(
    speedOrRpmNorm: number,
    boosting: boolean,
    active: boolean,
    driftIntensity = 0,
    inWater = false,
    surface: SurfaceType = 'tarmac',
  ): void {
    this.setMusicRaceActive(active);
    if (
      !this.ctx ||
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineOsc3 ||
      !this.engineGain ||
      !this.engineFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || this.audioSettings.muted) {
      this.silenceLoops();
      this.wasBoosting = false;
      return;
    }

    const tuning = PROFILE_TUNINGS[this.profile];
    const clamped = Math.max(0, Math.min(1.6, speedOrRpmNorm));
    const freq = computeEnginePitchFromRpm(this.profile, Math.min(1.12, clamped), boosting);
    const engVol = Math.max(0, Math.min(1, this.audioSettings.engineVolume));
    const gain = (0.048 + Math.min(1, clamped) * 0.088 + (boosting ? 0.04 : 0)) * engVol;

    this.engineOsc1.frequency.setTargetAtTime(freq, now, 0.035);
    this.engineOsc2.frequency.setTargetAtTime(freq * tuning.ratio2, now, 0.035);
    this.engineOsc3.frequency.setTargetAtTime(freq * tuning.ratio3, now, 0.035);
    this.engineFilter.frequency.setTargetAtTime(
      tuning.filterHz + clamped * 340 + (boosting ? 260 : 0),
      now,
      0.045,
    );
    this.engineGain.gain.setTargetAtTime(gain, now, 0.04);

    const sfxVol = Math.max(0, Math.min(1, this.audioSettings.sfxVolume));
    if (this.tireGain && this.tireFilter1 && this.tireFilter2) {
      const screech = !inWater && clamped > 0.2 ? Math.max(0, Math.min(1, driftIntensity)) : 0;
      this.tireGain.gain.setTargetAtTime(screech * 0.05 * sfxVol, now, 0.035);
      this.tireFilter1.frequency.setTargetAtTime(1240 + screech * 340, now, 0.05);
      this.tireFilter2.frequency.setTargetAtTime(2280 + clamped * 480, now, 0.05);
    }
    if (this.waterGain) {
      const rush = inWater ? Math.min(1, 0.35 + clamped * 0.65) : 0;
      this.waterGain.gain.setTargetAtTime(rush * 0.08 * sfxVol, now, 0.04);
    }
    if (this.windGain && this.windFilter) {
      const windLevel = Math.min(1, clamped * clamped * 0.55);
      this.windGain.gain.setTargetAtTime(windLevel * 0.05 * sfxVol, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(280 + clamped * 520, now, 0.08);
    }
    if (this.surfaceGain && this.surfaceFilter) {
      const isRough = !inWater && (surface === 'sand' || surface === 'hardpack' || surface === 'alpine-ice');
      const surfLevel = isRough ? Math.min(1, clamped * 0.65) : 0;
      this.surfaceGain.gain.setTargetAtTime(surfLevel * 0.05 * sfxVol, now, 0.05);
      this.surfaceFilter.frequency.setTargetAtTime(
        surface === 'alpine-ice' ? 2100 : surface === 'sand' ? 680 : 1080,
        now,
        0.06,
      );
    }
    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(boosting ? 0.065 * sfxVol : 0, now, 0.04);
    }
    if (boosting && !this.wasBoosting) {
      this.playNitroWhoosh();
    }
    this.wasBoosting = boosting;
  }

  private playNitroWhoosh(): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.16);
    bp.Q.value = 1.8;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11 * sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.sfxBus);
    src.start(now);
    src.stop(now + 0.25);
  }

  playBoostPad(): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.18);
    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.06 * sfxVol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(oscGain);
    oscGain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.25);
    this.playNitroWhoosh();
  }

  playGearShift(): void {
    if (!this.ctx || !this.sfxBus || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.08);
    gain.gain.setValueAtTime(0.055 * sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playUiTick(accent = false): void {
    if (!this.ctx || !this.uiBus || this.audioSettings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 880 : 620, now);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.uiBus);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playWaterSplash(): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(750, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + 0.28);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14 * sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.sfxBus);
    src.start(now);
    src.stop(now + 0.32);
  }

  playCountdownBeep(go: boolean): void {
    if (!this.ctx || !this.uiBus || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = go ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(go ? 880 : 440, now);
    if (go) {
      osc.frequency.exponentialRampToValueAtTime(1174, now + 0.16);
    }
    gain.gain.setValueAtTime((go ? 0.14 : 0.1) * sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.32 : 0.18));
    osc.connect(gain);
    gain.connect(this.uiBus);
    osc.start(now);
    osc.stop(now + (go ? 0.34 : 0.2));
  }

  playBonk(intensity = 0.7, kind: 'car' | 'rock' | 'blockade' = 'rock'): void {
    if (!this.ctx || !this.sfxBus || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const level = Math.max(0.35, Math.min(1, intensity)) * sfxVol;

    // Pitched body thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = kind === 'car' ? 'sawtooth' : 'triangle';
    const startHz = kind === 'car' ? 210 + intensity * 70 : kind === 'blockade' ? 140 + intensity * 40 : 165 + intensity * 45;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.15);
    gain.gain.setValueAtTime(0.14 * level, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.18);

    // Impact crunch noise transient
    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = kind === 'car' ? 1800 : 880;
      bp.Q.value = 1.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.12 * level, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxBus);
      n.start(now);
      n.stop(now + 0.11);
    }
  }

  playOvertake(up: boolean): void {
    if (!this.ctx || !this.uiBus || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = up ? 520 : 340;
    const endFreq = up ? 760 : 240;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.12);
    gain.gain.setValueAtTime(0.08 * sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.uiBus);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playFinish(won: boolean): void {
    if (!this.ctx || !this.uiBus || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const notes = won ? [523, 659, 784, 1046] : [392, 440, 523, 659];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.uiBus) return;
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.06 * sfxVol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.uiBus);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  dispose(): void {
    if (this.musicIntervalId !== 0) {
      clearInterval(this.musicIntervalId);
      this.musicIntervalId = 0;
    }
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.engineOsc3?.stop();
      this.tireNoiseSource?.stop();
      this.waterNoiseSource?.stop();
      this.windNoiseSource?.stop();
      this.surfaceNoiseSource?.stop();
      this.nitroNoiseSource?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.limiter = null;
    this.engineBus = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.uiBus = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineOsc3 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.tireNoiseSource = null;
    this.waterNoiseSource = null;
    this.windNoiseSource = null;
    this.surfaceNoiseSource = null;
    this.nitroNoiseSource = null;
  }
}
