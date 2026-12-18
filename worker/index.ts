import { sanitizeRoomId } from '../src/utils/streamParser';
import type { Env } from './types';
export { WatchPartyRoom } from './roomDurableObject';

function corsHeaders(request: Request, env: Env): HeadersInit {
  const origin = request.headers.get('Origin') ?? '';
  const allowList = (env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowOrigin =
    allowList.length === 0
      ? origin || '*'
      : allowList.includes(origin)
        ? origin
        : allowList[0];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && (url.pathname.startsWith('/api/') || url.pathname === '/ws')) {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    if (url.pathname === '/api/health') {
      return new Response(
        JSON.stringify({
          ok: true,
          runtime: 'cloudflare-workers',
          adapter: 'durable-objects',
          apiKeyRequired: false,
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders(request, env),
          },
        }
      );
    }

    if (url.pathname === '/ws') {
      const roomId = sanitizeRoomId(url.searchParams.get('room'));
      const stub = env.WATCH_PARTY_ROOM.get(env.WATCH_PARTY_ROOM.idFromName(roomId));
      return stub.fetch(request);
    }

    // Serve built SPA static assets from ./dist via Workers Static Assets
    return env.ASSETS.fetch(request);
  },
};
