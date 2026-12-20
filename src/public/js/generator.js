// Procedural Fantasy World Generator
// Produces smooth vector coastlines (marching squares + Chaikin smoothing),
// mountain ridge spines, forests, downhill rivers, kingdoms, trade roads,
// settlements, and poetic fantasy names.

import { clamp, createNoise2D, hashString, lerp, mulberry32, pick } from './rng.js';

const SYLL_A = ['Ael', 'Val', 'Cor', 'Thal', 'Mor', 'Eld', 'Rav', 'Sol', 'Kael', 'Dorn', 'Bri', 'Fen', 'Syl', 'Ost', 'Hal', 'Vex', 'Nor', 'Ash', 'Bel', 'Cal', 'Drak', 'Ery', 'Gal', 'Iri', 'Khor', 'Lor', 'Myr', 'Oth', 'Syr', 'Tor', 'Vyr', 'Zan'];
const SYLL_B = ['en', 'or', 'ar', 'is', 'an', 'ul', 'ir', 'on', 'al', 'es', 'ia', 'os', 'um', 'yr', 'ae', 'eth'];
const SYLL_C = ['ia', 'or', 'en', 'hold', 'mar', 'vale', 'reach', 'gard', 'wick', 'haven', 'fell', 'spire', 'ford', 'moor', 'crest', 'watch', 'holm', 'mere', 'gate', 'wood', 'throne', 'port'];
const REALM_PRE = ['Kingdom of', 'Realm of', 'Duchy of', 'Empire of', 'March of', 'Crown of', 'Freehold of', 'Sovereignty of'];
const SEA_PRE = ['Sea of', 'Bay of', 'Gulf of', 'Strait of', 'Deep of', 'Reaches of'];
const SEA_ADJ = ['Glass', 'Whispering', 'Ashen', 'Shattered', 'Gilded', 'Silver', 'Iron', 'Sunken', 'Salt', 'Storm', 'Moon', 'Amber', 'Mist', 'Vesper'];
const SEA_NOUN = ['Sails', 'Crowns', 'Tides', 'Kings', 'Stars', 'Oaths', 'Bells', 'Bones', 'Embers', 'Mists', 'Spindles'];
const TOWN_ADJ = ['High', 'Old', 'White', 'Black', 'Red', 'Grey', 'Cold', 'East', 'West', 'North', 'South', 'Gold', 'Silver', 'Oak', 'Stone', 'Iron', 'Frost', 'Sun'];
const TOWN_NOUN = ['bridge', 'watch', 'keep', 'ford', 'haven', 'cross', 'harbor', 'spire', 'wick', 'vale', 'gate', 'mere', 'fell', 'crest', 'hall', 'hollow', 'barrow', 'market'];
const WORLD_TITLES = [
  'The Realms of Aethelgard',
  'Chronicles of the Shattered Crown',
  'Atlas of the Silver Marches',
  'The Known World of Valenmoor',
  'Kingdoms of the Ashen Sea',
  'The Sunken Realms of Solis',
  'Map of the Aurelian Coast',
];

function makeName(rng, kind = 'city') {
  if (kind === 'city') {
    if (rng() < 0.42) return pick(rng, TOWN_ADJ) + pick(rng, TOWN_NOUN);
    return pick(rng, SYLL_A) + (rng() < 0.45 ? pick(rng, SYLL_B) : '') + pick(rng, SYLL_C).replace(/^([a-z])/, (m) => m);
  }
  if (kind === 'kingdom') {
    const core = pick(rng, SYLL_A) + pick(rng, SYLL_B) + (rng() < 0.55 ? pick(rng, ['ia', 'or', 'on', 'mar', 'en', 'gard', 'land']) : '');
    return rng() < 0.45 ? `${pick(rng, REALM_PRE)} ${core}` : core;
  }
  if (kind === 'sea') {
    return rng() < 0.55
      ? `The ${pick(rng, SEA_ADJ)} ${pick(rng, ['Sea', 'Waters', 'Reach', 'Deep', 'Sound'])}`
      : `${pick(rng, SEA_PRE)} ${pick(rng, SEA_NOUN)}`;
  }
  return pick(rng, SYLL_A) + pick(rng, SYLL_B) + pick(rng, SYLL_C);
}

