import type { ChatMessage, StreamItem } from '../types/watchParty';

export interface LocalRecapSummary {
  headline: string;
  highlights: string[];
  streamBreakdown: string[];
  topChatters: string[];
  messageCount: number;
  generatedAt: number;
}

/**
 * Generates an instant, unlimited, zero-API room recap directly from
 * the watch party's active streams and real chat history.
 */
export function buildLocalRoomRecap(
  streams: StreamItem[],
  messages: ChatMessage[]
): LocalRecapSummary {
  const userMessages = messages.filter((m) => m.kind === 'user');
  const kickCount = streams.filter((s) => s.platform === 'kick').length;
  const ytCount = streams.filter((s) => s.platform === 'youtube').length;

  const streamParts: string[] = [];
  if (kickCount > 0) streamParts.push(`${kickCount} Kick`);
  if (ytCount > 0) streamParts.push(`${ytCount} YouTube`);

  const lineupText = streamParts.length > 0 ? streamParts.join(' + ') : 'no';
  const headline =
    userMessages.length === 0
      ? `Watching ${lineupText} stream${streams.length === 1 ? '' : 's'} — chat is quiet so far.`
      : `Watching ${lineupText} stream${streams.length === 1 ? '' : 's'} with ${userMessages.length} chat message${userMessages.length === 1 ? '' : 's'}.`;

  // Count top chatters
  const counts = new Map<string, number>();
  for (const m of userMessages) {
    counts.set(m.senderName, (counts.get(m.senderName) ?? 0) + 1);
  }
  const topChatters = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, count]) => `${name} (${count})`);

  // Last 4 real user messages as highlights
  const highlights = userMessages.slice(-4).map((m) => {
    const time = new Date(m.timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const snippet = m.text.length > 90 ? `${m.text.slice(0, 87)}...` : m.text;
    return `[${time}] ${m.senderName}: ${snippet}`;
  });

  const streamBreakdown = streams.map((s, idx) => {
    const label = s.platform === 'kick' ? 'Kick' : 'YouTube';
    return `${idx + 1}. ${label} · ${s.title}`;
  });

  return {
    headline,
    highlights,
    streamBreakdown,
    topChatters,
    messageCount: userMessages.length,
    generatedAt: Date.now(),
  };
}
