// Tiklu server: dashboard + overlays + TikTok LIVE bridge + every feature, on one local port.
//
// Data flow:  TikTok → tiktok.js (normalize) → handleEvent() → session stats, points, timer,
//             Actions & Events engine, built-in chat commands, TTS → WebSocket broadcast →
//             dashboard and overlays (which only render what they're told).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import * as store from './store.js';
import { TikTokBridge } from './tiktok.js';
import { Engine, TRIGGERS, WHO } from './engine.js';
import { Session } from './session.js';
import { simulate, SAMPLE_GIFTS } from './simulate.js';
import { Viewers } from './features/viewers.js';
import { Timer } from './features/timer.js';
import { Wheel } from './features/wheel.js';
import { Goals } from './features/goals.js';
import { PointsDrop, Giveaway } from './features/games.js';
import { TTS, GOOGLE_VOICES, googleTts } from './features/tts.js';
import { SongQueue } from './features/songs.js';
import { OBS } from './integrations/obs.js';
import { StreamerBot } from './integrations/streamerbot.js';
import { rcon } from './integrations/rcon.js';
import { pressKeys } from './integrations/keys.js';
import { nextId } from './util.js';
import { sprite } from './icons.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RECENT_LIMIT = 150;
const UPLOAD_TYPES = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|mp3|wav|ogg|m4a)$/i;

