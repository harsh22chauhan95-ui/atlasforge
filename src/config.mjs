import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveDbPath() {
  const raw = process.env.DATABASE_PATH;
  if (!raw) return path.join(__dirname, '..', 'data', 'atlasforge.db');
  if (raw === ':memory:') return ':memory:';
  return path.isAbsolute(raw) ? raw : path.resolve(raw);
}

export const config = {
  port: Number(process.env.PORT || 3090),
  baseUrl: (process.env.BASE_URL || `http://localhost:${process.env.PORT || 3090}`).replace(/\/+$/, ''),
  dbPath: resolveDbPath(),
  publicDir: path.join(__dirname, 'public'),
  priceUsd: Number(process.env.PRICE_USD || 19),
  regularPriceUsd: Number(process.env.REGULAR_PRICE_USD || 39),
  // Set CHECKOUT_URL to override the live Gumroad/MoR checkout link.
  checkoutUrl: (process.env.CHECKOUT_URL || 'https://harshchauhan3.gumroad.com/l/atlasforge').trim(),
  // Optional: set GUMROAD_PRODUCT_ID on server to auto-verify native Gumroad license keys.
  gumroadProductId: (process.env.GUMROAD_PRODUCT_ID || '').trim(),
  // Secret token for /admin.html and /api/admin/* endpoints.
  adminToken: (process.env.ADMIN_TOKEN || 'atlasforge-dev-admin').trim(),
  // Optional HMAC secret for automated webhook license key minting.
  webhookSecret: (process.env.WEBHOOK_SECRET || '').trim(),
  // Master demo/review bypass key (leave empty in production unless testing).
  demoLicenseKey: (process.env.DEMO_LICENSE_KEY || '').trim(),
  contactEmail: (process.env.CONTACT_EMAIL || 'office.harsh22chauhan@gmail.com').trim(),
};

export function generateLicenseKey() {
  const part = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `AF-${part()}-${part()}-${part()}`;
}
