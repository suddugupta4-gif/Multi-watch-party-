import type {
  ChatMessage,
  LayoutMode,
  PlaybackState,
  RoomState,
  RoomUser,
  StreamItem,
} from '../src/types/watchParty';
import {
  addStreamToList,
  claimHostInRoom,
  isRoomExpired,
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

const MAX_MESSAGES_PER_ROOM = 200;
const DEFAULT_ROOM_TTL_MS = 10 * 60 * 1000; // 10 minutes empty room TTL

export class RoomStore {
  private rooms = new Map<string, RoomState>();
  private socketToRoom = new Map<string, string>();
  private cleanupTimer: ReturnType<typeof setInterval>;
  private readonly ttlMs: number;

  constructor(ttlMs = Number(process.env.ROOM_TTL_MS) || DEFAULT_ROOM_TTL_MS) {
    this.ttlMs = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : DEFAULT_ROOM_TTL_MS;
    this.cleanupTimer = setInterval(() => this.pruneExpiredRooms(), 60_000);
    if (typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  public getRoom(roomId: string): RoomState | undefined {
    return this.rooms.get(sanitizeRoomId(roomId));
  }

  public getRoomForSocket(socketId: string): RoomState | undefined {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return undefined;
    return this.rooms.get(roomId);
  }

  public joinRoom(payload: {
    socketId: string;
    roomId: string;
    userName?: string;
    initialStreams?: StreamItem[];
    initialLayout?: LayoutMode;
  }): { room: RoomState; user: RoomUser; systemMessage: ChatMessage } {
    const safeRoomId = sanitizeRoomId(payload.roomId);
    const safeName = sanitizeUserName(payload.userName);
    const now = Date.now();

    let room = this.rooms.get(safeRoomId);
    if (!room) {
      const sanitizedStreams = this.sanitizeIncomingStreams(payload.initialStreams);
      const streams = sanitizedStreams.length > 0 ? sanitizedStreams : getDefaultStreams();
      room = {
        roomId: safeRoomId,
        layout: isValidLayout(payload.initialLayout) ? payload.initialLayout : 'split',
        focusedStreamId: streams[0]?.id ?? null,
        streams,
        hostId: null,
        users: [],
        messages: [],
        playback: {},
        lastActiveAt: now,
      };
      this.rooms.set(safeRoomId, room);
    }

    // Avoid duplicate entry if same socket rejoins
    const existing = room.users.find((u) => u.id === payload.socketId);
    if (existing) {
      existing.name = safeName;
      room.lastActiveAt = now;
      this.socketToRoom.set(payload.socketId, safeRoomId);
      const msg = this.appendMessage(room, {
        kind: 'system',
        senderName: 'System',
        text: `${safeName} reconnected.`,
        timestamp: now,
      });
      return { room, user: existing, systemMessage: msg };
    }

    const isHost = room.hostId === null || room.users.length === 0;
    const user: RoomUser = {
      id: payload.socketId,
      name: safeName,
      joinedAt: now,
      isHost,
    };

    if (isHost) {
      room.hostId = user.id;
    }
    room.users.push(user);
    room.lastActiveAt = now;
    this.socketToRoom.set(payload.socketId, safeRoomId);

    const systemMessage = this.appendMessage(room, {
      kind: 'system',
      senderName: 'System',
      text: isHost ? `${safeName} joined and is now the host.` : `${safeName} joined the watch party.`,
      timestamp: now,
    });

    return { room, user, systemMessage };
  }

  public leaveRoom(socketId: string): {
    roomId: string;
    room: RoomState | null;
    leavingUser: RoomUser | null;
    systemMessage: ChatMessage | null;
    newHost: RoomUser | null;
  } | null {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return null;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(roomId);
    if (!room) return null;

    const leavingUser = room.users.find((u) => u.id === socketId) ?? null;
    const previousHostId = room.hostId;
    const next = resolveHostAfterLeave(room.users, socketId, room.hostId);
    room.users = next.users;
    room.hostId = next.hostId;
    room.lastActiveAt = Date.now();

    let systemMessage: ChatMessage | null = null;
    let newHost: RoomUser | null = null;
    if (leavingUser) {
      if (previousHostId === leavingUser.id && next.hostId) {
        newHost = room.users.find((u) => u.id === next.hostId) ?? null;
        systemMessage = this.appendMessage(room, {
          kind: 'system',
          senderName: 'System',
          text: `${leavingUser.name} left. ${newHost?.name ?? 'A viewer'} is now the host.`,
          timestamp: Date.now(),
        });
      } else {
        systemMessage = this.appendMessage(room, {
          kind: 'system',
          senderName: 'System',
          text: `${leavingUser.name} left the party.`,
          timestamp: Date.now(),
        });
      }
    }

    return { roomId, room, leavingUser, systemMessage, newHost };
  }

  public renameUser(socketId: string, rawName: string): {
    room: RoomState;
    user: RoomUser;
    systemMessage: ChatMessage;
  } | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const user = room.users.find((u) => u.id === socketId);
    if (!user) return null;

    const prevName = user.name;
    const nextName = sanitizeUserName(rawName);
    if (prevName === nextName) return null;

    user.name = nextName;
    room.lastActiveAt = Date.now();
    const systemMessage = this.appendMessage(room, {
      kind: 'system',
      senderName: 'System',
      text: `${prevName} is now known as ${nextName}.`,
      timestamp: Date.now(),
    });
    return { room, user, systemMessage };
  }

  public claimHost(socketId: string): {
    room: RoomState;
    user: RoomUser;
    systemMessage: ChatMessage;
  } | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    if (room.hostId === socketId) return null;

    const next = claimHostInRoom(room.users, socketId);
    if (!next.changed) return null;
    room.users = next.users;
    room.hostId = next.hostId;
    room.lastActiveAt = Date.now();

    const user = room.users.find((u) => u.id === socketId)!;
    const systemMessage = this.appendMessage(room, {
      kind: 'system',
      senderName: 'System',
      text: `${user.name} claimed host control.`,
      timestamp: Date.now(),
    });
    return { room, user, systemMessage };
  }

  public addUserMessage(socketId: string, rawText: string): {
    room: RoomState;
    message: ChatMessage;
  } | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const user = room.users.find((u) => u.id === socketId);
    if (!user) return null;
    const text = sanitizeText(rawText, 500);
    if (!text) return null;

    room.lastActiveAt = Date.now();
    const message = this.appendMessage(room, {
      kind: 'user',
      senderId: user.id,
      senderName: user.name,
      text,
      timestamp: Date.now(),
    });
    return { room, message };
  }

  public appendAiMessage(roomId: string, text: string, isError = false): ChatMessage | null {
    const room = this.getRoom(roomId);
    if (!room) return null;
    room.lastActiveAt = Date.now();
    return this.appendMessage(room, {
      kind: 'ai',
      senderName: 'Gemini',
      text: sanitizeText(text, 2500),
      timestamp: Date.now(),
      isError,
    });
  }

  public addStream(socketId: string, rawInput: string, platformHint?: 'kick' | 'youtube'): {
    room: RoomState;
    added: boolean;
    reason?: string;
    systemMessage?: ChatMessage;
  } | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const user = room.users.find((u) => u.id === socketId);
    if (!user) return null;

    const parsed = parseStreamInput(rawInput, platformHint);
    if (!parsed) {
      return {
        room,
        added: false,
        reason: 'Paste a valid YouTube URL/video ID or Kick URL/username.',
      };
    }

    const item: StreamItem = {
      id: createStreamId(parsed.platform, parsed.channelId),
      platform: parsed.platform,
      channelId: parsed.channelId,
      title: parsed.title,
      kickSource: parsed.platform === 'kick' ? 'official' : undefined,
    };

    const result = addStreamToList(room.streams, item);
    if (!result.added) {
      return { room, added: false, reason: result.reason };
    }

    room.streams = result.streams;
    room.lastActiveAt = Date.now();
    const systemMessage = this.appendMessage(room, {
      kind: 'system',
      senderName: 'System',
      text: `${user.name} added ${item.platform === 'kick' ? 'Kick' : 'YouTube'}: ${item.title}.`,
      timestamp: Date.now(),
    });
    return { room, added: true, systemMessage };
  }

  public removeStream(socketId: string, streamId: string): {
    room: RoomState;
    removed: boolean;
    systemMessage?: ChatMessage;
  } | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const user = room.users.find((u) => u.id === socketId);
    const target = room.streams.find((s) => s.id === streamId);
    if (!user || !target || room.streams.length <= 1) {
      return { room, removed: false };
    }

    const result = removeStreamFromList(room.streams, streamId, room.focusedStreamId);
    room.streams = result.streams;
    room.focusedStreamId = result.focusedStreamId;
    delete room.playback[streamId];
    room.lastActiveAt = Date.now();

    const systemMessage = this.appendMessage(room, {
      kind: 'system',
      senderName: 'System',
      text: `${user.name} removed ${target.title}.`,
      timestamp: Date.now(),
    });
    return { room, removed: true, systemMessage };
  }

  public replaceStream(
    socketId: string,
    streamId: string,
    rawInput: string,
    platformHint?: 'kick' | 'youtube'
  ): {
    room: RoomState;
    replaced: boolean;
    reason?: string;
    systemMessage?: ChatMessage;
  } | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const user = room.users.find((u) => u.id === socketId);
    const target = room.streams.find((s) => s.id === streamId);
    if (!user || !target) return { room, replaced: false, reason: 'Stream tile not found.' };

    const parsed = parseStreamInput(rawInput, platformHint);
    if (!parsed) {
      return {
        room,
        replaced: false,
        reason: 'Paste a valid YouTube URL/video ID or Kick URL/username.',
      };
    }

    room.streams = replaceStreamInList(room.streams, streamId, parsed);
    delete room.playback[streamId];
    room.lastActiveAt = Date.now();

    const systemMessage = this.appendMessage(room, {
      kind: 'system',
      senderName: 'System',
      text: `${user.name} switched stream to ${parsed.platform === 'kick' ? 'Kick' : 'YouTube'}: ${parsed.title}.`,
      timestamp: Date.now(),
    });
    return { room, replaced: true, systemMessage };
  }

  public swapStreams(socketId: string, indexA = 0, indexB = 1): RoomState | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    room.streams = swapStreamsInList(room.streams, indexA, indexB);
    room.lastActiveAt = Date.now();
    return room;
  }

  public toggleKickSource(socketId: string, streamId: string): RoomState | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    room.streams = toggleKickSourceInList(room.streams, streamId);
    room.lastActiveAt = Date.now();
    return room;
  }

  public setLayout(socketId: string, layout: LayoutMode, focusedStreamId?: string | null): RoomState | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    if (isValidLayout(layout)) {
      room.layout = layout;
    }
    if (focusedStreamId !== undefined) {
      const exists = focusedStreamId && room.streams.some((s) => s.id === focusedStreamId);
      room.focusedStreamId = exists ? focusedStreamId : (room.streams[0]?.id ?? null);
    }
    room.lastActiveAt = Date.now();
    return room;
  }

  public updatePlayback(socketId: string, playback: Omit<PlaybackState, 'updatedAt'>): RoomState | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    // Only the room host broadcasts authoritative playback sync
    if (room.hostId !== socketId) return null;
    if (!room.streams.some((s) => s.id === playback.streamId)) return null;
    if (!Number.isFinite(playback.currentTime) || playback.currentTime < 0) return null;

    room.playback[playback.streamId] = {
      streamId: playback.streamId,
      state: playback.state,
      currentTime: playback.currentTime,
      updatedAt: Date.now(),
    };
    room.lastActiveAt = Date.now();
    return room;
  }

  public pruneExpiredRooms(): number {
    const now = Date.now();
    let removed = 0;
    for (const [roomId, room] of this.rooms.entries()) {
      if (isRoomExpired(room, now, this.ttlMs)) {
        this.rooms.delete(roomId);
        removed++;
      }
    }
    return removed;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public dispose(): void {
    clearInterval(this.cleanupTimer);
  }

  private appendMessage(room: RoomState, input: Omit<ChatMessage, 'id'>): ChatMessage {
    const msg: ChatMessage = {
      ...input,
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    room.messages.push(msg);
    if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
      room.messages.splice(0, room.messages.length - MAX_MESSAGES_PER_ROOM);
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
        kickSource: parsed.platform === 'kick' ? (s.kickSource === 'fallback' ? 'fallback' : 'official') : undefined,
      });
    }
    return safe;
  }
}
