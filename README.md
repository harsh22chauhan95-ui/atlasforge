# AtlasForge — Book-Ready Fantasy Map Studio

Zero-dependency Node.js 24 + SQLite + HTML5 Canvas / SVG fantasy map studio built for **indie fantasy/romantasy/LitRPG authors** and **TTRPG Game Masters**.

## Run Locally

```bash
cd lanes/trustmrr/products/atlasforge
node src/server.mjs
```

- Landing + Before/After Slider: `http://localhost:3090`
- Map Studio: `http://localhost:3090/studio`
- Founder Console: `http://localhost:3090/admin` (default dev token: `atlasforge-dev-admin`)

## Run Tests

```bash
npm test
```

## Features
- Procedural fantasy world generator (5 geography templates, domain-warped FBM heightmaps, smooth Chaikin marching-squares coastlines, dip-pen hachured mountain peaks, forest clusters, tapered rivers, kingdoms, trade roads, poetic names).
- **Azgaar `.json` / `.map` Importer** preserving real settlements, capitals, ports, kingdoms, and rivers.
- **4 Book-Grade Cartographic Themes:** Tolkien Parchment, **KDP Crisp B&W Ink (300 DPI print-safe)**, Grimdark Obsidian, Royal Nautical Atlas.
- Interactive city editing (click to select/rename/move/mark GM secret/delete, or `+ Add City`).
- Monetization built in: watermarked 1200px preview (free) → **\$19 One-Time Commercial Pass** unlocking watermark-free **4K PNG (3600×2400)**, **KDP Portrait (1800×2700)**, **Vector SVG**, and **Commercial License Certificate**.
- Signed payment webhook (`/api/webhook/payment`), manual license key minter (`/admin`), waitlist capture (`/api/waitlist`), and funnel event tracking (`/api/event`).
