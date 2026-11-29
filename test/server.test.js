// End-to-end tests against a real server instance (fresh temp data dir, random port).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiklu-test-'));
process.env.TIKLU_DATA_DIR = dir;
const { createApp } = await import('../src/server.js');

let t, base, ws;
const msgs = [];
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
};
const sim = (type, extra = {}) => call('POST', '/api/simulate', { type, ...extra });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const take = (kind) => msgs.splice(0).filter((m) => m.kind === kind);

before(async () => {
  t = createApp();
  await new Promise((r) => t.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${t.server.address().port}`;
  ws = new WebSocket(base.replace('http', 'ws') + '/ws');
  ws.on('message', (m) => msgs.push(JSON.parse(m)));
  await new Promise((r) => ws.on('open', r));
  await wait(50);
});
after(async () => {
  ws.close();
  await t.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('hello snapshot contains every feature state', async () => {
  const s = await call('GET', '/api/state');
  for (const k of ['status', 'stats', 'goals', 'settings', 'recent', 'timer', 'songs', 'profiles']) assert.ok(k in s, k);
  assert.equal(s.settings.hasSignApiKey, false);
});

test('default events fire alerts on the right screen', async () => {
  take();
  await sim('follow', { username: 'ann' });
  await wait(30);
  const alerts = take('alert');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].screen, 1);
  assert.equal(alerts[0].alert.text, 'ann followed!');
});

test('gift filters: specific gift, min coins, combo repeat, who', async () => {
  const { actions } = await call('GET', '/api/actions');
  actions.push({ id: 'a-galaxy', name: 'Galaxy', text: 'GALAXY {nickname}', screen: 3 });
  await call('PUT', '/api/actions', { actions });
  await call('PUT', '/api/events', {
    events: [
      { id: 'e1', trigger: { type: 'gift', giftName: 'galaxy' }, actionIds: ['a-galaxy'], repeatCombo: true },
      { id: 'e2', trigger: { type: 'gift', minCoins: 500 }, actionIds: ['a-gift'], who: 'moderators' },
    ],
  });
  take();
  await sim('gift', { giftName: 'Rose', count: 3 });
  await sim('gift', { giftName: 'Galaxy', count: 2 });
  await wait(30);
  const alerts = take('alert');
  assert.equal(alerts.length, 2, 'galaxy x2 repeats; rose matches nothing; min-coins event needs a moderator');
  assert.ok(alerts.every((a) => a.screen === 3 && a.alert.text.startsWith('GALAXY')));
});

test('cooldowns, likes every N, random mode, chat commands with point cost', async () => {
  await call('PUT', '/api/events', {
    events: [
      { id: 'cd', trigger: { type: 'follow' }, actionIds: ['a-follow'], cooldownSec: 60 },
      { id: 'lk', trigger: { type: 'like', likes: 100 }, actionIds: ['a-like'] },
      { id: 'cmd', trigger: { type: 'command', command: '!boom', pointsCost: 5 }, actionIds: ['a-sub', 'a-gift'], mode: 'random' },
    ],
  });
  take();
  await sim('follow');
  await sim('follow');
  await sim('like', { count: 60 });
  await sim('like', { count: 60 });
  await wait(30);
  assert.equal(take('alert').length, 2, 'one follow (cooldown) + one like alert at 120 likes');

  await sim('chat', { username: 'broke', comment: '!boom' });
  await wait(30);
  assert.equal(take('alert').length, 0, 'not enough points');
  await call('POST', '/api/viewers/broke/points', { amount: 20 });
  await sim('chat', { username: 'broke', comment: '!boom now' });
  await wait(30);
  assert.equal(take('alert').length, 1, 'random mode runs exactly one action');
  const v = (await call('GET', '/api/viewers?q=broke')).viewers[0];
  assert.ok(v.points >= 15 && v.points < 20 + 5, 'cost deducted');
});

test('points: earning, !points, !top, drop and !claim', async () => {
  await sim('gift', { username: 'rich', giftName: 'Doughnut', count: 1 });
  const rich = (await call('GET', '/api/viewers?q=rich')).viewers[0];
  assert.ok(rich.points >= 300, `30 coins x 10 points (got ${rich.points})`);
  take();
  await sim('chat', { username: 'rich', comment: '!points' });
  await call('POST', '/api/drop', { amount: 25, maxClaims: 1, seconds: 30 });
  await sim('chat', { username: 'rich', comment: '!claim' });
  await sim('chat', { username: 'late', comment: '!claim' });
  await wait(30);
  const bot = take('event').filter((m) => m.event.type === 'bot').map((m) => m.event.comment);
  assert.ok(bot.some((b) => /rich has \d+ Points/.test(b)), bot.join('|'));
  assert.ok(bot.some((b) => b.includes('rich claimed 25')));
  assert.ok(!bot.some((b) => b.includes('late claimed')));
});

test('timer: start, gifts add time, pause, end fires event', async () => {
  await call('PUT', '/api/settings', { timer: { startSeconds: 100, perCoin: 10 } });
  await call('POST', '/api/timer/reset');
  let s = await call('POST', '/api/timer/start');
  assert.ok(s.running && s.remainingMs > 99_000);
  await sim('gift', { giftName: 'Finger Heart', count: 1 }); // 5 coins = 50s
  s = await call('POST', '/api/timer/pause');
  assert.ok(s.remainingMs > 145_000 && s.remainingMs <= 150_000, String(s.remainingMs));
  await call('PUT', '/api/events', { events: [{ id: 'te', trigger: { type: 'timerEnd' }, actionIds: ['a-sub'] }] });
  await call('POST', '/api/timer/set', { seconds: 0.2 });
  await call('POST', '/api/timer/start');
  take();
  await wait(900);
  assert.equal(take('alert').length, 1);
});

test('goals track metrics, manual adds, and fire once when reached', async () => {
  await call('PUT', '/api/settings', { goals: [{ id: 'g', label: 'Shares', metric: 'shares', target: 2, start: 0, manual: 0 }] });
  await call('POST', '/api/goals/g/reset');
  await call('PUT', '/api/events', { events: [{ id: 'ge', trigger: { type: 'goal', goalId: 'g' }, actionIds: ['a-follow'] }] });
  take();
  await sim('share');
  await sim('share');
  await sim('share');
  await wait(300);
  assert.equal(take('alert').length, 1);
  const st = await call('GET', '/api/state');
  assert.equal(st.goals[0].value, 3);
});

test('wheel spins, overlays get the result index, result event fires', async () => {
  await call('PUT', '/api/settings', { wheel: { spinSeconds: 2, segments: [{ label: 'A', weight: 1, color: '#000' }, { label: 'B', weight: 0, color: '#fff' }] } });
  await call('PUT', '/api/events', { events: [{ id: 'we', trigger: { type: 'wheel', segment: 'A' }, actionIds: ['a-follow'] }] });
  take();
  await call('POST', '/api/wheel/spin');
  await wait(50);
  const spin = msgs.find((m) => m.kind === 'wheel');
  assert.equal(spin.spin.index, 0);
  await wait(2400);
  assert.equal(take('alert').length, 1);
});

test('TTS: chat filters, command mode, permissions', async () => {
  await call('PUT', '/api/settings', { tts: { enabled: true, mode: 'all', who: 'everyone', template: '{comment}', skipCommands: true, removeLinks: true, userCooldownSec: 0 } });
  take();
  await sim('chat', { comment: 'hello there www.x.com' });
  await sim('chat', { comment: '!points' });
  await wait(30);
  let tts = take('tts');
  assert.equal(tts.length, 1);
  assert.equal(tts[0].tts.text, 'hello there');
  await call('PUT', '/api/settings', { tts: { mode: 'command', command: '!tts' } });
  await sim('chat', { comment: 'not read' });
  await sim('chat', { comment: '!tts read me' });
  await wait(30);
  tts = take('tts');
  assert.deepEqual(tts.map((m) => m.tts.text), ['read me']);
  await call('PUT', '/api/settings', { tts: { enabled: false } });
});

test('giveaway open, enter by keyword, draw', async () => {
  await call('POST', '/api/giveaway/open', { keyword: '!enter' });
  await sim('chat', { username: 'ann', comment: '!enter' });
  await sim('chat', { username: 'ann', comment: '!enter' });
  const st = await call('GET', '/api/state');
  assert.equal(st.giveaway.entries.length, 1);
  const g = await call('POST', '/api/giveaway/draw');
  assert.equal(g.winners[0].uniqueId, 'ann');
});

test('profiles: create, switch, isolate actions, export/import', async () => {
  const before = (await call('GET', '/api/actions')).actions.length;
  const { id } = await call('POST', '/api/profiles', { name: 'Gaming' });
  await call('POST', `/api/profiles/${id}/activate`);
  assert.equal((await call('GET', '/api/actions')).actions.length, 4, 'new profile has starter actions');
  const exported = await call('GET', '/api/profile/export');
  assert.equal(exported.actions.length, 4);
  await call('POST', '/api/profiles/default/activate');
  assert.equal((await call('GET', '/api/actions')).actions.length, before);
  await assert.rejects(call('DELETE', '/api/profiles/default'), /Switch to another/);
  await call('DELETE', `/api/profiles/${id}`);
});

test('uploads: accept media, reject others, serve and delete', async () => {
  const res = await fetch(`${base}/api/uploads?name=../evil.mp3`, { method: 'POST', body: Buffer.from('ID3') });
  const up = await res.json();
  assert.equal(up.name, 'evil.mp3');
  assert.equal((await fetch(base + up.url)).status, 200);
  const bad = await fetch(`${base}/api/uploads?name=run.sh`, { method: 'POST', body: Buffer.from('x') });
  assert.equal(bad.status, 400);
  assert.equal((await call('GET', '/api/uploads')).length, 1);
  await call('DELETE', '/api/uploads/evil.mp3');
  assert.equal((await call('GET', '/api/uploads')).length, 0);
});

test('every overlay and the dashboard are served', async () => {
  for (const p of ['/', '/overlays/screen.html', '/overlays/chat.html', '/overlays/goal.html', '/overlays/counter.html', '/overlays/last.html',
    '/overlays/leaderboard.html', '/overlays/feed.html', '/overlays/timer.html', '/overlays/wheel.html', '/overlays/coinjar.html',
    '/overlays/firework.html', '/overlays/emojify.html', '/overlays/songs.html', '/overlays/tts.html', '/overlays/banner.html', '/overlays/giveaway.html']) {
    assert.equal((await fetch(base + p)).status, 200, p);
  }
});
