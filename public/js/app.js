import { connectTiklu, api, esc, avatarHtml, createSpeaker } from './client.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let settings = {};
let status = { state: 'disconnected' };
const speaker = createSpeaker(() => settings.tts);
const speakLocally = () => localStorage.getItem('tiklu.ttsLocal') !== '0';

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 2200);
}

// ---------- Navigation ----------
function showPage(name) {
  for (const btn of $$('#nav button')) {
    if (btn.dataset.page === name) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  for (const page of $$('.page')) page.hidden = page.id !== `page-${name}`;
  history.replaceState(null, '', `#${name}`);
}
$('#nav').addEventListener('click', (e) => {
  const page = e.target.closest('button')?.dataset.page;
  if (page) showPage(page);
});
showPage(location.hash.slice(1) || 'live');
window.addEventListener('hashchange', () => showPage(location.hash.slice(1) || 'live'));

// ---------- Connection ----------
const STATE_LABEL = { connected: 'Live', connecting: 'Connecting…', disconnected: 'Disconnected', error: 'Error' };

function renderStatus() {
  const pill = $('#status-pill');
  pill.dataset.state = status.state;
  pill.textContent = status.state === 'connected' ? `Live · @${status.username}` : STATE_LABEL[status.state] || status.state;
  const busy = status.state === 'connecting';
  const on = status.state === 'connected' || busy;
  $('#connect-btn').hidden = on;
  $('#disconnect-btn').hidden = !on;
  $('#username').disabled = on;
  const err = $('#connect-error');
  err.hidden = !(status.state === 'error' && status.error);
  err.textContent = status.error || '';
}

$('#connect-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = $('#username').value.trim();
  if (!username) return $('#username').focus();
  try {
    await api('POST', '/api/connect', { username });
  } catch {
    /* status message arrives over the socket */
  }
});
$('#disconnect-btn').addEventListener('click', () => api('POST', '/api/disconnect'));

// ---------- Stats ----------
const fmt = new Intl.NumberFormat();
function renderStats(s) {
  for (const el of $$('[data-stat]')) el.textContent = fmt.format(s[el.dataset.stat] ?? 0);
  const list = $('#gifters');
  list.innerHTML = (s.topGifters || [])
    .slice(0, 5)
    .map((g) => `<li>${avatarHtml(g.user)}<span>${esc(g.user.nickname)}</span><span class="amt">${fmt.format(g.diamonds)} 💎</span></li>`)
    .join('');
  $('#gifters-empty').hidden = (s.topGifters || []).length > 0;
}
$('#reset-stats').addEventListener('click', () => api('POST', '/api/stats/reset'));

// ---------- Event feed ----------
const feed = $('#feed');
const filters = new Set($$('#feed-filters .chip[aria-pressed="true"]').map((c) => c.dataset.filter));
const FEED_MAX = 200;

$('#feed-filters').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const on = chip.getAttribute('aria-pressed') !== 'true';
  chip.setAttribute('aria-pressed', String(on));
  on ? filters.add(chip.dataset.filter) : filters.delete(chip.dataset.filter);
  applyFilters();
});

function filterKey(type) {
  return type === 'subscribe' ? 'follow' : type;
}
function applyFilters() {
  for (const li of feed.children) li.hidden = !filters.has(filterKey(li.dataset.type));
}

function describe(ev) {
  switch (ev.type) {
    case 'chat': return ['chat', esc(ev.comment)];
    case 'gift': return ['gift', `sent <strong>${ev.gift.count}× ${esc(ev.gift.name)}</strong> (${fmt.format(ev.gift.diamonds * ev.gift.count)} 💎)`];
    case 'like': return ['like', `sent ${ev.likeCount} likes`];
    case 'follow': return ['follow', 'followed you'];
    case 'share': return ['share', 'shared the live'];
    case 'join': return ['join', 'joined'];
    case 'subscribe': return ['sub', 'subscribed'];
    default: return null;
  }
}

function addEvent(ev) {
  const d = describe(ev);
  if (!d) return;
  const li = document.createElement('li');
  li.dataset.type = ev.type;
  li.hidden = !filters.has(filterKey(ev.type));
  const time = new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  li.innerHTML = `${avatarHtml(ev.user)}
    <div><span class="tag">${d[0]}</span><span class="who">${esc(ev.user?.nickname)}</span> <span class="what">${d[1]}</span></div>
    <time>${time}</time>`;
  feed.prepend(li);
  while (feed.children.length > FEED_MAX) feed.lastChild.remove();
  $('#feed-empty').hidden = true;
}

