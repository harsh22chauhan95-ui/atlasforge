// Deterministic seeded PRNG + 2D value noise / FBM / ridge noise

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str ?? 'eldoria');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = (typeof seed === 'number' ? seed : hashString(seed)) >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createNoise2D(seed) {
  const rng = mulberry32(seed);
  const perm = new Uint8Array(512);
  const grads = new Float32Array(256);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    base[i] = i;
    grads[i] = rng();
  }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];

  function fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function hash(ix, iy) {
    return grads[perm[(perm[ix & 255] + (iy & 255)) & 255]];
  }

  function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
  }

  function fbm(x, y, octaves = 5, lacunarity = 2.05, gain = 0.5) {
    let amp = 0.5;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * (noise(x * freq, y * freq) * 2 - 1);
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return sum / norm; // [-1, 1]
  }

  function ridged(x, y, octaves = 4) {
    let amp = 0.5;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(noise(x * freq, y * freq) * 2 - 1);
      sum += amp * n * n;
      norm += amp;
      freq *= 2.1;
      amp *= 0.48;
    }
    return sum / norm; // [0, 1]
  }

  return { noise, fbm, ridged };
}