// Marching squares contour extraction -> stitched closed/open polylines in [0..1] coords
function extractContours(grid, gw, gh, level) {
  const segs = [];
  const interp = (a, b) => {
    const d = b - a;
    if (Math.abs(d) < 1e-6) return 0.5;
    return clamp((level - a) / d, 0, 1);
  };

  for (let y = 0; y < gh - 1; y++) {
    for (let x = 0; x < gw - 1; x++) {
      const v0 = grid[y * gw + x];
      const v1 = grid[y * gw + x + 1];
      const v2 = grid[(y + 1) * gw + x + 1];
      const v3 = grid[(y + 1) * gw + x];
      const idx = (v0 >= level ? 8 : 0) | (v1 >= level ? 4 : 0) | (v2 >= level ? 2 : 0) | (v3 >= level ? 1 : 0);
      if (idx === 0 || idx === 15) continue;

      const top = [x + interp(v0, v1), y];
      const right = [x + 1, y + interp(v1, v2)];
      const bottom = [x + interp(v3, v2), y + 1];
      const left = [x, y + interp(v0, v3)];

      const pushSeg = (p, q) => segs.push([p, q]);
      switch (idx) {
        case 1: pushSeg(left, bottom); break;
        case 2: pushSeg(bottom, right); break;
        case 3: pushSeg(left, right); break;
        case 4: pushSeg(top, right); break;
        case 5: pushSeg(left, top); pushSeg(bottom, right); break;
        case 6: pushSeg(top, bottom); break;
        case 7: pushSeg(left, top); break;
        case 8: pushSeg(top, left); break;
        case 9: pushSeg(top, bottom); break;
        case 10: pushSeg(top, right); pushSeg(left, bottom); break;
        case 11: pushSeg(top, right); break;
        case 12: pushSeg(right, left); break;
        case 13: pushSeg(right, bottom); break;
        case 14: pushSeg(bottom, left); break;
      }
    }
  }

  // Stitch segments using quantized vertex keys
  const key = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
  const map = new Map();
  for (let i = 0; i < segs.length; i++) {
    const k0 = key(segs[i][0]);
    const k1 = key(segs[i][1]);
    if (!map.has(k0)) map.set(k0, []);
    if (!map.has(k1)) map.set(k1, []);
    map.get(k0).push({ seg: i, end: 0 });
    map.get(k1).push({ seg: i, end: 1 });
  }

  const used = new Uint8Array(segs.length);
  const paths = [];

  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts = [segs[i][0], segs[i][1]];

    // Walk forward
    let safety = 0;
    while (safety++ < segs.length) {
      const tail = pts[pts.length - 1];
      const list = map.get(key(tail)) || [];
      let next = null;
      for (const item of list) {
        if (!used[item.seg]) {
          next = item;
          break;
        }
      }
      if (!next) break;
      used[next.seg] = 1;
      pts.push(next.end === 0 ? segs[next.seg][1] : segs[next.seg][0]);
    }

    // Walk backward
    safety = 0;
    while (safety++ < segs.length) {
      const head = pts[0];
      const list = map.get(key(head)) || [];
      let prev = null;
      for (const item of list) {
        if (!used[item.seg]) {
          prev = item;
          break;
        }
      }
      if (!prev) break;
      used[prev.seg] = 1;
      pts.unshift(prev.end === 0 ? segs[prev.seg][1] : segs[prev.seg][0]);
    }

    if (pts.length >= 6) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      const closed = Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.08;
      // Scale to normalized [0..1]
      const norm = pts.map(([px, py]) => [px / (gw - 1), py / (gh - 1)]);
      if (closed) norm.pop();
      paths.push({ points: smoothChaikin(norm, closed, 2), closed });
    }
  }

  return paths;
}

function smoothChaikin(pts, closed, iterations = 1) {
  let out = pts;
  for (let it = 0; it < iterations; it++) {
    const next = [];
    const n = out.length;
    if (n < 3) break;
    if (!closed) next.push(out[0]);
    const limit = closed ? n : n - 1;
    for (let i = 0; i < limit; i++) {
      const p0 = out[i];
      const p1 = out[(i + 1) % n];
      next.push([lerp(p0[0], p1[0], 0.25), lerp(p0[1], p1[1], 0.25)]);
      next.push([lerp(p0[0], p1[0], 0.75), lerp(p0[1], p1[1], 0.75)]);
    }
    if (!closed) next.push(out[n - 1]);
    out = next;
  }
  return out;
}

