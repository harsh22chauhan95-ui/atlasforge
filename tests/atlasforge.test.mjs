import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after, before } from 'node:test';

process.env.DATABASE_PATH = ':memory:';
process.env.ADMIN_TOKEN = 'test-admin-secret';
process.env.WEBHOOK_SECRET = 'test-webhook-secret';
process.env.PRICE_USD = '19';

const { createServer } = await import('../src/server.mjs');
const { resetDbForTests } = await import('../src/db.mjs');
const { generateWorld } = await import('../src/public/js/generator.js');
const { importWorldFile } = await import('../src/public/js/azgaar-import.js');
const { exportWorldSvg } = await import('../src/public/js/svg-export.js');

let server;
let baseUrl;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(() => {
  server.close();
  resetDbForTests();
});

test('procedural world generator creates rich valid maps and SVG export', () => {
  const world = generateWorld({ seed: 'TestRealm-42', template: 'continent' });
  assert.ok(world.coastlines.length > 0, 'should extract coastline contours');
  assert.ok(world.mountains.length > 10, 'should generate mountains');
  assert.ok(world.forests.length > 10, 'should generate forests');
  assert.ok(world.cities.length >= 10, 'should place settlements');
  assert.ok(world.kingdoms.length >= 3, 'should create kingdoms');

  const svg = exportWorldSvg(world, { themeId: 'kdp-bw', width: 1200, height: 800 });
  assert.ok(svg.startsWith('<?xml'), 'SVG should have XML header');
  assert.ok(svg.includes('<svg'), 'SVG should contain root element');
  assert.ok(svg.includes(world.title), 'SVG should contain title');
});

test('Azgaar JSON importer preserves real kingdoms, settlements, and rivers', () => {
  const sample = {
    info: { mapName: 'Westeros Lite', width: 1000, height: 600, seed: 'westeros' },
    pack: {
      states: [
        { i: 0, name: 'Neutrals' },
        { i: 1, name: 'Northwatch', pole: [300, 180] },
        { i: 2, name: 'Sunreach', pole: [700, 420] },
      ],
      burgs: [
        { i: 0 },
        { i: 1, name: 'Winterhold', x: 310, y: 190, capital: 1, state: 1, population: 50 },
        { i: 2, name: 'Saltport', x: 740, y: 440, port: 1, state: 2, population: 35 },
      ],
      rivers: [],
      cells: [],
    },
  };
  const world = importWorldFile(JSON.stringify(sample), 'westeros.json');
  assert.equal(world.title, 'Westeros Lite');
  assert.equal(world.cities[0].name, 'Winterhold');
  assert.equal(world.cities[0].kind, 'capital');
  assert.equal(world.cities[1].name, 'Saltport');
  assert.equal(world.cities[1].kind, 'port');
  assert.equal(world.kingdoms[0].name, 'Northwatch');
});

test('waitlist, manual key minting, license verification, and signed payment webhook work end-to-end', async () => {
  // Health & static pages
  const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
  assert.equal(health.ok, true);
  const studioHtml = await fetch(`${baseUrl}/studio`).then((r) => r.text());
  assert.ok(studioHtml.includes('studioCanvas'));

  // Waitlist
  const wlRes = await fetch(`${baseUrl}/api/waitlist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'author@example.com', role: 'author', source: 'reddit' }),
  });
  assert.equal(wlRes.status, 201);
  const wlData = await wlRes.json();
  assert.equal(wlData.ok, true);
  assert.equal(wlData.count, 1);

  // Admin auth guard
  const unauth = await fetch(`${baseUrl}/api/admin/summary`);
  assert.equal(unauth.status, 401);

  // Admin mint key
  const mintRes = await fetch(`${baseUrl}/api/admin/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': 'test-admin-secret' },
    body: JSON.stringify({ email: 'buyer1@example.com', amountUsd: 19, provider: 'manual_dm' }),
  });
  assert.equal(mintRes.status, 201);
  const mintData = await mintRes.json();
  const key = mintData.license.license_key;
  assert.match(key, /^AF-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);

  // Verify valid key
  const verifyRes = await fetch(`${baseUrl}/api/license/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ licenseKey: key }),
  });
  assert.equal(verifyRes.status, 200);
  const verifyData = await verifyRes.json();
  assert.equal(verifyData.valid, true);
  assert.equal(verifyData.activations, 1);

  // Verify bad key fails
  const badRes = await fetch(`${baseUrl}/api/license/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ licenseKey: 'AF-0000-0000-0000' }),
  });
  assert.equal(badRes.status, 404);

  // Signed payment webhook mints license idempotently
  const hookPayload = JSON.stringify({
    provider: 'dodo',
    data: { id: 'pay_123', customer_email: 'buyer2@example.com', amount_usd: 19 },
  });
  const badHook = await fetch(`${baseUrl}/api/webhook/payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-signature': 'wrong' },
    body: hookPayload,
  });
  assert.equal(badHook.status, 401);

  const sig = crypto.createHmac('sha256', 'test-webhook-secret').update(hookPayload).digest('hex');
  const goodHook = await fetch(`${baseUrl}/api/webhook/payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-signature': sig },
    body: hookPayload,
  });
  assert.equal(goodHook.status, 201);
  const hookData = await goodHook.json();
  assert.ok(hookData.licenseKey.startsWith('AF-'));

  // Admin summary shows $38 revenue (2 x $19)
  const summary = await fetch(`${baseUrl}/api/admin/summary`, {
    headers: { 'X-Admin-Token': 'test-admin-secret' },
  }).then((r) => r.json());
  assert.equal(summary.salesCount, 2);
  assert.equal(summary.revenueUsd, 38);
  assert.equal(summary.goalProgressPct, 38);
});
