// Song requests from YouTube links: "!sr https://youtu.be/..." adds the video to a queue that the
// /overlays/songs.html player works through. No API key or premium account needed.
export function youtubeId(input) {
  const s = String(input || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : null;
}

export class SongQueue {
  constructor(getSettings, onChange) {
    this.getSettings = getSettings;
    this.onChange = onChange;
    this.queue = [];
    this.current = null;
  }

  snapshot() {
    return { current: this.current, queue: this.queue };
  }

  async add(input, user) {
    const cfg = this.getSettings().songs;
    const id = youtubeId(input);
    if (!id) throw new Error('Send a YouTube link, e.g. !sr https://youtu.be/dQw4w9WgXcQ');
    if (this.queue.length >= cfg.maxQueue) throw new Error('The song queue is full.');
    const mine = this.queue.filter((s) => s.user?.uniqueId === user?.uniqueId).length;
    if (user && mine >= cfg.maxPerUser) throw new Error(`You can have ${cfg.maxPerUser} songs in the queue.`);
    if (this.queue.some((s) => s.id === id) || this.current?.id === id) throw new Error('That song is already queued.');
    let title = id;
    try {
      const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) title = (await res.json()).title || id;
      else if (res.status === 401 || res.status === 404) throw new Error('That video is private, removed or not embeddable.');
    } catch (err) {
      if (err.message.startsWith('That video')) throw err;
    }
    const song = { id, title, user: user ? { uniqueId: user.uniqueId, nickname: user.nickname } : null, ts: Date.now() };
    this.queue.push(song);
    if (!this.current) this.next();
    else this.onChange(this.snapshot());
    return song;
  }

  next() {
    this.current = this.queue.shift() || null;
    this.onChange(this.snapshot());
    return this.current;
  }

  remove(id) {
    this.queue = this.queue.filter((s) => s.id !== id);
    this.onChange(this.snapshot());
  }

  clear() {
    this.queue = [];
    this.current = null;
    this.onChange(this.snapshot());
  }
}
