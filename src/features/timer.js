// Subathon / stream timer: counts down, and gifts, follows, subs, shares and likes add time.
export class Timer {
  constructor(getSettings, onChange, onEnd) {
    this.getSettings = getSettings;
    this.onChange = onChange;
    this.onEnd = onEnd;
    this.likeBucket = 0;
    this.reset();
    this.tick = setInterval(() => this.check(), 500);
    this.tick.unref?.();
  }

  remainingMs() {
    return this.running ? Math.max(0, this.endsAt - Date.now()) : this.pausedMs;
  }

  snapshot() {
    return { running: this.running, remainingMs: this.remainingMs(), endsAt: this.running ? this.endsAt : null, title: this.getSettings().timer.title };
  }

  emit() {
    this.onChange(this.snapshot());
  }

  reset() {
    this.running = false;
    this.ended = false;
    this.pausedMs = (Number(this.getSettings().timer.startSeconds) || 0) * 1000;
    this.endsAt = 0;
    this.emit?.();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.ended = false;
    this.endsAt = Date.now() + this.pausedMs;
    this.emit();
  }

  pause() {
    if (!this.running) return;
    this.pausedMs = this.remainingMs();
    this.running = false;
    this.emit();
  }

  set(seconds) {
    const ms = Math.max(0, Number(seconds) || 0) * 1000;
    if (this.running) this.endsAt = Date.now() + ms;
    else this.pausedMs = ms;
    this.ended = false;
    this.emit();
  }

  add(seconds) {
    if (!seconds) return;
    const max = (Number(this.getSettings().timer.maxSeconds) || 0) * 1000;
    let next = this.remainingMs() + seconds * 1000;
    if (max) next = Math.min(next, max);
    this.set(next / 1000);
  }

  // Adds time for live events using the rates in settings.timer.
  fromEvent(ev) {
    const t = this.getSettings().timer;
    if (!this.running) return;
    let s = 0;
    if (ev.type === 'gift') s = ev.gift.diamonds * ev.gift.count * (Number(t.perCoin) || 0);
    else if (ev.type === 'follow') s = Number(t.perFollow) || 0;
    else if (ev.type === 'subscribe') s = Number(t.perSubscribe) || 0;
    else if (ev.type === 'share') s = Number(t.perShare) || 0;
    else if (ev.type === 'like') {
      this.likeBucket += ev.likeCount || 1;
      s = Math.floor(this.likeBucket / 100) * (Number(t.per100Likes) || 0);
      this.likeBucket %= 100;
    }
    if (s) this.add(s);
  }

  check() {
    if (this.running && !this.ended && this.remainingMs() <= 0) {
      this.ended = true;
      this.running = false;
      this.pausedMs = 0;
      this.emit();
      this.onEnd();
    }
  }
}
