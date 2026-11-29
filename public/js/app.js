// Dashboard shell: shared state, the connection bar, routing between pages, and the TTS player.
// Each page lives in /js/pages/<name>.js and exports `render(main, app)`; it may return a cleanup fn.
import { connectTiklu, api, createTtsPlayer } from './client.js';
import { $, $$, toast } from './ui.js';

const app = {
  settings: {},
  status: { state: 'disconnected' },
  stats: {},
  goals: [],
  timer: null,
  songs: { current: null, queue: [] },
  drop: null,
  giveaway: null,
  profiles: { active: '', profiles: [] },
  recent: [],
  logs: [],
  meta: null,
  listeners: new Set(),
  tts: createTtsPlayer(),

  // Pages subscribe to server messages; listeners are dropped when the page changes.
  on(fn) {
    this.listeners.add(fn);
  },
  async saveSettings(patch) {
    this.settings = await api('PUT', '/api/settings', patch);
    return this.settings;
  },
  async getMeta() {
    this.meta ??= await api('GET', '/api/meta');
    return this.meta;
  },
  ttsHere() {
    return localStorage.getItem('tiklu.ttsHere') !== '0';
  },
};
window.tiklu = app; // handy for debugging in the console

// ---------- Connection bar ----------
const LABEL = { connected: 'Live', connecting: 'Connecting', disconnected: 'Offline', error: 'Error' };
function renderStatus() {
  const s = app.status;
  const el = $('#status');
  el.dataset.state = s.state;
  let text = LABEL[s.state] || s.state;
  if (s.state === 'connected') text = `Live · @${s.username}`;
  if (s.state === 'error') text = s.error || 'Error';
  if (s.waiting && s.state !== 'connected') text = `${s.error || 'Waiting'} `;
  $('#status-text').textContent = text;
  el.title = text;
  const active = s.state === 'connected' || s.state === 'connecting' || s.waiting;
  $('#connect-btn').hidden = active;
  $('#disconnect-btn').hidden = !active;
  $('#username').disabled = active;
}

$('#connect').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = $('#username').value.trim().replace(/^@/, '');
  if (!username) return $('#username').focus();
  try {
    await api('POST', '/api/connect', { username, autoReconnect: $('#auto').checked });
  } catch (err) {
    if (!$('#auto').checked) toast(err.message, true);
  }
});
$('#disconnect-btn').addEventListener('click', () => api('POST', '/api/disconnect'));

function renderProfiles() {
  const sel = $('#profile');
  sel.innerHTML = app.profiles.profiles.map((p) => `<option value="${p.id}">${p.name.replace(/</g, '&lt;')}</option>`).join('');
  sel.value = app.profiles.active;
}
$('#profile').addEventListener('change', async (e) => {
  await api('POST', `/api/profiles/${e.target.value}/activate`);
  toast('Profile switched');
});

// ---------- Socket ----------
connectTiklu({
  onAny(msg) {
    switch (msg.kind) {
      case 'hello':
        Object.assign(app, { status: msg.status, stats: msg.stats, goals: msg.goals, settings: msg.settings, recent: msg.recent, timer: msg.timer, songs: msg.songs, drop: msg.drop, giveaway: msg.giveaway, profiles: msg.profiles });
        if (!$('#username').value) $('#username').value = app.settings.username || '';
        $('#auto').checked = Boolean(app.settings.autoConnect);
        renderStatus();
        renderProfiles();
        if (!app.started) {
          app.started = true;
          route();
        } else rerender();
        break;
      case 'status': app.status = msg.status; renderStatus(); break;
      case 'stats': app.stats = msg.stats; app.goals = msg.goals; break;
      case 'settings': app.settings = msg.settings; break;
      case 'timer': app.timer = msg.timer; break;
      case 'songs': app.songs = msg.songs; break;
      case 'drop': app.drop = msg.drop; break;
      case 'giveaway': app.giveaway = msg.giveaway; break;
      case 'event':
        if (!['viewers', 'like', 'giftStreak'].includes(msg.event.type)) {
          app.recent.push(msg.event);
          if (app.recent.length > 150) app.recent.shift();
        }
        break;
      case 'log':
        app.logs.unshift(msg.log);
        app.logs.length = Math.min(app.logs.length, 50);
        if (msg.log.level === 'error') toast(msg.log.message, true);
        break;
      case 'tts':
        if (app.ttsHere()) app.tts.say(msg.tts);
        break;
    }
    for (const fn of app.listeners) fn(msg);
  },
});

// ---------- Router ----------
const PAGES = ['live', 'actions', 'overlays', 'media', 'tts', 'points', 'giveaway', 'goals', 'timer', 'wheel', 'songs', 'integrations', 'settings'];
let cleanup = null;
let current = '';

async function show(name) {
  if (!PAGES.includes(name)) name = 'live';
  current = name;
  for (const a of $$('#nav a')) {
    if (a.getAttribute('href') === `#${name}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  cleanup?.();
  cleanup = null;
  app.listeners.clear();
  const main = $('#main');
  try {
    const mod = await import(`./pages/${name}.js`);
    if (current !== name) return;
    main.innerHTML = '';
    cleanup = (await mod.render(main, app)) || null;
  } catch (err) {
    console.error(err);
    main.innerHTML = `<p class="empty">Couldn't load this page: ${err.message}</p>`;
  }
  main.focus?.();
}

function route() {
  show(location.hash.slice(1));
}
function rerender() {
  show(current);
}
window.addEventListener('hashchange', route);
