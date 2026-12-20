import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config, generateLicenseKey } from './config.mjs';

let db;

export function getDb() {
  if (db) return db;
  if (config.dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  }
  db = new DatabaseSync(config.dbPath);
  if (config.dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS waitlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      role TEXT DEFAULT 'author',
      source TEXT DEFAULT 'landing',
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS licenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      license_key TEXT NOT NULL UNIQUE,
      email TEXT DEFAULT '',
      plan TEXT DEFAULT 'book_pass_19',
      amount_usd REAL DEFAULT 19,
      provider TEXT DEFAULT 'manual',
      order_id TEXT DEFAULT '',
      activations INTEGER DEFAULT 0,
      max_activations INTEGER DEFAULT 5,
      status TEXT DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_name TEXT NOT NULL,
      meta TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);
  return db;
}

export function resetDbForTests() {
  if (db) {
    try { db.close(); } catch { /* noop */ }
    db = null;
  }
}

export function addWaitlistEntry({ email, role = 'author', source = 'landing', note = '' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  const now = new Date().toISOString();
  const stmt = getDb().prepare(`
    INSERT INTO waitlist (email, role, source, note, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET
      role = excluded.role,
      source = excluded.source,
      note = CASE WHEN excluded.note <> '' THEN excluded.note ELSE waitlist.note END
  `);
  stmt.run(cleanEmail, String(role).slice(0, 40), String(source).slice(0, 40), String(note).slice(0, 400), now);
  const count = getDb().prepare('SELECT COUNT(*) AS c FROM waitlist').get().c;
  return { email: cleanEmail, count };
}

export function createLicense({
  email = '',
  plan = 'book_pass_19',
  amountUsd = config.priceUsd,
  provider = 'manual',
  orderId = '',
  maxActivations = 5,
  customKey = '',
} = {}) {
  const key = (customKey || generateLicenseKey()).trim().toUpperCase();
  const now = new Date().toISOString();
  const existing = orderId
    ? getDb().prepare('SELECT * FROM licenses WHERE order_id = ? AND provider = ?').get(String(orderId), String(provider))
    : null;
  if (existing) return existing;

  getDb().prepare(`
    INSERT INTO licenses (license_key, email, plan, amount_usd, provider, order_id, max_activations, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `).run(
    key,
    String(email).trim().toLowerCase().slice(0, 180),
    String(plan).slice(0, 40),
    Number(amountUsd) || 0,
    String(provider).slice(0, 40),
    String(orderId).slice(0, 120),
    Number(maxActivations) || 5,
    now,
  );
  return getDb().prepare('SELECT * FROM licenses WHERE license_key = ?').get(key);
}

export function verifyLicenseKey(rawKey, { increment = true } = {}) {
  const key = String(rawKey || '').trim().toUpperCase();
  if (!key) return { valid: false, reason: 'Enter your license key.' };

  if (config.demoLicenseKey && key === config.demoLicenseKey.toUpperCase()) {
    return { valid: true, plan: 'book_pass_19', licenseKey: key, email: 'demo@atlasforge.app', activations: 1 };
  }

  const row = getDb().prepare('SELECT * FROM licenses WHERE license_key = ?').get(key);
  if (!row) return { valid: false, reason: 'License key not found. Check your receipt email or contact support.' };
  if (row.status !== 'active') return { valid: false, reason: 'This license key has been revoked or refunded.' };
  if (increment && row.activations >= row.max_activations) {
    return { valid: false, reason: `Activation limit reached (${row.max_activations} devices). Email support to reset.` };
  }

  if (increment) {
    getDb().prepare('UPDATE licenses SET activations = activations + 1 WHERE id = ?').run(row.id);
    row.activations += 1;
  }

  return {
    valid: true,
    licenseKey: row.license_key,
    email: row.email,
    plan: row.plan,
    activations: row.activations,
    maxActivations: row.max_activations,
  };
}

export function trackEvent(eventName, meta = {}) {
  const safeName = String(eventName || '').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 60);
  if (!safeName) return;
  getDb().prepare('INSERT INTO events (event_name, meta, created_at) VALUES (?, ?, ?)').run(
    safeName,
    JSON.stringify(meta || {}).slice(0, 500),
    new Date().toISOString(),
  );
}

export function getAdminSummary() {
  const d = getDb();
  const waitlist = d.prepare('SELECT id, email, role, source, note, created_at FROM waitlist ORDER BY id DESC LIMIT 200').all();
  const licenses = d.prepare('SELECT id, license_key, email, plan, amount_usd, provider, order_id, activations, max_activations, status, created_at FROM licenses ORDER BY id DESC LIMIT 200').all();
  const revenueRow = d.prepare("SELECT COALESCE(SUM(amount_usd), 0) AS total, COUNT(*) AS sales FROM licenses WHERE status = 'active'").get();
  const eventCounts = d.prepare('SELECT event_name, COUNT(*) AS count FROM events GROUP BY event_name ORDER BY count DESC LIMIT 30').all();
  return {
    waitlistCount: waitlist.length,
    salesCount: revenueRow.sales,
    revenueUsd: Number(revenueRow.total.toFixed(2)),
    goalUsd: 100,
    goalProgressPct: Math.min(100, Math.round((revenueRow.total / 100) * 100)),
    eventCounts,
    waitlist,
    licenses,
  };
}
