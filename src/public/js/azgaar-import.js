// Resilient Azgaar Fantasy Map Generator Importer
// Supports:
//   1. Azgaar Full / Minimal JSON exports (pack.cells, pack.burgs, pack.states, pack.rivers, info)
//   2. Azgaar .map project files (line-delimited text + embedded SVG coastlines + serialized JSON records)
//   3. AtlasForge .atlas.json saved files

import { clamp, hashString, mulberry32 } from './rng.js';
import { extractContours, generateWorld } from './generator.js';

function normalizeTitle(name) {
  const clean = String(name || '').trim();
  return clean ? (clean.length > 42 ? clean.slice(0, 42) : clean) : 'Imported Realm';
}

function parseAzgaarJson(obj, fallbackName) {
  const info = obj.info || {};
  const mapW = Number(info.width || obj.settings?.mapWidth || 1600) || 1600;
  const mapH = Number(info.height || obj.settings?.mapHeight || 900) || 900;
  const seed = String(info.seed || fallbackName || 'azgaar-import');
  const rawBurgs = obj.pack?.burgs || obj.burgs || [];
  const rawStates = obj.pack?.states || obj.states || [];
  const rawRivers = obj.pack?.rivers || obj.rivers || [];
  const rawCells = obj.pack?.cells || obj.cells || [];

  // Fallback to procedural coastline if cell coordinates are missing
  const base = generateWorld({
    seed,
    template: 'continent',
    title: normalizeTitle(info.mapName || fallbackName || 'Imported Realm'),
    subtitle: 'Restyled from Azgaar Fantasy Map Generator',
    author: 'AtlasForge Edition',
  });

  // Extract real kingdoms/states
  const kingdoms = rawStates
    .filter((s) => s && s.i > 0 && s.name && !s.removed)
    .slice(0, 10)
    .map((s, idx) => ({
      id: idx,
      origId: s.i,
      name: s.name,
      x: clamp((Number(s.pole?.[0] || mapW * (0.2 + (idx % 4) * 0.2)) / mapW) * 0.84 + 0.08, 0.12, 0.88),
      y: clamp((Number(s.pole?.[1] || mapH * (0.3 + Math.floor(idx / 4) * 0.35)) / mapH) * 0.78 + 0.12, 0.18, 0.86),
      colorIdx: idx % 6,
    }));

  // Extract real burgs (settlements)
  const cities = rawBurgs
    .filter((b) => b && b.i > 0 && b.name && !b.removed && Number.isFinite(Number(b.x)) && Number.isFinite(Number(b.y)))
    .sort((a, b) => (Number(b.capital || 0) - Number(a.capital || 0)) || (Number(b.population || b.pop || 0) - Number(a.population || a.pop || 0)))
    .slice(0, 34)
    .map((b, idx) => {
      const stateIdx = kingdoms.findIndex((k) => k.origId === b.state);
      return {
        id: `az-${b.i || idx}`,
        name: String(b.name),
        x: clamp((Number(b.x) / mapW) * 0.86 + 0.07, 0.07, 0.93),
        y: clamp((Number(b.y) / mapH) * 0.78 + 0.12, 0.14, 0.90),
        kind: b.capital ? 'capital' : b.port ? 'port' : b.citadel ? 'citadel' : 'town',
        kingdomId: stateIdx >= 0 ? stateIdx : 0,
        secret: false,
        note: b.capital ? 'Capital city imported from Azgaar.' : 'Imported settlement.',
      };
    });

  // Extract real rivers if coordinates are present
  const rivers = [];
  for (const r of rawRivers) {
    if (!r || !Array.isArray(r.cells) || r.cells.length < 3) continue;
    const pts = [];
    for (const cid of r.cells) {
      const cell = Array.isArray(rawCells) ? rawCells[cid] : null;
      const p = cell?.p;
      if (Array.isArray(p) && p.length >= 2) {
        pts.push([
          clamp((Number(p[0]) / mapW) * 0.86 + 0.07, 0.06, 0.94),
          clamp((Number(p[1]) / mapH) * 0.78 + 0.12, 0.12, 0.92),
        ]);
      }
    }
    if (pts.length >= 4) rivers.push({ points: pts, name: r.name || '' });
  }

  // Build rough land mask from Azgaar cells if present
  let useImportedCoast = false;
  if (Array.isArray(rawCells) && rawCells.length > 50 && Array.isArray(rawCells[0]?.p || rawCells[1]?.p)) {
    const gw = 100;
    const gh = 68;
    const hGrid = new Float32Array(gw * gh);
    const counts = new Uint8Array(gw * gh);
    for (const c of rawCells) {
      if (!c?.p) continue;
      const gx = clamp(Math.floor((Number(c.p[0]) / mapW) * (gw - 1)), 0, gw - 1);
      const gy = clamp(Math.floor((Number(c.p[1]) / mapH) * (gh - 1)), 0, gh - 1);
      const hv = Number(c.h ?? 0);
      hGrid[gy * gw + gx] += hv >= 20 ? 0.8 : 0.1;
      counts[gy * gw + gx] += 1;
    }
    for (let i = 0; i < hGrid.length; i++) {
      if (counts[i] > 0) hGrid[i] /= counts[i];
    }
    // Check we actually got land + water contrast
    let landCount = 0;
    for (let i = 0; i < hGrid.length; i++) if (hGrid[i] > 0.45) landCount++;
    if (landCount > 80 && landCount < hGrid.length * 0.9) {
      useImportedCoast = true;
      base.source = 'azgaar-json-cells';
      base.gw = gw;
      base.gh = gh;
      base.seaLevel = 0.45;
      base.height = Array.from(hGrid);
      base.coastlines = extractContours(hGrid, gw, gh, 0.45);
      base.ripples = [
        extractContours(hGrid, gw, gh, 0.36),
        extractContours(hGrid, gw, gh, 0.28),
        extractContours(hGrid, gw, gh, 0.18),
      ];
      base.regionGrid = new Array(gw * gh).fill(-1);
    }
  }

  return {
    ...base,
    source: useImportedCoast ? 'azgaar-json-full' : 'azgaar-json',
    kingdoms: kingdoms.length ? kingdoms : base.kingdoms,
    cities: cities.length ? cities : base.cities,
    rivers: rivers.length ? rivers : base.rivers,
  };
}

