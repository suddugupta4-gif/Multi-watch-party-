import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addStreamToList,
  claimHostInRoom,
  isRoomExpired,
  removeStreamFromList,
  replaceStreamInList,
  resolveActiveAudioStream,
  resolveHostAfterLeave,
  shouldSnapDrift,
  swapStreamsInList,
  toggleKickSourceInList,
  toggleSoloAudio,
} from './roomState';
import type { RoomUser, StreamItem } from '../types/watchParty';

const baseStreams: StreamItem[] = [
  { id: 's1', platform: 'kick', channelId: 'xqc', title: 'xqc', kickSource: 'official' },
  { id: 's2', platform: 'youtube', channelId: 'jfKfPfyJRdk', title: 'Lofi Girl' },
];

test('addStreamToList enforces max 6 and rejects duplicates', () => {
  const dup = addStreamToList(baseStreams, {
    id: 's3',
    platform: 'kick',
    channelId: 'xqc',
    title: 'xqc',
  });
  assert.equal(dup.added, false);

  let list = baseStreams;
  for (let i = 0; i < 4; i++) {
    const res = addStreamToList(list, {
      id: `extra-${i}`,
      platform: 'kick',
      channelId: `streamer${i}`,
      title: `streamer${i}`,
    });
    assert.equal(res.added, true);
    list = res.streams;
  }
  assert.equal(list.length, 6);

  const over = addStreamToList(list, {
    id: 'extra-7',
    platform: 'kick',
    channelId: 'overflow',
    title: 'overflow',
  });
  assert.equal(over.added, false);
});

test('swap, replace, toggleKickSource, and remove stream preserve invariants', () => {
  const swapped = swapStreamsInList(baseStreams, 0, 1);
  assert.equal(swapped[0].id, 's2');
  assert.equal(swapped[1].id, 's1');

  const toggled = toggleKickSourceInList(baseStreams, 's1');
  assert.equal(toggled[0].kickSource, 'fallback');

  const replaced = replaceStreamInList(baseStreams, 's2', {
    platform: 'youtube',
    channelId: '5qap5aO4i9A',
    title: 'New YT',
  });
  assert.equal(replaced[1].channelId, '5qap5aO4i9A');

  const removed = removeStreamFromList(baseStreams, 's1', 's1');
  assert.equal(removed.streams.length, 1);
  assert.equal(removed.focusedStreamId, 's2');

  // Cannot remove last stream
  const keepOne = removeStreamFromList(removed.streams, 's2', 's2');
  assert.equal(keepOne.streams.length, 1);
});

test('host transfer and claim work deterministically', () => {
  const users: RoomUser[] = [
    { id: 'u1', name: 'Alice', joinedAt: 100, isHost: true },
    { id: 'u2', name: 'Bob', joinedAt: 200, isHost: false },
  ];

  const afterLeave = resolveHostAfterLeave(users, 'u1', 'u1');
  assert.equal(afterLeave.hostId, 'u2');
  assert.equal(afterLeave.users[0].isHost, true);

  const claimed = claimHostInRoom(users, 'u2');
  assert.equal(claimed.changed, true);
  assert.equal(claimed.hostId, 'u2');
  assert.equal(claimed.users.find((u) => u.id === 'u2')?.isHost, true);
});

test('shouldSnapDrift snaps strictly beyond 2 second threshold', () => {
  assert.equal(shouldSnapDrift(10, 11.9), false);
  assert.equal(shouldSnapDrift(10, 12.0), false);
  assert.equal(shouldSnapDrift(10, 12.5), true);
  assert.equal(shouldSnapDrift(15, 12.1), true);
});

test('isRoomExpired checks emptiness and TTL', () => {
  assert.equal(isRoomExpired({ users: [], lastActiveAt: 1000 }, 2000, 5000), false);
  assert.equal(isRoomExpired({ users: [], lastActiveAt: 1000 }, 7000, 5000), true);
  assert.equal(
    isRoomExpired(
      { users: [{ id: 'u1', name: 'A', joinedAt: 1000, isHost: true }], lastActiveAt: 1000 },
      99999,
      5000
    ),
    false
  );
});

test('toggleSoloAudio switches one active stream at a time and mutes when clicked again', () => {
  const first = toggleSoloAudio(baseStreams, null, 's1');
  assert.equal(first, 's1');

  const second = toggleSoloAudio(baseStreams, first, 's2');
  assert.equal(second, 's2');

  const muted = toggleSoloAudio(baseStreams, second, 's2');
  assert.equal(muted, null);

  assert.equal(resolveActiveAudioStream(baseStreams, 'missing'), null);
  assert.equal(resolveActiveAudioStream(baseStreams, 's1'), 's1');
});
