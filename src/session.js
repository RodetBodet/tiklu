// Numbers for the current stream: totals, per-viewer leaderboards, "last X" and gift counts.
// Reset whenever you connect (or press reset). Long-term viewer data lives in viewers.js.
import { readJson, writeJson, dataFile } from './store.js';
import { debounce } from './util.js';

const GIFTS_FILE = dataFile('gifts.json');

export class Session {
  constructor() {
    this.giftCatalog = readJson(GIFTS_FILE, {}); // name -> { id, name, diamonds, image }
    this.saveCatalog = debounce(() => writeJson(GIFTS_FILE, this.giftCatalog), 2000);
    this.reset();
  }

  reset() {
    this.totals = { likes: 0, follows: 0, shares: 0, coins: 0, gifts: 0, chats: 0, joins: 0, subs: 0, viewers: 0, peakViewers: 0 };
    this.startedAt = Date.now();
    this.users = new Map(); // uniqueId -> { user, coins, likes, chats, gifts }
    this.giftCounts = {}; // gift name (lowercase) -> count
    this.last = {}; // type -> { user, gift?, comment?, ts }
    this.seen = new Set(); // uniqueIds with activity this session (for "first activity")
    this.recent = [];
  }

  userStats(user) {
    let s = this.users.get(user.uniqueId);
    if (!s) this.users.set(user.uniqueId, (s = { user, coins: 0, likes: 0, chats: 0, gifts: 0 }));
    s.user = user;
    return s;
  }

  // Returns true if this is the user's first activity this session.
  markActivity(ev) {
    if (!ev.user || ev.type === 'join' || ev.type === 'viewers') return false;
    if (this.seen.has(ev.user.uniqueId)) return false;
    this.seen.add(ev.user.uniqueId);
    return true;
  }

  apply(ev) {
    const t = this.totals;
    switch (ev.type) {
      case 'like': {
        t.likes = ev.totalLikes > t.likes ? ev.totalLikes : t.likes + (ev.likeCount || 1);
        this.userStats(ev.user).likes += ev.likeCount || 1;
        break;
      }
      case 'follow': t.follows++; break;
      case 'share': t.shares++; break;
      case 'subscribe': t.subs++; break;
      case 'join': t.joins++; break;
      case 'chat': t.chats++; this.userStats(ev.user).chats++; break;
      case 'viewers':
        t.viewers = ev.viewerCount;
        t.peakViewers = Math.max(t.peakViewers, ev.viewerCount);
        break;
      case 'gift': {
        const g = ev.gift;
        const coins = g.diamonds * g.count;
        t.gifts += g.count;
        t.coins += coins;
        const s = this.userStats(ev.user);
        s.coins += coins;
        s.gifts += g.count;
        const key = g.name.toLowerCase();
        this.giftCounts[key] = (this.giftCounts[key] || 0) + g.count;
        if (!this.giftCatalog[g.name] || (g.image && !this.giftCatalog[g.name].image)) {
          this.giftCatalog[g.name] = { id: g.id, name: g.name, diamonds: g.diamonds, image: g.image };
          this.saveCatalog();
        }
        break;
      }
      default:
        return false;
    }
    if (ev.user && ['follow', 'share', 'subscribe', 'gift', 'chat', 'like', 'join'].includes(ev.type)) {
      this.last[ev.type] = { user: ev.user, gift: ev.gift, comment: ev.comment, ts: ev.ts };
    }
    return true;
  }

  topBy(field, n = 10) {
    return [...this.users.values()]
      .filter((s) => s[field] > 0)
      .sort((a, b) => b[field] - a[field])
      .slice(0, n)
      .map((s) => ({ user: s.user, value: s[field] }));
  }

  topGifterId() {
    return this.topBy('coins', 1)[0]?.user.uniqueId;
  }

  // Value of a goal/counter metric: likes, follows, shares, coins, gifts, subs, viewers, chats, gift:<name>
  metric(name) {
    if (name?.startsWith('gift:')) return this.giftCounts[name.slice(5).toLowerCase()] || 0;
    return this.totals[name] ?? 0;
  }

  snapshot() {
    return {
      ...this.totals,
      startedAt: this.startedAt,
      giftCounts: this.giftCounts,
      topGifters: this.topBy('coins'),
      topLikers: this.topBy('likes'),
      topChatters: this.topBy('chats'),
      last: this.last,
    };
  }
}