// Polyline point-in-polygon check (winding/raycast) for labeling / placement
function maskShape(template, nx, ny, rngCenters) {
  // nx, ny in [0, 1]; keep nice margins around borders for frame/cartouche
  const dx = (nx - 0.5) / 0.44;
  const dy = (ny - 0.5) / 0.42;
  const distSq = dx * dx + dy * dy;
  const edgeFalloff = Math.max(0, 1 - Math.pow(distSq, 1.55));

  if (template === 'twin') {
    const d1 = Math.hypot((nx - 0.30) / 0.24, (ny - 0.54) / 0.36);
    const d2 = Math.hypot((nx - 0.71) / 0.23, (ny - 0.55) / 0.34);
    return Math.max(0, 1 - Math.pow(Math.min(d1, d2), 2.1)) * 1.12;
  }
  if (template === 'archipelago') {
    let best = 0;
    for (const c of rngCenters) {
      const d = Math.hypot((nx - c.x) / c.rx, (ny - c.y) / c.ry);
      best = Math.max(best, Math.max(0, 1 - d * d));
    }
    return best * (1 - Math.pow(distSq, 3.0) * 0.55) * 1.18;
  }
  if (template === 'ring') {
    const r = Math.hypot((nx - 0.5) / 0.38, (ny - 0.54) / 0.35);
    const ring = Math.exp(-Math.pow((r - 0.72) / 0.36, 2));
    return ring * edgeFalloff * 1.38;
  }
  if (template === 'highland') {
    const d1 = Math.hypot((nx - 0.49) / 0.41, (ny - 0.53) / 0.36);
    return Math.max(0, 1 - Math.pow(d1, 2.3)) * 1.24;
  }
  // Default 'continent'
  return edgeFalloff;
}

export { extractContours };

