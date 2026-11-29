// Wraps tiktok-live-connector and turns its raw messages into one simple event shape:
// { id, type, ts, user: { uniqueId, nickname, avatar }, ...type-specific fields }
import { EventEmitter } from 'node:events';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';

let seq = 0;
const nextId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

const first = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== '');

function imageUrl(img) {
  if (!img) return undefined;
  return first(img.urlList?.[0], img.url?.[0], img.url_list?.[0], typeof img === 'string' ? img : undefined);
}

export function normalizeUser(u = {}) {
  const uniqueId = first(u.uniqueId, u.displayId, u.username, u.specialId, u.id, 'unknown');
  return {
    uniqueId: String(uniqueId),
    nickname: String(first(u.nickname, uniqueId)),
    avatar: first(imageUrl(u.profilePicture), imageUrl(u.avatarThumb), imageUrl(u.avatarMedium), u.profilePictureUrl) || '',
  };
}

function normalizeGift(d) {
  const ext = d.extendedGiftInfo || {};
  const det = d.giftDetails || {};
  const g = d.gift || {};
  const giftType = Number(first(det.giftType, g.type, ext.type, 0));
  return {
    id: String(first(d.giftId, g.id, ext.id, '')),
    name: String(first(det.giftName, g.name, ext.name, 'Gift')),
    diamonds: Number(first(det.diamondCount, g.diamondCount, ext.diamond_count, ext.diamondCount, 0)),
    image: first(det.giftImage?.giftPictureUrl, imageUrl(g.image), imageUrl(ext.image), imageUrl(ext.icon)) || '',
    count: Math.max(1, Number(first(d.repeatCount, d.comboCount, 1))),
    // Streakable gifts (type 1) fire repeatedly; only the event with repeatEnd is final.
    streaking: giftType === 1 && !d.repeatEnd,
  };
}

export class TikTokBridge extends EventEmitter {
  constructor() {
    super();
    this.conn = null;
    this.status = { state: 'disconnected', username: '', roomId: null, error: null };
  }

  setStatus(patch) {
    this.status = { ...this.status, ...patch };
    this.emit('status', this.status);
  }

  publish(type, data, extra = {}) {
    this.emit('event', { id: nextId(), type, ts: Date.now(), user: normalizeUser(data?.user), ...extra });
  }

  async connect(username, { signApiKey } = {}) {
    await this.disconnect();
    username = String(username || '').trim().replace(/^@/, '');
    if (!username) throw new Error('Enter a TikTok username first.');

    this.setStatus({ state: 'connecting', username, roomId: null, error: null });
    const conn = new TikTokLiveConnection(username, {
      enableExtendedGiftInfo: true,
      processInitialData: false,
      ...(signApiKey ? { signApiKey } : {}),
    });
    this.conn = conn;

    conn.on(WebcastEvent.CHAT, (d) => this.publish('chat', d, { comment: String(d.comment ?? '') }));
    conn.on(WebcastEvent.GIFT, (d) => {
      const gift = normalizeGift(d);
      this.publish(gift.streaking ? 'giftStreak' : 'gift', d, { gift });
    });
    conn.on(WebcastEvent.LIKE, (d) =>
      this.publish('like', d, { likeCount: Number(d.likeCount || 1), totalLikes: Number(d.totalLikeCount || 0) })
    );
    conn.on(WebcastEvent.FOLLOW, (d) => this.publish('follow', d));
    conn.on(WebcastEvent.SHARE, (d) => this.publish('share', d));
    conn.on(WebcastEvent.MEMBER, (d) => this.publish('join', d));
    conn.on(WebcastEvent.SUB_NOTIFY ?? 'subNotify', (d) => this.publish('subscribe', d));
    conn.on(WebcastEvent.ROOM_USER, (d) =>
      this.emit('event', { id: nextId(), type: 'viewers', ts: Date.now(), viewerCount: Number(d.viewerCount || 0) })
    );
    conn.on(WebcastEvent.STREAM_END, () => {
      this.emit('event', { id: nextId(), type: 'streamEnd', ts: Date.now() });
      this.setStatus({ state: 'disconnected', error: 'Stream ended' });
    });
    conn.on(ControlEvent.DISCONNECTED, () => {
      if (this.conn === conn && this.status.state !== 'disconnected') this.setStatus({ state: 'disconnected' });
    });
    conn.on(ControlEvent.ERROR, (err) => console.error('[tiktok]', err?.info || err?.message || err));

    try {
      const state = await conn.connect();
      if (this.conn !== conn) return this.status;
      this.setStatus({ state: 'connected', roomId: state?.roomId ?? null });
    } catch (err) {
      if (this.conn === conn) this.conn = null;
      const msg = err?.constructor?.name === 'UserOfflineError' ? `@${username} is not live right now.` : err?.message || String(err);
      this.setStatus({ state: 'error', error: msg });
      throw new Error(msg);
    }
    return this.status;
  }

  async disconnect() {
    const conn = this.conn;
    this.conn = null;
    if (conn) {
      try {
        await conn.disconnect();
      } catch {}
    }
    if (this.status.state !== 'disconnected') this.setStatus({ state: 'disconnected', roomId: null });
  }
}