export function createApp() {
  store.init();
  const S = () => store.settings();

  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const recent = [];

  function broadcast(msg) {
    const data = JSON.stringify(msg);
    for (const c of wss.clients) if (c.readyState === 1) c.send(data);
  }
  const log = (level, message) => {
    if (level === 'error') console.warn(`[${level}] ${message}`);
    broadcast({ kind: 'log', log: { level, message, ts: Date.now() } });
  };

  function pushRecent(ev) {
    recent.push(ev);
    if (recent.length > RECENT_LIMIT) recent.shift();
  }

  function chatbot(text) {
    if (!text) return;
    const ev = { id: nextId(), type: 'bot', ts: Date.now(), comment: text, user: { uniqueId: 'tiklu', nickname: 'Bot', avatar: '' } };
    pushRecent(ev);
    broadcast({ kind: 'event', event: ev });
  }

  // ---------- Features ----------
  const bridge = new TikTokBridge();
  const session = new Session();
  const viewers = new Viewers(S, (v, change) => {
    broadcast({ kind: 'points', viewer: { uniqueId: v.uniqueId, nickname: v.nickname, points: v.points }, change });
    if (change.levelUp) {
      engine.handle({ id: nextId(), type: 'levelUp', ts: Date.now(), user: { uniqueId: v.uniqueId, nickname: v.nickname, avatar: v.avatar }, level: change.levelUp });
    }
  });
  const tts = new TTS({ getSettings: S, viewers, broadcast });
  const timer = new Timer(S, (t) => broadcast({ kind: 'timer', timer: t }), () => engine.handle({ id: nextId(), type: 'timerEnd', ts: Date.now() }));
  const goals = new Goals(S, session, (g) => engine.handle({ id: nextId(), type: 'goal', ts: Date.now(), goalId: g.id, goalLabel: g.label }));
  const wheel = new Wheel(S, broadcast, (result, user) => {
    chatbot(`🎡 ${user ? `${user.nickname} spun` : 'Wheel'}: ${result}`);
    engine.handle({ id: nextId(), type: 'wheel', ts: Date.now(), result, user: user || undefined });
  });
  const drop = new PointsDrop();
  const giveaway = new Giveaway();
  const songs = new SongQueue(S, (q) => broadcast({ kind: 'songs', songs: q }));
  const obs = new OBS(() => S().integrations.obs);
  const sbot = new StreamerBot(() => S().integrations.streamerbot);

  const guard = (name, fn) => (...args) => {
    Promise.resolve()
      .then(() => fn(...args))
      .catch((err) => log('error', `${name}: ${err.message}`));
  };
  const enabled = (name) => {
    if (S().integrations[name]?.enabled) return true;
    log('warn', `${name} action skipped: turn on ${name} under Integrations.`);
    return false;
  };

  const runners = {
    tts: (text, user) => tts.speak(text, user),
    timer: (s) => timer.add(s),
    goal: (id, amount) => {
      const g = S().goals.find((x) => x.id === id);
      if (!g) return;
      g.manual = (Number(g.manual) || 0) + amount;
      store.saveProfile();
      goals.check();
      scheduleState();
    },
    wheel: (user) => wheel.spin(user),
    obs: {
      scene: guard('OBS', (scene) => enabled('obs') && obs.scene(scene)),
      source: guard('OBS', (scene, source, vis) => enabled('obs') && obs.source(scene, source, vis)),
    },
    webhook: guard('Webhook', async (url, body) => {
      if (!/^https?:\/\//i.test(url)) throw new Error(`not a URL: ${url}`);
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    }),
    minecraft: guard('Minecraft', (cmd) => enabled('minecraft') && rcon(S().integrations.minecraft, [cmd])),
    keys: guard('Keystroke', (keys) => enabled('keystrokes') && pressKeys(keys)),
    streamerbot: guard('Streamer.bot', (action, vars) => enabled('streamerbot') && sbot.doAction(action, vars)),
  };

  const engine = new Engine({ store, viewers, session, broadcast, runners, chatbot });

  // ---------- State broadcasting (throttled) ----------
  let stateTimer = null;
  function scheduleState() {
    if (stateTimer) return;
    stateTimer = setTimeout(() => {
      stateTimer = null;
      broadcast({ kind: 'stats', stats: session.snapshot(), goals: goals.snapshot() });
    }, 200);
  }

  function publicSettings() {
    return { ...S(), hasSignApiKey: Boolean(store.getGlobal().signApiKey) };
  }

  function hello() {
    return {
      kind: 'hello',
      status: bridge.status,
      stats: session.snapshot(),
      goals: goals.snapshot(),
      settings: publicSettings(),
      recent,
      timer: timer.snapshot(),
      songs: songs.snapshot(),
      drop: drop.snapshot(),
      giveaway: giveaway.state,
      profiles: store.listProfiles(),
    };
  }

  // ---------- Built-in chat commands ----------
  function builtInCommands(ev) {
    const p = S().points;
    const c = ev.command;
    const cur = p.currency;
    if (c === p.commands.points) {
      const v = viewers.get(ev.user.uniqueId);
      chatbot(`@${ev.user.nickname} has ${v?.points ?? 0} ${cur} (level ${viewers.level(ev.user.uniqueId)})`);
    } else if (c === p.commands.top) {
      chatbot(`Top ${cur}: ${viewers.top('points', 3).map((v, i) => `${i + 1}. ${v.nickname} ${v.points}`).join(' · ') || 'nobody yet'}`);
    } else if (c === p.commands.claim) {
      const won = drop.claim(ev.user);
      if (won) {
        viewers.add(ev.user, won, 'points drop');
        chatbot(`@${ev.user.nickname} claimed ${won} ${cur}!`);
        broadcast({ kind: 'drop', drop: drop.snapshot() });
      }
    }
    const gw = giveaway.state;
    if (gw.open && c === gw.keyword) {
      const v = viewers.get(ev.user.uniqueId);
      if (giveaway.enter(ev.user, { level: viewers.level(ev.user.uniqueId), isSubscriber: ev.user.isSubscriber || v?.isSubscriber })) {
        broadcast({ kind: 'giveaway', giveaway: gw });
      }
    }
    const w = S().wheel;
    if (w.command && c === w.command.toLowerCase()) {
      if (viewers.spend(ev.user, Number(w.commandCost) || 0, 'wheel spin')) wheel.spin(ev.user);
      else chatbot(`@${ev.user.nickname} a spin costs ${w.commandCost} ${cur}.`);
    }
    const sr = S().songs;
    if (sr.enabled && c === sr.command.toLowerCase()) {
      const cost = Number(sr.cost) || 0;
      if (cost && (viewers.get(ev.user.uniqueId)?.points ?? 0) < cost) return chatbot(`@${ev.user.nickname} a song request costs ${cost} ${cur}.`);
      songs
        .add(ev.args, ev.user)
        .then((song) => {
          viewers.spend(ev.user, cost, 'song request');
          chatbot(`🎵 Added "${song.title}" for ${ev.user.nickname}`);
        })
        .catch((err) => chatbot(`@${ev.user.nickname} ${err.message}`));
    }
  }

  // ---------- Event pipeline ----------
  function handleEvent(ev) {
    if (ev.type === 'giftStreak') return broadcast({ kind: 'event', event: ev });
    if (ev.type === 'chat') {
      const m = ev.comment.trim().match(/^(![\p{L}\p{N}_-]+)\s*(.*)$/u);
      ev.command = m ? m[1].toLowerCase() : '';
      ev.args = m ? m[2] : '';
    }
    if (session.apply(ev)) scheduleState();
    if (ev.user) viewers.earn(ev);
    timer.fromEvent(ev);
    if (!['viewers', 'like'].includes(ev.type)) pushRecent(ev);
    broadcast({ kind: 'event', event: ev });

    if (session.markActivity(ev)) engine.handle({ ...ev, id: nextId(), type: 'firstActivity' });
    engine.handle(ev);
    if (ev.type === 'chat') {
      if (ev.command) builtInCommands(ev);
      tts.fromChat(ev);
    }
    if (ev.type === 'gift') tts.fromGift(ev);
    goals.check();
  }

  bridge.on('event', handleEvent);
  bridge.on('status', (status) => broadcast({ kind: 'status', status }));
  wss.on('connection', (ws) => ws.send(JSON.stringify(hello())));

  // ---------- HTTP ----------
  const json = express.json({ limit: '5mb' });
  app.use('/uploads', express.static(store.UPLOAD_DIR, { fallthrough: false }));
  app.use(express.static(path.join(ROOT, 'public')));
  app.use('/vendor/fonts', express.static(path.join(ROOT, 'node_modules/@fontsource-variable')));
  app.get('/icons.svg', (req, res) => res.type('image/svg+xml').set('cache-control', 'max-age=3600').send(sprite()));

  const route = (method, p, fn, ...mw) =>
    app[method](p, ...(mw.length ? mw : [json]), async (req, res) => {
      try {
        const out = await fn(req, res);
        if (!res.headersSent) res.json(out ?? { ok: true });
      } catch (err) {
        res.status(400).json({ error: err.message || String(err) });
      }
    });

  route('get', '/api/state', () => hello());
  route('get', '/api/meta', () => ({
    triggers: TRIGGERS, who: WHO, googleVoices: GOOGLE_VOICES,
    gifts: Object.values({ ...Object.fromEntries(SAMPLE_GIFTS.map((g) => [g.name, { ...g, image: '' }])), ...session.giftCatalog }).sort((a, b) => a.diamonds - b.diamonds),
    platform: process.platform,
  }));

  // Connection
  route('post', '/api/connect', async (req) => {
    const username = String(req.body?.username ?? S().username).replace(/^@/, '').trim();
    const autoReconnect = req.body?.autoReconnect ?? S().autoConnect;
    store.updateSettings({ username, autoConnect: Boolean(autoReconnect) });
    session.reset();
    goals.reset();
    scheduleState();
    return bridge.connect(username, { signApiKey: store.getGlobal().signApiKey, autoReconnect: Boolean(autoReconnect) });
  });
  route('post', '/api/disconnect', () => bridge.disconnect());

  // Settings
  route('get', '/api/settings', () => publicSettings());
  route('put', '/api/settings', (req) => {
    const patch = { ...(req.body || {}) };
    if (typeof patch.signApiKey === 'string') store.setSignApiKey(patch.signApiKey.trim());
    delete patch.signApiKey;
    delete patch.hasSignApiKey;
    store.updateSettings(patch);
    if (patch.integrations?.obs) obs.close();
    const s = publicSettings();
    broadcast({ kind: 'settings', settings: s });
    goals.check();
    scheduleState();
    if (patch.timer && !timer.running) timer.reset();
    return s;
  });

  // Actions & Events
  route('get', '/api/actions', () => ({ actions: store.getProfile().actions }));
  route('put', '/api/actions', (req) => ({ actions: store.setActions(req.body?.actions || []) }));
  route('post', '/api/actions/new', () => ({ action: store.newAction() }));
  route('post', '/api/actions/:id/test', (req) => {
    const a = store.getProfile().actions.find((x) => x.id === req.params.id);
    if (!a) throw new Error('Action not found');
    engine.run(a, simulate('gift', { giftName: 'Rose', count: 1 }));
  });
  route('get', '/api/events', () => ({ events: store.getProfile().events }));
  route('put', '/api/events', (req) => {
    for (const e of req.body?.events || []) if (!TRIGGERS[e.trigger?.type]) throw new Error(`Unknown trigger "${e.trigger?.type}"`);
    return { events: store.setEvents(req.body.events) };
  });
  route('post', '/api/events/new', () => ({ event: store.newEvent() }));
  route('post', '/api/events/:id/test', (req) => {
    const e = store.getProfile().events.find((x) => x.id === req.params.id);
    if (!e) throw new Error('Event not found');
    const actions = store.getProfile().actions;
    const t = e.trigger;
    const sim = ['goal', 'wheel', 'timerEnd', 'levelUp', 'firstActivity', 'command'].includes(t.type)
      ? simulate('chat', { comment: t.command || 'hi' })
      : simulate(t.type, { giftName: t.giftName, coins: t.minCoins, count: t.type === 'like' ? t.likes : undefined, comment: t.contains });
    sim.result = t.segment || 'Test';
    sim.goalLabel = 'Test goal';
    for (const id of e.actionIds) {
      const a = actions.find((x) => x.id === id);
      if (a) engine.run(a, sim);
    }
  });
  route('post', '/api/simulate', (req) => {
    const ev = simulate(req.body?.type, req.body || {});
    handleEvent(ev);
    return { event: ev };
  });
  route('post', '/api/stats/reset', () => {
    session.reset();
    goals.reset();
    scheduleState();
  });

  // Profiles
  route('get', '/api/profiles', () => store.listProfiles());
  route('post', '/api/profiles', (req) => ({ id: store.createProfile(req.body?.name, req.body?.copy) }));
  const afterProfileChange = () => {
    goals.reset();
    timer.reset();
    broadcast({ ...hello(), kind: 'hello' });
  };
  route('post', '/api/profiles/:id/activate', (req) => {
    store.switchProfile(req.params.id);
    afterProfileChange();
  });
  route('put', '/api/profiles/:id', (req) => store.renameProfile(req.params.id, req.body?.name));
  route('delete', '/api/profiles/:id', (req) => store.deleteProfile(req.params.id));
  route('get', '/api/profile/export', (req, res) => {
    res.setHeader('content-disposition', 'attachment; filename="tiklu-profile.json"');
    res.json(store.getProfile());
  });
  route('post', '/api/profile/import', (req) => {
    store.importProfile(req.body);
    afterProfileChange();
  });

  // Uploads (pictures, videos, sounds)
  route('get', '/api/uploads', () => {
    fs.mkdirSync(store.UPLOAD_DIR, { recursive: true });
    return fs.readdirSync(store.UPLOAD_DIR).filter((f) => UPLOAD_TYPES.test(f)).map((name) => ({
      name, url: `/uploads/${encodeURIComponent(name)}`, size: fs.statSync(path.join(store.UPLOAD_DIR, name)).size,
      kind: /\.(mp3|wav|ogg|m4a)$/i.test(name) ? 'sound' : /\.(mp4|webm|mov)$/i.test(name) ? 'video' : 'image',
    }));
  });
  route('post', '/api/uploads', (req) => {
    const name = path.basename(String(req.query.name || '')).replace(/[^\w.-]+/g, '_').slice(-100);
    if (!UPLOAD_TYPES.test(name)) throw new Error('Allowed: images (png, jpg, gif, webp, svg), videos (mp4, webm, mov), sounds (mp3, wav, ogg, m4a).');
    if (!req.body?.length) throw new Error('Empty file');
    fs.mkdirSync(store.UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(path.join(store.UPLOAD_DIR, name), req.body);
    return { name, url: `/uploads/${encodeURIComponent(name)}` };
  }, express.raw({ type: () => true, limit: '100mb' }));
  route('delete', '/api/uploads/:name', (req) => {
    fs.rmSync(path.join(store.UPLOAD_DIR, path.basename(req.params.name)), { force: true });
  });

  // Viewers & points
  route('get', '/api/viewers', (req) => ({ viewers: viewers.list({ q: req.query.q, sort: req.query.sort }), log: viewers.log.slice(0, 50) }));
  route('put', '/api/viewers/:id', (req) => viewers.set(req.params.id, req.body || {}));
  route('post', '/api/viewers/:id/points', (req) => ({ points: viewers.add(req.params.id, Number(req.body?.amount) || 0, 'manual') }));
  route('post', '/api/viewers/reset-points', () => viewers.resetAll());
  route('post', '/api/drop', (req) => {
    const d = drop.start(req.body || {});
    chatbot(`💰 Points drop! First ${d.maxClaims} to type ${S().points.commands.claim} get ${d.amount} ${S().points.currency}`);
    broadcast({ kind: 'drop', drop: drop.snapshot() });
    return drop.snapshot();
  });
  route('post', '/api/giveaway/:op', (req) => {
    const op = req.params.op;
    if (op === 'open') {
      giveaway.open(req.body || {});
      chatbot(`🎁 Giveaway open! Type ${giveaway.state.keyword} to enter.`);
    } else if (op === 'close') giveaway.close();
    else if (op === 'draw') {
      const w = giveaway.draw();
      if (!w) throw new Error('No entries left to draw from.');
      chatbot(`🎉 Giveaway winner: ${w.nickname}!`);
    } else throw new Error('Unknown giveaway operation');
    broadcast({ kind: 'giveaway', giveaway: giveaway.state });
    return giveaway.state;
  });

  // Timer, wheel, goals
  route('post', '/api/timer/:op', (req) => {
    const op = req.params.op;
    if (!['start', 'pause', 'reset', 'add', 'set'].includes(op)) throw new Error('Unknown timer operation');
    timer[op](Number(req.body?.seconds) || 0);
    return timer.snapshot();
  });
  route('post', '/api/wheel/spin', () => ({ queued: wheel.spin(null) }));
  route('post', '/api/goals/:id/:op', (req) => {
    const g = S().goals.find((x) => x.id === req.params.id);
    if (!g) throw new Error('Goal not found');
    if (req.params.op === 'reset') {
      g.manual = 0;
      g.start = -session.metric(g.metric === 'gift' ? `gift:${g.gift}` : g.metric);
      if (g.metric === 'manual') g.start = 0;
    } else if (req.params.op === 'add') g.manual = (Number(g.manual) || 0) + (Number(req.body?.amount) || 0);
    store.saveProfile();
    goals.check();
    scheduleState();
  });

  // Songs
  route('post', '/api/songs', (req) => songs.add(req.body?.url, null));
  route('post', '/api/songs/next', () => songs.next());
  route('post', '/api/songs/clear', () => songs.clear());
  route('delete', '/api/songs/:id', (req) => songs.remove(req.params.id));

  // TTS
  route('get', '/api/tts.mp3', async (req, res) => {
    const audio = await googleTts(String(req.query.text || '').slice(0, 500), String(req.query.voice || 'en|com'));
    res.setHeader('content-type', 'audio/mpeg');
    res.setHeader('cache-control', 'max-age=3600');
    res.end(audio);
  });
  route('post', '/api/tts/say', (req) => ({ text: tts.speak(String(req.body?.text || ''), null) }));
  route('post', '/api/bot', (req) => chatbot(String(req.body?.text || '').slice(0, 300)));

  // Integration tests from the dashboard
  route('post', '/api/integrations/:name/test', async (req) => {
    const name = req.params.name;
    if (name === 'obs') { obs.close(); return { message: `Connected. Scenes: ${(await obs.scenes()).join(', ') || 'none'}` }; }
    if (name === 'streamerbot') { sbot.ws?.close(); return { message: `Connected. Actions: ${(await sbot.actions()).slice(0, 30).join(', ') || 'none'}` }; }
    if (name === 'minecraft') return { message: `Server says: ${(await rcon(S().integrations.minecraft, ['list']))[0] || '(no reply)'}` };
    if (name === 'keystrokes') { await pressKeys(req.body?.keys || 'shift'); return { message: 'Key sent.' }; }
    if (name === 'webhook') {
      const res = await fetch(req.body?.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ test: true }), signal: AbortSignal.timeout(5000) });
      return { message: `Answered ${res.status}` };
    }
    throw new Error('Unknown integration');
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  return {
    app, server, bridge, session, viewers, engine, timer, wheel, goals, tts, songs, drop, giveaway, handleEvent, broadcast,
    async close() {
      await bridge.disconnect();
      clearInterval(timer.tick);
      for (const c of wss.clients) c.terminate();
      wss.close();
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    },
  };
}

// Start when run directly (`npm start`), not when imported by tests.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const PORT = Number(process.env.PORT) || 8710;
  const HOST = process.env.HOST || '127.0.0.1';
  const tiklu = createApp();
  tiklu.server.listen(PORT, HOST, () => {
    const base = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
    console.log(`\n  tiklu is running\n\n  Dashboard  ${base}\n  Overlays   ${base}/#overlays\n`);
    const s = store.settings();
    if (s.autoConnect && s.username) {
      tiklu.bridge.connect(s.username, { signApiKey: store.getGlobal().signApiKey, autoReconnect: true }).catch(() => {});
    }
  });
  const shutdown = async () => {
    await tiklu.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
