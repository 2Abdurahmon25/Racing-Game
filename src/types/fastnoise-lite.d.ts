declare module 'fastnoise-lite' {
  export default class FastNoiseLite {
    static readonly NoiseType: {
      readonly OpenSimplex2: string;
      readonly OpenSimplex2S: string;
      readonly Cellular: string;
      readonly Perlin: string;
      readonly ValueCubic: string;
      readonly Value: string;
    };
    static readonly FractalType: {
      readonly None: string;
      readonly FBm: string;
      readonly Ridged: string;
      readonly PingPong: string;
      readonly DomainWarpProgressive: string;
      readonly DomainWarpIndependent: string;
    };
    constructor(seed?: number);
    SetSeed(seed: number): void;
    SetFrequency(frequency: number): void;
    SetNoiseType(noiseType: string): void;
    SetFractalType(fractalType: string): void;
    SetFractalOctaves(octaves: number): void;
    SetFractalLacunarity(lacunarity: number): void;
    SetFractalGain(gain: number): void;
    GetNoise(x: number, y: number, z?: number): number;
  }
}