function parseAzgaarDotMap(text, fallbackName) {
  const lines = text.split(/\r?\n/);
  const base = generateWorld({
    seed: fallbackName || 'azgaar-map',
    template: 'continent',
    title: normalizeTitle(fallbackName.replace(/\.(map|json)$/i, '') || 'Imported Azgaar World'),
    subtitle: 'Restyled from Azgaar .map Project',
    author: 'AtlasForge Edition',
  });

  // Look for JSON arrays/objects inside lines (burgs, states, map header)
  const rng = mulberry32(hashString(fallbackName || 'dotmap'));
  let foundStates = null;
  let foundBurgs = null;
  let svgLandPaths = [];
  let svgW = 1600;
  let svgH = 900;

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (t.includes('<svg') && t.includes('viewBox')) {
      const vb = t.match(/viewBox=["'][\d.\s-]+?([\d.]+)\s+([\d.]+)["']/i);
      if (vb) {
        svgW = Number(vb[1]) || svgW;
        svgH = Number(vb[2]) || svgH;
      }
    }
    if (t.includes('id="feature') || t.includes('id="landmass') || t.includes('id="coastline')) {
      const matches = [...t.matchAll(/d="([^"]{20,})"/g)];
      for (const m of matches) svgLandPaths.push(m[1]);
    }
    if (!foundBurgs && t.startsWith('[{') && t.includes('"capital"') && t.includes('"name"')) {
      try { foundBurgs = JSON.parse(t); } catch { /* ignore */ }
    }
    if (!foundStates && t.startsWith('[{') && t.includes('"expansionism"') && t.includes('"name"')) {
      try { foundStates = JSON.parse(t); } catch { /* ignore */ }
    }
  }

  if (foundStates && Array.isArray(foundStates)) {
    const kingdoms = foundStates
      .filter((s) => s && s.i > 0 && s.name && !s.removed)
      .slice(0, 10)
      .map((s, idx) => ({
        id: idx,
        origId: s.i,
        name: s.name,
        x: clamp((Number(s.pole?.[0] || svgW * (0.2 + rng() * 0.6)) / svgW) * 0.84 + 0.08, 0.12, 0.88),
        y: clamp((Number(s.pole?.[1] || svgH * (0.25 + rng() * 0.5)) / svgH) * 0.78 + 0.12, 0.18, 0.86),
        colorIdx: idx % 6,
      }));
    if (kingdoms.length) base.kingdoms = kingdoms;
  }

  if (foundBurgs && Array.isArray(foundBurgs)) {
    const cities = foundBurgs
      .filter((b) => b && b.i > 0 && b.name && !b.removed && Number.isFinite(Number(b.x)))
      .slice(0, 34)
      .map((b, idx) => ({
        id: `azm-${idx}`,
        name: String(b.name),
        x: clamp((Number(b.x) / svgW) * 0.86 + 0.07, 0.07, 0.93),
        y: clamp((Number(b.y) / svgH) * 0.78 + 0.12, 0.14, 0.90),
        kind: b.capital ? 'capital' : b.port ? 'port' : 'town',
        kingdomId: Math.max(0, base.kingdoms.findIndex((k) => k.origId === b.state)),
        secret: false,
        note: 'Imported from Azgaar .map file.',
      }));
    if (cities.length) base.cities = cities;
  }

  if (svgLandPaths.length > 0) {
    base.importedSvgPathData = { paths: svgLandPaths.slice(0, 12), width: svgW, height: svgH };
    base.source = 'azgaar-map-svg';
  } else {
    base.source = 'azgaar-map';
  }
  return base;
}

export function importWorldFile(text, fileName = 'world.json') {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('The uploaded file is empty.');

  // Try JSON first (AtlasForge saved file OR Azgaar JSON export)
  if (trimmed.startsWith('{')) {
    const obj = JSON.parse(trimmed);
    if (obj.source && Array.isArray(obj.coastlines) && Array.isArray(obj.cities)) {
      return obj;
    }
    return parseAzgaarJson(obj, fileName.replace(/\.(json|map)$/i, ''));
  }

  // Otherwise try Azgaar .map line-delimited format
  if (trimmed.includes('|') || trimmed.includes('<svg') || trimmed.includes('"burgs"') || trimmed.includes('"capital"')) {
    return parseAzgaarDotMap(trimmed, fileName);
  }

  throw new Error('Unsupported file format. Upload an Azgaar .json / .map file or an AtlasForge .atlas.json save.');
}
