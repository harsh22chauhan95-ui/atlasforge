// Crisp Vector SVG Exporter (for KDP Book Designers, Posters & Illustrator)

import { THEMES } from './themes.js';

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ptsToPath(pts, ox, oy, mw, mh, closed = false) {
  if (!pts || pts.length < 2) return '';
  let d = `M ${(ox + pts[0][0] * mw).toFixed(1)} ${(oy + pts[0][1] * mh).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${(ox + pts[i][0] * mw).toFixed(1)} ${(oy + pts[i][1] * mh).toFixed(1)}`;
  }
  return closed ? `${d} Z` : d;
}

export function exportWorldSvg(world, userOpts = {}) {
  const opts = {
    width: 1800,
    height: 1200,
    themeId: 'parchment',
    showMountains: true,
    showForests: true,
    showRivers: true,
    showRoads: true,
    showBorders: true,
    showLabels: true,
    showSeaLabels: true,
    showTitle: true,
    showSecrets: false,
    ...userOpts,
  };
  const theme = THEMES[opts.themeId] || THEMES.parchment;
  const w = opts.width;
  const h = opts.height;
  const pad = Math.round(Math.min(w, h) * 0.03);
  const inner = pad + Math.round(pad * 0.25);
  const ox = inner;
  const oy = inner;
  const mw = w - inner * 2;
  const mh = h - inner * 2;

  const lines = [];
  lines.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`);
  lines.push(`<rect width="${w}" height="${h}" fill="${theme.oceanBg}" />`);

  // Coastal ripples
  if (world.ripples) {
    world.ripples.forEach((group, idx) => {
      const col = theme.oceanRipples[idx];
      if (!col) return;
      lines.push(`<g fill="none" stroke="${col}" stroke-width="${(1.1 - idx * 0.2).toFixed(2)}">`);
      for (const poly of group) {
        lines.push(`<path d="${ptsToPath(poly.points, ox, oy, mw, mh, poly.closed)}" />`);
      }
      lines.push(`</g>`);
    });
  }

  // Landmasses
  lines.push(`<g fill="${theme.landFill}" stroke="${theme.coastStroke}" stroke-width="${theme.coastWidth}" stroke-linejoin="round">`);
  for (const poly of world.coastlines || []) {
    if (poly.closed) {
      lines.push(`<path d="${ptsToPath(poly.points, ox, oy, mw, mh, true)}" />`);
    }
  }
  lines.push(`</g>`);

  // Open coastlines stroke
  lines.push(`<g fill="none" stroke="${theme.coastStroke}" stroke-width="${theme.coastWidth}" stroke-linecap="round">`);
  for (const poly of world.coastlines || []) {
    if (!poly.closed) {
      lines.push(`<path d="${ptsToPath(poly.points, ox, oy, mw, mh, false)}" />`);
    }
  }
  lines.push(`</g>`);

  // Rivers
  if (opts.showRivers) {
    lines.push(`<g fill="none" stroke="${theme.riverStroke}" stroke-width="1.6" stroke-linecap="round">`);
    for (const r of world.rivers || []) {
      lines.push(`<path d="${ptsToPath(r.points, ox, oy, mw, mh, false)}" />`);
    }
    lines.push(`</g>`);
  }

  // Roads
  if (opts.showRoads) {
    lines.push(`<g fill="none" stroke="${theme.roadStroke}" stroke-width="1.3" stroke-dasharray="6 5">`);
    for (const rd of world.roads || []) {
      const [p0, p1, p2] = rd.points;
      lines.push(`<path d="M ${(ox + p0[0] * mw).toFixed(1)} ${(oy + p0[1] * mh).toFixed(1)} Q ${(ox + p1[0] * mw).toFixed(1)} ${(oy + p1[1] * mh).toFixed(1)} ${(ox + p2[0] * mw).toFixed(1)} ${(oy + p2[1] * mh).toFixed(1)}" />`);
    }
    lines.push(`</g>`);
  }

  // Borders
  if (opts.showBorders) {
    lines.push(`<g stroke="${theme.borderStroke}" stroke-width="1.3" stroke-dasharray="5 4">`);
    for (const [a, b] of world.borders || []) {
      lines.push(`<line x1="${(ox + a[0] * mw).toFixed(1)}" y1="${(oy + a[1] * mh).toFixed(1)}" x2="${(ox + b[0] * mw).toFixed(1)}" y2="${(oy + b[1] * mh).toFixed(1)}" />`);
    }
    lines.push(`</g>`);
  }

  // Forests
  if (opts.showForests) {
    lines.push(`<g stroke="${theme.forestStroke}" stroke-width="0.8">`);
    for (const f of world.forests || []) {
      const x = ox + f.x * mw;
      const y = oy + f.y * mh;
      const s = 9 * f.size;
      if (f.conifer) {
        lines.push(`<polygon points="${x.toFixed(1)},${(y - s).toFixed(1)} ${(x + s * 0.52).toFixed(1)},${(y + s * 0.2).toFixed(1)} ${(x - s * 0.52).toFixed(1)},${(y + s * 0.2).toFixed(1)}" fill="${theme.forestFill}" />`);
      } else {
        lines.push(`<circle cx="${x.toFixed(1)}" cy="${(y - s * 0.25).toFixed(1)}" r="${(s * 0.48).toFixed(1)}" fill="${theme.forestFill}" />`);
      }
    }
    lines.push(`</g>`);
  }

  // Mountains
  if (opts.showMountains) {
    lines.push(`<g stroke="${theme.mountainStroke}" stroke-width="1.2" stroke-linejoin="round">`);
    for (const m of world.mountains || []) {
      const x = ox + m.x * mw;
      const y = oy + m.y * mh;
      const s = 18 * m.size;
      if (m.kind === 'peak') {
        lines.push(`<polygon points="${(x - s).toFixed(1)},${(y + s * 0.32).toFixed(1)} ${x.toFixed(1)},${(y - s * 0.92).toFixed(1)} ${x.toFixed(1)},${(y + s * 0.32).toFixed(1)}" fill="${theme.mountainLight}" />`);
        lines.push(`<polygon points="${x.toFixed(1)},${(y - s * 0.92).toFixed(1)} ${(x + s).toFixed(1)},${(y + s * 0.32).toFixed(1)} ${x.toFixed(1)},${(y + s * 0.32).toFixed(1)}" fill="${theme.mountainShade}" />`);
      }
    }
    lines.push(`</g>`);
  }

  // Settlements & Labels
  lines.push(`<g font-family="Cinzel, Georgia, serif">`);
  for (const c of world.cities || []) {
    if (c.secret && !opts.showSecrets) continue;
    const x = ox + c.x * mw;
    const y = oy + c.y * mh;
    const r = c.kind === 'capital' ? 6.5 : 3.6;
    lines.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${c.kind === 'capital' ? theme.cityHalo : theme.cityInk}" stroke="${theme.cityInk}" stroke-width="1.6" />`);
    if (c.kind === 'capital') {
      lines.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.1" fill="${theme.cityInk}" />`);
    }
    if (opts.showLabels) {
      const fs = c.kind === 'capital' ? 18 : 13;
      lines.push(`<text x="${x.toFixed(1)}" y="${(y - r - 6).toFixed(1)}" font-size="${fs}" font-weight="${c.kind === 'capital' ? 700 : 600}" text-anchor="middle" fill="${theme.cityText}" stroke="${theme.cityHalo}" stroke-width="3" paint-order="stroke">${esc(c.name)}</text>`);
    }
  }
  lines.push(`</g>`);

  // Frame
  lines.push(`<rect x="${pad}" y="${pad}" width="${w - pad * 2}" height="${h - pad * 2}" fill="none" stroke="${theme.frameStroke}" stroke-width="2" />`);
  lines.push(`<rect x="${inner}" y="${inner}" width="${w - inner * 2}" height="${h - inner * 2}" fill="none" stroke="${theme.frameStroke}" stroke-width="1.2" />`);

  // Title banner
  if (opts.showTitle) {
    const cw = Math.min(w * 0.56, 760);
    const ch = 92;
    const cx = w / 2;
    const cy = inner + ch * 0.58;
    lines.push(`<rect x="${cx - cw / 2}" y="${cy - ch / 2}" width="${cw}" height="${ch}" fill="${theme.cartoucheBg}" stroke="${theme.cartoucheStroke}" stroke-width="2" />`);
    lines.push(`<text x="${cx}" y="${cy - 4}" font-family="Cinzel, Georgia, serif" font-size="36" font-weight="700" text-anchor="middle" fill="${theme.titleText}">${esc(world.title)}</text>`);
    if (world.subtitle) {
      lines.push(`<text x="${cx}" y="${cy + 26}" font-family="Georgia, serif" font-style="italic" font-size="14" text-anchor="middle" fill="${theme.subtitleText}">${esc(world.subtitle.toUpperCase())}</text>`);
    }
  }

  lines.push(`</svg>`);
  return lines.join('\n');
}
