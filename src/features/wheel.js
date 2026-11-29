// Wheel of fortune. The server picks the result (weighted), tells overlays to animate to it,
// and fires a "Wheel result" event once the spin finishes so actions can react to the outcome.
export function pickWeighted(segments, rand = Math.random) {
  const total = segments.reduce((s, x) => s + Math.max(0, Number(x.weight) || 0), 0);
  if (total <= 0) return Math.floor(rand() * segments.length);
  let r = rand() * total;
  for (let i = 0; i < segments.length; i++) {
    r -= Math.max(0, Number(segments[i].weight) || 0);
    if (r < 0) return i;
  }
  return segments.length - 1;
}

export class Wheel {
  constructor(getSettings, broadcast, onResult) {
    this.getSettings = getSettings;
    this.broadcast = broadcast;
    this.onResult = onResult;
    this.queue = [];
    this.spinning = false;
    this.history = [];
  }

  spin(user) {
    if (this.queue.length >= 20) return false;
    this.queue.push(user || null);
    this.next();
    return true;
  }

  next() {
    if (this.spinning || !this.queue.length) return;
    const w = this.getSettings().wheel;
    const segments = (w.segments || []).filter((s) => s.label);
    if (segments.length < 2) {
      this.queue.length = 0;
      return;
    }
    const user = this.queue.shift();
    const index = pickWeighted(segments);
    const spinMs = Math.max(2, Number(w.spinSeconds) || 6) * 1000;
    this.spinning = true;
    this.broadcast({ kind: 'wheel', spin: { segments, index, spinMs, user, id: Date.now() } });
    setTimeout(() => {
      this.spinning = false;
      const result = segments[index].label;
      this.history.unshift({ ts: Date.now(), result, user });
      this.history.length = Math.min(this.history.length, 50);
      this.onResult(result, user);
      setTimeout(() => this.next(), 1500);
    }, spinMs + 300);
  }
}
