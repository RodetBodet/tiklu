import { api, esc, avatar, fmt } from '../client.js';
import { $, $$, toast, pageHead, icon, countTo } from '../ui.js';

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const big = (n) => (n >= 100_000 ? compact.format(n) : fmt(n));
const STATS = [
  ['viewers', 'Viewers', 'eye'], ['likes', 'Likes', 'heart'], ['follows', 'New follows', 'user-plus'], ['shares', 'Shares', 'share-2'],
  ['subs', 'Subscribers', 'star'], ['coins', 'Coins', 'coins'], ['gifts', 'Gifts', 'gift'], ['chats', 'Messages', 'message-circle'],
];
const KINDS = [['chat', 'Chat'], ['gift', 'Gifts'], ['follow', 'Follows'], ['share', 'Shares'], ['subscribe', 'Subs'], ['join', 'Joins'], ['bot', 'Bot']];
const SIM = [['chat', 'message-circle'], ['gift', 'gift'], ['follow', 'user-plus'], ['share', 'share-2'], ['like', 'heart'], ['subscribe', 'star'], ['join', 'log-in'], ['emote', 'smile'], ['question', 'circle-help']];
const feedKind = (t) => (t === 'emote' || t === 'question' || t === 'purchase' ? 'chat' : t);

function describe(ev) {
  switch (ev.type) {
    case 'chat': case 'bot': return esc(ev.comment);
    case 'gift': return `sent <b>${ev.gift.count}× ${esc(ev.gift.name)}</b> <span class="faint">· ${fmt(ev.gift.diamonds * ev.gift.count)} coins</span>`;
    case 'like': return `${ev.likeCount} likes`;
    case 'follow': return 'followed you';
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
    ${pageHead('Live', 'Everything happening on your stream, as it happens. No stream yet? Fire test events to try your alerts and overlays.', `<button id="reset">${icon('rotate-ccw')}Reset session</button>`)}
    <div class="stats">${STATS.map(([k, l, ic], i) => `
      <div class="card stat${i === 0 ? ' hero' : ''}" data-card="${k}">
        <div class="stat-top"><span class="label">${l}</span><span class="ico">${icon(ic)}</span></div>
        <div class="v" data-stat="${k}">0</div>
      </div>`).join('')}</div>
    <div class="cols">
      <section>
        <div class="section-head"><h2>${icon('activity')}Activity</h2>
          <div class="chips">${KINDS.map(([k, l]) => `<button class="chip" data-kind="${k}" aria-pressed="${filters.has(k)}">${l}</button>`).join('')}</div>
        </div>
        <ul class="feed" id="feed"></ul>
        <div class="empty" id="feed-empty">${icon('radio')}<br>Nothing yet. Connect above, or fire a test event.</div>
      </section>
      <div class="stack" style="gap: var(--s5)">
        <section>
          <div class="section-head"><h2>${icon('flask-conical')}Test events</h2></div>
          <div class="row">${SIM.map(([t, ic]) => `<button class="btn-sm" data-sim="${t}">${icon(ic)}${t}</button>`).join('')}</div>
        </section>
        <section>
          <div class="section-head"><h2>${icon('crown')}Leaders</h2>
            <div class="chips"><button class="chip" data-board="topGifters" aria-pressed="true">Coins</button><button class="chip" data-board="topLikers" aria-pressed="false">Likes</button><button class="chip" data-board="topChatters" aria-pressed="false">Chat</button></div>
          </div>
          <ol class="rank" id="board"></ol>
        </section>
        <section>
          <div class="section-head"><h2>${icon('activity')}System log</h2></div>
          <ul class="log" id="log"></ul>
        </section>
      </div>
    </div>`;

  const feed = $('#feed', main);
  let board = 'topGifters';

  const row = (ev, animate) => {
    const what = describe(ev);
    if (!what) return null;
    const li = document.createElement('li');
    li.dataset.type = ev.type;
    li.hidden = !filters.has(feedKind(ev.type));
    if (animate) li.className = 'enter';
    li.innerHTML = `${avatar(ev.user)}<div><span class="kind">${esc(ev.type)}</span><span class="who">${esc(ev.user?.nickname)}</span><span class="what">${what}</span></div>
      <time>${new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>`;
    return li;
  };
  const add = (ev, animate = true) => {
    const li = row(ev, animate);
    if (!li) return;
    feed.prepend(li);
    while (feed.children.length > 300) feed.lastChild.remove();
    $('#feed-empty', main).hidden = true;
  };
  for (const ev of app.recent) add(ev, false);
  $('#feed-empty', main).hidden = feed.children.length > 0;

  const renderStats = () => {
    for (const el of $$('[data-stat]', main)) {
      const n = Number(app.stats[el.dataset.stat]) || 0;
      const prev = Number(el.dataset.value ?? 0);
      countTo(el, n, big);
      el.title = fmt(n);
      if (n > prev && el.dataset.seen) {
        const card = el.closest('.stat');
        card.classList.remove('bump');
        void card.offsetWidth;
        card.classList.add('bump');
      }
      el.dataset.seen = '1';
    }
    const list = app.stats[board] || [];
    $('#board', main).innerHTML = list.length
      ? list.slice(0, 8).map((x) => `<li>${avatar(x.user)}<span class="name">${esc(x.user.nickname)}</span><span class="num">${fmt(x.value)}</span></li>`).join('')
      : '<li class="none">No one yet. Leaders show up as people interact.</li>';
  };
  const renderLog = () => {
    $('#log', main).innerHTML = app.logs.length
      ? app.logs.map((l) => `<li class="${l.level}">${new Date(l.ts).toLocaleTimeString()} ${esc(l.message)}</li>`).join('')
      : '<li>All good. Integration problems would show here.</li>';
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
      for (const li of feed.children) li.hidden = !filters.has(feedKind(li.dataset.type));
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
