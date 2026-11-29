// Points drop ("first N viewers to type !claim get points") and keyword giveaways.
export class PointsDrop {
  constructor() {
    this.active = null;
  }

  start({ amount = 100, maxClaims = 5, seconds = 60 }) {
    this.active = { amount: Number(amount), maxClaims: Number(maxClaims), endsAt: Date.now() + Number(seconds) * 1000, claimed: [] };
    return this.active;
  }

  // Returns the amount awarded, or 0.
  claim(user) {
    const d = this.active;
    if (!d || Date.now() > d.endsAt || d.claimed.length >= d.maxClaims) return 0;
    if (d.claimed.some((c) => c.uniqueId === user.uniqueId)) return 0;
    d.claimed.push({ uniqueId: user.uniqueId, nickname: user.nickname });
    if (d.claimed.length >= d.maxClaims) d.endsAt = Date.now();
    return d.amount;
  }

  snapshot() {
    const d = this.active;
    return d ? { ...d, open: Date.now() < d.endsAt && d.claimed.length < d.maxClaims } : null;
  }
}

export class Giveaway {
  constructor() {
    this.state = { open: false, keyword: '!join', entries: [], winners: [], subscribersOnly: false, minLevel: 0 };
  }

  open({ keyword = '!join', subscribersOnly = false, minLevel = 0 } = {}) {
    this.state = { open: true, keyword: String(keyword).toLowerCase().trim(), entries: [], winners: [], subscribersOnly, minLevel: Number(minLevel) || 0 };
  }

  close() {
    this.state.open = false;
  }

  enter(user, { level = 1, isSubscriber = false } = {}) {
    const s = this.state;
    if (!s.open || s.entries.some((e) => e.uniqueId === user.uniqueId)) return false;
    if (s.subscribersOnly && !isSubscriber) return false;
    if (level < s.minLevel) return false;
    s.entries.push({ uniqueId: user.uniqueId, nickname: user.nickname, avatar: user.avatar });
    return true;
  }

  draw() {
    const pool = this.state.entries.filter((e) => !this.state.winners.some((w) => w.uniqueId === e.uniqueId));
    if (!pool.length) return null;
    const winner = pool[Math.floor(Math.random() * pool.length)];
    this.state.winners.push(winner);
    return winner;
  }
}
