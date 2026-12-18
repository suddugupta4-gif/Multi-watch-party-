export interface WorkerFetcher {
  fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
}

export interface DurableObjectIdLike {
  toString: () => string;
}

export interface DurableObjectStubLike {
  fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName: (name: string) => DurableObjectIdLike;
  get: (id: DurableObjectIdLike) => DurableObjectStubLike;
}

export interface DurableObjectStorageLike {
  get: <T>(key: string) => Promise<T | undefined>;
  put: (key: string, value: unknown) => Promise<void>;
  deleteAll: () => Promise<void>;
  setAlarm: (scheduledTime: number | Date) => Promise<void>;
  deleteAlarm: () => Promise<void>;
}

export interface CfWebSocket extends WebSocket {
  serializeAttachment: (value: unknown) => void;
  deserializeAttachment: () => unknown;
}

export interface DurableObjectStateLike {
  storage: DurableObjectStorageLike;
  acceptWebSocket: (ws: WebSocket, tags?: string[]) => void;
  getWebSockets: (tag?: string) => CfWebSocket[];
  blockConcurrencyWhile: <T>(fn: () => Promise<T>) => Promise<T>;
}

export interface Env {
  ASSETS: WorkerFetcher;
  WATCH_PARTY_ROOM: DurableObjectNamespaceLike;
  /** Optional comma-separated allowed origins when hosting frontend separately on Cloudflare Pages */
  ALLOWED_ORIGIN?: string;
  /** Empty-room cleanup TTL in milliseconds (default 600000 = 10 min) */
  ROOM_TTL_MS?: string;
}

export interface WsEnvelope {
  event: string;
  payload?: unknown;
  ackId?: string;
}
