import { generateWorld } from './generator.js';
import { importWorldFile } from './azgaar-import.js';
import { renderMap } from './renderer.js';
import { exportWorldSvg } from './svg-export.js';
import { PUBLIC_THEMES, THEMES } from './themes.js';
import {
  buildLicenseCertificate,
  downloadBlob,
  downloadDataUrl,
  fetchAppConfig,
  getStoredLicense,
  setStoredLicense,
  slugify,
  track,
} from './app.js';

const STORAGE_WORLD_KEY = 'atlasforge_world_v1';
const RANDOM_SEEDS = ['Eldoria-1042', 'Ravencrest-77', 'Ironreach-314', 'Vespera-512', 'Crownfall-9', 'Solhaven-204', 'Myrwood-68', 'Aurelia-903', 'Thalor-128'];

const canvas = document.getElementById('studioCanvas');
const toastEl = document.getElementById('toast');

let appConfig = { priceUsd: 19, regularPriceUsd: 39, checkoutUrl: '', checkoutEnabled: false, contactEmail: 'hello@atlasforge.app' };
let activeLicense = getStoredLicense();
let world = null;
let selectedCityId = null;
let addCityMode = false;

const opts = {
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
  showGutter: false,
  mountainDensity: 1.0,
  forestDensity: 1.0,
};

function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove('show'), 3200);
}

function saveLocal() {
  try {
    // Strip dense arrays if huge, keep core editable world
    localStorage.setItem(STORAGE_WORLD_KEY, JSON.stringify({ world, opts: { themeId: opts.themeId } }));
  } catch { /* quota safe */ }
}

function render() {
  if (!world) return;
  renderMap(canvas, world, { ...opts, watermark: !activeLicense });
  document.getElementById('worldSourceInfo').textContent =
    `Source: ${world.source} · ${world.cities?.length || 0} settlements · ${world.kingdoms?.length || 0} kingdoms · ${world.rivers?.length || 0} rivers`;
}

function syncInputsFromWorld() {
  document.getElementById('titleInput').value = world.title || '';
  document.getElementById('subtitleInput').value = world.subtitle || '';
  document.getElementById('authorInput').value = world.author || '';
  document.getElementById('seedInput').value = world.seed || '';
  document.getElementById('templateSelect').value = world.template || 'continent';
  document.querySelectorAll('.theme-tile').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === opts.themeId);
  });
}

function updateLicenseUI() {
  const badge = document.getElementById('licenseBadge');
  const lockedBox = document.getElementById('lockedBox');
  const unlockedExports = document.getElementById('unlockedExports');
  const exportBtn = document.getElementById('openExportBtn');

  if (activeLicense?.licenseKey) {
    badge.textContent = '✓ Book Pass Unlocked';
    badge.className = 'badge-unlocked';
    lockedBox.style.display = 'none';
    unlockedExports.style.display = 'grid';
    exportBtn.textContent = '⬇ Export 4K / SVG';
  } else {
    badge.textContent = 'Free Preview Mode';
    badge.className = 'hero-note';
    lockedBox.style.display = 'block';
    unlockedExports.style.display = 'none';
    exportBtn.textContent = `⬇ Export & Unlock ($${appConfig.priceUsd})`;
  }
}

