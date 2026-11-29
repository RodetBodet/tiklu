// Tiklu server: dashboard + OBS overlays + TikTok LIVE bridge, all on one local port.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import * as store from './store.js';
import { TikTokBridge } from './tiktok.js';
import { RuleEngine, fillTemplate, TRIGGER_TYPES, ACTION_TYPES } from './rules.js';
import { Stats } from './stats.js';
import { simulate } from './simulate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8710;
const HOST = process.env.HOST || '127.0.0.1';
const RECENT_LIMIT = 100;

const bridge = new TikTokBridge();
const stats = new Stats();
const recent = []; // last events, replayed to newly opened pages

// ---------- WebSocket fan-out ----------
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const client of wss.clients) if (client.readyState === 1) client.send(data);
}

function publicSettings() {
  const { signApiKey, ...rest } = store.getSettings();
  return { ...rest, hasSignApiKey: Boolean(signApiKey) };
}

wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      kind: 'hello',
      status: bridge.status,
      stats: stats.snapshot(),
      settings: publicSettings(),
      recent,
    })
  );
});

// ---------- Event pipeline ----------
const engine = new RuleEngine({
  getRules: store.getRules,
  dispatch: (payload) => broadcast({ kind: 'action', ...payload }),
});

function handleEvent(ev) {
  if (ev.type !== 'giftStreak') {
    if (stats.apply(ev)) broadcast({ kind: 'stats', stats: stats.snapshot() });
  }
  if (ev.type !== 'viewers' && ev.type !== 'like') {
    recent.push(ev);
    if (recent.length > RECENT_LIMIT) recent.shift();
  }
  broadcast({ kind: 'event', event: ev });
  if (ev.type === 'giftStreak') return;

  engine.handle(ev);

  const tts = store.getSettings().tts;
  if (tts.enabled && tts.readChat && ev.type === 'chat' && !ev.comment.startsWith('!')) {
    const text = fillTemplate(tts.chatTemplate, ev).slice(0, tts.maxLength || 200);
    broadcast({ kind: 'action', ruleId: 'chat-tts', action: { type: 'tts', text }, event: ev });
  }
}

bridge.on('event', handleEvent);
bridge.on('status', (status) => broadcast({ kind: 'status', status }));

// ---------- HTTP API ----------
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(ROOT, 'public')));

const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
};

app.get('/api/state', wrap(() => ({ status: bridge.status, stats: stats.snapshot(), settings: publicSettings() })));

app.post(
  '/api/connect',
  wrap(async (req) => {
    const username = req.body?.username ?? store.getSettings().username;
    store.updateSettings({ username: String(username || '').replace(/^@/, '') });
    stats.reset();
    broadcast({ kind: 'stats', stats: stats.snapshot() });
    return bridge.connect(username, { signApiKey: store.getSettings().signApiKey });
  })
);

app.post('/api/disconnect', wrap(async () => bridge.disconnect()));

app.get('/api/settings', wrap(() => publicSettings()));
app.put(
  '/api/settings',
  wrap((req) => {
    const patch = { ...(req.body || {}) };
    delete patch.hasSignApiKey;
    if (patch.signApiKey === undefined) delete patch.signApiKey;
    store.updateSettings(patch);
    const s = publicSettings();
    broadcast({ kind: 'settings', settings: s });
    return s;
  })
);

app.get('/api/rules', wrap(() => ({ rules: store.getRules(), triggerTypes: TRIGGER_TYPES, actionTypes: ACTION_TYPES })));
app.put(
  '/api/rules',
  wrap((req) => {
    const rules = req.body?.rules;
    if (!Array.isArray(rules)) throw new Error('Expected { rules: [...] }');
    for (const r of rules) {
      if (!r.id) r.id = Math.random().toString(36).slice(2, 10);
      if (!TRIGGER_TYPES.includes(r.trigger?.type)) throw new Error(`Rule "${r.name}": unknown trigger "${r.trigger?.type}"`);
      r.actions = (r.actions || []).filter((a) => ACTION_TYPES.includes(a.type));
    }
    return { rules: store.setRules(rules) };
  })
);

app.post(
  '/api/simulate',
  wrap((req) => {
    const ev = simulate(req.body?.type, req.body || {});
    handleEvent(ev);
    return { ok: true, event: ev };
  })
);

// Fire one rule's actions with a sample event, from the rule editor's "Test" button.
app.post(
  '/api/rules/:id/test',
  wrap((req) => {
    const rule = store.getRules().find((r) => r.id === req.params.id);
    if (!rule) throw new Error('Rule not found');
    const ev = simulate(rule.trigger.type, { giftName: rule.trigger.giftName, comment: rule.trigger.command });
    for (const action of rule.actions || []) engine.run(rule, action, ev);
    return { ok: true };
  })
);

app.post('/api/stats/reset', wrap(() => {
  stats.reset();
  broadcast({ kind: 'stats', stats: stats.snapshot() });
  return { ok: true };
}));

server.listen(PORT, HOST, () => {
  const base = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
  console.log(`\n  Tiklu is running\n\n  Dashboard:  ${base}\n  Overlays:   ${base}/overlays/alerts.html (see dashboard for all)\n`);
});

const shutdown = async () => {
  await bridge.disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