$('#simulate').addEventListener('click', (e) => {
  const type = e.target.closest('[data-sim]')?.dataset.sim;
  if (type) api('POST', '/api/simulate', { type }).catch((err) => toast(err.message));
});

// ---------- Socket ----------
connectTiklu({
  onHello(m) {
    status = m.status;
    settings = m.settings;
    if (!$('#username').value) $('#username').value = settings.username || '';
    renderStatus();
    renderStats(m.stats);
    feed.innerHTML = '';
    m.recent.forEach(addEvent);
    $('#feed-empty').hidden = feed.children.length > 0;
    fillSettingsForms();
  },
  onStatus(s) {
    status = s;
    renderStatus();
  },
  onStats: renderStats,
  onEvent: addEvent,
  onSettings(s) {
    settings = s;
  },
  onAction({ action }) {
    if (action.type === 'tts' && speakLocally()) speaker.say(action.text);
  },
});

// ---------- Actions (rules editor) ----------
let rules = [];
let triggerTypes = [];
let actionTypes = [];

const TRIGGER_LABEL = { gift: 'Gift received', follow: 'New follower', share: 'Live shared', like: 'Likes', chat: 'Chat message', join: 'Viewer joined', subscribe: 'New subscriber' };
const ACTION_LABEL = { alert: 'Show alert', tts: 'Speak text', sound: 'Play sound', webhook: 'Call webhook' };
const ACTION_FIELDS = {
  alert: [
    ['text', 'Alert text', 'text', 'wide'],
    ['imageUrl', 'Image / GIF URL (optional)', 'url'],
    ['soundUrl', 'Sound URL (optional)', 'url'],
    ['durationSec', 'Duration (sec)', 'number'],
  ],
  tts: [['text', 'Text to speak', 'text', 'wide']],
  sound: [
    ['url', 'Sound URL (mp3, wav, ogg)', 'url', 'wide'],
    ['volume', 'Volume 0–1', 'number'],
  ],
  webhook: [['url', 'POST event JSON to URL', 'url', 'wide']],
};
const TRIGGER_FIELDS = {
  gift: [
    ['giftName', 'Gift name (empty = any)', 'text'],
    ['minDiamonds', 'Min. diamonds', 'number'],
  ],
  chat: [['command', 'Command, e.g. !hello (empty = any)', 'text']],
  like: [['every', 'Fire every N likes', 'number']],
};

const opt = (value, label, sel) => `<option value="${esc(value)}"${value === sel ? ' selected' : ''}>${esc(label)}</option>`;
const input = (scope, ri, ai, [key, label, type, cls], obj) =>
  `<label class="field ${cls || ''}">${esc(label)}<input type="${type === 'url' ? 'text' : type}" data-scope="${scope}" data-r="${ri}" data-a="${ai}" data-k="${key}" value="${esc(obj?.[key] ?? '')}"${type === 'number' ? ' step="any" min="0"' : ''}></label>`;

