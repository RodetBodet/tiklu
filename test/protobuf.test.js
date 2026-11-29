// Encodes real TikTok protobuf messages, decodes them with tiktok-live-connector exactly like a
// live stream would, and checks our normalizers. Catches field renames in TikTok's protocol
// (e.g. chat text moved from `comment` to `content`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from 'tiktok-live-proto/v3';
import { deserializeMessage } from 'tiktok-live-connector';
import { normalizeGift, normalizeUser } from '../src/tiktok.js';

const blank = (T) => T.decode(new Uint8Array());
const roundTrip = (name, value) => deserializeMessage(name, P[name].encode(value).finish());
const user = () =>
  Object.assign(blank(P.User), {
    nickname: 'Ann', displayId: 'ann1',
    avatarThumb: Object.assign(blank(P.ImageModel), { urlList: ['https://img/a.webp'] }),
  });

test('gift messages decode into name, coins, image, combo count and viewer flags', () => {
  const gift = Object.assign(blank(P.Gift), { name: 'Rose', diamondCount: 1, type: 1, image: Object.assign(blank(P.ImageModel), { urlList: ['https://img/rose.webp'] }) });
  const msg = Object.assign(blank(P.WebcastGiftMessage), {
    giftId: '5655', repeatCount: 5, repeatEnd: 1, user: user(), gift,
    userIdentity: Object.assign(blank(P.UserIdentity), { isSubscriberOfAnchor: true, isFollowerOfAnchor: true }),
  });
  const d = roundTrip('WebcastGiftMessage', msg);
  assert.deepEqual(
    { ...normalizeGift(d), groupId: undefined },
    { id: '5655', name: 'Rose', diamonds: 1, image: 'https://img/rose.webp', count: 5, streaking: false, groupId: undefined }
  );
  const u = normalizeUser(d.user, d.userIdentity);
  assert.equal(u.uniqueId, 'ann1');
  assert.equal(u.isSubscriber, true);
  assert.equal(u.isFollower, true);

  msg.repeatEnd = 0;
  assert.equal(normalizeGift(roundTrip('WebcastGiftMessage', msg)).streaking, true, 'combo still running');
});

test('chat text is in `content`', () => {
  const d = roundTrip('WebcastChatMessage', Object.assign(blank(P.WebcastChatMessage), { content: 'hello 🔥', user: user() }));
  assert.equal(d.content, 'hello 🔥');
});

test('like and viewer counts use `count`/`total`', () => {
  const like = roundTrip('WebcastLikeMessage', Object.assign(blank(P.WebcastLikeMessage), { count: 15, total: '1200', user: user() }));
  assert.equal(like.count, 15);
  assert.equal(Number(like.total), 1200);
  const room = roundTrip('WebcastRoomUserSeqMessage', Object.assign(blank(P.WebcastRoomUserSeqMessage), { total: '734' }));
  assert.equal(Number(room.total), 734);
});
