// Rules turn LIVE events into actions: "when <trigger> happens, do <actions>".
//
// Rule shape:
// {
//   id, name, enabled, cooldownSec,
//   trigger: { type: 'gift'|'follow'|'share'|'like'|'chat'|'join'|'subscribe',
//              giftName?, minDiamonds?,   // gift
//              command?,                  // chat: message starts with this, e.g. "!hello"
//              every? },                  // like: fire every N likes
//   actions: [ { type: 'alert', text, imageUrl?, soundUrl?, durationSec? },
//              { type: 'tts', text },
//              { type: 'sound', url, volume? },
//              { type: 'webhook', url } ]
// }

export const TRIGGER_TYPES = ['gift', 'follow', 'share', 'like', 'chat', 'join', 'subscribe'];
export const ACTION_TYPES = ['alert', 'tts', 'sound', 'webhook'];

export function fillTemplate(text, ev) {
  const vars = {
    nickname: ev.user?.nickname ?? '',
    username: ev.user?.uniqueId ?? '',
    comment: ev.comment ?? '',
    gift: ev.gift?.name ?? '',
    count: ev.gift?.count ?? ev.likeCount ?? 1,
    diamonds: ev.gift ? ev.gift.diamonds * ev.gift.count : 0,
    likes: ev.likeCount ?? 0,
    totalLikes: ev.totalLikes ?? 0,
  };
  return String(text ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

export class RuleEngine {
  constructor({ getRules, dispatch }) {
    this.getRules = getRules;
    this.dispatch = dispatch;
    this.lastFired = new Map();
    this.likeBuckets = new Map(); // ruleId -> likes accumulated since last fire
  }

  // Returns how many times the rule fires for this event (0 = no match).
  matchCount(rule, ev) {
    const t = rule.trigger || {};
    if (t.type !== ev.type) return 0;
    switch (t.type) {
      case 'gift': {
        const g = ev.gift;
        if (t.giftName && g.name.toLowerCase() !== String(t.giftName).toLowerCase()) return 0;
        if (t.minDiamonds && g.diamonds * g.count < Number(t.minDiamonds)) return 0;
        return 1;
      }
      case 'chat': {
        if (!t.command) return 1;
        const msg = ev.comment.trim().toLowerCase();
        const cmd = String(t.command).trim().toLowerCase();
        return msg === cmd || msg.startsWith(cmd + ' ') ? 1 : 0;
      }
      case 'like': {
        const every = Math.max(1, Number(t.every) || 1);
        const total = (this.likeBuckets.get(rule.id) || 0) + (ev.likeCount || 1);
        this.likeBuckets.set(rule.id, total % every);
        return Math.min(Math.floor(total / every), 5); // cap bursts
      }
      default:
        return 1;
    }
  }

  handle(ev) {
    const now = Date.now();
    for (const rule of this.getRules()) {
      if (!rule.enabled) continue;
      const times = this.matchCount(rule, ev);
      if (!times) continue;
      const cooldown = (Number(rule.cooldownSec) || 0) * 1000;
      if (cooldown && now - (this.lastFired.get(rule.id) || 0) < cooldown) continue;
      this.lastFired.set(rule.id, now);
      for (let i = 0; i < times; i++) {
        for (const action of rule.actions || []) this.run(rule, action, ev);
      }
    }
  }

  run(rule, action, ev) {
    const resolved = { ...action };
    if (resolved.text !== undefined) resolved.text = fillTemplate(resolved.text, ev);
    if (action.type === 'webhook') {
      if (!/^https?:\/\//i.test(action.url || '')) return;
      fetch(action.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rule: { id: rule.id, name: rule.name }, event: ev }),
        signal: AbortSignal.timeout(5000),
      }).catch((err) => console.warn(`[webhook] ${rule.name}: ${err.message}`));
      return;
    }
    this.dispatch({ ruleId: rule.id, action: resolved, event: ev });
  }
}
