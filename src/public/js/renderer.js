// Hand-Inked Cartographic Renderer (Canvas2D)
// Turns a world object into a museum/book-grade map at any resolution (up to 3600x2400 / 300 DPI).

import { clamp, hashString, lerp, mulberry32 } from './rng.js';
import { THEMES } from './themes.js';

function tracePath(ctx, pts, ox, oy, mw, mh, closed = false) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(ox + pts[0][0] * mw, oy + pts[0][1] * mh);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(ox + pts[i][0] * mw, oy + pts[i][1] * mh);
  }
  if (closed) ctx.closePath();
}

function buildPaperGrain(w, h, theme, seedNum) {
  const off = document.createElement('canvas');
  off.width = Math.min(w, 900);
  off.height = Math.min(h, 600);
  const g = off.getContext('2d');
  const rng = mulberry32(seedNum + 777);

  // Subtle blotches / aging stains
  for (let i = 0; i < 28; i++) {
    const cx = rng() * off.width;
    const cy = rng() * off.height;
    const r = (0.08 + rng() * 0.22) * off.width;
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, theme.stainColor);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }

  // Fine cotton rag fibers & speckles
  g.fillStyle = theme.grainColor;
  const count = Math.floor(off.width * off.height * 0.018);
  for (let i = 0; i < count; i++) {
    const x = rng() * off.width;
    const y = rng() * off.height;
    g.fillRect(x, y, rng() < 0.7 ? 1 : 2, rng() < 0.85 ? 1 : 2);
  }
  return off;
}