function renderRules() {
  const root = $('#rules');
  if (!rules.length) {
    root.innerHTML = '<div class="card empty">No actions yet. Click “Add action” to create one.</div>';
    return;
  }
  root.innerHTML = rules
    .map((r, ri) => {
      const tFields = (TRIGGER_FIELDS[r.trigger.type] || []).map((f) => input('trigger', ri, -1, f, r.trigger)).join('');
      const actions = (r.actions || [])
        .map(
          (a, ai) => `<div class="action">
            <select data-scope="action-type" data-r="${ri}" data-a="${ai}">${actionTypes.map((t) => opt(t, ACTION_LABEL[t] || t, a.type)).join('')}</select>
            <div class="fields">${(ACTION_FIELDS[a.type] || []).map((f) => input('action', ri, ai, f, a)).join('')}</div>
            <button class="btn btn-ghost btn-sm btn-danger" data-do="remove-action" data-r="${ri}" data-a="${ai}" aria-label="Remove action">✕</button>
          </div>`
        )
        .join('');
      return `<div class="card rule" data-enabled="${r.enabled}">
        <div class="rule-top">
          <label class="check" title="Enabled"><input type="checkbox" data-scope="rule" data-r="${ri}" data-k="enabled"${r.enabled ? ' checked' : ''}></label>
          <input type="text" data-scope="rule" data-r="${ri}" data-k="name" value="${esc(r.name)}" aria-label="Action name">
          <button class="btn btn-sm" data-do="test" data-r="${ri}">Test</button>
          <button class="btn btn-ghost btn-sm btn-danger" data-do="remove-rule" data-r="${ri}">Delete</button>
        </div>
        <div class="section-label">When</div>
        <div class="fields">
          <label class="field">Event<select data-scope="trigger-type" data-r="${ri}">${triggerTypes.map((t) => opt(t, TRIGGER_LABEL[t] || t, r.trigger.type)).join('')}</select></label>
          ${tFields}
          <label class="field">Cooldown (sec)<input type="number" min="0" step="any" data-scope="rule" data-r="${ri}" data-k="cooldownSec" value="${esc(r.cooldownSec ?? 0)}"></label>
        </div>
        <div class="section-label">Do</div>
        ${actions || '<p class="hint">No steps yet.</p>'}
        <div><button class="btn btn-sm" data-do="add-action" data-r="${ri}">+ Add step</button></div>
      </div>`;
    })
    .join('');
}

function coerce(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.type === 'number') return el.value === '' ? undefined : Number(el.value);
  return el.value;
}

$('#rules').addEventListener('input', (e) => {
  const el = e.target;
  const r = rules[el.dataset.r];
  if (!r) return;
  const { scope, k } = el.dataset;
  if (scope === 'rule') {
    r[k] = coerce(el);
    if (k === 'enabled') el.closest('.rule').dataset.enabled = String(r.enabled);
  } else if (scope === 'trigger') r.trigger[k] = coerce(el);
  else if (scope === 'action') r.actions[el.dataset.a][k] = coerce(el);
});

$('#rules').addEventListener('change', (e) => {
  const el = e.target;
  const r = rules[el.dataset.r];
  if (!r) return;
  if (el.dataset.scope === 'trigger-type') {
    r.trigger = { type: el.value };
    renderRules();
  } else if (el.dataset.scope === 'action-type') {
    r.actions[el.dataset.a] = { type: el.value, ...(el.value === 'alert' ? { durationSec: 5 } : {}) };
    renderRules();
  }
});

$('#rules').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-do]');
  if (!btn) return;
  const ri = Number(btn.dataset.r);
  const r = rules[ri];
  switch (btn.dataset.do) {
    case 'add-action':
      r.actions.push({ type: 'alert', text: '{nickname}!', durationSec: 5 });
      break;
    case 'remove-action':
      r.actions.splice(Number(btn.dataset.a), 1);
      break;
    case 'remove-rule':
      if (!confirm(`Delete “${r.name}”?`)) return;
      rules.splice(ri, 1);
      break;
    case 'test':
      try {
        await saveRules(true);
        await api('POST', `/api/rules/${encodeURIComponent(rules[ri].id)}/test`);
        toast('Test sent to overlays');
      } catch (err) {
        toast(err.message);
      }
      return;
  }
  renderRules();
});

