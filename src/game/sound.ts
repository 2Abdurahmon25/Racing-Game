import { HowlerAudioLayer } from './engine/audioEnhancer';
import { mulberry32 } from './engine/rng';
import { AudioSettings } from './types';

export type EngineProfile = 'v8' | 'rally' | 'v12' | 'proto' | 'ev';

interface ProfileTuning {
  osc1Type: OscillatorType;
  osc2Type: OscillatorType;
  ratio: number;
  baseHz: number;
  spanHz: number;
  filterHz: number;
}

const PROFILE_TUNINGS: Record<EngineProfile, ProfileTuning> = {
  v8: {
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    ratio: 0.5,
    baseHz: 52,
    spanHz: 88,
    filterHz: 280,
  },
  rally: {
    osc1Type: 'square',
    osc2Type: 'sawtooth',
    ratio: 1.5,
    baseHz: 62,
    spanHz: 112,
    filterHz: 360,
  },
  v12: {
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    ratio: 1.98,
    baseHz: 68,
    spanHz: 138,
    filterHz: 480,
  },
  proto: {
    osc1Type: 'triangle',
    osc2Type: 'sawtooth',
    ratio: 2.5,
    baseHz: 74,
    spanHz: 148,
    filterHz: 540,
  },
  ev: {
    osc1Type: 'sine',
    osc2Type: 'triangle',
    ratio: 3.0,
    baseHz: 120,
    spanHz: 380,
    filterHz: 1400,
  },
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private howlerLayer = new HowlerAudioLayer();
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private tireNoiseSource: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private waterNoiseSource: AudioBufferSourceNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;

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
  private musicStep = 0;
  private musicActive = false;

  unlock(): void {
    this.howlerLayer.unlock();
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

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.audioSettings.muted ? 0 : this.audioSettings.masterVolume;
      this.masterGain.connect(ctx.destination);

      // Dual-oscillator sculpted engine synth
      const tuning = PROFILE_TUNINGS[this.profile];
      this.engineOsc1 = ctx.createOscillator();
      this.engineOsc2 = ctx.createOscillator();
      this.engineFilter = ctx.createBiquadFilter();
      this.engineGain = ctx.createGain();

      this.engineOsc1.type = tuning.osc1Type;
      this.engineOsc2.type = tuning.osc2Type;
      this.engineOsc1.frequency.value = tuning.baseHz;
      this.engineOsc2.frequency.value = tuning.baseHz * tuning.ratio;

      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = tuning.filterHz;
      this.engineFilter.Q.value = 1.4;
      this.engineGain.gain.value = 0;

      const osc2Mix = ctx.createGain();
      osc2Mix.gain.value = 0.45;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(osc2Mix);
      osc2Mix.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Shared white-noise buffer for tire screech & water splash
      const sampleRate = ctx.sampleRate;
      const buf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buf.getChannelData(0);
      const noiseRand = mulberry32(0x51a5400d);
      for (let i = 0; i < data.length; i++) {
        data[i] = noiseRand() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Continuous bandpass-filtered tire screech loop
      this.tireNoiseSource = ctx.createBufferSource();
      this.tireNoiseSource.buffer = buf;
      this.tireNoiseSource.loop = true;
      this.tireFilter = ctx.createBiquadFilter();
      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.value = 1280;
      this.tireFilter.Q.value = 3.2;
      this.tireGain = ctx.createGain();
      this.tireGain.gain.value = 0;
      this.tireNoiseSource.connect(this.tireFilter);
      this.tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.masterGain);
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
      this.waterGain.connect(this.masterGain);
      this.waterNoiseSource.start();

      this.syncMusicLoop();
    } catch {
      this.ctx = null;
    }
  }

  setEngineProfile(profile: EngineProfile): void {
    this.profile = profile;
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    const tuning = PROFILE_TUNINGS[profile];
    this.engineOsc1.type = tuning.osc1Type;
    this.engineOsc2.type = tuning.osc2Type;
    this.engineFilter.frequency.setTargetAtTime(tuning.filterHz, this.ctx.currentTime, 0.04);
  }

  setVolumes(settings: AudioSettings): void {
    this.audioSettings = { ...settings };
    this.howlerLayer.setMuted(settings.muted);
    this.howlerLayer.setVolumes(settings.masterVolume, settings.sfxVolume);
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
    this.howlerLayer.updateListener(x, y, z, forwardX, forwardZ);
  }

  playSpatialPassBy(x: number, y: number, z: number, speedNorm: number): void {
    this.howlerLayer.playSpatialPassBy('ai-passby', {
      x,
      y,
      z,
      volume: Math.min(0.8, 0.25 + speedNorm * 0.5),
      rate: 0.85 + speedNorm * 0.45,
    });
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

  private silenceLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
    this.tireGain?.gain.setTargetAtTime(0, now, 0.05);
    this.waterGain?.gain.setTargetAtTime(0, now, 0.05);
  }

  setMusicRaceActive(active: boolean): void {
    this.musicActive = active;
    this.syncMusicLoop();
  }

  private syncMusicLoop(): void {
    const shouldPlay =
      this.ctx !== null &&
      this.musicActive &&
      this.audioSettings.musicEnabled &&
      !this.audioSettings.muted &&
      this.audioSettings.musicVolume > 0.01;

    if (shouldPlay && this.musicIntervalId === 0) {
      this.musicIntervalId = window.setInterval(() => {
        this.tickMusicSequencer();
      }, 185);
    } else if (!shouldPlay && this.musicIntervalId !== 0) {
      clearInterval(this.musicIntervalId);
      this.musicIntervalId = 0;
    }
  }

  private tickMusicSequencer(): void {
    if (!this.ctx || !this.masterGain || this.audioSettings.muted || !this.audioSettings.musicEnabled) return;
    if (this.ctx.state !== 'running') return;
    const vol = this.audioSettings.musicVolume * 0.055;
    if (vol <= 0.001) return;

    const now = this.ctx.currentTime;
    const step = this.musicStep % 16;
    this.musicStep++;

    // Driving synthwave bassline progression (D minor / F / G / A)
    const roots = [73.42, 73.42, 87.31, 98.0, 73.42, 73.42, 110.0, 98.0];
    const barIdx = Math.floor((this.musicStep / 8) % roots.length);
    const freq = step % 2 === 0 ? roots[barIdx] : roots[barIdx] * 2;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(190, now + 0.14);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);

    // Subtle hi-hat / snare accent on offbeats
    if (step % 4 === 2 && this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3400;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.35, now);
      ng.gain.exponentialRampToValueAtTime(0.0005, now + 0.06);
      n.connect(hp);
      hp.connect(ng);
      ng.connect(this.masterGain);
      n.start(now);
      n.stop(now + 0.07);
    }
  }

  updateEngine(
    speedRatio: number,
    boosting: boolean,
    active: boolean,
    driftIntensity = 0,
    inWater = false,
  ): void {
    this.setMusicRaceActive(active);
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || this.audioSettings.muted) {
      this.silenceLoops();
      return;
    }

    const tuning = PROFILE_TUNINGS[this.profile];
    const clamped = Math.max(0, Math.min(1.6, speedRatio));
    const freq = tuning.baseHz + clamped * tuning.spanHz + (boosting ? 38 : 0);
    const engVol = Math.max(0, Math.min(1, this.audioSettings.engineVolume));
    const gain = (0.024 + Math.min(1, clamped) * 0.042 + (boosting ? 0.024 : 0)) * engVol;

    this.engineOsc1.frequency.setTargetAtTime(freq, now, 0.045);
    this.engineOsc2.frequency.setTargetAtTime(freq * tuning.ratio, now, 0.045);
    this.engineFilter.frequency.setTargetAtTime(
      tuning.filterHz + clamped * 260 + (boosting ? 220 : 0),
      now,
      0.05,
    );
    this.engineGain.gain.setTargetAtTime(gain, now, 0.045);

    const sfxVol = Math.max(0, Math.min(1, this.audioSettings.sfxVolume));
    if (this.tireGain && this.tireFilter) {
      const screech = !inWater && clamped > 0.25 ? Math.max(0, Math.min(1, driftIntensity)) : 0;
      this.tireGain.gain.setTargetAtTime(screech * 0.055 * sfxVol, now, 0.04);
      this.tireFilter.frequency.setTargetAtTime(1100 + screech * 550, now, 0.05);
    }
    if (this.waterGain) {
      const rush = inWater ? Math.min(1, 0.35 + clamped * 0.65) : 0;
      this.waterGain.gain.setTargetAtTime(rush * 0.075 * sfxVol, now, 0.04);
    }
  }

  playGearShift(): void {
    if (!this.ctx || !this.masterGain || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.09);
    gain.gain.setValueAtTime(0.055 * sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playWaterSplash(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.audioSettings.muted) return;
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
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.32);
  }

  playCountdownBeep(go: boolean): void {
    if (!this.ctx || !this.masterGain || this.audioSettings.muted) return;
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
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (go ? 0.34 : 0.2));
  }

  playBonk(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160 + intensity * 45, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    gain.gain.setValueAtTime(0.15 * Math.max(0.35, intensity) * sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playOvertake(up: boolean): void {
    if (!this.ctx || !this.masterGain || this.audioSettings.muted) return;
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
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playFinish(won: boolean): void {
    if (!this.ctx || !this.masterGain || this.audioSettings.muted) return;
    const sfxVol = this.audioSettings.sfxVolume;
    if (sfxVol <= 0.01) return;
    const now = this.ctx.currentTime;
    const notes = won ? [523, 659, 784, 1046] : [392, 440, 523, 659];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.06 * sfxVol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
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
      this.tireNoiseSource?.stop();
      this.waterNoiseSource?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.masterGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.howlerLayer.dispose();
    this.tireNoiseSource = null;
    this.waterNoiseSource = null;
  }
}
