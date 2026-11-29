// Persistence. Everything lives in data/ as plain JSON so it's easy to back up or hand-edit.
//   data/global.json             active profile, connection key, profile list
//   data/profiles/<id>.json      one stream profile: settings + actions + events
//   data/viewers.json            viewer database (points, totals) shared by all profiles
//   data/gifts.json              catalog of gifts seen on stream (name, coins, image)
//   data/uploads/                user-uploaded pictures, videos and sounds
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextId } from './util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.TIKLU_DATA_DIR || path.join(ROOT, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const PROFILE_DIR = path.join(DATA_DIR, 'profiles');
const GLOBAL_FILE = path.join(DATA_DIR, 'global.json');

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

export const dataFile = (name) => path.join(DATA_DIR, name);

// ---------- Defaults ----------
export const DEFAULT_SETTINGS = {
  username: '',
  autoConnect: false,
  tts: {
    enabled: false,
    engine: 'google', // 'google' (free online voices, works in OBS) or 'browser' (system voices)
    language: 'en|com', // Google voice: language|accent
    voice: '', // browser voice name
    randomVoice: false, // give every viewer their own voice
    rate: 1,
    volume: 1,
    mode: 'all', // 'all' chat messages, or 'command' = only "!tts message"
    command: '!tts',
    template: '{nickname} says {comment}',
    who: 'everyone', // everyone | followers | subscribers | moderators | teamLevel
    minTeamLevel: 0,
    skipCommands: true,
    removeLinks: true,
    removeEmojis: false,
    maxLength: 200,
    userCooldownSec: 0,
    bannedWords: '',
    ignoredUsers: '',
    readGifts: false,
    giftTemplate: '{nickname} sent {count} {gift}',
  },
  points: {
    enabled: true,
    currency: 'Points',
    perCoin: 10,
    perShare: 5,
    perFollow: 20,
    perChatMinute: 1,
    per100Likes: 1,
    subscriberMultiplier: 2,
    levelBase: 100, // points needed for level 2; each level needs more (levelBase * level^1.5)
    commands: { points: '!points', top: '!top', claim: '!claim', join: '!join' },
  },
  timer: {
    startSeconds: 600,
    maxSeconds: 0, // 0 = no cap
    perCoin: 10,
    perFollow: 30,
    perSubscribe: 300,
    perShare: 10,
    per100Likes: 5,
    title: 'Subathon',
  },
  wheel: {
    command: '!spin',
    commandCost: 100,
    spinSeconds: 6,
    segments: [
      { label: 'Dance', color: '#ff3b1f', weight: 1 },
      { label: 'Sing a song', color: '#111111', weight: 1 },
      { label: '10 push-ups', color: '#f2c200', weight: 1 },
      { label: 'Shout-out', color: '#2a6fdb', weight: 1 },
      { label: 'Nothing!', color: '#8a8a8a', weight: 1 },
      { label: 'Double points', color: '#1aa260', weight: 1 },
    ],
  },
  goals: [
    { id: 'likes', label: 'Like goal', metric: 'likes', target: 10000, gift: '', start: 0, manual: 0 },
    { id: 'follows', label: 'Follow goal', metric: 'follows', target: 50, gift: '', start: 0, manual: 0 },
  ],
  chat: { maxMessages: 12, hideAfterSec: 0, showBot: true },
  songs: { enabled: false, command: '!sr', cost: 0, maxQueue: 30, maxPerUser: 3 },
  integrations: {
    obs: { enabled: false, url: 'ws://127.0.0.1:4455', password: '' },
    streamerbot: { enabled: false, url: 'ws://127.0.0.1:8080/' },
    minecraft: { enabled: false, host: '127.0.0.1', port: 25575, password: '' },
    keystrokes: { enabled: false },
  },
};

const action = (id, name, extra) => ({
  id, name, screen: 1, durationSec: 5, volume: 0.8, fade: true,
  text: '', image: '', video: '', sound: '', tts: '',
  obsScene: '', obsSource: '', obsSourceScene: '', obsSourceVisible: 'toggle',
  webhook: '', minecraft: '', keys: '', streamerbot: '',
  points: 0, timerSeconds: 0, goalId: '', goalAmount: 0, spinWheel: false, chatbot: '',
  ...extra,
});

const event = (id, trigger, actionIds, extra = {}) => ({
  id, enabled: true, trigger, who: 'everyone', user: '', minTeamLevel: 0,
  actionIds, mode: 'all', cooldownSec: 0, userCooldownSec: 0, repeatCombo: false, ...extra,
});

