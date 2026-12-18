import type {
  ChatMessage,
  LayoutMode,
  PlaybackState,
  RoomState,
  RoomUser,
  StreamItem,
  StreamPlatform,
} from '../src/types/watchParty';
import {
  addStreamToList,
  claimHostInRoom,
  removeStreamFromList,
  replaceStreamInList,
  resolveHostAfterLeave,
  swapStreamsInList,
  toggleKickSourceInList,
} from '../src/utils/roomState';
import {
  createStreamId,
  getDefaultStreams,
  isValidLayout,
  parseStreamInput,
  sanitizeRoomId,
  sanitizeText,
  sanitizeUserName,
} from '../src/utils/streamParser';
import type { CfWebSocket, DurableObjectStateLike, Env, WsEnvelope } from './types';

const MAX_MESSAGES = 200;
const DEFAULT_ROOM_TTL_MS = 10 * 60 * 1000;
const ROOM_STORAGE_KEY = 'room_state';

/**
 * Cloudflare Durable Object representing one isolated watch party room.
 * Uses the WebSocket Hibernation API so idle rooms incur minimal billing while
 * preserving chat, stream lineup, host ownership, and real-time sync globally.
 */
export class WatchPartyRoom {
  private readonly ctx: DurableObjectStateLike;
  private readonly env: Env;
  private room: RoomState | null = null;

