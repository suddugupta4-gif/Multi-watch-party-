# DualCast — Kick + YouTube Side-by-Side Watch Party

A MultiKick-inspired watch party web application that keeps Kick and YouTube streams side-by-side simultaneously with real-time room synchronization, tabbed live chat, and a server-side Gemini AI companion.

## Features

- **Side-by-Side Multi-Streaming (up to 6 streams)**: Starts immediately with one Kick stream and one YouTube stream in a 50/50 split on desktop (stacked vertically on mobile).
- **Zero-Reload Layout Switching**: Switch between **Split**, **Grid**, and **Focus** views, swap streams, replace channels, or collapse chat without unmounting or reloading active iframes.
- **Smart URL & ID Parsing**: Add any YouTube URL/ID (`watch?v=`, `youtu.be/`, `live/`, `shorts/`, `embed/`) or Kick URL/username.
- **Real-Time Watch Party Rooms**:
  - Shareable room URLs (`/?room=party1&kick=xqc&yt=jfKfPfyJRdk&layout=split`) that hydrate the room automatically.
  - Presence count, display name editing, and host control (first joiner is host, plus **Claim Host** button).
  - **YouTube Playback Sync**: Official YouTube IFrame Player API with host broadcasts and a 3-second anti-drift heartbeat (snaps guests when drift exceeds 2 seconds).
  - **Kick Embed Resilience**: Official `player.kick.com/{username}` embed with per-tile fallback toggle to `player.kick.cx/{username}` and a clean `hlsExtractorUrl` prop hook for future HLS/Video.js VOD syncing.
  - Empty rooms are automatically cleaned up after a configurable TTL (`ROOM_TTL_MS`).
- **Unified Tabbed Chat Sidebar**:
  - **Party Chat**: Real-time Socket.io chat with timestamps, system events, and display name changes.
  - **Kick Chat**: Embedded `https://chat.kick.cx/embed/{username}` with a channel selector when multiple Kick streams are open.
  - **YouTube Chat**: Official `https://www.youtube.com/live_chat?v={VIDEO_ID}&embed_domain={HOST}` using the runtime hostname.
- **Gemini AI Watch Party Companion (Server-Side)**:
  - Uses `@google/genai` Interactions API (`gemini-helium`, `store: false`) behind backend endpoints.
  - **AI Recap** button generates structured highlights and stream breakdown JSON.
  - **`/ai <question>`** command in Party Chat streams live answers to the room.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment variables (optional if `GEMINI_API_KEY` is already injected):
   ```bash
   cp .env.example .env
   ```
3. Run the app (Express + Socket.io + Vite dev middleware on port 3000):
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` (or share a link like `http://localhost:3000/?room=party1&kick=xqc&yt=jfKfPfyJRdk`).

## Scripts

- `npm run dev` — Start development server (Express + Socket.io + Vite)
- `npm run build` — Build frontend bundle into `dist/`
- `npm run start` — Start server via `tsx server.ts`
- `npm test` — Run unit tests for stream parsing and room state logic
- `npm run lint` — Run TypeScript type check (`tsc --noEmit`)

## Scaling with Redis Pub/Sub

The Socket.io server includes an optional adapter hook (`server/redisAdapter.ts`). To scale horizontally across multiple Node instances:

```bash
npm install @socket.io/redis-adapter redis
```

Set `REDIS_URL=redis://localhost:6379` in your environment. If unset, the app runs seamlessly with the default in-memory adapter.
