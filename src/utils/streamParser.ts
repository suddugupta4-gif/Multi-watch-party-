import {
  DEFAULT_KICK_CHANNEL,
  DEFAULT_ROOM_ID,
  DEFAULT_YOUTUBE_ID,
  MAX_STREAMS,
  type KickSourceMode,
  type LayoutMode,
  type StreamItem,
  type StreamPlatform,
} from '../types/watchParty';

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const KICK_USERNAME_REGEX = /^[A-Za-z0-9_-]{2,32}$/;
const ROOM_ID_REGEX = /^[a-zA-Z0-9_-]{1,40}$/;

/**
 * Strip unsafe characters from plain text inputs while preserving readable content.
 * React renders text safely, and server-side sanitization prevents control chars / huge payloads.
 */
export function sanitizeText(raw: string, maxLength = 500): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeRoomId(raw: string | null | undefined): string {
  const cleaned = sanitizeText(raw ?? '', 40)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  if (!cleaned || !ROOM_ID_REGEX.test(cleaned)) {
    return DEFAULT_ROOM_ID;
  }
  return cleaned;
}

export function sanitizeUserName(raw: string | null | undefined): string {
  const cleaned = sanitizeText(raw ?? '', 24).replace(/\s+/g, ' ');
  return cleaned.length >= 1 ? cleaned : 'Viewer';
}

export function parseYouTubeId(input: string): string | null {
  const trimmed = sanitizeText(input, 300);
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    const vParam = parsed.searchParams.get('v');
    if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
      return vParam;
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && ['live', 'shorts', 'embed', 'v'].includes(segments[0])) {
      const id = segments[1];
      return YOUTUBE_ID_REGEX.test(id) ? id : null;
    }
  }

  return null;
}

export function parseKickUsername(input: string): string | null {
  const trimmed = sanitizeText(input, 300).replace(/^@/, '');
  if (!trimmed) return null;

  if (KICK_USERNAME_REGEX.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'kick.com' || host === 'player.kick.com' || host === 'player.kick.cx' || host === 'kick.cx') {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const candidate =
      segments[0]?.toLowerCase() === 'popout' && segments[1]
        ? segments[1]
        : segments[0];
    if (
      candidate &&
      !['categories', 'browse', 'following', 'video', 'clip', 'embed', 'popout'].includes(candidate.toLowerCase()) &&
      KICK_USERNAME_REGEX.test(candidate)
    ) {
      return candidate.toLowerCase();
    }
  }

  return null;
}

/**
 * Returns candidate Kick URL slugs to try when checking for a channel.
 * Kick display names often use underscores while URL slugs use hyphens (and occasionally vice versa).
 */
export function getKickSlugCandidates(channel: string): string[] {
  const normalized = parseKickUsername(channel);
  if (!normalized) return [];

  const candidates = [normalized];
  if (normalized.includes('_')) {
    const hyphenated = normalized.replace(/_/g, '-');
    if (!candidates.includes(hyphenated)) candidates.push(hyphenated);
  }
  if (normalized.includes('-')) {
    const underscored = normalized.replace(/-/g, '_');
    if (!candidates.includes(underscored)) candidates.push(underscored);
  }
  return candidates;
}

export interface ParsedStreamInput {
  platform: StreamPlatform;
  channelId: string;
  title: string;
}

/**
 * Auto-detects Kick vs YouTube from a pasted URL or identifier.
 * Optional platformHint lets users paste bare handles/IDs unambiguously.
 */
export function parseStreamInput(
  rawInput: string,
  platformHint?: StreamPlatform
): ParsedStreamInput | null {
  const trimmed = sanitizeText(rawInput, 300);
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();

  // Explicit URL domain routing first
  if (lower.includes('youtube.com') || lower.includes('youtu.be') || lower.includes('youtube-nocookie.com')) {
    const id = parseYouTubeId(trimmed);
    return id ? { platform: 'youtube', channelId: id, title: `YouTube · ${id}` } : null;
  }

  if (lower.includes('kick.com') || lower.includes('kick.cx')) {
    const user = parseKickUsername(trimmed);
    return user ? { platform: 'kick', channelId: user, title: user } : null;
  }

  if (platformHint === 'youtube') {
    const id = parseYouTubeId(trimmed);
    return id ? { platform: 'youtube', channelId: id, title: `YouTube · ${id}` } : null;
  }

  if (platformHint === 'kick') {
    const user = parseKickUsername(trimmed);
    return user ? { platform: 'kick', channelId: user, title: user } : null;
  }

  // Fallback heuristics for bare inputs
  if (YOUTUBE_ID_REGEX.test(trimmed) && (/[A-Z]/.test(trimmed) || /-/.test(trimmed))) {
    return { platform: 'youtube', channelId: trimmed, title: `YouTube · ${trimmed}` };
  }

  if (KICK_USERNAME_REGEX.test(trimmed)) {
    const user = trimmed.toLowerCase();
    return { platform: 'kick', channelId: user, title: user };
  }

  return null;
}