function buildThemeTiles() {
  const grid = document.getElementById('themeGrid');
  grid.innerHTML = '';
  for (const id of PUBLIC_THEMES) {
    const t = THEMES[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `theme-tile${opts.themeId === id ? ' active' : ''}`;
    btn.dataset.theme = id;

    const swatch = document.createElement('span');
    swatch.className = 'theme-swatch';
    swatch.style.background = `linear-gradient(125deg, ${t.oceanBg} 0%, ${t.oceanBg} 44%, ${t.landFill} 46%, ${t.landFill} 80%, ${t.coastStroke} 100%)`;

    const name = document.createElement('strong');
    name.style.display = 'block';
    name.textContent = t.name;

    const tag = document.createElement('span');
    tag.style.color = 'var(--muted)';
    tag.style.fontSize = '0.69rem';
    tag.textContent = t.tag;

    btn.append(swatch, name, tag);
    btn.addEventListener('click', () => {
      opts.themeId = id;
      syncInputsFromWorld();
      render();
      saveLocal();
      track('studio_theme', { theme: id });
    });
    grid.appendChild(btn);
  }
}

function updateCheckoutArea() {
  const area = document.getElementById('checkoutActionArea');
  area.innerHTML = '';
  document.getElementById('modalPrice').textContent = `$${appConfig.priceUsd}`;
  document.getElementById('modalRegular').textContent = `$${appConfig.regularPriceUsd}`;

  if (appConfig.checkoutUrl) {
    const a = document.createElement('a');
    a.className = 'btn btn-primary';
    a.href = appConfig.checkoutUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = `Pay $${appConfig.priceUsd} Once — Get Instant Key →`;
    a.addEventListener('click', () => track('checkout_click', { priceUsd: appConfig.priceUsd }));
    area.appendChild(a);
  } else {
    const p = document.createElement('div');
    p.style.fontSize = '0.82rem';
    p.style.color = 'var(--ivory)';
    p.textContent = `Direct checkout opens in seconds! Leave your email below to receive the $${appConfig.priceUsd} Founding Pass payment link & instant unlock key.`;
    area.appendChild(p);

    const form = document.createElement('form');
    form.style.display = 'flex';
    form.style.gap = '8px';
    const inp = document.createElement('input');
    inp.className = 'input';
    inp.type = 'email';
    inp.required = true;
    inp.placeholder = 'you@authorname.com';
    const btn = document.createElement('button');
    btn.type = 'submit';
    btn.className = 'btn btn-primary btn-sm';
    btn.textContent = 'Request Pass';
    const status = document.createElement('div');
    status.style.fontSize = '0.8rem';
    status.style.color = 'var(--gold-bright)';

    form.append(inp, btn);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status.textContent = 'Saving...';
      try {
        const res = await fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: inp.value.trim(),
            role: 'checkout_request',
            source: 'studio_modal',
            note: `Wants $19 pass for "${world.title}" (${opts.themeId})`,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error saving request');
        status.textContent = `Got it! We'll send your $${appConfig.priceUsd} unlock link to ${data.email}.`;
        inp.value = '';
      } catch (err) {
        status.textContent = err.message;
      }
    });
    area.append(form, status);
  }
}

// Settlement inspector
function selectCity(city) {
  selectedCityId = city?.id || null;
  const form = document.getElementById('cityForm');
  const hint = document.getElementById('cityHint');
  if (!city) {
    form.style.display = 'none';
    hint.style.display = 'block';
    return;
  }
  hint.style.display = 'none';
  form.style.display = 'grid';
  document.getElementById('cityNameInput').value = city.name || '';
  document.getElementById('cityKindSelect').value = city.kind || 'town';
  document.getElementById('cityNoteInput').value = city.note || '';
  document.getElementById('citySecretCheck').checked = Boolean(city.secret);
}

function getNormalizedCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) / rect.width;
  const py = (e.clientY - rect.top) / rect.height;
  // Account for frame pad (~0.035)
  const padFrac = 0.034;
  return {
    x: Math.max(0.05, Math.min(0.95, (px - padFrac) / (1 - padFrac * 2))),
    y: Math.max(0.08, Math.min(0.95, (py - padFrac) / (1 - padFrac * 2))),
  };
}

let draggingCity = false;
canvas.addEventListener('pointerdown', (e) => {
  const pos = getNormalizedCanvasPos(e);
  if (addCityMode) {
    const newCity = {
      id: `custom-${Date.now()}`,
      name: 'Newhaven',
      x: pos.x,
      y: pos.y,
      kind: 'town',
      kingdomId: 0,
      secret: false,
      note: 'Custom settlement.',
    };
    world.cities.push(newCity);
    addCityMode = false;
    document.getElementById('addCityModeBtn').classList.remove('btn-primary');
    selectCity(newCity);
    render();
    saveLocal();
    showToast('Added "Newhaven" — rename it in the left panel!');
    return;
  }

  let closest = null;
  let bestD = 0.035;
  for (const c of world.cities || []) {
    if (c.secret && !opts.showSecrets) continue;
    const d = Math.hypot(c.x - pos.x, c.y - pos.y);
    if (d < bestD) { bestD = d; closest = c; }
  }
  selectCity(closest);
  if (closest) {
    draggingCity = true;
    canvas.setPointerCapture(e.pointerId);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!draggingCity || !selectedCityId) return;
  const c = world.cities.find((x) => x.id === selectedCityId);
  if (!c) return;
  const pos = getNormalizedCanvasPos(e);
  c.x = pos.x;
  c.y = pos.y;
  render();
});

canvas.addEventListener('pointerup', () => {
  if (draggingCity) {
    draggingCity = false;
    saveLocal();
  }
});

