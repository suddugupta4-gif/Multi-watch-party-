import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import { attachOptionalRedisAdapter } from './server/redisAdapter';
import { RoomStore } from './server/roomStore';
import type { LayoutMode, PlaybackState, StreamItem } from './src/types/watchParty';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: (_origin, callback) => {
        callback(null, true);
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  const redisStatus = await attachOptionalRedisAdapter(io);
  const roomStore = new RoomStore();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: roomStore.getRoomCount(),
      adapter: redisStatus.mode,
      apiKeyRequired: false,
    });
  });

  // --- Socket.io Watch Party Sync ---
  io.on('connection', (socket) => {
    socket.on(
      'room:join',
      (payload: {
        roomId: string;
        userName?: string;
        initialStreams?: StreamItem[];
        initialLayout?: LayoutMode;
      }) => {
        const previous = roomStore.leaveRoom(socket.id);
        if (previous && previous.room) {
          socket.leave(previous.roomId);
          io.to(previous.roomId).emit('room:presence', {
            users: previous.room.users,
            hostId: previous.room.hostId,
          });
          if (previous.systemMessage) {
            io.to(previous.roomId).emit('chat:message', previous.systemMessage);
          }
        }

        const { room, user, systemMessage } = roomStore.joinRoom({
          socketId: socket.id,
          roomId: payload?.roomId,
          userName: payload?.userName,
          initialStreams: payload?.initialStreams,
          initialLayout: payload?.initialLayout,
        });

        socket.join(room.roomId);
        socket.emit('room:state', { room, selfId: user.id });
        socket.to(room.roomId).emit('room:presence', {
          users: room.users,
          hostId: room.hostId,
        });
        socket.to(room.roomId).emit('chat:message', systemMessage);
      }
    );

    socket.on('user:rename', (payload: { name: string }) => {
      const result = roomStore.renameUser(socket.id, payload?.name);
      if (!result) return;
      io.to(result.room.roomId).emit('room:presence', {
        users: result.room.users,
        hostId: result.room.hostId,
      });
      io.to(result.room.roomId).emit('chat:message', result.systemMessage);
    });

    socket.on('room:claimHost', () => {
      const result = roomStore.claimHost(socket.id);
      if (!result) return;
      io.to(result.room.roomId).emit('room:presence', {
        users: result.room.users,
        hostId: result.room.hostId,
      });
      io.to(result.room.roomId).emit('chat:message', result.systemMessage);
    });

    socket.on('chat:send', (payload: { text: string }) => {
      const result = roomStore.addUserMessage(socket.id, payload?.text);
      if (!result) return;
      io.to(result.room.roomId).emit('chat:message', result.message);
    });

    socket.on(
      'stream:add',
      (
        payload: { input: string; platformHint?: 'kick' | 'youtube' },
        ack?: (res: { ok: boolean; reason?: string }) => void
      ) => {
        const result = roomStore.addStream(socket.id, payload?.input, payload?.platformHint);
        if (!result) {
          ack?.({ ok: false, reason: 'Join a room first.' });
          return;
        }
        if (!result.added) {
          ack?.({ ok: false, reason: result.reason });
          return;
        }
        io.to(result.room.roomId).emit('room:streams', {
          streams: result.room.streams,
          focusedStreamId: result.room.focusedStreamId,
          layout: result.room.layout,
        });
        if (result.systemMessage) {
          io.to(result.room.roomId).emit('chat:message', result.systemMessage);
        }
        ack?.({ ok: true });
      }
    );

    socket.on('stream:remove', (payload: { streamId: string }) => {
      const result = roomStore.removeStream(socket.id, payload?.streamId);
      if (!result || !result.removed) return;
      io.to(result.room.roomId).emit('room:streams', {
        streams: result.room.streams,
        focusedStreamId: result.room.focusedStreamId,
        layout: result.room.layout,
      });
      if (result.systemMessage) {
        io.to(result.room.roomId).emit('chat:message', result.systemMessage);
      }
    });

    socket.on(
      'stream:replace',
      (
        payload: { streamId: string; input: string; platformHint?: 'kick' | 'youtube' },
        ack?: (res: { ok: boolean; reason?: string }) => void
      ) => {
        const result = roomStore.replaceStream(
          socket.id,
          payload?.streamId,
          payload?.input,
          payload?.platformHint
        );
        if (!result) {
          ack?.({ ok: false, reason: 'Join a room first.' });
          return;
        }
        if (!result.replaced) {
          ack?.({ ok: false, reason: result.reason });
          return;
        }
        io.to(result.room.roomId).emit('room:streams', {
          streams: result.room.streams,
          focusedStreamId: result.room.focusedStreamId,
          layout: result.room.layout,
        });
        if (result.systemMessage) {
          io.to(result.room.roomId).emit('chat:message', result.systemMessage);
        }
        ack?.({ ok: true });
      }
    );

    socket.on('stream:swap', (payload?: { indexA?: number; indexB?: number }) => {
      const room = roomStore.swapStreams(socket.id, payload?.indexA ?? 0, payload?.indexB ?? 1);
      if (!room) return;
      io.to(room.roomId).emit('room:streams', {
        streams: room.streams,
        focusedStreamId: room.focusedStreamId,
        layout: room.layout,
      });
    });

    socket.on('stream:toggleKickSource', (payload: { streamId: string }) => {
      const room = roomStore.toggleKickSource(socket.id, payload?.streamId);
      if (!room) return;
      io.to(room.roomId).emit('room:streams', {
        streams: room.streams,
        focusedStreamId: room.focusedStreamId,
        layout: room.layout,
      });
    });

    socket.on('layout:update', (payload: { layout: LayoutMode; focusedStreamId?: string | null }) => {
      const room = roomStore.setLayout(socket.id, payload?.layout, payload?.focusedStreamId);
      if (!room) return;
      io.to(room.roomId).emit('room:streams', {
        streams: room.streams,
        focusedStreamId: room.focusedStreamId,
        layout: room.layout,
      });
    });

    // Host YouTube playback sync + 3s heartbeat anti-drift broadcast
    socket.on('player:sync', (payload: Omit<PlaybackState, 'updatedAt'>) => {
      const room = roomStore.updatePlayback(socket.id, payload);
      if (!room) return;
      socket.to(room.roomId).emit('player:sync', room.playback[payload.streamId]);
    });

    socket.on('player:heartbeat', (payload: Omit<PlaybackState, 'updatedAt'>) => {
      const room = roomStore.updatePlayback(socket.id, payload);
      if (!room) return;
      socket.to(room.roomId).emit('player:heartbeat', room.playback[payload.streamId]);
    });

    socket.on('disconnect', () => {
      const result = roomStore.leaveRoom(socket.id);
      if (!result || !result.room) return;
      io.to(result.roomId).emit('room:presence', {
        users: result.room.users,
        hostId: result.room.hostId,
      });
      if (result.systemMessage) {
        io.to(result.roomId).emit('chat:message', result.systemMessage);
      }
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`DualCast server running at http://localhost:${PORT} (adapter: ${redisStatus.mode}, zero external APIs)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DualCast server:', err);
  process.exit(1);
});
