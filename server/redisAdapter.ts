import type { Server as SocketIOServer } from 'socket.io';

export interface RedisAdapterStatus {
  enabled: boolean;
  mode: 'memory' | 'redis';
  detail?: string;
}

/**
 * Optional Redis Pub/Sub adapter hook for horizontal Socket.io scaling.
 * To enable in production:
 *   1. npm install @socket.io/redis-adapter redis
 *   2. Set REDIS_URL=redis://... in environment variables
 */
export async function attachOptionalRedisAdapter(
  io: SocketIOServer
): Promise<RedisAdapterStatus> {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) {
    return { enabled: false, mode: 'memory' };
  }

  try {
    // Dynamic imports keep single-instance deployments zero-dependency.
    const redisAdapterPkg = '@socket.io/redis-adapter';
    const redisPkg = 'redis';
    const [{ createAdapter }, { createClient }] = await Promise.all([
      import(/* @vite-ignore */ redisAdapterPkg),
      import(/* @vite-ignore */ redisPkg),
    ]);

    const pubClient = createClient({ url: redisUrl });
    const subClient = pubClient.duplicate();

    pubClient.on('error', (err: Error) => {
      console.error('[Redis pubClient error]', err.message);
    });
    subClient.on('error', (err: Error) => {
      console.error('[Redis subClient error]', err.message);
    });

    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    console.log('[Socket.io] Redis Pub/Sub adapter connected.');
    return { enabled: true, mode: 'redis' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `[Socket.io] REDIS_URL provided, but Redis adapter could not initialize (${message}). Falling back to single-instance memory adapter.`
    );
    return { enabled: false, mode: 'memory', detail: message };
  }
}