document.getElementById('cityNameInput').addEventListener('input', (e) => {
  const c = world.cities.find((x) => x.id === selectedCityId);
  if (c) { c.name = e.target.value; render(); saveLocal(); }
});
document.getElementById('cityKindSelect').addEventListener('change', (e) => {
  const c = world.cities.find((x) => x.id === selectedCityId);
  if (c) { c.kind = e.target.value; render(); saveLocal(); }
});
document.getElementById('cityNoteInput').addEventListener('input', (e) => {
  const c = world.cities.find((x) => x.id === selectedCityId);
  if (c) { c.note = e.target.value; saveLocal(); }
});
document.getElementById('citySecretCheck').addEventListener('change', (e) => {
  const c = world.cities.find((x) => x.id === selectedCityId);
  if (c) { c.secret = e.target.checked; render(); saveLocal(); }
});
document.getElementById('deleteCityBtn').addEventListener('click', () => {
  world.cities = world.cities.filter((x) => x.id !== selectedCityId);
  selectCity(null);
  render();
  saveLocal();
  showToast('Settlement removed.');
});

// Controls wiring
document.getElementById('titleInput').addEventListener('input', (e) => { world.title = e.target.value; render(); saveLocal(); });
document.getElementById('subtitleInput').addEventListener('input', (e) => { world.subtitle = e.target.value; render(); saveLocal(); });
document.getElementById('authorInput').addEventListener('input', (e) => { world.author = e.target.value; render(); saveLocal(); });

const toggleMap = {
  optMountains: 'showMountains',
  optForests: 'showForests',
  optRivers: 'showRivers',
  optRoads: 'showRoads',
  optBorders: 'showBorders',
  optLabels: 'showLabels',
  optSeaLabels: 'showSeaLabels',
  optCompass: 'showCompass',
  optShip: 'showShip',
  optGrid: 'showGrid',
  optTitle: 'showTitle',
  optScale: 'showScale',
  optSecrets: 'showSecrets',
  optGutter: 'showGutter',
};
for (const [elId, key] of Object.entries(toggleMap)) {
  document.getElementById(elId).addEventListener('change', (e) => {
    opts[key] = e.target.checked;
    render();
  });
}

document.getElementById('mtnDensity').addEventListener('input', (e) => { opts.mountainDensity = Number(e.target.value); render(); });
document.getElementById('forestDensity').addEventListener('input', (e) => { opts.forestDensity = Number(e.target.value); render(); });

document.getElementById('randomBtn').addEventListener('click', () => {
  const seed = `${RANDOM_SEEDS[Math.floor(Math.random() * RANDOM_SEEDS.length)].split('-')[0]}-${Math.floor(Math.random() * 9999)}`;
  const template = document.getElementById('templateSelect').value;
  world = generateWorld({ seed, template });
  selectCity(null);
  syncInputsFromWorld();
  render();
  saveLocal();
  showToast(`Generated "${world.title}"`);
  track('studio_generate', { template });
});

document.getElementById('applySeedBtn').addEventListener('click', () => {
  const seed = document.getElementById('seedInput').value.trim() || 'Eldoria-1042';
  const template = document.getElementById('templateSelect').value;
  world = generateWorld({
    seed,
    template,
    title: document.getElementById('titleInput').value.trim() || undefined,
    subtitle: document.getElementById('subtitleInput').value.trim() || undefined,
    author: document.getElementById('authorInput').value.trim() || undefined,
  });
  selectCity(null);
  render();
  saveLocal();
  showToast(`Regenerated seed "${seed}"`);
});

document.getElementById('addCityModeBtn').addEventListener('click', (e) => {
  addCityMode = !addCityMode;
  e.target.classList.toggle('btn-primary', addCityMode);
  showToast(addCityMode ? 'Click anywhere on the map to place your new city.' : 'Cancelled Add City mode.');
});

document.getElementById('saveProjectBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(world, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${slugify(world.title)}.atlas.json`);
  showToast('Saved editable .atlas.json project file.');
});

document.getElementById('shareLinkBtn').addEventListener('click', async () => {
  const url = `${location.origin}/studio?seed=${encodeURIComponent(world.seed)}&template=${encodeURIComponent(world.template || 'continent')}&theme=${encodeURIComponent(opts.themeId)}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast('Copied shareable map link! Send it to your co-author or D&D party.');
  } catch {
    prompt('Copy your shareable AtlasForge map link:', url);
  }
  track('share_link_copied', { theme: opts.themeId, template: world.template });
});

document.getElementById('importInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    world = importWorldFile(text, file.name);
    selectCity(null);
    syncInputsFromWorld();
    render();
    saveLocal();
    showToast(`Imported ${file.name} (${world.cities.length} settlements)!`);
    track('studio_import', { source: world.source });
  } catch (err) {
    showToast(`Import failed: ${err.message}`);
  } finally {
    e.target.value = '';
  }
});

// Export Modal
const modal = document.getElementById('exportModal');
document.getElementById('openExportBtn').addEventListener('click', () => {
  modal.classList.add('open');
  track('export_modal_open', { unlocked: Boolean(activeLicense) });
});
document.getElementById('closeExportBtn').addEventListener('click', () => modal.classList.remove('open'));
modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });

function renderExportCanvas(w, h, watermark) {
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  renderMap(off, world, { ...opts, showGutter: false, watermark });
  return off;
}

document.getElementById('dlPreviewBtn').addEventListener('click', () => {
  const off = renderExportCanvas(1200, 800, true);
  downloadDataUrl(off.toDataURL('image/png'), `${slugify(world.title)}-preview.png`);
  showToast('Downloaded watermarked 1200px preview.');
  track('export_preview_png', { theme: opts.themeId });
});

document.getElementById('dl4kBtn').addEventListener('click', () => {
  if (!activeLicense) return showToast('Unlock your Commercial Book-Map Pass first.');
  showToast('Rendering crisp 4K 300 DPI PNG...');
  setTimeout(() => {
    const off = renderExportCanvas(3600, 2400, false);
    off.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${slugify(world.title)}-${opts.themeId}-4k.png`);
      showToast('Exported 4K Print PNG (3600×2400)!');
    }, 'image/png');
  }, 40);
  track('export_4k_png', { theme: opts.themeId });
});