// High-resolution smooth land + kingdom tint buffer (zero winding artifacts!)
function buildLandBuffer(world, mw, mh, theme, options) {
  const scale = Math.min(1, 1400 / mw);
  const lw = Math.max(240, Math.round(mw * scale));
  const lh = Math.max(160, Math.round(mh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = lw;
  canvas.height = lh;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(lw, lh);
  const data = img.data;

  const parseHex = (hex) => {
    const clean = hex.replace('#', '');
    const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const parseRgba = (str) => {
    const m = str.match(/[\d.]+/g);
    if (!m || m.length < 3) return [0, 0, 0, 0];
    return [Number(m[0]), Number(m[1]), Number(m[2]), m[3] !== undefined ? Number(m[3]) : 1];
  };

  const landRGB = parseHex(theme.landFill);
  const shadeRGB = parseHex(theme.landShade);
  const tints = theme.kingdomTints.map(parseRgba);

  const gw = world.gw;
  const gh = world.gh;
  const hArr = world.height;
  const rArr = world.regionGrid;
  const sea = world.seaLevel;

  for (let y = 0; y < lh; y++) {
    const gy = (y / (lh - 1)) * (gh - 1);
    const y0 = Math.floor(gy);
    const y1 = Math.min(gh - 1, y0 + 1);
    const fy = gy - y0;
    for (let x = 0; x < lw; x++) {
      const gx = (x / (lw - 1)) * (gw - 1);
      const x0 = Math.floor(gx);
      const x1 = Math.min(gw - 1, x0 + 1);
      const fx = gx - x0;

      const h00 = hArr[y0 * gw + x0];
      const h10 = hArr[y0 * gw + x1];
      const h01 = hArr[y1 * gw + x0];
      const h11 = hArr[y1 * gw + x1];
      const h = lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fy);

      const alpha = clamp((h - (sea - 0.004)) / 0.008, 0, 1);
      if (alpha <= 0.005) continue;

      // Subtle elevation shading toward highlands
      const elevT = theme.pureInk ? 0 : clamp((h - sea) / 0.34, 0, 0.72);
      let r = lerp(landRGB[0], shadeRGB[0], elevT);
      let g = lerp(landRGB[1], shadeRGB[1], elevT);
      let b = lerp(landRGB[2], shadeRGB[2], elevT);

      // Gentle kingdom tint
      if (options.showBorders && rArr) {
        const kid = rArr[Math.round(gy) * gw + Math.round(gx)];
        if (kid >= 0) {
          const t = tints[kid % tints.length];
          const ta = theme.rawMode ? t[3] * 1.15 : t[3];
          r = lerp(r, t[0], ta);
          g = lerp(g, t[1], ta);
          b = lerp(b, t[2], ta);
        }
      }

      const idx = (y * lw + x) * 4;
      data[idx] = Math.round(r);
      data[idx + 1] = Math.round(g);
      data[idx + 2] = Math.round(b);
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function drawMountain(ctx, x, y, s, theme, rng, rawMode) {
  const w = s * 1.05;
  const h = s * 0.88;
  const ridgeShift = (rng() - 0.5) * w * 0.16;

  if (rawMode) {
    ctx.beginPath();
    ctx.moveTo(x - w, y + h * 0.32);
    ctx.lineTo(x, y - h);
    ctx.lineTo(x + w, y + h * 0.32);
    ctx.closePath();
    ctx.fillStyle = theme.mountainLight;
    ctx.fill();
    ctx.strokeStyle = theme.mountainStroke;
    ctx.lineWidth = Math.max(0.8, s * 0.06);
    ctx.stroke();
    return;
  }

  // Sunlit left face
  ctx.beginPath();
  ctx.moveTo(x - w, y + h * 0.32);
  ctx.quadraticCurveTo(x - w * 0.38, y - h * 0.32, x, y - h);
  ctx.lineTo(x + ridgeShift, y + h * 0.34);
  ctx.closePath();
  ctx.fillStyle = theme.mountainLight;
  ctx.fill();

  // Shaded right face
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.quadraticCurveTo(x + w * 0.42, y - h * 0.25, x + w, y + h * 0.32);
  ctx.lineTo(x + ridgeShift, y + h * 0.34);
  ctx.closePath();
  ctx.fillStyle = theme.mountainShade;
  ctx.fill();

  // Hand-engraved diagonal dip-pen hachures on shaded side
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = theme.pureInk ? 'rgba(255,255,255,0.55)' : theme.mountainStroke;
  ctx.globalAlpha = theme.pureInk ? 0.55 : 0.32;
  ctx.lineWidth = Math.max(0.55, s * 0.055);
  const steps = 4;
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1);
    const rx = lerp(x, x + w * 0.85, t);
    const ry = lerp(y - h, y + h * 0.30, t);
    ctx.beginPath();
    ctx.moveTo(rx - w * 0.28, ry - h * 0.14);
    ctx.lineTo(rx + w * 0.16, ry + h * 0.24);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp ink outline + ridge spine
  ctx.strokeStyle = theme.mountainStroke;
  ctx.lineWidth = Math.max(0.8, s * 0.085);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - w, y + h * 0.32);
  ctx.quadraticCurveTo(x - w * 0.36, y - h * 0.34, x, y - h);
  ctx.quadraticCurveTo(x + w * 0.40, y - h * 0.28, x + w, y + h * 0.32);
  ctx.stroke();

  ctx.lineWidth = Math.max(0.65, s * 0.068);
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.quadraticCurveTo(x + ridgeShift * 0.8, y - h * 0.2, x + ridgeShift, y + h * 0.32);
  ctx.stroke();
}

function drawHill(ctx, x, y, s, theme) {
  ctx.strokeStyle = theme.hillStroke;
  ctx.lineWidth = Math.max(0.65, s * 0.08);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.78, y + s * 0.18);
  ctx.quadraticCurveTo(x, y - s * 0.62, x + s * 0.78, y + s * 0.18);
  ctx.stroke();
}

function drawTree(ctx, x, y, s, conifer, theme, rawMode) {
  if (rawMode) {
    ctx.fillStyle = theme.forestFill;
    ctx.beginPath();
    ctx.arc(x, y, s * 0.55, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.lineWidth = Math.max(0.55, s * 0.09);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (conifer) {
    ctx.beginPath();
    ctx.moveTo(x, y - s * 1.15);
    ctx.lineTo(x + s * 0.54, y + s * 0.12);
    ctx.lineTo(x - s * 0.54, y + s * 0.12);
    ctx.closePath();
    ctx.fillStyle = theme.forestFill;
    ctx.fill();

    // Right shadow half
    ctx.beginPath();
    ctx.moveTo(x, y - s * 1.15);
    ctx.lineTo(x + s * 0.54, y + s * 0.12);
    ctx.lineTo(x + s * 0.04, y + s * 0.12);
    ctx.closePath();
    ctx.fillStyle = theme.forestShade;
    ctx.fill();

    ctx.strokeStyle = theme.forestStroke;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.12);
    ctx.lineTo(x, y + s * 0.34);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(x, y - s * 0.35, s * 0.50, 0, Math.PI * 2);
    ctx.fillStyle = theme.forestFill;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + s * 0.14, y - s * 0.25, s * 0.34, -0.4, Math.PI * 0.85);
    ctx.fillStyle = theme.forestShade;
    ctx.fill();
    ctx.strokeStyle = theme.forestStroke;
    ctx.beginPath();
    ctx.arc(x, y - s * 0.35, s * 0.50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.14);
    ctx.lineTo(x, y + s * 0.36);
    ctx.stroke();
  }
}

function drawCompassRose(ctx, cx, cy, r, theme) {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle concentric rings
  ctx.strokeStyle = theme.compassDark;
  ctx.lineWidth = r * 0.03;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.80, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = r * 0.015;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.70, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Diagonal 4 secondary points
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate(Math.PI / 4 + i * Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.lineTo(r * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = theme.compassDark;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.lineTo(-r * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = theme.compassLight;
    ctx.fill();
    ctx.strokeStyle = theme.compassDark;
    ctx.lineWidth = r * 0.02;
    ctx.stroke();
    ctx.restore();
  }

  // Primary 4 cardinal points
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate(i * Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.17, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = theme.compassDark;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(-r * 0.17, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = theme.compassLight;
    ctx.fill();
    ctx.strokeStyle = theme.compassDark;
    ctx.lineWidth = r * 0.024;
    ctx.stroke();
    ctx.restore();
  }

  // Center jewel
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = theme.compassLight;
  ctx.fill();
  ctx.strokeStyle = theme.compassDark;
  ctx.lineWidth = r * 0.028;
  ctx.stroke();

  // Cardinal letters
  ctx.font = `700 ${Math.round(r * 0.28)}px ${theme.labelFont}`;
  ctx.fillStyle = theme.compassDark;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -r * 1.24);
  ctx.fillText('S', 0, r * 1.24);
  ctx.fillText('E', r * 1.22, 0);
  ctx.fillText('W', -r * 1.22, 0);

  ctx.restore();
}

function drawShip(ctx, cx, cy, s, theme) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = theme.compassDark;
  ctx.fillStyle = theme.compassLight;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = Math.max(0.9, s * 0.06);

  // Gentle wave curls under hull
  ctx.beginPath();
  ctx.moveTo(-s * 1.15, s * 0.56);
  ctx.quadraticCurveTo(-s * 0.6, s * 0.42, 0, s * 0.56);
  ctx.quadraticCurveTo(s * 0.6, s * 0.70, s * 1.15, s * 0.54);
  ctx.stroke();

  // Hull
  ctx.fillStyle = theme.compassDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.85, s * 0.18);
  ctx.lineTo(s * 0.88, s * 0.12);
  ctx.quadraticCurveTo(s * 0.72, s * 0.48, s * 0.42, s * 0.48);
  ctx.lineTo(-s * 0.52, s * 0.48);
  ctx.quadraticCurveTo(-s * 0.78, s * 0.42, -s * 0.85, s * 0.18);
  ctx.fill();

  // Masts
  ctx.beginPath();
  ctx.moveTo(-s * 0.18, s * 0.16);
  ctx.lineTo(-s * 0.18, -s * 0.78);
  ctx.moveTo(s * 0.28, s * 0.14);
  ctx.lineTo(s * 0.28, -s * 0.55);
  ctx.stroke();

  // Billowing sails
  ctx.fillStyle = theme.compassLight;
  ctx.beginPath();
  ctx.moveTo(-s * 0.52, -s * 0.58);
  ctx.quadraticCurveTo(-s * 0.02, -s * 0.65, s * 0.12, -s * 0.56);
  ctx.quadraticCurveTo(s * 0.24, -s * 0.22, s * 0.06, s * 0.02);
  ctx.quadraticCurveTo(-s * 0.18, -s * 0.06, -s * 0.50, s * 0.02);
  ctx.quadraticCurveTo(-s * 0.34, -s * 0.28, -s * 0.52, -s * 0.58);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(s * 0.08, -s * 0.40);
  ctx.quadraticCurveTo(s * 0.45, -s * 0.42, s * 0.54, -s * 0.34);
  ctx.quadraticCurveTo(s * 0.60, -s * 0.12, s * 0.46, s * 0.02);
  ctx.lineTo(s * 0.08, s * 0.00);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pennant flag
  ctx.fillStyle = theme.compassDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.18, -s * 0.78);
  ctx.lineTo(-s * 0.56, -s * 0.68);
  ctx.lineTo(-s * 0.18, -s * 0.62);
  ctx.fill();

  ctx.restore();
}

function drawFrameAndCartouche(ctx, w, h, pad, world, theme, options) {
  // Solid outer margin frame background
  ctx.fillStyle = theme.frameBg;
  ctx.fillRect(0, 0, w, pad);
  ctx.fillRect(0, h - pad, w, pad);
  ctx.fillRect(0, 0, pad, h);
  ctx.fillRect(w - pad, 0, pad, h);

  const inner = pad + Math.round(pad * 0.24);
  // Degree ticks between pad and inner
  const tickW = inner - pad;
  ctx.strokeStyle = theme.frameStroke;
  ctx.lineWidth = Math.max(1, w * 0.0014);
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
  ctx.strokeRect(inner, inner, w - inner * 2, h - inner * 2);

  if (!theme.rawMode) {
    const segsX = 24;
    const segsY = 16;
    const spanX = w - inner * 2;
    const spanY = h - inner * 2;
    ctx.fillStyle = theme.frameStroke;
    for (let i = 0; i < segsX; i++) {
      if (i % 2 === 0) {
        const sx = inner + (i / segsX) * spanX;
        const sw = spanX / segsX;
        ctx.fillRect(sx, pad, sw, tickW);
        ctx.fillRect(sx, h - inner, sw, tickW);
      }
    }
    for (let i = 0; i < segsY; i++) {
      if (i % 2 === 0) {
        const sy = inner + (i / segsY) * spanY;
        const sh = spanY / segsY;
        ctx.fillRect(pad, sy, tickW, sh);
        ctx.fillRect(w - inner, sy, tickW, sh);
      }
    }

    // Ornate corner diamond squares
    const cs = pad * 0.34;
    const corners = [[pad + tickW / 2, pad + tickW / 2], [w - pad - tickW / 2, pad + tickW / 2], [pad + tickW / 2, h - pad - tickW / 2], [w - pad - tickW / 2, h - pad - tickW / 2]];
    for (const [cx, cy] of corners) {
      ctx.fillStyle = theme.cartoucheBg;
      ctx.fillRect(cx - cs, cy - cs, cs * 2, cs * 2);
      ctx.strokeStyle = theme.frameStroke;
      ctx.strokeRect(cx - cs, cy - cs, cs * 2, cs * 2);
      ctx.fillStyle = theme.frameAccent;
      ctx.beginPath();
      ctx.moveTo(cx, cy - cs * 0.55);
      ctx.lineTo(cx + cs * 0.55, cy);
      ctx.lineTo(cx, cy + cs * 0.55);
      ctx.lineTo(cx - cs * 0.55, cy);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Title Cartouche Banner (top center)
  if (options.showTitle) {
    const title = String(world.title || 'The Realms of Aethelgard').trim();
    const subtitle = String(world.subtitle || '').trim();
    const titleSize = Math.round(clamp(w * 0.029, 18, 86));
    const subSize = Math.round(clamp(w * 0.0115, 9, 32));
    ctx.font = `700 ${titleSize}px ${theme.displayFont}`;
    const tw = ctx.measureText(title).width;
    const cw = clamp(tw + w * 0.075, w * 0.28, w * 0.72);
    const ch = subtitle ? titleSize * 1.95 : titleSize * 1.5;
    const cx = w / 2;
    const cy = inner + ch * 0.55;

    ctx.save();
    // Ribbon shadow
    if (!theme.pureInk && !theme.rawMode) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(cx - cw / 2 + 4, cy - ch / 2 + 5, cw, ch);
    }
    // Ribbon notch tails
    if (!theme.rawMode) {
      const tail = cw * 0.065;
      ctx.fillStyle = theme.cartoucheBg;
      ctx.strokeStyle = theme.cartoucheStroke;
      ctx.lineWidth = Math.max(1.2, w * 0.0016);
      ctx.beginPath();
      ctx.moveTo(cx - cw / 2, cy - ch * 0.34);
      ctx.lineTo(cx - cw / 2 - tail, cy - ch * 0.34);
      ctx.lineTo(cx - cw / 2 - tail * 0.45, cy);
      ctx.lineTo(cx - cw / 2 - tail, cy + ch * 0.34);
      ctx.lineTo(cx - cw / 2, cy + ch * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx + cw / 2, cy - ch * 0.34);
      ctx.lineTo(cx + cw / 2 + tail, cy - ch * 0.34);
      ctx.lineTo(cx + cw / 2 + tail * 0.45, cy);
      ctx.lineTo(cx + cw / 2 + tail, cy + ch * 0.34);
      ctx.lineTo(cx + cw / 2, cy + ch * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = theme.cartoucheBg;
    ctx.strokeStyle = theme.cartoucheStroke;
    ctx.lineWidth = Math.max(1.4, w * 0.0018);
    ctx.fillRect(cx - cw / 2, cy - ch / 2, cw, ch);
    ctx.strokeRect(cx - cw / 2, cy - ch / 2, cw, ch);
    if (!theme.rawMode) {
      const inset = Math.max(4, w * 0.0038);
      ctx.lineWidth = Math.max(0.8, w * 0.0009);
      ctx.strokeRect(cx - cw / 2 + inset, cy - ch / 2 + inset, cw - inset * 2, ch - inset * 2);
    }

    ctx.fillStyle = theme.titleText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${titleSize}px ${theme.displayFont}`;
    ctx.fillText(title, cx, subtitle ? cy - ch * 0.14 : cy, cw - w * 0.05);

    if (subtitle) {
      ctx.fillStyle = theme.subtitleText;
      ctx.font = `italic 500 ${subSize}px ${theme.bodyFont}`;
      ctx.fillText(subtitle.toUpperCase(), cx, cy + ch * 0.24, cw - w * 0.05);
    }
    ctx.restore();
  }

  // Scale bar (bottom right inside frame — properly padded, zero clipping)
  if (options.showScale) {
    const sbW = w * 0.155;
    const sbH = Math.max(4, h * 0.0068);
    const fs = Math.round(clamp(w * 0.0086, 8, 22));
    const boxPadX = Math.max(14, w * 0.014);
    const boxPadTop = fs * 1.65;
    const boxPadBot = fs * 1.45;
    const boxW = sbW + boxPadX * 2;
    const boxH = boxPadTop + sbH + boxPadBot;
    const bx = w - inner - boxW - w * 0.018;
    const by = h - inner - boxH - h * 0.016;
    const sx = bx + boxPadX;
    const sy = by + boxPadTop;

    ctx.save();
    ctx.fillStyle = theme.cartoucheBg;
    ctx.globalAlpha = 0.90;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = theme.cartoucheStroke;
    ctx.lineWidth = Math.max(0.8, w * 0.001);
    ctx.strokeRect(bx, by, boxW, boxH);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? theme.frameStroke : theme.cartoucheBg;
      ctx.fillRect(sx + (i * sbW) / 4, sy, sbW / 4, sbH);
    }
    ctx.strokeRect(sx, sy, sbW, sbH);
    ctx.fillStyle = theme.titleText;
    ctx.font = `600 ${fs}px ${theme.labelFont}`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'center';
    ctx.fillText('0', sx, sy - Math.max(3, sbH * 0.5));
    ctx.fillText('100', sx + sbW * 0.25, sy - Math.max(3, sbH * 0.5));
    ctx.fillText('200', sx + sbW * 0.5, sy - Math.max(3, sbH * 0.5));
    ctx.fillText('400', sx + sbW, sy - Math.max(3, sbH * 0.5));
    ctx.textBaseline = 'top';
    ctx.font = `600 ${Math.max(7, Math.round(fs * 0.82))}px ${theme.labelFont}`;
    ctx.fillStyle = theme.subtitleText;
    ctx.fillText('LEAGUES', sx + sbW / 2, sy + sbH + Math.max(3, sbH * 0.45));
    ctx.restore();
  }

  // Author credit subtle bottom-left inside frame
  if (world.author) {
    ctx.save();
    ctx.fillStyle = theme.subtitleText;
    ctx.font = `italic 500 ${Math.round(clamp(w * 0.0095, 9, 26))}px ${theme.bodyFont}`;
    ctx.textAlign = 'left';
    ctx.fillText(world.author, inner + w * 0.018, h - inner - h * 0.022);
    ctx.restore();
  }
}

function drawWatermark(ctx, w, h, theme) {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.34);
  const size = Math.round(clamp(w * 0.042, 22, 110));
  ctx.font = `700 ${size}px ${theme.labelFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.id === 'grimdark' || theme.id === 'nautical'
    ? 'rgba(255, 240, 200, 0.13)'
    : 'rgba(60, 40, 20, 0.11)';

  for (let y = -h; y <= h; y += size * 4.2) {
    ctx.fillText('ATLASFORGE PREVIEW  ·  UNLOCK 4K & SVG', 0, y);
  }
  ctx.restore();

  // Bottom pill badge — dynamically sized to exact measured text & placed cleanly inside frame
  const pad = Math.round(Math.min(w, h) * 0.028);
  const inner = pad + Math.round(pad * 0.24);
  const label = 'WATERMARKED PREVIEW · $19 PASS UNLOCKS 4K PNG, KDP B&W & SVG';
  const fontPx = Math.round(clamp(w * 0.0095, 10, 22));
  ctx.save();
  ctx.font = `700 ${fontPx}px Arial, sans-serif`;
  const textW = ctx.measureText(label).width;
  const pillH = Math.round(fontPx * 2.35);
  const pillW = Math.min(w - inner * 2 - 40, textW + fontPx * 2.6);
  const px = (w - pillW) / 2;
  const py = h - inner - pillH - Math.round(h * 0.016);
  ctx.fillStyle = 'rgba(20, 15, 10, 0.92)';
  ctx.strokeStyle = 'rgba(214, 171, 98, 0.72)';
  ctx.lineWidth = Math.max(1, w * 0.001);
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f3d9a4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, py + pillH / 2, pillW - fontPx * 1.4);
  ctx.restore();
}

export function renderMap(canvas, world, userOpts = {}) {
  const options = {
    themeId: 'parchment',
    showMountains: true,
    showForests: true,
    showRivers: true,
    showRoads: true,
    showBorders: true,
    showLabels: true,
    showSeaLabels: true,
    showCompass: true,
    showShip: true,
    showGrid: true,
    showTitle: true,
    showScale: true,
    showSecrets: false,
    watermark: false,
    mountainDensity: 1.0,
    forestDensity: 1.0,
    ...userOpts,
  };

  const theme = THEMES[options.themeId] || THEMES.parchment;
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(hashString(world.seed) + 999);

  const pad = Math.round(Math.min(w, h) * 0.028);
  const inner = pad + Math.round(pad * 0.24);
  const ox = inner;
  const oy = inner;
  const mw = w - inner * 2;
  const mh = h - inner * 2;

  // 1. Ocean background gradient
  const oceanGrad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.12, w / 2, h / 2, Math.max(w, h) * 0.72);
  oceanGrad.addColorStop(0, theme.oceanBg);
  oceanGrad.addColorStop(1, theme.oceanTint);
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Subtle engraved latitude/longitude grid + rhumb lines radiating from compass
  if (options.showGrid) {
    ctx.save();
    ctx.strokeStyle = theme.gridStroke;
    ctx.lineWidth = Math.max(0.6, w * 0.0008);
    for (let i = 1; i < 8; i++) {
      const gx = ox + (i / 8) * mw;
      ctx.beginPath(); ctx.moveTo(gx, oy); ctx.lineTo(gx, oy + mh); ctx.stroke();
    }
    for (let i = 1; i < 6; i++) {
      const gy = oy + (i / 6) * mh;
      ctx.beginPath(); ctx.moveTo(ox, gy); ctx.lineTo(ox + mw, gy); ctx.stroke();
    }
    ctx.restore();
  }

  if (!theme.rawMode && options.showCompass && world.compassPos) {
    const cx = ox + world.compassPos.x * mw;
    const cy = oy + world.compassPos.y * mh;
    ctx.save();
    ctx.strokeStyle = theme.rhumbStroke;
    ctx.lineWidth = Math.max(0.6, w * 0.0007);
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * w * 1.4, cy + Math.sin(ang) * w * 1.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Concentric engraved coastal ripples (ocean hatching feel)
  if (world.ripples) {
    world.ripples.forEach((group, idx) => {
      const color = theme.oceanRipples[idx];
      if (!color) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.7, (1.15 - idx * 0.25) * (w / 1400));
      if (idx === 2) ctx.setLineDash([Math.max(4, w * 0.005), Math.max(3, w * 0.004)]);
      for (const poly of group) {
        tracePath(ctx, poly.points, ox, oy, mw, mh, poly.closed);
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  // 4. Filled smooth land mass + subtle elevation shading + kingdom tints
  const landBuf = buildLandBuffer(world, mw, mh, theme, options);
  ctx.drawImage(landBuf, ox, oy, mw, mh);

  // 5. Subtle kingdom border lines (dashed on land)
  if (options.showBorders && world.borders?.length) {
    ctx.save();
    ctx.strokeStyle = theme.borderStroke;
    ctx.lineWidth = Math.max(0.9, (theme.rawMode ? 1.8 : 1.45) * (w / 1400));
    ctx.setLineDash(theme.rawMode ? [] : [Math.max(4, w * 0.0045), Math.max(3, w * 0.0032)]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of world.borders) {
      ctx.moveTo(ox + a[0] * mw, oy + a[1] * mh);
      ctx.lineTo(ox + b[0] * mw, oy + b[1] * mh);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 6. Crisp hand-inked coastlines
  if (world.coastlines?.length) {
    ctx.save();
    ctx.strokeStyle = theme.coastStroke;
    ctx.lineWidth = theme.coastWidth * (w / 1400);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const poly of world.coastlines) {
      tracePath(ctx, poly.points, ox, oy, mw, mh, poly.closed);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Rivers (tapered widest toward the sea)
  if (options.showRivers && world.rivers?.length) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const r of world.rivers) {
      const pts = r.points;
      if (!pts || pts.length < 2) continue;
      for (let i = 1; i < pts.length; i++) {
        const t = i / (pts.length - 1);
        ctx.strokeStyle = theme.riverStroke;
        ctx.lineWidth = Math.max(0.8, (0.7 + t * 2.8) * (w / 1400));
        ctx.beginPath();
        ctx.moveTo(ox + pts[i - 1][0] * mw, oy + pts[i - 1][1] * mh);
        ctx.lineTo(ox + pts[i][0] * mw, oy + pts[i][1] * mh);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 8. Trade roads (subtle dashed ochre/sepia curves)
  if (options.showRoads && world.roads?.length) {
    ctx.save();
    ctx.strokeStyle = theme.roadStroke;
    ctx.lineWidth = Math.max(0.9, 1.35 * (w / 1400));
    ctx.setLineDash([Math.max(3, w * 0.0038), Math.max(3, w * 0.0032)]);
    for (const road of world.roads) {
      const [p0, p1, p2] = road.points;
      ctx.beginPath();
      ctx.moveTo(ox + p0[0] * mw, oy + p0[1] * mh);
      ctx.quadraticCurveTo(ox + p1[0] * mw, oy + p1[1] * mh, ox + p2[0] * mw, oy + p2[1] * mh);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 9. Forests (sorted N->S)
  if (options.showForests && world.forests?.length) {
    const stride = options.forestDensity <= 0 ? 9999 : options.forestDensity;
    const baseTree = Math.max(4.5, w * 0.0068);
    world.forests.forEach((f, idx) => {
      if (stride < 1 && (idx % 10) / 10 >= stride) return;
      drawTree(ctx, ox + f.x * mw, oy + f.y * mh, baseTree * f.size, f.conifer, theme, Boolean(theme.rawMode));
    });
  }

  // 10. Mountains & foothills (sorted N->S)
  if (options.showMountains && world.mountains?.length) {
    const stride = options.mountainDensity <= 0 ? 9999 : options.mountainDensity;
    const baseMtn = Math.max(7, w * 0.0128);
    world.mountains.forEach((m, idx) => {
      if (stride < 1 && (idx % 10) / 10 >= stride) return;
      const mx = ox + m.x * mw;
      const my = oy + m.y * mh;
      if (m.kind === 'peak') {
        drawMountain(ctx, mx, my, baseMtn * m.size, theme, rng, Boolean(theme.rawMode));
      } else if (!theme.rawMode) {
        drawHill(ctx, mx, my, baseMtn * 0.65 * m.size, theme);
      }
    });
  }

  // 11. Sea details: compass rose & engraved ship
  if (options.showCompass && world.compassPos) {
    drawCompassRose(ctx, ox + world.compassPos.x * mw, oy + world.compassPos.y * mh, Math.min(w, h) * 0.068, theme);
  }
  if (!theme.rawMode && options.showShip && world.shipPos) {
    drawShip(ctx, ox + world.shipPos.x * mw, oy + world.shipPos.y * mh, Math.min(w, h) * 0.025, theme);
  }

  // 12. Sea labels (tracked italic serif)
  if (options.showSeaLabels && world.seaLabels?.length) {
    ctx.save();
    const sSize = Math.round(clamp(w * 0.013, 10, 34));
    ctx.font = `italic 500 ${sSize}px ${theme.bodyFont}`;
    ctx.fillStyle = theme.seaText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const sl of world.seaLabels) {
      ctx.save();
      ctx.translate(ox + sl.x * mw, oy + sl.y * mh);
      ctx.rotate(sl.angle || 0);
      ctx.fillText(sl.name.toUpperCase(), 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  // 13. Kingdom names (wide spaced antique caps)
  if (options.showLabels && world.kingdoms?.length) {
    ctx.save();
    const kSize = Math.round(clamp(w * 0.0155, 11, 40));
    ctx.font = `700 ${kSize}px ${theme.labelFont}`;
    ctx.fillStyle = theme.kingdomText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const k of world.kingdoms) {
      const kx = ox + k.x * mw;
      const ky = oy + k.y * mh - h * 0.062;
      const label = k.name.toUpperCase();
      ctx.lineWidth = Math.max(2.5, kSize * 0.22);
      ctx.strokeStyle = theme.cityHalo;
      ctx.globalAlpha = 0.72;
      ctx.strokeText(label, kx, ky);
      ctx.globalAlpha = 1;
      ctx.fillText(label, kx, ky);
    }
    ctx.restore();
  }

  // 14. Settlements + collision-avoided haloed labels
  const placedBoxes = [];
  const overlaps = (box) => placedBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2));

  if (world.cities?.length) {
    const ordered = world.cities.slice().sort((a, b) => (b.kind === 'capital' ? 1 : 0) - (a.kind === 'capital' ? 1 : 0));
    const iconBase = Math.max(3.5, w * 0.0044);

    for (const city of ordered) {
      if (city.secret && !options.showSecrets) continue;
      const cx = ox + city.x * mw;
      const cy = oy + city.y * mh;

      // Marker icon
      ctx.save();
      ctx.strokeStyle = city.secret ? '#b91c1c' : theme.cityInk;
      ctx.fillStyle = city.secret ? '#fee2e2' : theme.cityHalo;
      ctx.lineWidth = Math.max(1.2, w * 0.0014);

      if (city.kind === 'capital') {
        ctx.beginPath();
        ctx.arc(cx, cy, iconBase * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = city.secret ? '#b91c1c' : theme.cityInk;
        ctx.beginPath();
        ctx.arc(cx, cy, iconBase * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else if (city.kind === 'port') {
        ctx.beginPath();
        ctx.arc(cx, cy, iconBase * 1.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = theme.riverStroke;
        ctx.beginPath();
        ctx.arc(cx, cy, iconBase * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (city.kind === 'citadel') {
        const s = iconBase * 1.05;
        ctx.fillStyle = theme.cityInk;
        ctx.fillRect(cx - s, cy - s, s * 2, s * 2);
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, iconBase * 0.78, 0, Math.PI * 2);
        ctx.fillStyle = theme.cityInk;
        ctx.fill();
      }
      ctx.restore();

      if (options.showLabels) {
        const fs = Math.round(clamp(w * (city.kind === 'capital' ? 0.0125 : 0.0098), 9, 32));
        ctx.font = `${city.kind === 'capital' ? '700' : '600'} ${fs}px ${theme.labelFont}`;
        const tw = ctx.measureText(city.name).width;
        const label = city.secret ? `★ ${city.name}` : city.name;
        const bx = cx - tw / 2 - 4;
        const by = cy - iconBase * 2.2 - fs;
        const box = { x1: bx, y1: by, x2: bx + tw + 8, y2: by + fs + 4 };
        if (!overlaps(box) || city.kind === 'capital') {
          placedBoxes.push(box);
          ctx.save();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = Math.max(2.6, fs * 0.28);
          ctx.lineJoin = 'round';
          ctx.strokeStyle = theme.cityHalo;
          ctx.strokeText(label, cx, cy - iconBase * 1.65);
          ctx.fillStyle = city.secret ? '#991b1b' : theme.cityText;
          ctx.fillText(label, cx, cy - iconBase * 1.65);
          ctx.restore();
        }
      }
    }
  }

  // 15. Paper grain & warm aging vignette (disabled for pure KDP B&W print mode)
  if (theme.paperGrain) {
    const grain = buildPaperGrain(w, h, theme, hashString(world.seed));
    ctx.save();
    ctx.drawImage(grain, 0, 0, w, h);
    ctx.restore();
  }
  if (!theme.pureInk && theme.vignette && !theme.vignette.endsWith('0.0)')) {
    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.66);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, theme.vignette);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // 16. Ornate engraved double border, title cartouche & scale bar
  drawFrameAndCartouche(ctx, w, h, pad, world, theme, options);

  // 16b. Optional KDP 2-Page Spread Gutter Safe-Zone Guide (preview aid — never printed on export)
  if (options.showGutter) {
    const gw = Math.round(w * 0.055); // ~0.55"–0.65" center binding fold on a 12" spread
    const gx = Math.round((w - gw) / 2);
    ctx.save();
    ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
    ctx.fillRect(gx, 0, gw, h);
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.85)';
    ctx.lineWidth = Math.max(1.5, w * 0.0014);
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(gx, 0); ctx.lineTo(gx, h);
    ctx.moveTo(gx + gw, 0); ctx.lineTo(gx + gw, h);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.88)';
    ctx.lineWidth = Math.max(1.5, w * 0.0012);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(w / 2 - 118, inner + 10, 236, 26);
    ctx.fillStyle = '#bfdbfe';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KDP SPINE GUTTER SAFE ZONE', w / 2, inner + 23);
    ctx.restore();
  }

  // 17. Free preview watermark
  if (options.watermark) {
    drawWatermark(ctx, w, h, theme);
  }
}
