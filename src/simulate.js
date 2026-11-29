// Fake events for testing actions, overlays and TTS without being live.
const NAMES = ['pixelpanda', 'nova.cat', 'mango_tango', 'skyler.wav', 'bytebard', 'lumen_fox', 'tacotuesday', 'river.rose'];
export const SAMPLE_GIFTS = [
  { id: '5655', name: 'Rose', diamonds: 1 },
  { id: '5269', name: 'TikTok', diamonds: 1 },
  { id: '5487', name: 'Finger Heart', diamonds: 5 },
  { id: '5879', name: 'Doughnut', diamonds: 30 },
  { id: '6064', name: 'GG', diamonds: 1 },
  { id: '7934', name: 'Galaxy', diamonds: 1000 },
];
const CHATS = ['hello!!', 'love this stream 😍', 'where are you from?', 'first time here 👋', 'lol 😂😂', 'gg', 'this is so fun 🔥'];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
let n = 0;

export function fakeUser(name) {
  const uniqueId = name || pick(NAMES);
  return {
    uniqueId, nickname: uniqueId.replace(/[._]/g, ' '), avatar: '',
    isFollower: Math.random() < 0.6, isSubscriber: Math.random() < 0.2, isModerator: false, teamLevel: Math.floor(Math.random() * 15),
  };
}

export function simulate(type, opts = {}) {
  const user = fakeUser(opts.username);
  const base = { id: `sim-${Date.now().toString(36)}-${n++}`, type, ts: Date.now(), user, simulated: true };
  switch (type) {
    case 'chat':
      return { ...base, comment: opts.comment || pick(CHATS), emotes: [] };
    case 'gift': {
      const g = (opts.giftName && SAMPLE_GIFTS.find((x) => x.name.toLowerCase() === String(opts.giftName).toLowerCase())) ||
        (opts.giftName ? { id: '0', name: opts.giftName, diamonds: Number(opts.coins) || 1 } : pick(SAMPLE_GIFTS));
      return { ...base, gift: { ...g, image: '', count: Number(opts.count) || 1 + Math.floor(Math.random() * 3), streaking: false } };
    }
    case 'like':
      return { ...base, likeCount: Number(opts.count) || 15 + Math.floor(Math.random() * 30), totalLikes: 0 };
    case 'viewers':
      return { id: base.id, type, ts: base.ts, viewerCount: Number(opts.count) || 10 + Math.floor(Math.random() * 200), simulated: true };
    case 'emote':
      return { ...base, emote: '', emoteId: '1' };
    case 'question':
      return { ...base, comment: opts.comment || 'What game is this?' };
    case 'follow':
    case 'share':
    case 'join':
    case 'subscribe':
    case 'purchase':
      return base;
    default:
      throw new Error(`Unknown event type: ${type}`);
  }
}
