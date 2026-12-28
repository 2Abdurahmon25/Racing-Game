/**
 * Deterministic Seeded Pseudo-Random Number Generators (Technique #10).
 *
 * Replaces non-deterministic Math.random() calls across terrain, props,
 * particle systems, weather, collisions, and audio synthesis so the same
 * seed always reproduces the exact same world and behavior.
 */

export type RngFn = () => number;

/**
 * Fast, high-quality 32-bit seeded PRNG (Mulberry32).
 * Period: 2^32. Output range: [0, 1).
 */
export function mulberry32(seed: number): RngFn {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 128-bit state PRNG (sfc32) for long streams requiring zero statistical bias.
 */
export function sfc32(seed: number): RngFn {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  let b = (seed ^ 0x85ebca6b) >>> 0;
  let c = (seed ^ 0xc2b2ae35) >>> 0;
  let d = (seed ^ 0x27d4eb2f) >>> 0;
  return () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

/**
 * Combines two 32-bit integers into a well-distributed 32-bit seed hash.
 */
export function hashSeed(base: number, salt: number): number {
  let h = (base ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Returns a deterministic value in [min, max).
 */
export function rngRange(rand: RngFn, min: number, max: number): number {
  return min + rand() * (max - min);
}

/**
 * Returns a deterministic signed offset in [-mag, +mag).
 */
export function rngSigned(rand: RngFn, mag: number): number {
  return (rand() * 2 - 1) * mag;
}
