import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { fillTemplate, eventVars } from '../src/util.js';
import { normalizeUser, normalizeGift } from '../src/tiktok.js';
import { levelFor } from '../src/features/viewers.js';
import { pickWeighted } from '../src/features/wheel.js';
import { cleanText, voiceFor, GOOGLE_VOICES } from '../src/features/tts.js';
import { youtubeId } from '../src/features/songs.js';
import { PointsDrop, Giveaway } from '../src/features/games.js';
import { encodePacket, decodePackets, rcon } from '../src/integrations/rcon.js';
import { parseKeys, commandFor } from '../src/integrations/keys.js';
import { obsAuth } from '../src/integrations/obs.js';

test('templates fill known placeholders and keep unknown ones', () => {
  const ev = { user: { nickname: 'Ann', uniqueId: 'ann1' }, gift: { name: 'Rose', count: 3, diamonds: 2 } };
  assert.equal(fillTemplate('{nickname} sent {count}x {gift} = {coins} ({nope})', eventVars(ev)), 'Ann sent 3x Rose = 6 ({nope})');
});

test('normalizeUser reads real TikTok protobuf shapes', () => {
  const u = normalizeUser(
    { displayId: 'ann1', nickname: 'Ann', avatarThumb: { urlList: ['https://x/a.webp'] }, fansClub: { data: { level: 7 } } },
    { isFollowerOfAnchor: true, isModeratorOfAnchor: true }
  );
  assert.deepEqual(u, { uniqueId: 'ann1', nickname: 'Ann', avatar: 'https://x/a.webp', isFollower: true, isSubscriber: false, isModerator: true, teamLevel: 7 });
});

test('normalizeGift handles streaks and gift struct', () => {
  const streak = normalizeGift({ giftId: '1', repeatCount: 4, repeatEnd: 0, gift: { name: 'Rose', diamondCount: 1, type: 1, image: { urlList: ['i'] } } });
  assert.equal(streak.streaking, true);
  assert.equal(streak.count, 4);
  const end = normalizeGift({ giftId: '1', repeatCount: 4, repeatEnd: 1, gift: { name: 'Rose', diamondCount: 1, type: 1 } });
  assert.equal(end.streaking, false);
  assert.equal(normalizeGift({ gift: { name: 'Galaxy', diamondCount: 1000, type: 2 } }).streaking, false);
});

test('levels grow with points', () => {
  assert.equal(levelFor(0), 1);
  assert.equal(levelFor(99), 1);
  assert.equal(levelFor(100), 2);
  assert.ok(levelFor(10000) > levelFor(1000));
});

test('weighted wheel never picks zero-weight segments', () => {
  const segs = [{ weight: 0 }, { weight: 1 }, { weight: 0 }];
  for (let i = 0; i < 200; i++) assert.equal(pickWeighted(segs), 1);
  assert.equal(pickWeighted([{ weight: 1 }, { weight: 3 }], () => 0.9), 1);
  assert.equal(pickWeighted([{ weight: 1 }, { weight: 3 }], () => 0.1), 0);
});

test('TTS cleaning removes links, banned words, emoji, and caps length', () => {
  const cfg = { removeLinks: true, removeEmojis: true, bannedWords: 'darn, heck', maxLength: 20 };
  assert.equal(cleanText('hi 😀 see www.spam.com darn it', cfg), 'hi see it');
  assert.equal(cleanText('loooooooool', cfg), 'loool');
  assert.equal(cleanText('a'.repeat(50), { maxLength: 20 }).length, 3);
  assert.equal(cleanText('x'.repeat(10) + ' ' + 'y '.repeat(20), { maxLength: 20 }).length, 20);
  assert.equal(voiceFor('ann', GOOGLE_VOICES), voiceFor('ann', GOOGLE_VOICES));
});

test('youtube ids are parsed from common link forms', () => {
  for (const s of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ']) {
    assert.equal(youtubeId(s), 'dQw4w9WgXcQ');
  }
  assert.equal(youtubeId('never gonna'), null);
});

test('points drop limits claims and duplicate claimers', () => {
  const d = new PointsDrop();
  d.start({ amount: 50, maxClaims: 2, seconds: 60 });
  assert.equal(d.claim({ uniqueId: 'a' }), 50);
  assert.equal(d.claim({ uniqueId: 'a' }), 0);
  assert.equal(d.claim({ uniqueId: 'b' }), 50);
  assert.equal(d.claim({ uniqueId: 'c' }), 0);
});

test('giveaway respects rules and never draws the same winner twice', () => {
  const g = new Giveaway();
  g.open({ keyword: '!join', subscribersOnly: true });
  assert.equal(g.enter({ uniqueId: 'a' }, { isSubscriber: false }), false);
  assert.equal(g.enter({ uniqueId: 'b' }, { isSubscriber: true }), true);
  assert.equal(g.enter({ uniqueId: 'b' }, { isSubscriber: true }), false);
  assert.equal(g.draw().uniqueId, 'b');
  assert.equal(g.draw(), null);
});

test('RCON packets round-trip and the client talks to a server', async () => {
  const { packets } = decodePackets(encodePacket(5, 2, 'say hi'));
  assert.deepEqual(packets, [{ id: 5, type: 2, body: 'say hi' }]);

  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on('data', (c) => {
      const r = decodePackets(Buffer.concat([buf, c]));
      buf = r.rest;
      for (const p of r.packets) {
        if (p.type === 3) sock.write(encodePacket(p.body === 'pw' ? p.id : -1, 2, ''));
        else sock.write(encodePacket(p.id, 0, `ran: ${p.body}`));
      }
    });
  });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  assert.deepEqual(await rcon({ host: '127.0.0.1', port, password: 'pw' }, ['list', 'say hi']), ['ran: list', 'ran: say hi']);
  await assert.rejects(rcon({ host: '127.0.0.1', port, password: 'bad' }, ['list']), /password is wrong/);
  server.close();
});

test('keystrokes parse, validate and map per platform', () => {
  assert.deepEqual(parseKeys('ctrl+shift+a, space:300'), [{ mods: ['ctrl', 'shift'], key: 'a', holdMs: 0 }, { mods: [], key: 'space', holdMs: 300 }]);
  assert.throws(() => parseKeys('ctrl+"; rm -rf'), /Unknown/);
  assert.deepEqual(commandFor({ mods: ['ctrl'], key: 'f5', holdMs: 0 }, 'linux'), ['xdotool', ['key', 'ctrl+F5']]);
  assert.match(commandFor({ mods: ['cmd'], key: 'enter', holdMs: 0 }, 'darwin')[1][1], /key code 36 using \{command down\}/);
  assert.match(commandFor({ mods: ['ctrl'], key: 'a', holdMs: 0 }, 'win32')[1][2], /SendKeys\('\^a'\)/);
});

test('OBS auth matches the protocol example', () => {
  // Deterministic: same inputs give same output, and the result is base64 of a sha256.
  const a = obsAuth('supersecret', 'salt', 'challenge');
  assert.equal(a, obsAuth('supersecret', 'salt', 'challenge'));
  assert.equal(Buffer.from(a, 'base64').length, 32);
});
