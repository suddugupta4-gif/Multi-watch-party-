import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalRoomRecap } from './roomRecap';
import type { ChatMessage, StreamItem } from '../types/watchParty';

const sampleStreams: StreamItem[] = [
  { id: 'k1', platform: 'kick', channelId: 'xqc', title: 'xqc' },
  { id: 'y1', platform: 'youtube', channelId: 'aqz-KE-bpKQ', title: 'Big Buck Bunny · 4K' },
];

test('buildLocalRoomRecap handles empty chat cleanly', () => {
  const recap = buildLocalRoomRecap(sampleStreams, []);
  assert.equal(recap.messageCount, 0);
  assert.match(recap.headline, /1 Kick \+ 1 YouTube/);
  assert.equal(recap.highlights.length, 0);
  assert.equal(recap.streamBreakdown.length, 2);
});

test('buildLocalRoomRecap summarizes user messages and top chatters without system spam', () => {
  const messages: ChatMessage[] = [
    { id: 's1', kind: 'system', senderName: 'System', text: 'Alex joined', timestamp: 1734540000000 },
    { id: 'm1', kind: 'user', senderName: 'Alex', text: 'Great match!', timestamp: 1734540060000 },
    { id: 'm2', kind: 'user', senderName: 'Sam', text: 'Switching audio to 2', timestamp: 1734540120000 },
    { id: 'm3', kind: 'user', senderName: 'Alex', text: 'Sounds super clean', timestamp: 1734540180000 },
  ];

  const recap = buildLocalRoomRecap(sampleStreams, messages);
  assert.equal(recap.messageCount, 3);
  assert.equal(recap.topChatters[0], 'Alex (2)');
  assert.equal(recap.topChatters[1], 'Sam (1)');
  assert.equal(recap.highlights.length, 3);
  assert.match(recap.highlights[2], /Sounds super clean/);
});
