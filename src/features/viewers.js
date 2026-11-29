// Viewer database + points/levels. Persists across streams in data/viewers.json.
//
// Points are earned automatically (coins, shares, follows, chatting, likes) using the rates in
// settings.points, and can be given/taken by actions or spent on commands (e.g. !spin).
import { readJson, writeJson, dataFile } from '../store.js';
import { debounce } from '../util.js';

const FILE = dataFile('viewers.json');

export function levelFor(points, base = 100) {
  // Level n needs base * (n-1)^1.5 points. Level 1 = 0 points.
  let level = 1;
  while (points >= Math.round(base * Math.pow(level, 1.5))) level++;
  return level;
}

export class Viewers {
  constructor(getSettings, onChange = () => {}) {
    this.getSettings = getSettings;
    this.onChange = onChange;
    this.db = readJson(FILE, {});
    this.chatMinute = new Map(); // uniqueId -> minute index last rewarded
    this.likeBuckets = new Map();
    this.log = []; // recent point transactions
    this.save = debounce(() => writeJson(FILE, this.db), 1500);
  }

  get(uniqueId) {
    return this.db[uniqueId];
  }

  touch(user) {
    if (!user?.uniqueId) return null;
    let v = this.db[user.uniqueId];
    if (!v) {
      v = this.db[user.uniqueId] = {
        uniqueId: user.uniqueId, nickname: user.nickname, avatar: user.avatar,
        points: 0, coins: 0, likes: 0, chats: 0, follows: 0, shares: 0,
        firstSeen: Date.now(), lastSeen: Date.now(), voice: '',
      };
    }
    v.nickname = user.nickname || v.nickname;
    v.avatar = user.avatar || v.avatar;
    v.lastSeen = Date.now();
    for (const k of ['isFollower', 'isSubscriber', 'isModerator']) if (user[k]) v[k] = true;
    if (user.teamLevel) v.teamLevel = user.teamLevel;
    this.save();
    return v;
  }

  level(uniqueId) {
    return levelFor(this.db[uniqueId]?.points || 0, this.getSettings().points.levelBase);
  }

  add(user, amount, reason) {
    const v = typeof user === 'string' ? this.db[user] : this.touch(user);
    if (!v || !amount) return v?.points ?? 0;
    const before = this.level(v.uniqueId);
    v.points = Math.max(0, Math.round(v.points + amount));
    this.log.unshift({ ts: Date.now(), uniqueId: v.uniqueId, nickname: v.nickname, amount: Math.round(amount), reason });
    this.log.length = Math.min(this.log.length, 200);
    this.save();
    this.onChange(v, { amount, reason, levelUp: this.level(v.uniqueId) > before ? this.level(v.uniqueId) : 0 });
    return v.points;
  }

  // Spend points. Returns false (and changes nothing) if the viewer can't afford it.
  spend(user, cost, reason) {
    if (!cost) return true;
    const v = this.touch(user);
    if (!v || v.points < cost) return false;
    this.add(user, -cost, reason);
    return true;
  }

  // Automatic earning from live events.
  earn(ev) {
    const p = this.getSettings().points;
    if (!ev.user) return;
    const v = this.touch(ev.user);
    if (!v) return;
    const mult = ev.user.isSubscriber || v.isSubscriber ? Number(p.subscriberMultiplier) || 1 : 1;
    switch (ev.type) {
      case 'gift':
        v.coins += ev.gift.diamonds * ev.gift.count;
        if (p.enabled) this.add(ev.user, ev.gift.diamonds * ev.gift.count * p.perCoin * mult, `${ev.gift.count}× ${ev.gift.name}`);
        break;
      case 'share':
        v.shares++;
        if (p.enabled) this.add(ev.user, p.perShare * mult, 'share');
        break;
      case 'follow':
        v.follows++;
        v.isFollower = true;
        if (p.enabled) this.add(ev.user, p.perFollow * mult, 'follow');
        break;
      case 'chat': {
        v.chats++;
        const minute = Math.floor(ev.ts / 60000);
        if (p.enabled && this.chatMinute.get(v.uniqueId) !== minute) {
          this.chatMinute.set(v.uniqueId, minute);
          this.add(ev.user, p.perChatMinute * mult, 'chatting');
        }
        break;
      }
      case 'like': {
        v.likes += ev.likeCount || 1;
        const total = (this.likeBuckets.get(v.uniqueId) || 0) + (ev.likeCount || 1);
        this.likeBuckets.set(v.uniqueId, total % 100);
        if (p.enabled && total >= 100) this.add(ev.user, Math.floor(total / 100) * p.per100Likes * mult, 'likes');
        break;
      }
    }
    this.save();
  }

  top(field = 'points', n = 10) {
    return Object.values(this.db)
      .sort((a, b) => (b[field] || 0) - (a[field] || 0))
      .slice(0, n)
      .map((v) => ({ ...v, level: this.level(v.uniqueId) }));
  }

  list({ q = '', sort = 'points', limit = 200 } = {}) {
    q = q.toLowerCase();
    return Object.values(this.db)
      .filter((v) => !q || v.uniqueId.toLowerCase().includes(q) || String(v.nickname).toLowerCase().includes(q))
      .sort((a, b) => (b[sort] || 0) - (a[sort] || 0))
      .slice(0, limit)
      .map((v) => ({ ...v, level: this.level(v.uniqueId) }));
  }

  set(uniqueId, patch) {
    const v = this.db[uniqueId];
    if (!v) throw new Error('Viewer not found');
    if (patch.points !== undefined) v.points = Math.max(0, Math.round(Number(patch.points) || 0));
    if (patch.voice !== undefined) v.voice = String(patch.voice);
    this.save();
    return v;
  }

  resetAll() {
    for (const v of Object.values(this.db)) v.points = 0;
    this.save();
  }
}