  constructor(ctx: DurableObjectStateLike, env: Env) {
    this.ctx = ctx;
    this.env = env;
    this.ctx.blockConcurrencyWhile(async () => {
      const saved = await this.ctx.storage.get<RoomState>(ROOM_STORAGE_KEY);
      if (saved) {
        this.room = saved;
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    // WebSocket upgrade for live watch party clients
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      // Type-safe access to Cloudflare Workers WebSocketPair global
      const WsPair = (globalThis as unknown as {
        WebSocketPair: new () => { 0: WebSocket; 1: WebSocket };
      }).WebSocketPair;

      const pair = new WsPair();
      const client = pair[0];
      const server = pair[1] as CfWebSocket;

      const userId = crypto.randomUUID();
      this.ctx.acceptWebSocket(server, [userId]);
      server.serializeAttachment({ userId });

      const initResponse = {
        status: 101,
        webSocket: client,
      } as unknown as ResponseInit;
      return new Response(null, initResponse);
    }

    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  async webSocketMessage(ws: CfWebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    if (typeof rawMessage !== 'string') return;
    let envelope: WsEnvelope;
    try {
      envelope = JSON.parse(rawMessage) as WsEnvelope;
    } catch {
      return;
    }
    if (!envelope || typeof envelope.event !== 'string') return;

    const attachment = (ws.deserializeAttachment() as { userId?: string } | null) ?? {};
    const socketId = attachment.userId;
    if (!socketId) return;

    const payload = (envelope.payload ?? {}) as Record<string, unknown>;
    const sendAck = (res: unknown) => {
      if (envelope.ackId) {
        this.sendTo(ws, 'ack', { ackId: envelope.ackId, result: res });
      }
    };

    switch (envelope.event) {
      case 'room:join': {
        await this.ctx.storage.deleteAlarm();
        const safeRoomId = sanitizeRoomId(String(payload.roomId ?? 'lobby'));
        const safeName = sanitizeUserName(String(payload.userName ?? 'Viewer'));
        const now = Date.now();

        if (!this.room) {
          const incomingStreams = this.sanitizeIncomingStreams(
            payload.initialStreams as StreamItem[] | undefined
          );
          const streams = incomingStreams.length > 0 ? incomingStreams : getDefaultStreams();
          const requestedLayout = payload.initialLayout as LayoutMode | undefined;
          this.room = {
            roomId: safeRoomId,
            layout: isValidLayout(requestedLayout) ? requestedLayout : 'split',
            focusedStreamId: streams[0]?.id ?? null,
            streams,
            hostId: null,
            users: [],
            messages: [],
            playback: {},
            lastActiveAt: now,
          };
        }

        // Sync active sockets cleanly before registering
        this.pruneDisconnectedUsers();

        const existing = this.room.users.find((u) => u.id === socketId);
        let user: RoomUser;
        let systemMessage: ChatMessage;

        if (existing) {
          existing.name = safeName;
          user = existing;
          systemMessage = this.appendMessage(this.room, {
            kind: 'system',
            senderName: 'System',
            text: `${safeName} reconnected.`,
            timestamp: now,
          });
        } else {
          const isHost = this.room.hostId === null || this.room.users.length === 0;
          user = { id: socketId, name: safeName, joinedAt: now, isHost };
          if (isHost) this.room.hostId = socketId;
          this.room.users.push(user);
          systemMessage = this.appendMessage(this.room, {
            kind: 'system',
            senderName: 'System',
            text: isHost
              ? `${safeName} joined and is now the host.`
              : `${safeName} joined the watch party.`,
            timestamp: now,
          });
        }

        this.room.lastActiveAt = now;
        await this.persist();
        this.sendTo(ws, 'room:state', { room: this.room, selfId: user.id });
        this.broadcast('room:presence', { users: this.room.users, hostId: this.room.hostId }, ws);
        this.broadcast('chat:message', systemMessage, ws);
        return;
      }

      case 'user:rename': {
        if (!this.room) return;
        const user = this.room.users.find((u) => u.id === socketId);
        if (!user) return;
        const nextName = sanitizeUserName(String(payload.name ?? ''));
        if (nextName === user.name) return;
        const prev = user.name;
        user.name = nextName;
        const msg = this.appendMessage(this.room, {
          kind: 'system',
          senderName: 'System',
          text: `${prev} is now known as ${nextName}.`,
          timestamp: Date.now(),
        });
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('room:presence', { users: this.room.users, hostId: this.room.hostId });
        this.broadcast('chat:message', msg);
        return;
      }

      case 'room:claimHost': {
        if (!this.room || this.room.hostId === socketId) return;
        const next = claimHostInRoom(this.room.users, socketId);
        if (!next.changed) return;
        this.room.users = next.users;
        this.room.hostId = next.hostId;
        const user = this.room.users.find((u) => u.id === socketId)!;
        const msg = this.appendMessage(this.room, {
          kind: 'system',
          senderName: 'System',
          text: `${user.name} claimed host control.`,
          timestamp: Date.now(),
        });
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('room:presence', { users: this.room.users, hostId: this.room.hostId });
        this.broadcast('chat:message', msg);
        return;
      }

      case 'chat:send': {
        if (!this.room) return;
        const user = this.room.users.find((u) => u.id === socketId);
        const text = sanitizeText(String(payload.text ?? ''), 500);
        if (!user || !text) return;
        const msg = this.appendMessage(this.room, {
          kind: 'user',
          senderId: user.id,
          senderName: user.name,
          text,
          timestamp: Date.now(),
        });
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('chat:message', msg);
        return;
      }

      case 'stream:add': {
        if (!this.room) {
          sendAck({ ok: false, reason: 'Join a room first.' });
          return;
        }
        const user = this.room.users.find((u) => u.id === socketId);
        if (!user) return;
        const parsed = parseStreamInput(
          String(payload.input ?? ''),
          payload.platformHint as StreamPlatform | undefined
        );
        if (!parsed) {
          sendAck({ ok: false, reason: 'Paste a valid YouTube URL/video ID or Kick URL/username.' });
          return;
        }
        const item: StreamItem = {
          id: createStreamId(parsed.platform, parsed.channelId),
          platform: parsed.platform,
          channelId: parsed.channelId,
          title: parsed.title,
          kickSource: parsed.platform === 'kick' ? 'official' : undefined,
        };
        const result = addStreamToList(this.room.streams, item);
        if (!result.added) {
          sendAck({ ok: false, reason: result.reason });
          return;
        }
        this.room.streams = result.streams;
        const msg = this.appendMessage(this.room, {
          kind: 'system',
          senderName: 'System',
          text: `${user.name} added ${item.platform === 'kick' ? 'Kick' : 'YouTube'}: ${item.title}.`,
          timestamp: Date.now(),
        });
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('room:streams', {
          streams: this.room.streams,
          focusedStreamId: this.room.focusedStreamId,
          layout: this.room.layout,
        });
        this.broadcast('chat:message', msg);
        sendAck({ ok: true });
        return;
      }

      case 'stream:remove': {
        if (!this.room) return;
        const streamId = String(payload.streamId ?? '');
        const user = this.room.users.find((u) => u.id === socketId);
        const target = this.room.streams.find((s) => s.id === streamId);
        if (!user || !target || this.room.streams.length <= 1) return;
        const next = removeStreamFromList(this.room.streams, streamId, this.room.focusedStreamId);
        this.room.streams = next.streams;
        this.room.focusedStreamId = next.focusedStreamId;
        delete this.room.playback[streamId];
        const msg = this.appendMessage(this.room, {
          kind: 'system',
          senderName: 'System',
          text: `${user.name} removed ${target.title}.`,
          timestamp: Date.now(),
        });
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('room:streams', {
          streams: this.room.streams,
          focusedStreamId: this.room.focusedStreamId,
          layout: this.room.layout,
        });
        this.broadcast('chat:message', msg);
        return;
      }

      case 'stream:replace': {
        if (!this.room) {
          sendAck({ ok: false, reason: 'Join a room first.' });
          return;
        }
        const streamId = String(payload.streamId ?? '');
        const user = this.room.users.find((u) => u.id === socketId);
        const target = this.room.streams.find((s) => s.id === streamId);
        if (!user || !target) {
          sendAck({ ok: false, reason: 'Stream tile not found.' });
          return;
        }
        const parsed = parseStreamInput(
          String(payload.input ?? ''),
          payload.platformHint as StreamPlatform | undefined
        );
        if (!parsed) {
          sendAck({ ok: false, reason: 'Paste a valid YouTube URL/video ID or Kick URL/username.' });
          return;
        }
        this.room.streams = replaceStreamInList(this.room.streams, streamId, parsed);
        delete this.room.playback[streamId];
        const msg = this.appendMessage(this.room, {
          kind: 'system',
          senderName: 'System',
          text: `${user.name} switched stream to ${parsed.platform === 'kick' ? 'Kick' : 'YouTube'}: ${parsed.title}.`,
          timestamp: Date.now(),
        });
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('room:streams', {
          streams: this.room.streams,
          focusedStreamId: this.room.focusedStreamId,
          layout: this.room.layout,
        });
        this.broadcast('chat:message', msg);
        sendAck({ ok: true });
        return;
      }

      case 'stream:swap': {
        if (!this.room) return;
        const indexA = Number.isInteger(payload.indexA) ? Number(payload.indexA) : 0;
        const indexB = Number.isInteger(payload.indexB) ? Number(payload.indexB) : 1;
        this.room.streams = swapStreamsInList(this.room.streams, indexA, indexB);
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('room:streams', {
          streams: this.room.streams,
          focusedStreamId: this.room.focusedStreamId,
          layout: this.room.layout,
        });
        return;
      }

      case 'stream:toggleKickSource': {
        if (!this.room) return;
        this.room.streams = toggleKickSourceInList(
          this.room.streams,
          String(payload.streamId ?? '')
        );
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('room:streams', {
          streams: this.room.streams,
          focusedStreamId: this.room.focusedStreamId,
          layout: this.room.layout,
        });
        return;
      }

      case 'layout:update': {
        if (!this.room) return;
        const nextLayout = payload.layout as LayoutMode;
        if (isValidLayout(nextLayout)) {
          this.room.layout = nextLayout;
        }
        if (payload.focusedStreamId !== undefined) {
          const fid = payload.focusedStreamId ? String(payload.focusedStreamId) : null;
          this.room.focusedStreamId =
            fid && this.room.streams.some((s) => s.id === fid)
              ? fid
              : (this.room.streams[0]?.id ?? null);
        }
        this.room.lastActiveAt = Date.now();
        await this.persist();
        this.broadcast('room:streams', {
          streams: this.room.streams,
          focusedStreamId: this.room.focusedStreamId,
          layout: this.room.layout,
        });
        return;
      }

      case 'player:sync':
      case 'player:heartbeat': {
        if (!this.room || this.room.hostId !== socketId) return;
        const streamId = String(payload.streamId ?? '');
        const currentTime = Number(payload.currentTime);
        const state = payload.state as PlaybackState['state'];
        if (!this.room.streams.some((s) => s.id === streamId)) return;
        if (!Number.isFinite(currentTime) || currentTime < 0) return;
        if (!['playing', 'paused', 'buffering', 'ended'].includes(state)) return;

        const update: PlaybackState = {
          streamId,
          state,
          currentTime,
          updatedAt: Date.now(),
        };
        this.room.playback[streamId] = update;
        this.room.lastActiveAt = Date.now();
        // Do not write every 3s heartbeat to disk storage; keep durable writes economical.
        this.broadcast(envelope.event, update, ws);
        return;
      }
    }
  }

  async webSocketClose(ws: CfWebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  async alarm(): Promise<void> {
    if (!this.room || this.room.users.length === 0) {
      this.room = null;
      await this.ctx.storage.deleteAll();
    }
  }

  private async handleDisconnect(ws: CfWebSocket): Promise<void> {
    if (!this.room) return;
    const attachment = (ws.deserializeAttachment() as { userId?: string } | null) ?? {};
    const socketId = attachment.userId;
    if (!socketId) return;

    const leaving = this.room.users.find((u) => u.id === socketId);
    const prevHostId = this.room.hostId;
    const next = resolveHostAfterLeave(this.room.users, socketId, this.room.hostId);
    this.room.users = next.users;
    this.room.hostId = next.hostId;
    this.room.lastActiveAt = Date.now();

    if (leaving) {
      let text = `${leaving.name} left the party.`;
      if (prevHostId === leaving.id && next.hostId) {
        const newHost = this.room.users.find((u) => u.id === next.hostId);
        text = `${leaving.name} left. ${newHost?.name ?? 'A viewer'} is now the host.`;
      }
      const msg = this.appendMessage(this.room, {
        kind: 'system',
        senderName: 'System',
        text,
        timestamp: Date.now(),
      });
      this.broadcast('chat:message', msg, ws);
    }

    this.broadcast('room:presence', { users: this.room.users, hostId: this.room.hostId }, ws);
    await this.persist();

    if (this.room.users.length === 0) {
      const ttl = Number(this.env.ROOM_TTL_MS) || DEFAULT_ROOM_TTL_MS;
      await this.ctx.storage.setAlarm(Date.now() + Math.max(60_000, ttl));
    }
  }

  private pruneDisconnectedUsers(): void {
    if (!this.room) return;
    const activeIds = new Set<string>();
    for (const sock of this.ctx.getWebSockets()) {
      const att = (sock.deserializeAttachment() as { userId?: string } | null) ?? {};
      if (att.userId) activeIds.add(att.userId);
    }
    this.room.users = this.room.users.filter((u) => activeIds.has(u.id));
    if (this.room.hostId && !activeIds.has(this.room.hostId)) {
      this.room.hostId = this.room.users[0]?.id ?? null;
      this.room.users = this.room.users.map((u) => ({
        ...u,
        isHost: u.id === this.room?.hostId,
      }));
    }
  }

  private appendMessage(room: RoomState, input: Omit<ChatMessage, 'id'>): ChatMessage {
    const msg: ChatMessage = {
      ...input,
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    room.messages.push(msg);
    if (room.messages.length > MAX_MESSAGES) {
      room.messages.splice(0, room.messages.length - MAX_MESSAGES);
    }
    return msg;
  }

  private sanitizeIncomingStreams(streams?: StreamItem[]): StreamItem[] {
    if (!Array.isArray(streams)) return [];
    const safe: StreamItem[] = [];
    for (const s of streams) {
      if (safe.length >= 6) break;
      if (!s || (s.platform !== 'kick' && s.platform !== 'youtube')) continue;
      const parsed = parseStreamInput(s.channelId, s.platform);
      if (!parsed) continue;
      if (safe.some((x) => x.platform === parsed.platform && x.channelId === parsed.channelId)) continue;
      safe.push({
        id: createStreamId(parsed.platform, parsed.channelId, String(safe.length)),
        platform: parsed.platform,
        channelId: parsed.channelId,
        title: sanitizeText(s.title || parsed.title, 60) || parsed.title,
        kickSource:
          parsed.platform === 'kick'
            ? s.kickSource === 'fallback'
              ? 'fallback'
              : 'official'
            : undefined,
      });
    }
    return safe;
  }

  private sendTo(ws: WebSocket, event: string, payload: unknown): void {
    try {
      ws.send(JSON.stringify({ event, payload }));
    } catch {
      // Ignore send errors on closing sockets
    }
  }

  private broadcast(event: string, payload: unknown, except?: WebSocket): void {
    const data = JSON.stringify({ event, payload });
    for (const sock of this.ctx.getWebSockets()) {
      if (except && sock === except) continue;
      try {
        sock.send(data);
      } catch {
        // Ignore stale socket writes
      }
    }
  }

  private async persist(): Promise<void> {
    if (this.room) {
      await this.ctx.storage.put(ROOM_STORAGE_KEY, this.room);
    }
  }
}
