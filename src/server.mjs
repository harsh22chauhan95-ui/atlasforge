import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { config } from './config.mjs';
import {
  addWaitlistEntry,
  createLicense,
  getAdminSummary,
  getDb,
  trackEvent,
  verifyLicenseKey,
} from './db.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ab.length !== bb.length || ab.length === 0) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function isAdminAuthorized(req, url) {
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const queryToken = url.searchParams.get('token') || '';
  const provided = req.headers['x-admin-token'] || bearer || queryToken;
  return safeEqual(provided, config.adminToken);
}

function verifyWebhookSignature(rawBody, req) {
  if (!config.webhookSecret) return false;
  const sig = (
    req.headers['x-signature'] ||
    req.headers['webhook-signature'] ||
    req.headers['x-atlasforge-signature'] ||
    ''
  ).toString().trim();
  const expectedHex = crypto.createHmac('sha256', config.webhookSecret).update(rawBody).digest('hex');
  const expectedBase64 = crypto.createHmac('sha256', config.webhookSecret).update(rawBody).digest('base64');
  return safeEqual(sig, expectedHex) || safeEqual(sig, `sha256=${expectedHex}`) || safeEqual(sig, expectedBase64);
}

function serveStatic(res, pathname) {
  const clean = pathname === '/' ? '/index.html'
    : pathname === '/studio' ? '/studio.html'
    : pathname === '/admin' ? '/admin.html'
    : pathname;

  const target = path.normalize(path.join(config.publicDir, clean));
  if (!target.startsWith(config.publicDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(target, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=300',
    });
    res.end(content);
  });
}

async function verifyViaGumroad(licenseKey, increment = true) {
  if (!config.gumroadProductId) return null;
  try {
    const body = new URLSearchParams({
      product_id: config.gumroadProductId,
      license_key: String(licenseKey || '').trim(),
      increment_uses_count: increment ? 'true' : 'false',
    });
    const resp = await fetch('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const data = await resp.json();
    if (!data?.success || !data?.purchase) {
      return { valid: false, reason: data?.message || 'License key not recognized.' };
    }
    if (data.purchase.refunded || data.purchase.chargebacked) {
      return { valid: false, reason: 'This purchase was refunded or disputed.' };
    }
    // Mirror into local SQLite so /admin tracks sales & counts toward $100 goal
    createLicense({
      email: data.purchase.email || '',
      amountUsd: Number(data.purchase.price || 1900) / 100 || config.priceUsd,
      provider: 'gumroad',
      orderId: String(data.purchase.sale_id || data.purchase.order_number || licenseKey),
      customKey: String(licenseKey).trim().toUpperCase(),
      maxActivations: 10,
    });
    return {
      valid: true,
      licenseKey: String(licenseKey).trim().toUpperCase(),
      email: data.purchase.email || '',
      plan: 'book_pass_19',
      activations: Number(data.uses || 1),
      maxActivations: 10,
      provider: 'gumroad',
    };
  } catch {
    return null;
  }
}

export function createServer() {
  getDb();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'atlasforge', timestamp: new Date().toISOString() });
      }

      if (req.method === 'GET' && pathname === '/api/config') {
        return sendJson(res, 200, {
          priceUsd: config.priceUsd,
          regularPriceUsd: config.regularPriceUsd,
          checkoutUrl: config.checkoutUrl,
          checkoutEnabled: Boolean(config.checkoutUrl),
          contactEmail: config.contactEmail,
        });
      }

      if (req.method === 'POST' && pathname === '/api/event') {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        trackEvent(body.event || body.name, body.meta || {});
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'POST' && pathname === '/api/waitlist') {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const result = addWaitlistEntry({
          email: body.email,
          role: body.role || 'author',
          source: body.source || 'landing',
          note: body.note || '',
        });
        trackEvent('waitlist_signup', { role: body.role || 'author', source: body.source || 'landing' });
        return sendJson(res, 201, { ok: true, ...result });
      }

      if (req.method === 'POST' && pathname === '/api/license/verify') {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const keyInput = body.licenseKey || body.key;
        const inc = body.increment !== false;
        let result = verifyLicenseKey(keyInput, { increment: inc });
        if (!result.valid && config.gumroadProductId && String(keyInput || '').trim().length >= 8) {
          const gumroadRes = await verifyViaGumroad(keyInput, inc);
          if (gumroadRes) result = gumroadRes;
        }
        if (result.valid) {
          trackEvent('license_activated', { plan: result.plan, provider: result.provider || 'local' });
          return sendJson(res, 200, { ok: true, ...result });
        }
        return sendJson(res, 404, { ok: false, ...result });
      }

      if (req.method === 'POST' && pathname === '/api/webhook/payment') {
        const raw = await readBody(req);
        if (!config.webhookSecret) {
          return sendJson(res, 503, { ok: false, error: 'WEBHOOK_SECRET not configured on server.' });
        }
        if (!verifyWebhookSignature(raw, req)) {
          return sendJson(res, 401, { ok: false, error: 'Invalid webhook signature.' });
        }
        const payload = JSON.parse(raw);
        // Normalizes Dodo Payments, Lemon Squeezy, Polar, Gumroad-style, or custom payloads
        const data = payload.data?.attributes || payload.data || payload;
        const email = data.customer_email || data.user_email || data.email || data.customer?.email || '';
        const orderId = String(payload.data?.id || data.order_id || data.payment_id || data.id || '');
        const rawAmount = Number(data.total_usd || data.amount_usd || (data.total ? data.total / 100 : config.priceUsd));
        const provider = String(payload.provider || (payload.meta?.event_name ? 'lemonsqueezy' : 'mor_webhook'));
        const license = createLicense({
          email,
          amountUsd: Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : config.priceUsd,
          provider,
          orderId,
        });
        trackEvent('sale_recorded', { provider, amountUsd: license.amount_usd });
        return sendJson(res, 201, { ok: true, licenseKey: license.license_key, email: license.email });
      }

      if (req.method === 'GET' && pathname === '/api/admin/summary') {
        if (!isAdminAuthorized(req, url)) {
          return sendJson(res, 401, { ok: false, error: 'Unauthorized. Pass X-Admin-Token or ?token=...' });
        }
        return sendJson(res, 200, { ok: true, ...getAdminSummary() });
      }

      if (req.method === 'POST' && pathname === '/api/admin/keys') {
        if (!isAdminAuthorized(req, url)) {
          return sendJson(res, 401, { ok: false, error: 'Unauthorized.' });
        }
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const license = createLicense({
          email: body.email || '',
          plan: body.plan || 'book_pass_19',
          amountUsd: body.amountUsd ?? config.priceUsd,
          provider: body.provider || 'manual',
          orderId: body.orderId || '',
          maxActivations: body.maxActivations || 5,
          customKey: body.customKey || '',
        });
        return sendJson(res, 201, { ok: true, license });
      }

      if (req.method === 'GET' && !pathname.startsWith('/api/')) {
        return serveStatic(res, pathname);
      }

      return sendJson(res, 404, { ok: false, error: 'Route not found' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      const status = msg.includes('valid email') || msg.includes('JSON') ? 400 : 500;
      return sendJson(res, status, { ok: false, error: msg });
    }
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isDirectRun) {
  const server = createServer();
  server.listen(config.port, () => {
    console.log(`AtlasForge listening on ${config.baseUrl} (port ${config.port})`);
  });
}
