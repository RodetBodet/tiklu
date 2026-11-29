// Running totals for the current session: shown on the dashboard and used by goal/top-gifter overlays.
export class Stats {
  constructor() {
    this.reset();
  }

  reset() {
    this.likes = 0;
    this.follows = 0;
    this.shares = 0;
    this.diamonds = 0;
    this.gifts = 0;
    this.chats = 0;
    this.joins = 0;
    this.viewers = 0;
    this.startedAt = Date.now();
    this.gifters = new Map(); // uniqueId -> { user, diamonds }
  }

  apply(ev) {
    switch (ev.type) {
      case 'like':
        // totalLikes from TikTok is authoritative when present.
        this.likes = ev.totalLikes > this.likes ? ev.totalLikes : this.likes + (ev.likeCount || 1);
        break;
      case 'follow': this.follows++; break;
      case 'share': this.shares++; break;
      case 'chat': this.chats++; break;
      case 'join': this.joins++; break;
      case 'viewers': this.viewers = ev.viewerCount; break;
      case 'gift': {
        const value = ev.gift.diamonds * ev.gift.count;
        this.gifts += ev.gift.count;
        this.diamonds += value;
        const g = this.gifters.get(ev.user.uniqueId) || { user: ev.user, diamonds: 0 };
        g.user = ev.user;
        g.diamonds += value;
        this.gifters.set(ev.user.uniqueId, g);
        break;
      }
      default:
        return false;
    }
    return true;
  }

  snapshot() {
    return {
      likes: this.likes,
      follows: this.follows,
      shares: this.shares,
      diamonds: this.diamonds,
      gifts: this.gifts,
      chats: this.chats,
      joins: this.joins,
      viewers: this.viewers,
      startedAt: this.startedAt,
      topGifters: [...this.gifters.values()].sort((a, b) => b.diamonds - a.diamonds).slice(0, 10),
    };
  }
}
