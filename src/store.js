// Persists settings and rules to data/config.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.TIKLU_DATA_DIR || path.join(ROOT, 'data');
const FILE = path.join(DATA_DIR, 'config.json');

const DEFAULTS = {
  settings: {
    username: '',
    signApiKey: '',
    tts: {
      enabled: false,
      readChat: true,
      chatTemplate: '{nickname} says {comment}',
      voice: '',
      rate: 1,
      volume: 1,
      maxLength: 200,
    },
    goal: { metric: 'likes', target: 1000, label: 'Like goal' },
    chat: { maxMessages: 12, hideAfterSec: 0 },
  },
  rules: [
    {
      id: 'follow-alert',
      name: 'Thank new followers',
      enabled: true,
      trigger: { type: 'follow' },
      cooldownSec: 0,
      actions: [{ type: 'alert', text: '{nickname} just followed!', durationSec: 5 }],
    },
    {
      id: 'gift-alert',
      name: 'Any gift alert',
      enabled: true,
      trigger: { type: 'gift', minDiamonds: 1 },
      cooldownSec: 0,
      actions: [
        { type: 'alert', text: '{nickname} sent {count}x {gift}!', durationSec: 6 },
        { type: 'tts', text: 'Thank you {nickname} for the {gift}' },
      ],
    },
  ],
};

let state = null;

function merge(base, extra) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return extra ?? base;
  const out = { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    out[k] = typeof v === 'object' && v !== null && !Array.isArray(v) ? merge(base[k] ?? {}, v) : v;
  }
  return out;
}

export function load() {
  if (state) return state;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    state = {
      settings: merge(DEFAULTS.settings, raw.settings),
      rules: Array.isArray(raw.rules) ? raw.rules : structuredClone(DEFAULTS.rules),
    };
  } catch {
    state = structuredClone(DEFAULTS);
  }
  return state;
}

export function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, FILE);
}

export function getSettings() {
  return load().settings;
}

export function updateSettings(patch) {
  load().settings = merge(state.settings, patch);
  save();
  return state.settings;
}

export function getRules() {
  return load().rules;
}

export function setRules(rules) {
  load().rules = rules;
  save();
  return state.rules;
}