export function buildKickEmbedUrl(
  channel: string,
  source: KickSourceMode = 'official',
  muted?: boolean
): string {
  const safeChannel = parseKickUsername(channel) ?? DEFAULT_KICK_CHANNEL;
  const base =
    source === 'fallback'
      ? `https://player.kick.cx/${encodeURIComponent(safeChannel)}`
      : `https://player.kick.com/${encodeURIComponent(safeChannel)}`;
  if (typeof muted === 'boolean') {
    const params = new URLSearchParams({
      autoplay: 'true',
      muted: muted ? 'true' : 'false',
    });
    return `${base}?${params.toString()}`;
  }
  return base;
}

export function buildKickChatUrl(channel: string): string {
  const safeChannel = parseKickUsername(channel) ?? DEFAULT_KICK_CHANNEL;
  return `https://chat.kick.cx/embed/${encodeURIComponent(safeChannel)}`;
}

export function buildYouTubeChatUrl(videoId: string, hostname: string): string {
  const safeId = parseYouTubeId(videoId) ?? DEFAULT_YOUTUBE_ID;
  const safeHost = sanitizeText(hostname, 253) || 'localhost';
  return `https://www.youtube.com/live_chat?v=${encodeURIComponent(safeId)}&embed_domain=${encodeURIComponent(safeHost)}&dark_theme=1`;
}

export function buildYouTubeEmbedUrl(videoId: string, origin?: string): string {
  const safeId = parseYouTubeId(videoId) ?? DEFAULT_YOUTUBE_ID;
  const params = new URLSearchParams({
    enablejsapi: '1',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  if (origin && /^https?:\/\//i.test(origin)) {
    params.set('origin', origin);
  }
  return `https://www.youtube.com/embed/${encodeURIComponent(safeId)}?${params.toString()}`;
}

export function isValidLayout(value: string | null | undefined): value is LayoutMode {
  return value === 'split' || value === 'grid' || value === 'focus';
}

export interface HydratedRoomParams {
  roomId: string;
  layout: LayoutMode;
  streams: StreamItem[];
}

export function createStreamId(platform: StreamPlatform, channelId: string, suffix?: string): string {
  const base = `${platform}-${channelId}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return suffix ? `${base}-${suffix}` : `${base}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getDefaultStreams(): StreamItem[] {
  return [
    {
      id: 'kick-xqc-init',
      platform: 'kick',
      channelId: DEFAULT_KICK_CHANNEL,
      title: DEFAULT_KICK_CHANNEL,
      kickSource: 'official',
    },
    {
      id: `youtube-${DEFAULT_YOUTUBE_ID}-init`,
      platform: 'youtube',
      channelId: DEFAULT_YOUTUBE_ID,
      title: 'Big Buck Bunny · 4K',
    },
  ];
}

/**
 * Parses shareable URL query params like `/?room=party1&kick=xqc,trainwreckstv&yt=jfKfPfyJRdk&layout=split`
 * Always guarantees at least one Kick and one YouTube stream on initial load when no streams are provided.
 */
export function parseRoomQueryParams(search: string): HydratedRoomParams {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const roomId = sanitizeRoomId(params.get('room'));
  const rawLayout = params.get('layout');
  const layout: LayoutMode = isValidLayout(rawLayout) ? rawLayout : 'split';

  const kickRaw = params.get('kick');
  const ytRaw = params.get('yt');
  const streams: StreamItem[] = [];

  if (kickRaw) {
    const kickParts = kickRaw.split(',').map((s) => s.trim()).filter(Boolean);
    for (const part of kickParts) {
      if (streams.length >= MAX_STREAMS) break;
      const username = parseKickUsername(part);
      if (username) {
        streams.push({
          id: `kick-${username}-${streams.length}`,
          platform: 'kick',
          channelId: username,
          title: username,
          kickSource: 'official',
        });
      }
    }
  }

  if (ytRaw) {
    const ytParts = ytRaw.split(',').map((s) => s.trim()).filter(Boolean);
    for (const part of ytParts) {
      if (streams.length >= MAX_STREAMS) break;
      const videoId = parseYouTubeId(part);
      if (videoId) {
        streams.push({
          id: `youtube-${videoId}-${streams.length}`,
          platform: 'youtube',
          channelId: videoId,
          title: `YouTube · ${videoId}`,
        });
      }
    }
  }

  if (streams.length === 0) {
    return {
      roomId,
      layout,
      streams: getDefaultStreams(),
    };
  }

  return { roomId, layout, streams };
}

export function buildShareableRoomUrl(
  origin: string,
  roomId: string,
  streams: StreamItem[],
  layout: LayoutMode
): string {
  const kickChannels = streams
    .filter((s) => s.platform === 'kick')
    .map((s) => s.channelId);
  const ytIds = streams
    .filter((s) => s.platform === 'youtube')
    .map((s) => s.channelId);

  const params = new URLSearchParams();
  params.set('room', sanitizeRoomId(roomId));
  if (kickChannels.length > 0) params.set('kick', kickChannels.join(','));
  if (ytIds.length > 0) params.set('yt', ytIds.join(','));
  if (layout !== 'split') params.set('layout', layout);

  return `${origin.replace(/\/$/, '')}/?${params.toString()}`;
}
