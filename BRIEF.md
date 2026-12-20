# AtlasForge — Product Brief (10-Day \$100 Sprint)

- **Status:** `BUILDING` (MVP v1.0)
- **Date:** 2026-12-20
- **Goal:** First **\$100+ revenue in 10 days** = **6 sales × \$19** (Commercial Book-Map Export Pass = **\$114**)
- **Inspired By:** `Azgaar/Fantasy-Map-Generator` (~6.3k+★, MIT) + proven spend on Wonderdraft (\$29.99), Inkarnate, World Anvil (\$8.25–\$34/mo)

## 1. Target Buyer (ICP)
- **Primary:** Indie Fantasy, Romantasy & LitRPG Authors (Amazon KDP, Royal Road, BookTok writers) who need a **book-opening front-matter map** that looks traditionally published—without paying \$150–\$500 to a freelance cartographer or spending hours painting in Inkarnate.
- **Secondary:** D&D / TTRPG Game Masters ("Forever DMs") who want instant, gorgeous world maps for campaign handouts, Roll20/FoundryVTT, and wall prints.

## 2. Core Pain & Differentiated Wedge
- **Azgaar (Free):** Instant world simulation, *but* looks geometric/GIS-cluttered and overwhelming to restyle.
- **Inkarnate / Wonderdraft (Paid):** Gorgeous maps, *but* require hours of manual painting/stamping.
- **AtlasForge Wedge:** **Instant generated world OR drop in an Azgaar `.json`/`.map` file → 1-click book-grade hand-inked cartography in 10 seconds.**

## 3. Product Scope (v1.0 — Built to Convert)
1. **Live Interactive Studio (`/studio` + instant embedded demo on `/`)**
   - Seeded procedural fantasy world generator (`Continent`, `Twin Realms`, `Archipelago`, `Ring Sea`, `Highland Empire`).
   - Direct **Azgaar `.json` / `.map` file importer** (extracts real settlements, kingdoms, rivers, landmasses/SVG contours) so existing Azgaar users get instant upgrades.
   - **4 Hand-Crafted Book-Grade Themes:**
     1. **Tolkien Parchment** — warm aged vellum, fiber grain, sepia hand-inked coastlines, coastal ripple hatchings, sunlit/shaded peak triangles, pine/oak clusters, ornate cartouche & compass rose.
     2. **KDP Crisp B&W Ink** — print-safe high-contrast black-on-white interior map engineered for Amazon KDP 300 DPI paperbacks (zero muddy gray backgrounds!).
     3. **Grimdark Obsidian** — dark charcoal & antique brass/crimson borders, glowing trade routes, moody vignette (made for dark fantasy / romantasy promos!).
     4. **Royal Nautical Atlas** — Prussian blue sea rhumb lines, cream landmass, gold filigree border, classic voyage chart.
   - **Direct Editing:** Customize book title, subtitle, author credit, map seed, landmass style, mountain/forest density, toggle rivers/roads/kingdom borders/sea labels/compass/scale/legend/latitude grid, **click to rename or drag/add cities & kingdoms**, or toggle **Secret GM / Spoiler Layer** vs **Reader View**.
2. **Conversion Paywall & Unlock System**
   - **Free Forever:** Generate, import, edit, restyle, and download **watermarked preview PNG (1200px)**.
   - **\$19 One-Time Commercial Pass (`AtlasForge Book License`):**
     - Watermark-free **4K PNG (3600×2400, print-grade 300 DPI @ 12"×8")**
     - **KDP Paperback Spread** (`1800×2700` portrait / `3600×2400` 2-page spread)
     - **Crisp Vector SVG** (infinite scaling for book designers & posters)
     - **Commercial Rights PDF-style License Receipt** (included download `.txt`/HTML certificate for KDP/Steam/Kickstarter)
   - **Zero-Friction Unlock Pipeline:** Server supports `CHECKOUT_URL` (Dodo Payments / Lemon Squeezy / Polar / Gumroad / Razorpay) + verified **License Key** validation (`POST /api/license/verify`) + Admin key generator (`POST /api/admin/keys`) + Webhook receiver (`POST /api/webhook/payment`) + Waitlist / Early-Bird Capture (`POST /api/waitlist`) so the site is live and capturing intent on Day 0 even before KYC finishes.

## 4. Explicitly OUT of v1.0 (Cutlist)
- User accounts / passwords / complex cloud DB sync (local browser auto-save + `.atlas.json` export covers 95% of v1 needs!).
- Multiplayer VTT / live WebSockets (phase 2 if \$1k+ revenue validates demand).
- Heavy AI image generation APIs (zero LLM burn = ~95% gross margin!).

## 5. Distribution Plan (First 6 Buyers = \$114)
1. `r/selfpublish`, `r/FantasyWriters`, `r/litrpg`, `r/worldbuilding`, `r/mapmaking`, `r/DMAcademy` — visual **Before (raw geometric map) vs. After (300 DPI KDP Ink / Parchment)** showcase.
2. Royal Road & KDP author Discord servers — offer **free watermarked preview** + **\$19 Book License** (first 20 early-bird buyers).
3. Direct helpful comments on threads asking *"how do I make a cheap map for my book / Azgaar map looks too technical?"*
4. X / BookTok 10-second screen recording: click Generate → toggle Parchment → KDP B&W → Grimdark → export.

## 6. Unit Economics
- **Compute Cost:** ~\$0 (100% browser Canvas + SVG rendering).
- **Hosting:** \$0/mo (Render free / Fly / static + tiny Node 24 server).
- **Payment Fees:** ~5% + \$0.50 (MoR). Net profit per **\$19** sale: **~\$17.55 (~92% net margin)**.
- **Target:** **6 sales = \$114 gross / ~\$105 net.**
