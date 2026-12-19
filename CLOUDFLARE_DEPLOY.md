# Deploying DualCast on Cloudflare Workers & Pages (Zero API Keys)

DualCast requires **zero external API keys**—no Gemini key, no database signup, no Redis required.
- **Node.js / Express + Socket.io** (`server.ts`) for local development and container hosts.
- **Cloudflare Workers + Durable Objects + Static Assets** (`worker/index.ts`, `worker/roomDurableObject.ts`, `wrangler.jsonc`) for global serverless hosting with WebSocket Hibernation.

---

## Option A (Recommended): Single Deploy — Cloudflare Workers with Static Assets

1. **Authenticate Wrangler** (one-time):
   ```bash
   npx wrangler login
   ```

2. **Build and deploy**:
   ```bash
   VITE_REALTIME_TRANSPORT=ws npm run build
   npx wrangler deploy
   ```

3. **Verify**:
   Open `https://multi-watch-party.<your-subdomain>.workers.dev/api/health`:
   ```json
   { "ok": true, "runtime": "cloudflare-workers", "adapter": "durable-objects", "apiKeyRequired": false }
   ```

---

## Option B: Split Deploy — Cloudflare Pages (Frontend) + Cloudflare Workers (Rooms/WebSockets)

1. **Deploy the Worker backend**:
   ```bash
   npx wrangler deploy
   ```
   Copy your Worker URL (`https://multi-watch-party.<your-subdomain>.workers.dev`).

2. **Lock CORS to your Pages domain** (optional but recommended):
   In `wrangler.jsonc` under `"vars"`, add:
   ```jsonc
   "ALLOWED_ORIGIN": "https://your-project.pages.dev"
   ```
   Then run `npx wrangler deploy`.

3. **Create a Cloudflare Pages project**:
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Environment variables**:
     - `VITE_REALTIME_TRANSPORT` = `ws`
     - `VITE_API_BASE_URL` = `https://multi-watch-party.<your-subdomain>.workers.dev`

Cloudflare Workers Static Assets already enables SPA routing via `"not_found_handling": "single-page-application"` in `wrangler.jsonc` (no `_redirects` file is needed).

---

## What Runs Unlimited with Zero APIs
- Side-by-side Kick + YouTube playback (up to 6 streams)
- Split / Grid / Focus zero-reload layouts
- Solo numbered **Audio** buttons (`1`–`6` + **Mute All**)
- Real-time rooms, presence, host sync (YouTube IFrame API + 3s heartbeat)
- Party Chat, Kick Chat, YouTube Live Chat
- Instant local **Recap** button and slash commands (`/recap`, `/streams`, `/mute`, `/swap`, `/help`)
