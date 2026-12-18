export type StreamPlatform = 'kick' | 'youtube';

export type LayoutMode = 'split' | 'grid' | 'focus';

export type KickSourceMode = 'official' | 'fallback';

export type ChatTab = 'party' | 'kick' | 'youtube';

export interface StreamItem {
  id: string;
  platform: StreamPlatform;
  /** YouTube 11-char video ID or Kick lowercase username */
  channelId: string;
  title: string;
  /** Kick embed source toggle: 'official' -> player.kick.com, 'fallback' -> player.kick.cx */
  kickSource?: KickSourceMode;
  /** Optional custom HLS/VOD extractor endpoint hook for future Kick VOD sync */
  hlsExtractorUrl?: string;
}

export interface RoomUser {
  id: string;
  name: string;
  joinedAt: number;
  isHost: boolean;
}

export type ChatMessageKind = 'user' | 'system' | 'ai';

export interface ChatMessage {
  id: string;
  kind: ChatMessageKind;
  senderId?: string;
  senderName: string;
  text: string;
  timestamp: number;
  isStreaming?: boolean;
  isError?: boolean;
}

export interface PlaybackState {
  streamId: string;
  state: 'playing' | 'paused' | 'buffering' | 'ended';
  currentTime: number;
  updatedAt: number;
}

export interface RoomState {
  roomId: string;
  layout: LayoutMode;
  focusedStreamId: string | null;
  streams: StreamItem[];
  hostId: string | null;
  users: RoomUser[];
  messages: ChatMessage[];
  playback: Record<string, PlaybackState>;
  lastActiveAt: number;
}

export interface AiRecapResponse {
  headline: string;
  highlights: string[];
  streamBreakdown: string[];
  mood: string;
  generatedAt: number;
}

export const MAX_STREAMS = 6;
export const DRIFT_THRESHOLD_SECONDS = 2;
export const HEARTBEAT_INTERVAL_MS = 3000;
export const DEFAULT_KICK_CHANNEL = 'xqc';
export const DEFAULT_YOUTUBE_ID = 'aqz-KE-bpKQ';
export const DEFAULT_ROOM_ID = 'lobby';