$('#add-rule').addEventListener('click', () => {
  rules.push({
    id: Math.random().toString(36).slice(2, 10),
    name: 'New action',
    enabled: true,
    cooldownSec: 0,
    trigger: { type: 'gift' },
    actions: [{ type: 'alert', text: '{nickname} sent {count}x {gift}!', durationSec: 5 }],
  });
  renderRules();
  $('#rules').lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

async function saveRules(quiet) {
  const res = await api('PUT', '/api/rules', { rules });
  rules = res.rules;
  if (!quiet) {
    renderRules();
    toast('Actions saved');
  }
}
$('#save-rules').addEventListener('click', () => saveRules().catch((err) => toast(err.message)));

api('GET', '/api/rules').then((res) => {
  rules = res.rules;
  triggerTypes = res.triggerTypes;
  actionTypes = res.actionTypes;
  renderRules();
});

// ---------- Overlays ----------
const OVERLAYS = [
  ['alerts', 'Alerts', 'Shows alerts and plays sounds from your Actions.', '1920 × 1080'],
  ['chat', 'Chat', 'Live chat messages with avatars.', '400 × 700'],
  ['goal', 'Goal bar', 'Progress toward the goal set in Settings.', '800 × 120'],
  ['gifters', 'Top gifters', 'Leaderboard of diamonds sent this session.', '400 × 500'],
  ['feed', 'Event feed', 'Recent follows, shares and gifts.', '400 × 600'],
  ['tts', 'Text to speech', 'Open in a normal browser tab to hear TTS.', 'Browser tab'],
];
$('#overlay-list').innerHTML = OVERLAYS.map(([id, name, desc, size]) => {
  const url = `${location.origin}/overlays/${id}.html`;
  return `<div class="card overlay-card">
    <div><h3>${name}</h3><p class="muted small">${desc} Suggested size: ${size}.</p></div>
    ${id === 'tts' ? '' : `<div class="preview"><iframe src="${url}?preview=1" loading="lazy" title="${name} preview"></iframe></div>`}
    <div class="url"><input type="text" readonly value="${url}"><button class="btn btn-sm" data-copy="${url}">Copy</button><a class="btn btn-sm btn-ghost" href="${url}" target="_blank">Open</a></div>
  </div>`;
}).join('');
$('#overlay-list').addEventListener('click', async (e) => {
  const url = e.target.closest('[data-copy]')?.dataset.copy;
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    toast('URL copied');
  } catch {
    toast(url);
  }
});

// ---------- TTS + Settings forms ----------
function loadVoices() {
  const sel = $('#tts-voice');
  const voices = 'speechSynthesis' in window ? speechSynthesis.getVoices() : [];
  sel.innerHTML = opt('', 'Default', settings.tts?.voice) + voices.map((v) => opt(v.name, `${v.name} (${v.lang})`, settings.tts?.voice)).join('');
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = loadVoices;

function fillSettingsForms() {
  const t = settings.tts || {};
  $('#tts-enabled').checked = !!t.enabled;
  $('#tts-local').checked = speakLocally();
  $('#tts-template').value = t.chatTemplate || '';
  $('#tts-rate').value = t.rate ?? 1;
  $('#tts-volume').value = t.volume ?? 1;
  $('#tts-max').value = t.maxLength ?? 200;
  loadVoices();
  const g = settings.goal || {};
  $('#goal-metric').value = g.metric || 'likes';
  $('#goal-target').value = g.target ?? 1000;
  $('#goal-label').value = g.label || '';
  $('#chat-max').value = settings.chat?.maxMessages ?? 12;
  $('#chat-hide').value = settings.chat?.hideAfterSec ?? 0;
  $('#sign-key').placeholder = settings.hasSignApiKey ? '•••••••• (saved, type to replace)' : 'Leave empty to use the free tier';
}

function readTts() {
  return {
    enabled: $('#tts-enabled').checked,
    readChat: true,
    chatTemplate: $('#tts-template').value,
    voice: $('#tts-voice').value,
    rate: Number($('#tts-rate').value),
    volume: Number($('#tts-volume').value),
    maxLength: Number($('#tts-max').value) || 200,
  };
}

$('#tts-local').addEventListener('change', (e) => localStorage.setItem('tiklu.ttsLocal', e.target.checked ? '1' : '0'));
$('#tts-test').addEventListener('click', () => {
  const prev = settings.tts;
  settings.tts = readTts();
  speaker.say($('#tts-test-text').value);
  settings.tts = prev;
});
$('#tts-skip').addEventListener('click', () => speaker.skip());
$('#tts-save').addEventListener('click', async () => {
  settings = await api('PUT', '/api/settings', { tts: readTts() });
  toast('Text to speech saved');
});

$('#settings-save').addEventListener('click', async () => {
  const patch = {
    goal: { metric: $('#goal-metric').value, target: Number($('#goal-target').value) || 1, label: $('#goal-label').value },
    chat: { maxMessages: Number($('#chat-max').value) || 12, hideAfterSec: Number($('#chat-hide').value) || 0 },
  };
  const key = $('#sign-key').value.trim();
  if (key) patch.signApiKey = key;
  settings = await api('PUT', '/api/settings', patch);
  $('#sign-key').value = '';
  fillSettingsForms();
  toast('Settings saved');
});
