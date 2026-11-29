// Wraps tiktok-live-connector and turns its raw protobuf messages into one simple event shape:
// { id, type, ts, user: { uniqueId, nickname, avatar, isFollower, isSubscriber, isModerator, teamLevel }, ...fields }
import { EventEmitter } from 'node:events';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';
import { first, imageUrl, nextId } from './util.js';

export function normalizeUser(u = {}, identity = {}) {
  const uniqueId = String(first(u.uniqueId, u.displayId, u.username, u.specialId, u.id, 'unknown'));
  const followStatus = Number(first(u.followInfo?.followStatus, u.followStatus, 0));
  return {
    uniqueId,
    nickname: String(first(u.nickname, uniqueId)),
    avatar: first(imageUrl(u.avatarThumb), imageUrl(u.avatarMedium), imageUrl(u.profilePicture), u.profilePictureUrl) || '',
    isFollower: Boolean(identity.isFollowerOfAnchor || u.isFollower || followStatus >= 1),
    isSubscriber: Boolean(identity.isSubscriberOfAnchor || u.isSubscribe),
    isModerator: Boolean(identity.isModeratorOfAnchor || identity.isAnchor),
    teamLevel: Number(first(u.fansClub?.data?.level, 0)),
  };
}

export function normalizeGift(d) {
  const det = d.giftDetails || {};
  const g = d.gift || {};
  const ext = d.extendedGiftInfo || {};
  const giftType = Number(first(det.giftType, g.type, ext.type, 0));
  return {
    id: String(first(d.giftId, g.id, ext.id, '')),
    name: String(first(det.giftName, g.name, ext.name, 'Gift')),
    diamonds: Number(first(det.diamondCount, g.diamondCount, ext.diamond_count, 0)),
    image: first(det.giftImage?.giftPictureUrl, imageUrl(g.image), imageUrl(g.icon), imageUrl(ext.image)) || '',
    count: Math.max(1, Number(first(d.repeatCount, d.comboCount, 1))),
    // Streakable gifts (type 1) fire repeatedly while the combo runs; only the event with repeatEnd is final.
    streaking: giftType === 1 && !d.repeatEnd,
    groupId: String(first(d.groupId, '')),
  };
}

const RECONNECT_MS = 30_000;

export class TikTokBridge extends EventEmitter {
  constructor() {
    super();
    this.conn = null;
    this.autoReconnect = false;
    this.retryTimer = null;
    this.status = { state: 'disconnected', username: '', roomId: null, error: null, waiting: false };
  }

  setStatus(patch) {
    this.status = { ...this.status, ...patch };
    this.emit('status', this.status);
  }

  publish(type, d, extra = {}) {
    this.emit('event', { id: nextId(), type, ts: Date.now(), user: normalizeUser(d?.user, d?.userIdentity), ...extra });
  }

  // autoReconnect: keep retrying while the user is offline, and reconnect after a drop.
  async connect(username, { signApiKey, autoReconnect = false } = {}) {
    await this.disconnect();
    username = String(username || '').trim().replace(/^@/, '');
    if (!username) throw new Error('Enter a TikTok username first.');
    this.autoReconnect = autoReconnect;
    this.target = { username, signApiKey };
    return this.attempt();
  }

  scheduleRetry() {
    clearTimeout(this.retryTimer);
    if (!this.autoReconnect || !this.target) return;
    this.setStatus({ waiting: true });
    this.retryTimer = setTimeout(() => this.attempt().catch(() => {}), RECONNECT_MS);
  }

  async attempt() {
    const { username, signApiKey } = this.target;
    this.setStatus({ state: 'connecting', username, roomId: null, error: null, waiting: false });
    const conn = new TikTokLiveConnection(username, {
      // Must stay false: fetching the room gift list needs a signed request that Euler Stream
      // only allows on paid plans ("This endpoint requires a Business plan").
      // Gift messages already carry name, coin value and image.
      enableExtendedGiftInfo: false,
      processInitialData: false,
      ...(signApiKey ? { signApiKey } : {}),
    });
    this.conn = conn;
    this.wire(conn);

    try {
      const state = await conn.connect();
      if (this.conn !== conn) return this.status;
      this.setStatus({ state: 'connected', roomId: state?.roomId ?? null });
      return this.status;
    } catch (err) {
      if (this.conn === conn) this.conn = null;
      const offline = err?.constructor?.name === 'UserOfflineError';
      const msg = offline ? `@${username} is not live right now.` : err?.message || String(err);
      this.setStatus({ state: 'error', error: msg + (this.autoReconnect ? ' Retrying every 30 seconds.' : '') });
      this.scheduleRetry();
      throw new Error(msg);
    }
  }

  wire(conn) {
    const E = WebcastEvent;
    conn.on(E.CHAT, (d) => {
      // The current protocol calls it `content`; older versions (and the library README) say `comment`.
      const comment = String(first(d.content, d.comment, ''));
      this.publish('chat', d, { comment, emotes: (d.emotes || []).map((e) => imageUrl(e?.emote?.image)).filter(Boolean) });
    });
    conn.on(E.GIFT, (d) => {
      const gift = normalizeGift(d);
      this.publish(gift.streaking ? 'giftStreak' : 'gift', d, { gift });
    });
    conn.on(E.LIKE, (d) =>
      this.publish('like', d, {
        likeCount: Number(first(d.count, d.likeCount, 1)),
        totalLikes: Number(first(d.total, d.totalLikeCount, 0)),
      })
    );
    conn.on(E.FOLLOW, (d) => this.publish('follow', d));
    conn.on(E.SHARE, (d) => this.publish('share', d));
    conn.on(E.MEMBER, (d) => this.publish('join', d));
    conn.on(E.SUB_NOTIFY ?? 'subNotify', (d) => this.publish('subscribe', d));
    conn.on(E.EMOTE, (d) =>
      this.publish('emote', d, { emote: imageUrl(d.emoteList?.[0]?.image) || '', emoteId: String(d.emoteList?.[0]?.emoteId ?? '') })
    );
    conn.on(E.QUESTION_NEW, (d) => this.publish('question', d, { comment: String(d.details?.text ?? '') }));
    if (E.OEC_LIVE_SHOPPING) conn.on(E.OEC_LIVE_SHOPPING, (d) => this.publish('purchase', d, { product: String(d.data?.title ?? '') }));
    conn.on(E.ROOM_USER, (d) =>
      this.emit('event', { id: nextId(), type: 'viewers', ts: Date.now(), viewerCount: Number(first(d.total, d.viewerCount, 0)) })
    );
    conn.on(E.STREAM_END, () => {
      this.emit('event', { id: nextId(), type: 'streamEnd', ts: Date.now() });
      this.setStatus({ state: 'disconnected', error: 'Stream ended' });
      this.scheduleRetry();
    });
    conn.on(ControlEvent.DISCONNECTED, () => {
      if (this.conn !== conn || this.status.state === 'disconnected') return;
      this.setStatus({ state: 'disconnected' });
      this.scheduleRetry();
    });
    conn.on(ControlEvent.ERROR, (err) => console.error('[tiktok]', err?.info || err?.message || err));
  }

  async disconnect() {
    clearTimeout(this.retryTimer);
    this.autoReconnect = false;
    const conn = this.conn;
    this.conn = null;
    if (conn) {
      try {
        await conn.disconnect();
      } catch {}
    }
    if (this.status.state !== 'disconnected' || this.status.waiting) this.setStatus({ state: 'disconnected', roomId: null, waiting: false });
  }
}
