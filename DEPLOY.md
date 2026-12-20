# AtlasForge — 3-Minute Deploy & Checkout Setup

## Step 1: Push to GitHub & Deploy to Render
1. Create a new GitHub repo named `atlasforge` (keep it **public** or **private**).
2. Push `lanes/trustmrr/products/atlasforge/` to `main`.
3. Go to [render.com](https://render.com) → **New +** → **Blueprint** (or **Web Service** → Docker) → pick `atlasforge`.
4. Copy your generated `ADMIN_TOKEN` from Render → **Environment** tab.
5. Set `BASE_URL` = your live Render URL (e.g. `https://atlasforge.onrender.com`).

## Step 2: Connect Your \$19 Checkout (Zero Code!)
Pick **whichever payment option you can activate fastest**:
- **Fastest globally (zero monthly fee):** **Gumroad**, **Ko-fi Shop**, or **Polar.sh** — create a single **\$19 digital product**: `"AtlasForge Commercial Book-Map Pass"`.
- **TrustMRR-verified MoR:** **Dodo Payments**, **Lemon Squeezy**, or **Paddle** (note: Lemon Squeezy closes March 31, 2027—prefer **Dodo Payments** or **Polar.sh**!).

Then paste that checkout URL into Render → Environment Variables:
- `CHECKOUT_URL=https://your-checkout-link`
- `PRICE_USD=19`

### How buyers get their unlock key (`AF-XXXX-XXXX-XXXX`)
- **Automated (recommended after first sale):** Point your MoR payment webhook to `https://YOUR-DOMAIN/api/webhook/payment` signed with `WEBHOOK_SECRET` (HMAC-SHA256).
- **Zero-setup Day 1 (works immediately!):** When a **\$19** sale alert hits your email, open `https://YOUR-DOMAIN/admin`, type your `ADMIN_TOKEN`, click **Generate Key**, and send the `AF-XXXX-XXXX-XXXX` key to the buyer (takes 10 seconds!). Even better, pre-mint 10 keys in `/admin` and paste them into Gumroad/Polar's automatic "license key list" so buyers receive a key instantly at checkout!
