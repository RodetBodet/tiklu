import { api, esc, avatar, fmt } from '../client.js';
import { $, toast, pageHead, input, toggle, bindSettings } from '../ui.js';

export async function render(main, app) {
  const meta = await app.getMeta();
  main.innerHTML = `
    ${pageHead('Points & Viewers', 'Viewers earn points for supporting you and spend them on commands like <span class="mono">!spin</span>, song requests or your own point-cost events. Points and levels carry over between streams.')}
    <section class="section">
      <div class="section-head"><h2>Earning</h2></div>
      ${toggle('points.enabled', 'Give points automatically')}
      <div class="fields" style="margin-top: 12px">
        ${input('points.currency', 'Currency name')}
        ${input('points.perCoin', 'Per coin gifted', { type: 'number', min: 0 })}
        ${input('points.perFollow', 'Per follow', { type: 'number', min: 0 })}
        ${input('points.perShare', 'Per share', { type: 'number', min: 0 })}
        ${input('points.perChatMinute', 'Per minute of chatting', { type: 'number', min: 0 })}
        ${input('points.per100Likes', 'Per 100 likes', { type: 'number', min: 0 })}
        ${input('points.subscriberMultiplier', 'Subscriber multiplier', { type: 'number', min: 1, hint: 'Subscribers earn this many times more.' })}
        ${input('points.levelBase', 'Level curve', { type: 'number', min: 10, hint: 'Points for level 2. Each level after that needs more.' })}
      </div>
    </section>
    <section class="section">
      <div class="section-head"><h2>Chat commands</h2></div>
      <div class="fields">
        ${input('points.commands.points', 'Check points')}
        ${input('points.commands.top', 'Top 3')}
        ${input('points.commands.claim', 'Claim a points drop')}
      </div>
    </section>
    <section class="section">
      <div class="section-head"><h2>Viewers</h2>
        <div class="row"><input type="search" id="q" placeholder="Search" style="width:200px">
          <select id="sort" style="width:150px"><option value="points">Points</option><option value="coins">Coins</option><option value="likes">Likes</option><option value="chats">Chats</option><option value="lastSeen">Last seen</option></select>
          <button class="btn-quiet btn-danger btn-sm" id="reset">Reset all points</button></div>
      </div>
      <table><thead><tr><th></th><th>Viewer</th><th>Level</th><th>Points</th><th>Coins</th><th>Likes</th><th>Chats</th><th>TTS voice</th><th></th></tr></thead><tbody id="list"></tbody></table>
    </section>
    <section class="section">
      <div class="section-head"><h2>Recent transactions</h2></div>
      <ul class="log" id="tx" style="max-height:240px"></ul>
    </section>`;
  bindSettings(main, app);

  const voiceOpts = `<option value="">Default</option>${meta.googleVoices.map((v) => `<option value="${v.id}">${v.label}</option>`).join('')}`;
  async function load() {
    const { viewers, log } = await api('GET', `/api/viewers?q=${encodeURIComponent($('#q', main).value)}&sort=${$('#sort', main).value}`);
    $('#list', main).innerHTML = viewers.length
      ? viewers.map((v) => `<tr data-id="${esc(v.uniqueId)}">
          <td>${avatar(v)}</td>
          <td><b>${esc(v.nickname)}</b> <span class="faint small">@${esc(v.uniqueId)}</span>${v.isModerator ? ' <span class="tag">mod</span>' : ''}${v.isSubscriber ? ' <span class="tag">sub</span>' : ''}</td>
          <td class="num">${v.level}</td>
          <td><input type="number" value="${v.points}" data-points style="width:96px"></td>
          <td class="num">${fmt(v.coins)}</td><td class="num">${fmt(v.likes)}</td><td class="num">${fmt(v.chats)}</td>
          <td><select data-voice style="width:150px">${voiceOpts}</select></td>
          <td class="actions"><button class="btn-sm" data-add="100">+100</button></td>
        </tr>`).join('')
      : '<tr><td colspan="9" class="empty">Viewers appear here once they interact with your stream.</td></tr>';
    for (const tr of main.querySelectorAll('#list tr[data-id]')) {
      tr.querySelector('[data-voice]').value = viewers.find((v) => v.uniqueId === tr.dataset.id)?.voice || '';
    }
    $('#tx', main).innerHTML = log.length ? log.map((l) => `<li>${new Date(l.ts).toLocaleTimeString()} ${esc(l.nickname)} ${l.amount > 0 ? '+' : ''}${l.amount} · ${esc(l.reason)}</li>`).join('') : '<li>No points given yet.</li>';
  }

  let t;
  $('#q', main).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  $('#sort', main).addEventListener('change', load);
  $('#reset', main).addEventListener('click', async () => {
    if (!confirm('Set every viewer\'s points to 0? This can\'t be undone.')) return;
    await api('POST', '/api/viewers/reset-points');
    load();
  });
  main.addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const id = encodeURIComponent(tr.dataset.id);
    if (e.target.matches('[data-points]')) await api('PUT', `/api/viewers/${id}`, { points: Number(e.target.value) });
    if (e.target.matches('[data-voice]')) await api('PUT', `/api/viewers/${id}`, { voice: e.target.value });
    toast('Saved');
  });
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    await api('POST', `/api/viewers/${encodeURIComponent(b.closest('tr').dataset.id)}/points`, { amount: Number(b.dataset.add) });
    load();
  });
  app.on((m) => m.kind === 'points' && (clearTimeout(t), (t = setTimeout(load, 800))));
  await load();
}
