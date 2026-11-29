// Goals: progress bars for likes, follows, shares, coins, gifts, subs, a specific gift, or a
// manual counter that actions can push. Reaching a goal fires the "Goal reached" event once.
export class Goals {
  constructor(getSettings, session, onReached) {
    this.getSettings = getSettings;
    this.session = session;
    this.onReached = onReached;
    this.reached = new Set();
  }

  value(goal) {
    const base = goal.metric === 'manual' ? 0 : this.session.metric(goal.metric === 'gift' ? `gift:${goal.gift}` : goal.metric);
    return base + (Number(goal.start) || 0) + (Number(goal.manual) || 0);
  }

  snapshot() {
    return (this.getSettings().goals || []).map((g) => ({ ...g, value: this.value(g) }));
  }

  check() {
    for (const g of this.getSettings().goals || []) {
      const done = this.value(g) >= (Number(g.target) || Infinity);
      if (done && !this.reached.has(g.id)) {
        this.reached.add(g.id);
        this.onReached(g);
      } else if (!done) this.reached.delete(g.id);
    }
  }

  reset() {
    this.reached.clear();
  }
}