export function generateWorld(options = {}) {
  const seedText = String(options.seed || 'Eldoria-1042');
  const seedNum = hashString(seedText);
  const rng = mulberry32(seedNum);
  const noiseA = createNoise2D(seedNum + 17);
  const noiseB = createNoise2D(seedNum + 101);
  const ridgeN = createNoise2D(seedNum + 313);
  const moistN = createNoise2D(seedNum + 607);

  const template = options.template || 'continent';
  const gw = 140;
  const gh = 94;
  const seaLevel = template === 'archipelago' ? 0.52 : template === 'ring' ? 0.48 : 0.455;

  const archCenters = [];
  for (let i = 0; i < 9; i++) {
    archCenters.push({
      x: 0.20 + rng() * 0.60,
      y: 0.24 + rng() * 0.52,
      rx: 0.08 + rng() * 0.11,
      ry: 0.08 + rng() * 0.10,
    });
  }

  const height = new Float32Array(gw * gh);
  const moisture = new Float32Array(gw * gh);

  for (let y = 0; y < gh; y++) {
    const ny = y / (gh - 1);
    for (let x = 0; x < gw; x++) {
      const nx = x / (gw - 1);
      // Domain warping gives super organic fjords, bays & peninsulas
      const wx = nx + noiseA.fbm(nx * 3.1, ny * 3.1, 3) * 0.085;
      const wy = ny + noiseB.fbm(nx * 3.1 + 4.3, ny * 3.1 + 2.1, 3) * 0.085;
      const base = (noiseA.fbm(wx * 4.2, wy * 4.2, 5) + 1) * 0.5;
      const detail = (noiseB.fbm(nx * 10.5, ny * 10.5, 3) + 1) * 0.5;
      const ridge = ridgeN.ridged(wx * 4.8 + 1.7, wy * 4.8 - 1.2, 4);
      const mask = maskShape(template, nx, ny, archCenters);

      // Keep crisp ocean margin on all 4 sides for frame/cartouche
      const edgePad = Math.min(nx, 1 - nx, ny * 1.15, (1 - ny) * 1.05);
      const borderClamp = clamp((edgePad - 0.045) / 0.08, 0, 1);

      const h = (base * 0.62 + ridge * 0.28 + detail * 0.10) * Math.pow(mask, 0.72) * 1.28 * borderClamp;
      height[y * gw + x] = clamp(h, 0, 1);

      const m = (moistN.fbm(nx * 3.6 + 8.1, ny * 3.6 - 5.2, 4) + 1) * 0.5;
      moisture[y * gw + x] = clamp(m, 0, 1);
    }
  }

  const sampleHeight = (nx, ny) => {
    const gx = clamp(nx * (gw - 1), 0, gw - 1.001);
    const gy = clamp(ny * (gh - 1), 0, gh - 1.001);
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const a = height[y0 * gw + x0];
    const b = height[y0 * gw + x0 + 1];
    const c = height[(y0 + 1) * gw + x0];
    const d = height[(y0 + 1) * gw + x0 + 1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
  };

  const sampleMoist = (nx, ny) => {
    const x = clamp(Math.round(nx * (gw - 1)), 0, gw - 1);
    const y = clamp(Math.round(ny * (gh - 1)), 0, gh - 1);
    return moisture[y * gw + x];
  };

  const coastlines = extractContours(height, gw, gh, seaLevel);
  const ripples1 = extractContours(height, gw, gh, seaLevel - 0.022);
  const ripples2 = extractContours(height, gw, gh, seaLevel - 0.048);
  const ripples3 = extractContours(height, gw, gh, seaLevel - 0.080);

  // Land grid stats
  const isLand = (nx, ny) => sampleHeight(nx, ny) >= seaLevel;
  const nearCoast = (nx, ny, r = 0.014) => {
    if (!isLand(nx, ny)) return false;
    return !isLand(nx + r, ny) || !isLand(nx - r, ny) || !isLand(nx, ny + r) || !isLand(nx, ny - r);
  };

  // Mountain placement following ridge spines (tuned so every template feels rich & epic)
  const mountains = [];
  const mtnMinElev = template === 'highland' ? 0.08 : template === 'archipelago' ? 0.075 : 0.105;
  const peakElev = template === 'highland' ? 0.13 : template === 'archipelago' ? 0.12 : 0.155;
  for (let i = 0; i < 820; i++) {
    const mx = 0.08 + rng() * 0.84;
    const my = 0.16 + rng() * 0.74;
    const h = sampleHeight(mx, my);
    if (h < seaLevel + mtnMinElev) continue;
    const tooClose = mountains.some((m) => Math.hypot(m.x - mx, (m.y - my) * 1.15) < 0.017);
    if (tooClose) continue;
    const scale = clamp((h - (seaLevel + mtnMinElev * 0.7)) / 0.32, 0.58, 1.38);
    mountains.push({
      x: mx,
      y: my,
      size: scale * (0.85 + rng() * 0.32),
      kind: h > seaLevel + peakElev ? 'peak' : 'hill',
    });
  }
  mountains.sort((a, b) => a.y - b.y);

  // Forest placement in moist lowlands
  const forests = [];
  for (let i = 0; i < 1100; i++) {
    const fx = 0.08 + rng() * 0.84;
    const fy = 0.14 + rng() * 0.76;
    const h = sampleHeight(fx, fy);
    if (h < seaLevel + 0.018 || h > seaLevel + 0.17) continue;
    const m = sampleMoist(fx, fy);
    if (m < 0.44 || rng() > m * 0.92) continue;
    const tooClose = forests.some((f) => Math.hypot(f.x - fx, (f.y - fy) * 1.2) < 0.013);
    if (tooClose) continue;
    forests.push({
      x: fx,
      y: fy,
      size: 0.72 + rng() * 0.55,
      conifer: fy < 0.46 ? rng() < 0.82 : rng() < 0.35,
    });
  }
  forests.sort((a, b) => a.y - b.y);

  // Rivers flowing downhill from highlands to sea
  const rivers = [];
  const riverStarts = mountains.filter((m) => m.kind === 'peak').slice();
  // Shuffle starts
  for (let i = riverStarts.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [riverStarts[i], riverStarts[j]] = [riverStarts[j], riverStarts[i]];
  }

  for (const start of riverStarts) {
    if (rivers.length >= 16) break;
    const pts = [[start.x, start.y]];
    let cx = start.x;
    let cy = start.y;
    let prevAngle = rng() * Math.PI * 2;
    let reachedSea = false;

    for (let step = 0; step < 90; step++) {
      let bestX = cx;
      let bestY = cy;
      let bestH = sampleHeight(cx, cy);
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2 + (rng() - 0.5) * 0.25;
        const dist = 0.0085;
        const tx = clamp(cx + Math.cos(ang) * dist, 0.05, 0.95);
        const ty = clamp(cy + Math.sin(ang) * dist, 0.08, 0.94);
        const th = sampleHeight(tx, ty) + (Math.cos(ang - prevAngle) < -0.5 ? 0.012 : 0);
        if (th < bestH) {
          bestH = th;
          bestX = tx;
          bestY = ty;
        }
      }
      if (bestX === cx && bestY === cy) break;
      prevAngle = Math.atan2(bestY - cy, bestX - cx);
      cx = bestX + (rng() - 0.5) * 0.0022;
      cy = bestY + (rng() - 0.5) * 0.0022;
      pts.push([cx, cy]);
      if (sampleHeight(cx, cy) < seaLevel - 0.003) {
        reachedSea = true;
        break;
      }
    }

    if (reachedSea && pts.length >= 6) {
      const tooClose = rivers.some((r) => Math.hypot(r.points[0][0] - pts[0][0], r.points[0][1] - pts[0][1]) < 0.05);
      if (!tooClose) {
        rivers.push({ points: smoothChaikin(pts, false, 1), name: `${pick(rng, SYLL_A)}${pick(rng, ['en', 'ar', 'is', 'os'])}` });
      }
    }
  }

  // Settlements: capitals, ports, towns, citadels
  const cities = [];
  const usedNames = new Set();
  const uniqueName = (kind) => {
    for (let i = 0; i < 40; i++) {
      const n = makeName(rng, kind);
      if (!usedNames.has(n)) {
        usedNames.add(n);
        return n;
      }
    }
    return `Oakhaven ${cities.length + 1}`;
  };

  // Place 5–6 kingdoms + capitals first
  const numKingdoms = template === 'archipelago' ? 4 : 5;
  const kingdoms = [];
  for (let i = 0; i < 400 && kingdoms.length < numKingdoms; i++) {
    const cx = 0.14 + rng() * 0.72;
    const cy = 0.22 + rng() * 0.60;
    const h = sampleHeight(cx, cy);
    if (h < seaLevel + 0.025 || h > seaLevel + 0.20) continue;
    const tooClose = kingdoms.some((k) => Math.hypot(k.x - cx, (k.y - cy) * 1.1) < 0.19);
    if (tooClose) continue;
    const name = uniqueName('kingdom');
    const id = kingdoms.length;
    kingdoms.push({ id, name, x: cx, y: cy, colorIdx: id });
    cities.push({
      id: `city-${cities.length + 1}`,
      name: uniqueName('city'),
      x: cx,
      y: cy,
      kind: 'capital',
      kingdomId: id,
      secret: false,
      note: `Seat of power for ${name}.`,
    });
  }

  // Add ports + towns + citadels
  const targetCities = 20;
  for (let i = 0; i < 900 && cities.length < targetCities; i++) {
    const cx = 0.10 + rng() * 0.80;
    const cy = 0.18 + rng() * 0.68;
    const h = sampleHeight(cx, cy);
    if (h < seaLevel + 0.008 || h > seaLevel + 0.23) continue;
    const tooClose = cities.some((c) => Math.hypot(c.x - cx, (c.y - cy) * 1.1) < 0.088);
    if (tooClose) continue;
    const isPort = nearCoast(cx, cy, 0.017) && rng() < 0.78;
    const kind = isPort ? 'port' : (h > seaLevel + 0.14 ? 'citadel' : 'town');
    // Nearest kingdom
    let nearestK = 0;
    let bestD = Infinity;
    for (const k of kingdoms) {
      const d = Math.hypot(k.x - cx, k.y - cy);
      if (d < bestD) { bestD = d; nearestK = k.id; }
    }
    cities.push({
      id: `city-${cities.length + 1}`,
      name: uniqueName('city'),
      x: cx,
      y: cy,
      kind,
      kingdomId: nearestK,
      secret: rng() < 0.16 && kind !== 'capital',
      note: kind === 'port' ? 'Bustling coastal trade harbor.' : kind === 'citadel' ? 'Stone fortress guarding the highland pass.' : 'Crossroads market town.',
    });
  }

  // Trade roads connecting nearest land neighbors
  const roads = [];
  const edgeSet = new Set();
  for (let i = 0; i < cities.length; i++) {
    const a = cities[i];
    const ranked = cities
      .map((b, idx) => ({ b, idx, d: Math.hypot(a.x - b.x, a.y - b.y) }))
      .filter((o) => o.idx !== i && o.d < 0.28)
      .sort((u, v) => u.d - v.d)
      .slice(0, a.kind === 'capital' ? 3 : 2);
    for (const r of ranked) {
      const key = i < r.idx ? `${i}-${r.idx}` : `${r.idx}-${i}`;
      if (edgeSet.has(key)) continue;
      // Check path mostly over land
      let waterSteps = 0;
      const samples = 12;
      for (let s = 1; s < samples; s++) {
        const tx = lerp(a.x, r.b.x, s / samples);
        const ty = lerp(a.y, r.b.y, s / samples);
        if (!isLand(tx, ty)) waterSteps++;
      }
      if (waterSteps > 2) continue;
      edgeSet.add(key);
      // Slight gentle curve midpoint
      const mx = (a.x + r.b.x) * 0.5 + (rng() - 0.5) * 0.025;
      const my = (a.y + r.b.y) * 0.5 + (rng() - 0.5) * 0.025;
      roads.push({
        points: [[a.x, a.y], [mx, my], [r.b.x, r.b.y]],
        seaRoute: waterSteps > 0,
      });
    }
  }

  // Compute Voronoi kingdom tint cells (low-res grid -> clean border polygons/segments)
  const regionGrid = new Int8Array(gw * gh);
  regionGrid.fill(-1);
  for (let y = 0; y < gh; y++) {
    const ny = y / (gh - 1);
    for (let x = 0; x < gw; x++) {
      const nx = x / (gw - 1);
      if (height[y * gw + x] < seaLevel) continue;
      let bestK = -1;
      let bestD = Infinity;
      const wobble = noiseA.fbm(nx * 6, ny * 6, 2) * 0.055;
      for (const k of kingdoms) {
        const d = Math.hypot(k.x - nx, k.y - ny) + wobble;
        if (d < bestD) { bestD = d; bestK = k.id; }
      }
      regionGrid[y * gw + x] = bestK;
    }
  }

  // Extract kingdom border segments (land-only transitions)
  const borders = [];
  for (let y = 0; y < gh - 1; y++) {
    for (let x = 0; x < gw - 1; x++) {
      const id = regionGrid[y * gw + x];
      if (id < 0) continue;
      const rId = regionGrid[y * gw + x + 1];
      const dId = regionGrid[(y + 1) * gw + x];
      if (rId >= 0 && rId !== id) {
        borders.push([[ (x + 0.5) / (gw - 1), y / (gh - 1) ], [ (x + 0.5) / (gw - 1), (y + 1) / (gh - 1) ]]);
      }
      if (dId >= 0 && dId !== id) {
        borders.push([[ x / (gw - 1), (y + 0.5) / (gh - 1) ], [ (x + 1) / (gw - 1), (y + 0.5) / (gh - 1) ]]);
      }
    }
  }

  // Sea labels placed in open water pockets
  const seaLabels = [];
  const seaCandidates = [
    [0.14, 0.24], [0.85, 0.26], [0.15, 0.78], [0.83, 0.77], [0.50, 0.87], [0.50, 0.16],
  ];
  for (const [sx, sy] of seaCandidates) {
    if (seaLabels.length >= 3) break;
    if (sampleHeight(sx, sy) < seaLevel - 0.05 && !isLand(sx - 0.06, sy) && !isLand(sx + 0.06, sy)) {
      seaLabels.push({ name: uniqueName('sea'), x: sx, y: sy, angle: (rng() - 0.5) * 0.18 });
    }
  }

  // Pick open water corner for compass rose & galleon ship
  let compassPos = { x: 0.115, y: 0.80 };
  const corners = [
    { x: 0.115, y: 0.78 },
    { x: 0.885, y: 0.78 },
    { x: 0.115, y: 0.25 },
    { x: 0.885, y: 0.25 },
  ];
  corners.sort((a, b) => sampleHeight(a.x, a.y) - sampleHeight(b.x, b.y));
  compassPos = corners[0];

  const shipPos = corners[1];

  return {
    source: 'atlasforge-procedural',
    seed: seedText,
    template,
    title: options.title || pick(rng, WORLD_TITLES),
    subtitle: options.subtitle || 'A Cartographic Survey of the Known Realms',
    author: options.author || 'Cartographer’s Edition',
    gw,
    gh,
    seaLevel,
    height: Array.from(height),
    regionGrid: Array.from(regionGrid),
    coastlines,
    ripples: [ripples1, ripples2, ripples3],
    mountains,
    forests,
    rivers,
    cities,
    kingdoms,
    roads,
    borders,
    seaLabels,
    compassPos,
    shipPos,
    importedSvgPathData: null,
  };
}
