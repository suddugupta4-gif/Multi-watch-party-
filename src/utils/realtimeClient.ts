import { io, type Socket } from 'socket.io-client';

export interface RealtimeClient {
  readonly mode: 'socketio' | 'ws';
  isConnected: () => boolean;
  on: (event: string, handler: (payload: unknown) => void) => void;
  emit: (event: string, payload?: unknown, ack?: (res: unknown) => void) => void;
  disconnect: () => void;
}

export function getApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return raw ? raw.trim().replace(/\/$/, '') : '';
}

export function getApiUrl(path: string): string {
  const base = getApiBaseUrl();
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalized}`;
}

export function resolveRealtimeMode(): 'socketio' | 'ws' {
  const configured = (import.meta.env.VITE_REALTIME_TRANSPORT as string | undefined)?.trim().toLowerCase();
  if (configured === 'ws' || configured === 'cloudflare') return 'ws';
  if (configured === 'socketio' || configured === 'node') return 'socketio';
  // If frontend is hosted on Cloudflare Pages pointing at a separate Worker API URL, default to native WS.
  if (getApiBaseUrl()) return 'ws';
  // Auto-detect Cloudflare Workers / Pages domains so plain `npm run build && npx wrangler deploy` works seamlessly.
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.workers.dev') || host.endsWith('.pages.dev')) {
      return 'ws';
    }
  }
  return 'socketio';
}

function buildWorkerWebSocketUrl(roomId: string): string {
  const base = getApiBaseUrl();
  if (base) {
    const wsBase = base.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}/ws?room=${encodeURIComponent(roomId)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?room=${encodeURIComponent(roomId)}`;
}

export function createRealtimeClient(roomId: string): RealtimeClient {
  const mode = resolveRealtimeMode();

  if (mode === 'ws') {
    const handlers = new Map<string, Set<(payload: unknown) => void>>();
    const pendingAcks = new Map<string, (res: unknown) => void>();
    let ws: WebSocket | null = null;
    let closedByUser = false;
    let reconnectTimer: number | null = null;
    let ackCounter = 0;

    const dispatch = (event: string, payload: unknown) => {
      const set = handlers.get(event);
      if (!set) return;
      for (const fn of set) {
        fn(payload);
      }
    };

    const connect = () => {
      if (closedByUser) return;
      const socket = new WebSocket(buildWorkerWebSocketUrl(roomId));
      ws = socket;

      socket.addEventListener('open', () => {
        dispatch('connect', undefined);
      });

      socket.addEventListener('message', (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data) as {
            event?: string;
            payload?: unknown;
          };
          if (msg.event === 'ack' && msg.payload && typeof msg.payload === 'object') {
            const { ackId, result } = msg.payload as { ackId?: string; result?: unknown };
            if (ackId && pendingAcks.has(ackId)) {
              const cb = pendingAcks.get(ackId)!;
              pendingAcks.delete(ackId);
              cb(result);
            }
            return;
          }
          if (typeof msg.event === 'string') {
            dispatch(msg.event, msg.payload);
          }
        } catch {
          // Ignore malformed frames
        }
      });

      socket.addEventListener('close', () => {
        ws = null;
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 1200);
        }
      });
    };

    connect();

    return {
      mode: 'ws',
      isConnected: () => Boolean(ws && ws.readyState === WebSocket.OPEN),
      on: (event, handler) => {
        if (!handlers.has(event)) handlers.set(event, new Set());
        handlers.get(event)!.add(handler);
      },
      emit: (event, payload, ack) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          ack?.({ ok: false, reason: 'Reconnecting to room...' });
          return;
        }
        let ackId: string | undefined;
        if (ack) {
          ackCounter += 1;
          ackId = `ack-${Date.now()}-${ackCounter}`;
          pendingAcks.set(ackId, ack);
        }
        ws.send(JSON.stringify({ event, payload, ackId }));
      },
      disconnect: () => {
        closedByUser = true;
        if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
        ws?.close();
        ws = null;
        pendingAcks.clear();
      },
    };
  }

  // Default: Node.js Express + Socket.io backend
  const socket: Socket = io({
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
  });

  return {
    mode: 'socketio',
    isConnected: () => socket.connected,
    on: (event, handler) => {
      socket.on(event, handler);
    },
    emit: (event, payload, ack) => {
      if (ack) {
        socket.emit(event, payload, ack);
      } else {
        socket.emit(event, payload);
      }
    },
    disconnect: () => {
      socket.disconnect();
    },
  };
}
