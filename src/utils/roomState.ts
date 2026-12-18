import {
  DRIFT_THRESHOLD_SECONDS,
  MAX_STREAMS,
  type KickSourceMode,
  type LayoutMode,
  type RoomState,
  type RoomUser,
  type StreamItem,
} from '../types/watchParty';

export function addStreamToList(
  streams: StreamItem[],
  newStream: StreamItem
): { streams: StreamItem[]; added: boolean; reason?: string } {
  if (streams.length >= MAX_STREAMS) {
    return {
      streams,
      added: false,
      reason: `Maximum of ${MAX_STREAMS} simultaneous streams reached.`,
    };
  }

  const duplicate = streams.some(
    (s) => s.platform === newStream.platform && s.channelId.toLowerCase() === newStream.channelId.toLowerCase()
  );
  if (duplicate) {
    return {
      streams,
      added: false,
      reason: `${newStream.title} is already in this room.`,
    };
  }

  return {
    streams: [...streams, newStream],
    added: true,
  };
}

export function removeStreamFromList(
  streams: StreamItem[],
  streamId: string,
  focusedStreamId: string | null
): { streams: StreamItem[]; focusedStreamId: string | null } {
  if (streams.length <= 1) {
    return { streams, focusedStreamId };
  }
  const nextStreams = streams.filter((s) => s.id !== streamId);
  const nextFocus =
    focusedStreamId === streamId ? (nextStreams[0]?.id ?? null) : focusedStreamId;
  return { streams: nextStreams, focusedStreamId: nextFocus };
}

export function replaceStreamInList(
  streams: StreamItem[],
  streamId: string,
  replacement: Pick<StreamItem, 'platform' | 'channelId' | 'title'>
): StreamItem[] {
  return streams.map((s) => {
    if (s.id !== streamId) return s;
    return {
      ...s,
      platform: replacement.platform,
      channelId: replacement.channelId,
      title: replacement.title,
      kickSource: replacement.platform === 'kick' ? (s.kickSource ?? 'official') : undefined,
    };
  });
}

export function swapStreamsInList(streams: StreamItem[], indexA = 0, indexB = 1): StreamItem[] {
  if (
    streams.length < 2 ||
    indexA < 0 ||
    indexB < 0 ||
    indexA >= streams.length ||
    indexB >= streams.length ||
    indexA === indexB
  ) {
    return streams;
  }
  const copy = [...streams];
  const temp = copy[indexA];
  copy[indexA] = copy[indexB];
  copy[indexB] = temp;
  return copy;
}

export function toggleKickSourceInList(
  streams: StreamItem[],
  streamId: string
): StreamItem[] {
  return streams.map((s) => {
    if (s.id !== streamId || s.platform !== 'kick') return s;
    const nextSource: KickSourceMode = s.kickSource === 'fallback' ? 'official' : 'fallback';
    return { ...s, kickSource: nextSource };
  });
}

export function resolveHostAfterLeave(
  users: RoomUser[],
  leavingUserId: string,
  currentHostId: string | null
): { users: RoomUser[]; hostId: string | null } {
  const remaining = users.filter((u) => u.id !== leavingUserId);
  if (remaining.length === 0) {
    return { users: [], hostId: null };
  }
  if (currentHostId !== leavingUserId) {
    return {
      users: remaining.map((u) => ({ ...u, isHost: u.id === currentHostId })),
      hostId: currentHostId,
    };
  }
  const sorted = [...remaining].sort((a, b) => a.joinedAt - b.joinedAt);
  const nextHostId = sorted[0].id;
  return {
    users: remaining.map((u) => ({ ...u, isHost: u.id === nextHostId })),
    hostId: nextHostId,
  };
}

export function claimHostInRoom(
  users: RoomUser[],
  requesterId: string
): { users: RoomUser[]; hostId: string | null; changed: boolean } {
  const exists = users.some((u) => u.id === requesterId);
  if (!exists) {
    return { users, hostId: users.find((u) => u.isHost)?.id ?? null, changed: false };
  }
  return {
    users: users.map((u) => ({ ...u, isHost: u.id === requesterId })),
    hostId: requesterId,
    changed: true,
  };
}

export function shouldSnapDrift(
  localTime: number,
  targetTime: number,
  thresholdSeconds = DRIFT_THRESHOLD_SECONDS
): boolean {
  if (!Number.isFinite(localTime) || !Number.isFinite(targetTime)) return false;
  return Math.abs(localTime - targetTime) > thresholdSeconds;
}

export function isRoomExpired(room: Pick<RoomState, 'users' | 'lastActiveAt'>, now: number, ttlMs: number): boolean {
  if (room.users.length > 0) return false;
  return now - room.lastActiveAt >= ttlMs;
}

export function normalizeLayoutForStreams(layout: LayoutMode, streamCount: number): LayoutMode {
  if (streamCount <= 1) return 'focus';
  return layout;
}

/**
 * Selects a single stream's audio (muting all others).
 * Clicking the already-active stream mutes all audio (returns null).
 */
export function toggleSoloAudio(
  streams: StreamItem[],
  currentActiveId: string | null,
  targetStreamId: string
): string | null {
  if (!streams.some((s) => s.id === targetStreamId)) {
    return resolveActiveAudioStream(streams, currentActiveId);
  }
  return currentActiveId === targetStreamId ? null : targetStreamId;
}

export function resolveActiveAudioStream(
  streams: StreamItem[],
  currentActiveId: string | null
): string | null {
  if (!currentActiveId) return null;
  return streams.some((s) => s.id === currentActiveId) ? currentActiveId : null;
}
