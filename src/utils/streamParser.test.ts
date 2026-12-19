import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKickChatUrl,
  buildKickEmbedUrl,
  buildShareableRoomUrl,
  buildYouTubeChatUrl,
  getKickSlugCandidates,
  parseKickUsername,
  parseRoomQueryParams,
  parseStreamInput,
  parseYouTubeId,
  sanitizeRoomId,
} from './streamParser';

test('parseYouTubeId supports watch, youtu.be, live, shorts, embed, and bare IDs', () => {
  assert.equal(parseYouTubeId('jfKfPfyJRdk'), 'jfKfPfyJRdk');
  assert.equal(parseYouTubeId('https://www.youtube.com/watch?v=jfKfPfyJRdk&t=42s'), 'jfKfPfyJRdk');
  assert.equal(parseYouTubeId('https://youtu.be/jfKfPfyJRdk?si=abc'), 'jfKfPfyJRdk');
  assert.equal(parseYouTubeId('https://www.youtube.com/live/jfKfPfyJRdk?feature=share'), 'jfKfPfyJRdk');
  assert.equal(parseYouTubeId('https://youtube.com/shorts/jfKfPfyJRdk'), 'jfKfPfyJRdk');
  assert.equal(parseYouTubeId('https://www.youtube.com/embed/jfKfPfyJRdk'), 'jfKfPfyJRdk');
  assert.equal(parseYouTubeId('https://evil.com/watch?v=jfKfPfyJRdk'), null);
  assert.equal(parseYouTubeId('javascript:alert(1)'), null);
});

test('parseKickUsername supports URLs, hyphens, @handles, popout chat, and usernames', () => {
  assert.equal(parseKickUsername('xqc'), 'xqc');
  assert.equal(parseKickUsername('@Trainwreckstv'), 'trainwreckstv');
  assert.equal(parseKickUsername('mr-beast'), 'mr-beast');
  assert.equal(parseKickUsername('https://kick.com/xQc'), 'xqc');
  assert.equal(parseKickUsername('https://kick.com/Nick-Mercs'), 'nick-mercs');
  assert.equal(parseKickUsername('https://kick.com/popout/lofi-girl/chat'), 'lofi-girl');
  assert.equal(parseKickUsername('https://player.kick.com/n3on'), 'n3on');
  assert.equal(parseKickUsername('https://player.kick.cx/adinross'), 'adinross');
  assert.equal(parseKickUsername('https://kick.com/categories/games'), null);
  assert.equal(parseKickUsername('<script>alert(1)</script>'), null);
  assert.deepEqual(getKickSlugCandidates('mr_beast'), ['mr_beast', 'mr-beast']);
  assert.deepEqual(getKickSlugCandidates('nick-mercs'), ['nick-mercs', 'nick_mercs']);
  assert.deepEqual(getKickSlugCandidates('xqc'), ['xqc']);
});

test('parseStreamInput detects both platforms reliably', () => {
  const yt = parseStreamInput('https://youtu.be/jfKfPfyJRdk');
  assert.deepEqual(yt?.platform, 'youtube');
  assert.equal(yt?.channelId, 'jfKfPfyJRdk');

  const kick = parseStreamInput('https://kick.com/xqc');
  assert.deepEqual(kick?.platform, 'kick');
  assert.equal(kick?.channelId, 'xqc');

  const hinted = parseStreamInput('lofi_girl', 'kick');
  assert.equal(hinted?.platform, 'kick');
  assert.equal(hinted?.channelId, 'lofi_girl');
});

test('build embed and chat URLs escape and match official hosts', () => {
  assert.equal(buildKickEmbedUrl('xqc', 'official'), 'https://player.kick.com/xqc');
  assert.equal(buildKickEmbedUrl('xqc', 'fallback'), 'https://player.kick.cx/xqc');
  assert.equal(buildKickEmbedUrl('xqc', 'official', true), 'https://player.kick.com/xqc?autoplay=true&muted=true');
  assert.equal(buildKickEmbedUrl('xqc', 'fallback', false), 'https://player.kick.cx/xqc?autoplay=true&muted=false');
  assert.equal(buildKickChatUrl('xqc'), 'https://chat.kick.cx/embed/xqc');
  assert.equal(
    buildYouTubeChatUrl('jfKfPfyJRdk', 'party.example.com'),
    'https://www.youtube.com/live_chat?v=jfKfPfyJRdk&embed_domain=party.example.com&dark_theme=1'
  );
});

test('parseRoomQueryParams hydrates room, streams, and falls back to defaults', () => {
  const def = parseRoomQueryParams('');
  assert.equal(def.roomId, 'lobby');
  assert.equal(def.streams.length, 2);
  assert.equal(def.streams[0].platform, 'kick');
  assert.equal(def.streams[1].platform, 'youtube');

  const custom = parseRoomQueryParams('?room=party1&kick=xqc,n3on&yt=jfKfPfyJRdk&layout=grid');
  assert.equal(custom.roomId, 'party1');
  assert.equal(custom.layout, 'grid');
  assert.equal(custom.streams.length, 3);
  assert.equal(sanitizeRoomId('Room!@#123'), 'room123');

  const url = buildShareableRoomUrl('https://dualcast.app', 'party1', custom.streams, 'grid');
  assert.equal(url, 'https://dualcast.app/?room=party1&kick=xqc%2Cn3on&yt=jfKfPfyJRdk&layout=grid');
});