// The four starter alerts TikTok streamers expect out of the box.
export const DEFAULT_ACTIONS = [
  action('a-follow', 'Follow alert', { text: '{nickname} followed!' }),
  action('a-like', 'Like alert', { text: '{nickname} sent {likes} likes', durationSec: 3 }),
  action('a-gift', 'Gift alert', { text: '{nickname} sent {count}× {gift}', durationSec: 6 }),
  action('a-sub', 'Subscriber alert', { text: '{nickname} subscribed!', durationSec: 7 }),
];
export const DEFAULT_EVENTS = [
  event('e-follow', { type: 'follow' }, ['a-follow']),
  event('e-like', { type: 'like', likes: 100 }, ['a-like']),
  event('e-gift', { type: 'gift', minCoins: 1 }, ['a-gift']),
  event('e-sub', { type: 'subscribe' }, ['a-sub']),
];
export const newAction = (extra) => action(nextId('a-'), 'New action', extra);
export const newEvent = (extra) => event(nextId('e-'), { type: 'gift', minCoins: 1 }, [], extra);

function merge(base, extra) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return extra ?? base;
  const out = { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(base[k] ?? {}, v) : v;
  }
  return out;
}

// ---------- Global + profiles ----------
let global = null;
let profile = null;

function profileFile(id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Bad profile id');
  return path.join(PROFILE_DIR, `${id}.json`);
}

function hydrate(raw) {
  return {
    settings: merge(DEFAULT_SETTINGS, raw?.settings),
    actions: (Array.isArray(raw?.actions) ? raw.actions : structuredClone(DEFAULT_ACTIONS)).map((a) => action(a.id, a.name, a)),
    events: (Array.isArray(raw?.events) ? raw.events : structuredClone(DEFAULT_EVENTS)).map((e) => event(e.id, e.trigger, e.actionIds || [], e)),
  };
}

export function init() {
  global = readJson(GLOBAL_FILE, null) || { activeProfile: 'default', signApiKey: '', profiles: [{ id: 'default', name: 'Default' }] };
  if (!global.profiles?.length) global.profiles = [{ id: 'default', name: 'Default' }];
  if (!global.profiles.some((p) => p.id === global.activeProfile)) global.activeProfile = global.profiles[0].id;
  profile = hydrate(readJson(profileFile(global.activeProfile), null));
  return profile;
}

const saveGlobal = () => writeJson(GLOBAL_FILE, global);
export const saveProfile = () => writeJson(profileFile(global.activeProfile), profile);

export const getGlobal = () => global;
export const getProfile = () => profile;
export const settings = () => profile.settings;

export function setSignApiKey(key) {
  global.signApiKey = key;
  saveGlobal();
}

export function updateSettings(patch) {
  profile.settings = merge(profile.settings, patch);
  saveProfile();
  return profile.settings;
}

export function setActions(actions) {
  profile.actions = actions.map((a) => action(a.id || nextId('a-'), a.name || 'Action', a));
  const ids = new Set(profile.actions.map((a) => a.id));
  for (const e of profile.events) e.actionIds = e.actionIds.filter((id) => ids.has(id));
  saveProfile();
  return profile.actions;
}

export function setEvents(events) {
  profile.events = events.map((e) => event(e.id || nextId('e-'), e.trigger, e.actionIds || [], e));
  saveProfile();
  return profile.events;
}

export function listProfiles() {
  return { active: global.activeProfile, profiles: global.profiles };
}

export function createProfile(name, copyCurrent = false) {
  const id = nextId('p-');
  global.profiles.push({ id, name: String(name || 'New profile').slice(0, 60) });
  writeJson(profileFile(id), copyCurrent ? profile : hydrate(null));
  saveGlobal();
  return id;
}

export function switchProfile(id) {
  if (!global.profiles.some((p) => p.id === id)) throw new Error('Profile not found');
  saveProfile();
  global.activeProfile = id;
  saveGlobal();
  profile = hydrate(readJson(profileFile(id), null));
  return profile;
}

export function renameProfile(id, name) {
  const p = global.profiles.find((x) => x.id === id);
  if (!p) throw new Error('Profile not found');
  p.name = String(name).slice(0, 60);
  saveGlobal();
}

export function deleteProfile(id) {
  if (global.profiles.length <= 1) throw new Error('You need at least one profile.');
  if (id === global.activeProfile) throw new Error('Switch to another profile before deleting this one.');
  global.profiles = global.profiles.filter((p) => p.id !== id);
  fs.rmSync(profileFile(id), { force: true });
  saveGlobal();
}

export function importProfile(data) {
  if (!data || typeof data !== 'object') throw new Error('Not a Tiklu profile file');
  profile = hydrate(data);
  saveProfile();
  return profile;
}
