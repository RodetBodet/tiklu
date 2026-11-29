// Shared browser helpers for the dashboard and every overlay.
//
// connectTiklu(handlers) opens the WebSocket at /ws and reconnects automatically.
// Each server message has a `kind`; handlers are named on<Kind>, e.g. onEvent, onAlert, onTimer.
export function connectTiklu(handlers = {}) {
  let ws;
  let retry = 500;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  const open = () => {
    ws = new WebSocket(url);
    ws.onopen = () => {
      retry = 500;
      handlers.onOpen?.();
    };
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      const name = `on${msg.kind[0].toUpperCase()}${msg.kind.slice(1)}`;
      handlers[name]?.(msg);
      handlers.onAny?.(msg);
    };
    ws.onclose = () => {
      handlers.onClose?.();
      setTimeout(open, retry);
      retry = Math.min(retry * 2, 8000);
    };
  };
  open();
  return { close: () => ws?.close() };
}

export async function api(method, path, body) {
  const isJson = body !== undefined && !(body instanceof Blob);
  const res = await fetch(path, {
    method,
    headers: isJson ? { 'content-type': 'application/json' } : undefined,
    body: isJson ? JSON.stringify(body) : body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

export const params = new URLSearchParams(location.search);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Only http(s), same-origin paths and data:image URLs may be used as media sources.
export function safeUrl(u) {
  u = String(u ?? '').trim();
  if (!u) return '';
  if (/^(https?:)?\/\//i.test(u) || /^data:image\//i.test(u) || u.startsWith('/')) return u;
  return '';
}

export function avatar(user, cls = 'av') {
  const src = safeUrl(user?.avatar);
  const letter = esc((user?.nickname || user?.uniqueId || '?').trim().charAt(0).toUpperCase());
  return src ? `<img class="${cls}" src="${esc(src)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : `<span class="${cls}">${letter}</span>`;
}

export const fmt = (n) => new Intl.NumberFormat().format(Math.round(Number(n) || 0));

export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
}

// ---------- Text to speech player ----------
// Plays `tts` messages from the server one after another. Google voices are fetched as MP3 from
// this server (works in OBS); browser voices use the Web Speech API.
export function createTtsPlayer() {
  const queue = [];
  let playing = null;
  const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0);

  function done() {
    playing = null;
    next();
  }

  function next() {
    if (playing || !queue.length) return;
    const t = queue.shift();
    playing = t;
    if (t.engine === 'browser' && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(t.text);
      const voices = speechSynthesis.getVoices();
      const voice = t.randomSeed && voices.length ? voices[hash(t.randomSeed) % voices.length] : voices.find((v) => v.name === t.browserVoice);
      if (voice) u.voice = voice;
      u.rate = t.rate || 1;
      u.volume = t.volume ?? 1;
      u.onend = u.onerror = done;
      speechSynthesis.speak(u);
    } else {
      const audio = new Audio(`/api/tts.mp3?voice=${encodeURIComponent(t.voice || 'en|com')}&text=${encodeURIComponent(t.text)}`);
      audio.volume = Math.min(1, Math.max(0, t.volume ?? 1));
      audio.playbackRate = t.rate || 1;
      audio.onended = audio.onerror = done;
      t.audio = audio;
      audio.play().catch(done);
    }
  }

  return {
    say(t) {
      if (queue.length > 30) queue.shift();
      queue.push(t);
      next();
    },
    skip() {
      if (playing?.audio) playing.audio.pause();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      done();
    },
    clear() {
      queue.length = 0;
      this.skip();
    },
    get length() {
      return queue.length + (playing ? 1 : 0);
    },
  };
}
