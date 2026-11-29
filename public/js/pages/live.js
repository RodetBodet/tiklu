import { api, esc, avatar, fmt } from '../client.js';
import { $, $$, toast, pageHead } from '../ui.js';

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 2 });
const STATS = [['viewers', 'Viewers'], ['likes', 'Likes'], ['follows', 'Follows'], ['shares', 'Shares'], ['subs', 'Subs'], ['coins', 'Coins'], ['gifts', 'Gifts'], ['chats', 'Chats']];
const KINDS = [['chat', 'Chat'], ['gift', 'Gifts'], ['follow', 'Follows'], ['share', 'Shares'], ['subscribe', 'Subs'], ['join', 'Joins'], ['bot', 'Bot']];
const SIM = ['chat', 'gift', 'follow', 'share', 'like', 'subscribe', 'join', 'emote', 'question'];

function describe(ev) {
  switch (ev.type) {
    case 'chat': return esc(ev.comment);
    case 'bot': return esc(ev.comment);
    case 'gift': return `sent <b>${ev.gift.count}× ${esc(ev.gift.name)}</b> <span class="faint">· ${fmt(ev.gift.diamonds * ev.gift.count)} coins</span>`;
    case 'like': return `${ev.likeCount} likes`;
    case 'follow': return 'followed';
    case 'share': return 'shared the live';
    case 'join': return 'joined';
    case 'subscribe': return 'subscribed';
    case 'emote': return 'sent an emote';
    case 'question': return `asked: ${esc(ev.comment)}`;
    case 'purchase': return `bought ${esc(ev.product || 'a product')}`;
    default: return null;
  }
}

export function render(main, app) {
  const filters = new Set(JSON.parse(localStorage.getItem('tiklu.feed') || '["chat","gift","follow","share","subscribe","bot"]'));
  main.innerHTML = `
    ${pageHead('Live', 'Everything happening on your stream right now. Use test events to try your setup without going live.', '<button id="reset">Reset session</button>')}
    <div class="readout">${STATS.map(([k, l]) => `<div><div class="label">${l}</div><div class="v" data-stat="${k}">0</div></div>`).join('')}</div>
    <div class="cols">
      <section>
        <div class="section-head"><h2>Activity</h2>
          <div class="chips">${KINDS.map(([k, l]) => `<button class="chip" data-kind="${k}" aria-pressed="${filters.has(k)}">${l}</button>`).join('')}</div>
        </div>
        <ul class="feed box" id="feed"></ul>
        <div class="empty box" id="feed-empty">Nothing yet. Connect above, or fire a test event.</div>
      </section>
      <aside class="stack" style="gap: var(--s6)">
        <section>
          <div class="section-head"><h2>Test events</h2></div>
          <div class="row">${SIM.map((t) => `<button class="btn-sm" data-sim="${t}">${t}</button>`).join('')}</div>
        </section>
        <section>
          <div class="section-head"><h2>Leaders</h2>
            <div class="chips"><button class="chip" data-board="topGifters" aria-pressed="true">Coins</button><button class="chip" data-board="topLikers" aria-pressed="false">Likes</button><button class="chip" data-board="topChatters" aria-pressed="false">Chat</button></div>
          </div>
          <ol class="rank" id="board"></ol>
        </section>
        <section>
          <div class="section-head"><h2>System log</h2></div>
          <ul class="log" id="log"></ul>
        </section>
      </aside>
    </div>`;

  const feed = $('#feed', main);
  let board = 'topGifters';

  const row = (ev) => {
    const what = describe(ev);
    if (!what) return null;
    const li = document.createElement('li');
    li.dataset.type = ev.type;
    li.hidden = !filters.has(ev.type === 'emote' || ev.type === 'question' || ev.type === 'purchase' ? 'chat' : ev.type);
    li.innerHTML = `<span class="kind">${esc(ev.type)}</span>${avatar(ev.user)}<div><span class="who">${esc(ev.user?.nickname)}</span><span class="what">${what}</span></div>
      <time>${new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>`;
    return li;
  };
  const add = (ev) => {
    const li = row(ev);
    if (!li) return;
    feed.prepend(li);
    while (feed.children.length > 300) feed.lastChild.remove();
    $('#feed-empty', main).hidden = true;
  };
  for (const ev of app.recent) add(ev);
  $('#feed-empty', main).hidden = feed.children.length > 0;

  const renderStats = () => {
    for (const el of $$('[data-stat]', main)) {
      const n = Number(app.stats[el.dataset.stat]) || 0;
      el.textContent = n >= 100_000 ? compact.format(n) : fmt(n);
      el.title = fmt(n);
    }
    const list = app.stats[board] || [];
    $('#board', main).innerHTML = list.length
      ? list.slice(0, 8).map((x) => `<li>${avatar(x.user)}<span class="name">${esc(x.user.nickname)}</span><span class="num">${fmt(x.value)}</span></li>`).join('')
      : '<li class="none">No one yet</li>';
  };
  const renderLog = () => {
    $('#log', main).innerHTML = app.logs.length
      ? app.logs.map((l) => `<li class="${l.level}">${new Date(l.ts).toLocaleTimeString()} ${esc(l.message)}</li>`).join('')
      : '<li>No problems reported.</li>';
  };
  renderStats();
  renderLog();

  main.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-kind]');
    if (chip) {
      const on = chip.getAttribute('aria-pressed') !== 'true';
      chip.setAttribute('aria-pressed', on);
      on ? filters.add(chip.dataset.kind) : filters.delete(chip.dataset.kind);
      localStorage.setItem('tiklu.feed', JSON.stringify([...filters]));
      for (const li of feed.children) {
        const t = li.dataset.type;
        li.hidden = !filters.has(t === 'emote' || t === 'question' || t === 'purchase' ? 'chat' : t);
      }
    }
    const b = e.target.closest('[data-board]');
    if (b) {
      board = b.dataset.board;
      for (const x of $$('[data-board]', main)) x.setAttribute('aria-pressed', x === b);
      renderStats();
    }
    const sim = e.target.closest('[data-sim]');
    if (sim) api('POST', '/api/simulate', { type: sim.dataset.sim }).catch((err) => toast(err.message, true));
  });
  $('#reset', main).addEventListener('click', () => api('POST', '/api/stats/reset'));

  app.on((msg) => {
    if (msg.kind === 'event') add(msg.event);
    if (msg.kind === 'stats') renderStats();
    if (msg.kind === 'log') renderLog();
  });
}
