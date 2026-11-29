// Shared browser helper for the dashboard and every overlay.
// Usage: const tiklu = connectTiklu({ onHello, onEvent, onAction, onStats, onStatus, onSettings });
export function connectTiklu(handlers = {}) {
  let ws;
  let retry = 500;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

  function open() {
    ws = new WebSocket(url);
    ws.onopen = () => {
      retry = 500;
      handlers.onOpen?.();
    };
    ws.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      const fn = {
        hello: handlers.onHello,
        event: handlers.onEvent && ((m) => handlers.onEvent(m.event)),
        action: handlers.onAction,
        stats: handlers.onStats && ((m) => handlers.onStats(m.stats)),
        status: handlers.onStatus && ((m) => handlers.onStatus(m.status)),
        settings: handlers.onSettings && ((m) => handlers.onSettings(m.settings)),
      }[msg.kind];
      fn?.(msg);
    };
    ws.onclose = () => {
      handlers.onClose?.();
      setTimeout(open, retry);
      retry = Math.min(retry * 2, 8000);
    };
  }
  open();
  return { close: () => ws?.close() };
}

export async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

export const params = new URLSearchParams(location.search);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Safe URL for use in src attributes: only http(s), data:image and same-origin paths.
export function safeUrl(u) {
  u = String(u ?? '').trim();
  if (!u) return '';
  if (/^(https?:)?\/\//i.test(u) || /^data:image\//i.test(u) || u.startsWith('/')) return u;
  return '';
}

export function avatarHtml(user, cls = 'avatar') {
  const src = safeUrl(user?.avatar);
  const letter = esc((user?.nickname || user?.uniqueId || '?').trim().charAt(0).toUpperCase());
  return src
    ? `<img class="${cls}" src="${esc(src)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="${cls} avatar-fallback">${letter}</span>`;
}

// Text-to-speech using the browser's built-in voices (free, offline on most systems).
export function createSpeaker(getSettings) {
  const queue = [];
  let speaking = false;
  function next() {
    if (speaking || !queue.length || !('speechSynthesis' in window)) return;
    const s = getSettings() || {};
    const u = new SpeechSynthesisUtterance(queue.shift());
    const voice = speechSynthesis.getVoices().find((v) => v.name === s.voice);
    if (voice) u.voice = voice;
    u.rate = Number(s.rate) || 1;
    u.volume = Number(s.volume ?? 1);
    speaking = true;
    u.onend = u.onerror = () => {
      speaking = false;
      next();
    };
    speechSynthesis.speak(u);
  }
  return {
    say(text) {
      if (!text) return;
      if (queue.length > 20) queue.shift();
      queue.push(text);
      next();
    },
    skip() {
      speechSynthesis.cancel();
    },
    clear() {
      queue.length = 0;
      speechSynthesis.cancel();
    },
  };
}
