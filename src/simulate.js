// Fake events so you can design overlays and test rules without going live.
const NAMES = ['pixelpanda', 'nova.cat', 'mango_tango', 'skyler.wav', 'bytebard', 'lumen_fox', 'tacotuesday', 'river.rose'];
const GIFTS = [
  { id: '5655', name: 'Rose', diamonds: 1 },
  { id: '5269', name: 'TikTok', diamonds: 1 },
  { id: '5760', name: 'Finger Heart', diamonds: 5 },
  { id: '6064', name: 'Doughnut', diamonds: 30 },
  { id: '7934', name: 'Galaxy', diamonds: 1000 },
];
const CHATS = ['hello!!', 'love this stream', '!hello', 'where are you from?', 'first time here 👋', 'lol', 'gg'];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
let n = 0;

function fakeUser() {
  const uniqueId = pick(NAMES);
  return { uniqueId, nickname: uniqueId.replace(/[._]/g, ' '), avatar: '' };
}

export function simulate(type, opts = {}) {
  const base = { id: `sim-${Date.now().toString(36)}-${n++}`, type, ts: Date.now(), user: fakeUser(), simulated: true };
  switch (type) {
    case 'chat':
      return { ...base, comment: opts.comment || pick(CHATS) };
    case 'gift': {
      const g = (opts.giftName && GIFTS.find((x) => x.name.toLowerCase() === opts.giftName.toLowerCase())) || pick(GIFTS);
      return { ...base, gift: { ...g, image: '', count: Number(opts.count) || 1 + Math.floor(Math.random() * 3), streaking: false } };
    }
    case 'like': {
      const likeCount = Number(opts.count) || 5 + Math.floor(Math.random() * 15);
      return { ...base, likeCount, totalLikes: 0 };
    }
    case 'viewers':
      return { ...base, user: undefined, viewerCount: Number(opts.count) || 10 + Math.floor(Math.random() * 200) };
    case 'follow':
    case 'share':
    case 'join':
    case 'subscribe':
      return base;
    default:
      throw new Error(`Unknown event type: ${type}`);
  }
}
