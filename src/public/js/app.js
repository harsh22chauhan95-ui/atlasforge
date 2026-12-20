// Shared client helpers: config, license state, analytics, downloads, commercial certificate

const LICENSE_STORAGE_KEY = 'atlasforge_license_v1';

export function getStoredLicense() {
  try {
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredLicense(data) {
  try {
    if (!data) localStorage.removeItem(LICENSE_STORAGE_KEY);
    else localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(data));
  } catch { /* ignore */ }
}

export async function fetchAppConfig() {
  try {
    const res = await fetch('/api/config');
    return await res.json();
  } catch {
    return { priceUsd: 19, regularPriceUsd: 39, checkoutUrl: '', checkoutEnabled: false, contactEmail: 'hello@atlasforge.app' };
  }
}

export function track(event, meta = {}) {
  try {
    fetch('/api/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, meta }),
    }).catch(() => {});
  } catch { /* ignore */ }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadDataUrl(dataUrl, filename) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function slugify(text) {
  return String(text || 'atlasforge-map')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'atlasforge-map';
}

export function buildLicenseCertificate(license, world) {
  const issued = new Date().toISOString().slice(0, 10);
  return `ATLASFORGE — COMMERCIAL BOOK-MAP LICENSE CERTIFICATE
============================================================
Issued Date:      ${issued}
License Key:      ${license?.licenseKey || 'VERIFIED-PASS'}
Licensee Email:   ${license?.email || 'Registered Owner'}
Plan:             AtlasForge Commercial Book-Map Export Pass
Map Title:        ${world?.title || 'Custom Fantasy Map'}
Map Seed:         ${world?.seed || 'Imported'}

GRANTED RIGHTS
------------------------------------------------------------
You are granted a perpetual, worldwide, royalty-free commercial
license to publish, print, distribute, and display maps exported
from AtlasForge using your unlocked pass, including:
  - Amazon KDP / IngramSpark paperback & hardcover interiors
  - E-books, Royal Road / Webtoon promos & BookTok graphics
  - D&D / TTRPG campaigns, supplements & Kickstarters
  - Indie video games (Steam, itch.io) & posters

Attribution is appreciated ("Map created with AtlasForge") but NOT
required. Keep this file with your publishing records.
`;
}
