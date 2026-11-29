// Actions & Events.
//
// An ACTION is "what happens": an alert on an overlay screen (text, picture/GIF, video, sound),
// TTS, a chatbot line, OBS scene/source changes, a webhook, a Minecraft command, a keystroke,
// a Streamer.bot action, points, timer time, goal progress, or a wheel spin. One action can do
// several of these at once.
//
// An EVENT is "when it happens": a trigger (gift, follow, like count, chat command, ...), who is
// allowed to trigger it, cooldowns, and which action(s) to run (all of them, or one at random).
import { eventVars, fillTemplate } from './util.js';

export const TRIGGERS = {
  gift: 'Gift received',
  follow: 'New follower',
  share: 'Live shared',
  like: 'Likes (every N)',
  subscribe: 'New subscriber',
  join: 'Viewer joined',
  firstActivity: 'First activity of a viewer',
  command: 'Chat command',
  chat: 'Chat message (contains)',
  emote: 'Subscriber emote',
  question: 'Q&A question',
  purchase: 'Shop purchase',
  goal: 'Goal reached',
  wheel: 'Wheel result',
  timerEnd: 'Timer ran out',
  levelUp: 'Viewer levelled up',
};

export const WHO = {
  everyone: 'Everyone',
  followers: 'Followers',
  subscribers: 'Subscribers',
  moderators: 'Moderators',
  topGifter: 'Top gifter',
  teamLevel: 'Team level at least…',
  user: 'Specific viewer',
};

const MAX_REPEAT = 50;

export class Engine {
  constructor(ctx) {
    this.ctx = ctx; // { store, viewers, session, broadcast, runners }
    this.lastFired = new Map(); // eventId -> ts
    this.lastFiredUser = new Map(); // eventId:uniqueId -> ts
    this.likeBuckets = new Map(); // eventId -> likes since last fire
  }

  allowed(e, ev) {
    const u = ev.user || {};
    const v = u.uniqueId ? this.ctx.viewers.get(u.uniqueId) : null;
    switch (e.who) {
      case 'followers': return u.isFollower || v?.isFollower || u.isModerator;
      case 'subscribers': return u.isSubscriber || v?.isSubscriber || u.isModerator;
      case 'moderators': return !!u.isModerator;
      case 'topGifter': return !!u.uniqueId && this.ctx.session.topGifterId() === u.uniqueId;
      case 'teamLevel': return (u.teamLevel || v?.teamLevel || 0) >= Number(e.minTeamLevel || 0);
      case 'user': return !!e.user && u.uniqueId?.toLowerCase() === String(e.user).replace(/^@/, '').toLowerCase();
      default: return true;
    }
  }

  // How many times this event fires for this live event (0 = no match).
  matchCount(e, ev) {
    const t = e.trigger || {};
    // A "command" trigger listens to chat messages.
    if ((t.type === 'command' ? 'chat' : t.type) !== ev.type) return 0;
    switch (t.type) {
      case 'gift': {
        if (t.giftName && ev.gift.name.toLowerCase() !== String(t.giftName).toLowerCase()) return 0;
        if (t.minCoins && ev.gift.diamonds < Number(t.minCoins)) return 0;
        return e.repeatCombo ? Math.min(ev.gift.count, MAX_REPEAT) : 1;
      }
      case 'like': {
        const every = Math.max(1, Number(t.likes) || 1);
        const total = (this.likeBuckets.get(e.id) || 0) + (ev.likeCount || 1);
        this.likeBuckets.set(e.id, total % every);
        return Math.min(Math.floor(total / every), 5);
      }
      case 'command': {
        const cmd = String(t.command || '').trim().toLowerCase();
        return cmd && ev.command === cmd ? 1 : 0;
      }
      case 'chat': {
        const word = String(t.contains || '').trim().toLowerCase();
        return !word || ev.comment.toLowerCase().includes(word) ? 1 : 0;
      }
      case 'goal': return !t.goalId || t.goalId === ev.goalId ? 1 : 0;
      case 'wheel': return !t.segment || String(t.segment).toLowerCase() === String(ev.result).toLowerCase() ? 1 : 0;
      default: return 1;
    }
  }

