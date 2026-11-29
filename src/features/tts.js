// Text-to-speech: decides WHAT gets read (filters, permissions, cooldowns) and sends it to every
// open TTS player (dashboard tab, /overlays/tts.html, or the alert screens inside OBS).
//
// Two engines:
//   google  - free online voices in ~25 languages/accents. Audio is fetched by this server
//             (/api/tts.mp3) so it also plays inside OBS browser sources.
//   browser - the operating system's voices via the Web Speech API. Offline, but OBS browser
//             sources usually can't use it, so play it in a normal browser tab.

export const GOOGLE_VOICES = [
  ['en|com', 'English (US)'], ['en|co.uk', 'English (UK)'], ['en|com.au', 'English (Australia)'],
  ['en|co.in', 'English (India)'], ['en|ca', 'English (Canada)'], ['es|es', 'Spanish (Spain)'],
  ['es|com.mx', 'Spanish (Mexico)'], ['fr|fr', 'French (France)'], ['fr|ca', 'French (Canada)'],
  ['de|de', 'German'], ['it|it', 'Italian'], ['pt|com.br', 'Portuguese (Brazil)'], ['pt|pt', 'Portuguese (Portugal)'],
  ['nl|nl', 'Dutch'], ['pl|pl', 'Polish'], ['ru|ru', 'Russian'], ['uk|com', 'Ukrainian'], ['tr|com', 'Turkish'],
  ['ar|com', 'Arabic'], ['hi|co.in', 'Hindi'], ['id|com', 'Indonesian'], ['vi|com', 'Vietnamese'],
  ['ja|co.jp', 'Japanese'], ['ko|co.kr', 'Korean'], ['zh-CN|com', 'Chinese (Mandarin)'], ['sv|se', 'Swedish'],
].map(([id, label]) => ({ id, label }));

const LINK_RE = /\b(?:https?:\/\/|www\.)\S+|\b\S+\.(?:com|net|org|io|gg|tv|me|ly|co)(?:\/\S*)?/gi;
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️/gu;

export function cleanText(text, cfg) {
  let t = String(text ?? '');
  if (cfg.removeLinks) t = t.replace(LINK_RE, '');
  if (cfg.removeEmojis) t = t.replace(EMOJI_RE, '');
  t = t.replace(/(.)\1{4,}/gu, '$1$1$1'); // "loooooool" -> "looolol"
  const banned = String(cfg.bannedWords || '').split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
  for (const w of banned) t = t.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), '');
  t = t.replace(/\s+/g, ' ').trim();
  return t.slice(0, Number(cfg.maxLength) || 200);
}

// Deterministic "random" voice per viewer, so the same viewer always sounds the same.
export function voiceFor(uniqueId, voices) {
  let h = 0;
  for (const c of String(uniqueId)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return voices[h % voices.length];
}

export class TTS {
  constructor({ getSettings, viewers, broadcast }) {
    this.getSettings = getSettings;
    this.viewers = viewers;
    this.broadcast = broadcast;
    this.lastByUser = new Map();
  }

  permitted(user, cfg) {
    if (!user) return true;
    const v = this.viewers.get(user.uniqueId);
    const ignored = String(cfg.ignoredUsers || '').toLowerCase().split(/[,\s]+/).filter(Boolean);
    if (ignored.includes(user.uniqueId.toLowerCase())) return false;
    switch (cfg.who) {
      case 'followers': return user.isFollower || v?.isFollower || user.isModerator;
      case 'subscribers': return user.isSubscriber || v?.isSubscriber || user.isModerator;
      case 'moderators': return user.isModerator;
      case 'teamLevel': return (user.teamLevel || v?.teamLevel || 0) >= Number(cfg.minTeamLevel || 0);
      default: return true;
    }
  }

  // Called for every chat message. Returns the text that was queued, or null.
  fromChat(ev) {
    const cfg = this.getSettings().tts;
    if (!cfg.enabled) return null;
    let message = ev.comment;
    if (cfg.mode === 'command') {
      const cmd = String(cfg.command || '!tts').toLowerCase();
      if (ev.command !== cmd) return null;
      message = ev.args;
    } else if (cfg.skipCommands && message.trim().startsWith('!')) return null;
    if (!this.permitted(ev.user, cfg)) return null;
    const now = Date.now();
    const cd = (Number(cfg.userCooldownSec) || 0) * 1000;
    if (cd && now - (this.lastByUser.get(ev.user.uniqueId) || 0) < cd) return null;
    const clean = cleanText(message, cfg);
    if (!clean) return null;
    this.lastByUser.set(ev.user.uniqueId, now);
    const text = String(cfg.template || '{comment}')
      .replaceAll('{nickname}', ev.user.nickname)
      .replaceAll('{username}', ev.user.uniqueId)
      .replaceAll('{comment}', clean);
    return this.speak(text, ev.user);
  }

  fromGift(ev) {
    const cfg = this.getSettings().tts;
    if (!cfg.enabled || !cfg.readGifts) return null;
    const text = String(cfg.giftTemplate)
      .replaceAll('{nickname}', ev.user.nickname)
      .replaceAll('{count}', ev.gift.count)
      .replaceAll('{gift}', ev.gift.name);
    return this.speak(text, ev.user);
  }

  // Queue text on every TTS player. Actions call this directly (no chat filters apply).
  speak(text, user) {
    const cfg = this.getSettings().tts;
    text = String(text || '').slice(0, 500);
    if (!text) return null;
    const assigned = user && this.viewers.get(user.uniqueId)?.voice;
    let voice = assigned || cfg.language || 'en|com';
    if (!assigned && cfg.randomVoice && user && cfg.engine === 'google') voice = voiceFor(user.uniqueId, GOOGLE_VOICES).id;
    this.broadcast({
      kind: 'tts',
      tts: {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text, engine: cfg.engine, voice, browserVoice: assigned || cfg.voice,
        randomSeed: cfg.randomVoice && user ? user.uniqueId : '', rate: Number(cfg.rate) || 1, volume: Number(cfg.volume ?? 1),
      },
    });
    return text;
  }
}

// Fetch speech audio from Google Translate's free TTS endpoint. Long text is split into
// <=200 character chunks and the MP3s are concatenated (MP3 frames concatenate cleanly).
export async function googleTts(text, voice = 'en|com') {
  const [lang, tld] = String(voice).split('|');
  if (!/^[a-zA-Z-]{2,6}$/.test(lang) || !/^[a-z.]{2,8}$/.test(tld || 'com')) throw new Error('Bad voice');
  const chunks = [];
  let rest = String(text).trim();
  while (rest) {
    let cut = rest.length <= 200 ? rest.length : rest.lastIndexOf(' ', 200);
    if (cut <= 0) cut = 200;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  const parts = [];
  for (const [i, q] of chunks.slice(0, 5).entries()) {
    const url = `https://translate.google.${tld || 'com'}/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}&total=${chunks.length}&idx=${i}&textlen=${q.length}&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`TTS service returned ${res.status}`);
    parts.push(Buffer.from(await res.arrayBuffer()));
  }
  return Buffer.concat(parts);
}