document.getElementById('dlPortraitBtn').addEventListener('click', () => {
  if (!activeLicense) return showToast('Unlock your Commercial Book-Map Pass first.');
  showToast('Rendering KDP Portrait Interior (1800×2700)...');
  setTimeout(() => {
    const off = renderExportCanvas(1800, 2700, false);
    off.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${slugify(world.title)}-${opts.themeId}-kdp-portrait.png`);
      showToast('Exported KDP Paperback Interior PNG!');
    }, 'image/png');
  }, 40);
  track('export_kdp_portrait', { theme: opts.themeId });
});

document.getElementById('dlSvgBtn').addEventListener('click', () => {
  if (!activeLicense) return showToast('Unlock your Commercial Book-Map Pass first.');
  const svg = exportWorldSvg(world, { ...opts, width: 2400, height: 1600 });
  downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${slugify(world.title)}-${opts.themeId}.svg`);
  showToast('Exported crisp Vector SVG!');
  track('export_svg', { theme: opts.themeId });
});

document.getElementById('dlCertBtn').addEventListener('click', () => {
  if (!activeLicense) return;
  const cert = buildLicenseCertificate(activeLicense, world);
  downloadBlob(new Blob([cert], { type: 'text/plain;charset=utf-8' }), `atlasforge-license-${slugify(world.title)}.txt`);
  showToast('Downloaded Commercial License Certificate.');
});

document.getElementById('verifyKeyBtn').addEventListener('click', async () => {
  const key = document.getElementById('licenseKeyInput').value.trim();
  const msg = document.getElementById('licenseMsg');
  msg.textContent = 'Verifying license key...';
  try {
    const res = await fetch('/api/license/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ licenseKey: key }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.reason || 'Invalid license key.');
    activeLicense = data;
    setStoredLicense(data);
    updateLicenseUI();
    render();
    msg.textContent = 'Unlocked! All watermark-free 4K, KDP & SVG exports are now ready.';
    showToast('AtlasForge Book-Map Pass Unlocked!');
  } catch (err) {
    msg.textContent = err.message;
  }
});

// Boot
async function init() {
  appConfig = await fetchAppConfig();
  updateCheckoutArea();

  // Re-verify stored license silently
  if (activeLicense?.licenseKey) {
    fetch('/api/license/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ licenseKey: activeLicense.licenseKey, increment: false }),
    }).then((r) => r.json()).then((d) => {
      if (!d.ok) {
        activeLicense = null;
        setStoredLicense(null);
        updateLicenseUI();
        render();
      }
    }).catch(() => {});
  }

  const params = new URLSearchParams(location.search);
  const qSeed = params.get('seed');
  const qTemplate = params.get('template');
  const qTheme = params.get('theme');

  if (qTheme && THEMES[qTheme]) opts.themeId = qTheme;

  if (qSeed) {
    world = generateWorld({ seed: qSeed, template: qTemplate || 'continent' });
  } else {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_WORLD_KEY) || 'null');
      if (saved?.world?.coastlines) {
        world = saved.world;
        if (!qTheme && saved.opts?.themeId && THEMES[saved.opts.themeId]) opts.themeId = saved.opts.themeId;
      }
    } catch { /* ignore */ }
    if (!world) world = generateWorld({ seed: 'Aethelgard-1042', template: 'continent' });
  }

  buildThemeTiles();
  syncInputsFromWorld();
  updateLicenseUI();
  render();
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => render());
  }

  if (params.get('upgrade') === '1' && !activeLicense) {
    modal.classList.add('open');
  }
  track('studio_open', { source: world.source });
}

init();