  handle(ev) {
    const { events, actions } = this.ctx.store.getProfile();
    const now = Date.now();
    for (const e of events) {
      if (!e.enabled) continue;
      let times = this.matchCount(e, ev);
      if (!times || !this.allowed(e, ev)) continue;
      if (e.cooldownSec && now - (this.lastFired.get(e.id) || 0) < e.cooldownSec * 1000) continue;
      const userKey = `${e.id}:${ev.user?.uniqueId}`;
      if (e.userCooldownSec && ev.user && now - (this.lastFiredUser.get(userKey) || 0) < e.userCooldownSec * 1000) continue;
      const cost = Number(e.trigger.pointsCost) || 0;
      if (cost && ev.user && !this.ctx.viewers.spend(ev.user, cost, `${e.trigger.command || e.trigger.type}`)) {
        this.ctx.chatbot(`@${ev.user.nickname} you need ${cost} ${this.ctx.store.settings().points.currency} for that.`);
        continue;
      }
      this.lastFired.set(e.id, now);
      if (ev.user) this.lastFiredUser.set(userKey, now);
      const pool = e.actionIds.map((id) => actions.find((a) => a.id === id)).filter(Boolean);
      if (!pool.length) continue;
      while (times-- > 0) {
        const chosen = e.mode === 'random' ? [pool[Math.floor(Math.random() * pool.length)]] : pool;
        for (const a of chosen) this.run(a, ev);
      }
    }
  }

  // Run one action for an event. Every part is optional; empty fields are skipped.
  run(a, ev = {}) {
    const ctx = this.ctx;
    const v = ev.user ? ctx.viewers.get(ev.user.uniqueId) : null;
    const vars = eventVars(ev, {
      points: v?.points ?? 0,
      level: ev.user ? ctx.viewers.level(ev.user.uniqueId) : 1,
      currency: ctx.store.settings().points.currency,
      result: ev.result ?? '',
      goal: ev.goalLabel ?? '',
    });
    const fill = (s) => fillTemplate(s, vars).trim();
    const R = ctx.runners;

    if (a.text || a.image || a.video || a.sound) {
      ctx.broadcast({
        kind: 'alert',
        screen: Number(a.screen) || 1,
        alert: {
          id: `${a.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text: fill(a.text),
          image: a.image || (a.text && !a.video ? ev.gift?.image || '' : ''),
          avatar: ev.user?.avatar || '',
          video: a.video,
          sound: a.sound,
          volume: Number(a.volume ?? 0.8),
          durationSec: Number(a.durationSec) || 5,
          fade: a.fade !== false,
        },
      });
    }
    if (a.tts) R.tts(fill(a.tts), ev.user);
    if (a.chatbot) ctx.chatbot(fill(a.chatbot));
    if (a.points && ev.user) ctx.viewers.add(ev.user, Number(a.points), `action: ${a.name}`);
    if (a.timerSeconds) R.timer(Number(a.timerSeconds));
    if (a.goalId && a.goalAmount) R.goal(a.goalId, Number(a.goalAmount));
    if (a.spinWheel) R.wheel(ev.user);
    if (a.obsScene) R.obs.scene(fill(a.obsScene));
    if (a.obsSource) R.obs.source(fill(a.obsSourceScene), fill(a.obsSource), a.obsSourceVisible);
    if (a.webhook) R.webhook(a.webhook, { action: { id: a.id, name: a.name }, event: ev });
    if (a.minecraft) for (const cmd of fill(a.minecraft).split('\n')) if (cmd.trim()) R.minecraft(cmd.trim());
    if (a.keys) R.keys(a.keys);
    if (a.streamerbot) R.streamerbot(a.streamerbot, vars);
  }
}
