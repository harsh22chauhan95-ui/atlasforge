import { generateWorld } from './generator.js';
import { renderMap } from './renderer.js';
import { THEMES } from './themes.js';
import { fetchAppConfig, track } from './app.js';

const DEMO_SEEDS = ['Aethelgard-1042', 'Valenmoor-44', 'SunkenCrown-88', 'SolisReach-7', 'AshenSea-219'];
let seedIdx = 0;
let currentTheme = 'parchment';
let currentTemplate = 'continent';
let currentWorld = null;

const beforeCanvas = document.getElementById('beforeCanvas');
const afterCanvas = document.getElementById('afterCanvas');
const afterClip = document.getElementById('afterClip');
const handle = document.getElementById('compareHandle');
const stage = document.getElementById('compareStage');
const afterBadge = document.getElementById('afterThemeBadge');
const openBtn = document.getElementById('openThisWorldBtn');

function drawShowcase() {
  if (!currentWorld) {
    currentWorld = generateWorld({ seed: DEMO_SEEDS[seedIdx % DEMO_SEEDS.length], template: currentTemplate });
  }
  renderMap(beforeCanvas, currentWorld, { themeId: 'raw-gis', watermark: false, showShip: false });
  renderMap(afterCanvas, currentWorld, { themeId: currentTheme, watermark: false });
  afterBadge.textContent = `After · ${THEMES[currentTheme].name}`;
  openBtn.href = `/studio?seed=${encodeURIComponent(currentWorld.seed)}&template=${encodeURIComponent(currentTemplate)}&theme=${encodeURIComponent(currentTheme)}`;
}

// Before / After Slider Dragging
let splitPct = 46;
function applySplit(pct) {
  splitPct = Math.max(4, Math.min(96, pct));
  afterClip.style.clipPath = `inset(0 0 0 ${splitPct}%)`;
  handle.style.left = `${splitPct}%`;
}
applySplit(splitPct);

let dragging = false;
function moveFromClientX(x) {
  const rect = stage.getBoundingClientRect();
  applySplit(((x - rect.left) / rect.width) * 100);
}
stage.addEventListener('pointerdown', (e) => {
  dragging = true;
  stage.setPointerCapture(e.pointerId);
  moveFromClientX(e.clientX);
});
stage.addEventListener('pointermove', (e) => {
  if (dragging) moveFromClientX(e.clientX);
});
stage.addEventListener('pointerup', () => { dragging = false; });

document.getElementById('regenDemoBtn').addEventListener('click', () => {
  seedIdx++;
  const templates = ['continent', 'twin', 'archipelago', 'ring', 'highland'];
  currentTemplate = templates[seedIdx % templates.length];
  currentWorld = generateWorld({ seed: DEMO_SEEDS[seedIdx % DEMO_SEEDS.length], template: currentTemplate });
  drawShowcase();
  track('landing_regen', { template: currentTemplate });
});

document.getElementById('landingThemePills').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-theme]');
  if (!btn) return;
  currentTheme = btn.dataset.theme;
  document.querySelectorAll('.theme-pill').forEach((p) => p.classList.toggle('active', p === btn));
  drawShowcase();
  track('landing_theme', { theme: currentTheme });
});

// Pricing config
fetchAppConfig().then((cfg) => {
  document.getElementById('priceNum').textContent = `$${cfg.priceUsd}`;
  document.getElementById('regularPriceNum').textContent = `$${cfg.regularPriceUsd}`;
  document.getElementById('heroCheckoutBtn').textContent = `Unlock Book-Map Pass ($${cfg.priceUsd}) →`;
});

// Waitlist form
document.getElementById('waitlistForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('waitlistMsg');
  const email = document.getElementById('waitlistEmail').value.trim();
  const role = document.getElementById('waitlistRole').value;
  msg.textContent = 'Saving...';
  try {
    const res = await fetch('/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, role, source: 'landing' }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not save email');
    msg.textContent = `Locked in! You're #${data.count} on the founding list — opening Studio soon or click "Launch Map Studio" above.`;
    document.getElementById('waitlistEmail').value = '';
  } catch (err) {
    msg.textContent = err.message;
  }
});

drawShowcase();
if (document.fonts?.ready) {
  document.fonts.ready.then(() => drawShowcase());
}
track('landing_view');
