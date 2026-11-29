import { api, esc, avatar } from '../client.js';
import { $, toast, pageHead } from '../ui.js';

export function render(main, app) {
  main.innerHTML = `
    ${pageHead('Giveaway & Drops', 'Run a giveaway where viewers enter with a chat keyword, or drop points that the fastest viewers can claim.')}
    <div class="cols-2">
      <section class="stack">
        <div class="section-head"><h2>Giveaway</h2><span class="label" id="gw-state"></span></div>
        <div class="fields">
          <label class="field"><span>Entry keyword</span><input id="kw" value="!join"></label>
          <label class="field"><span>Minimum level</span><input id="lvl" type="number" min="0" value="0"></label>
        </div>
        <label class="check"><span class="switch"><input type="checkbox" id="subs"><i></i></span>Subscribers only</label>
        <div class="row"><button class="btn-ink" id="open">Open giveaway</button><button id="close">Close entries</button><button class="btn-signal" id="draw">Draw winner</button></div>
        <div id="winners"></div>
        <div class="section-head"><h3>Entries</h3><span class="label" id="count"></span></div>
        <ol class="rank" id="entries"></ol>
      </section>
      <section class="stack">
        <div class="section-head"><h2>Points drop</h2></div>
        <p class="dim">The first viewers to type <span class="mono" id="claim"></span> get the points.</p>
        <div class="fields">
          <label class="field"><span>Points each</span><input id="amount" type="number" value="100" min="1"></label>
          <label class="field"><span>How many viewers</span><input id="max" type="number" value="5" min="1"></label>
          <label class="field"><span>Open for (sec)</span><input id="secs" type="number" value="60" min="5"></label>
        </div>
        <div><button class="btn-ink" id="drop">Drop points</button></div>
        <ol class="rank" id="claims"></ol>
      </section>
    </div>`;

  const renderGw = () => {
    const g = app.giveaway || { entries: [], winners: [] };
    $('#gw-state', main).textContent = g.open ? `Open · ${g.keyword}` : 'Closed';
    $('#count', main).textContent = `${g.entries.length} entered`;
    $('#entries', main).innerHTML = g.entries.map((e) => `<li>${avatar(e)}<span class="name">${esc(e.nickname)}</span><span></span></li>`).join('') || '<li class="none">No entries yet</li>';
    $('#winners', main).innerHTML = g.winners.length ? `<div class="box pad"><span class="label">Winners</span><h2 style="margin-top:6px">${g.winners.map((w) => esc(w.nickname)).join(', ')}</h2></div>` : '';
  };
  const renderDrop = () => {
    $('#claim', main).textContent = app.settings.points.commands.claim;
    const d = app.drop;
    $('#claims', main).innerHTML = d ? d.claimed.map((c) => `<li><span></span><span class="name">${esc(c.nickname)}</span><span class="num">+${d.amount}</span></li>`).join('') || '<li class="none">Waiting for claims…</li>' : '';
  };
  renderGw();
  renderDrop();

  const call = (p, body) => api('POST', p, body).catch((err) => toast(err.message, true));
  $('#open', main).onclick = () => call('/api/giveaway/open', { keyword: $('#kw', main).value, subscribersOnly: $('#subs', main).checked, minLevel: Number($('#lvl', main).value) });
  $('#close', main).onclick = () => call('/api/giveaway/close');
  $('#draw', main).onclick = () => call('/api/giveaway/draw');
  $('#drop', main).onclick = () => call('/api/drop', { amount: $('#amount', main).value, maxClaims: $('#max', main).value, seconds: $('#secs', main).value });
  app.on((m) => {
    if (m.kind === 'giveaway') renderGw();
    if (m.kind === 'drop') renderDrop();
  });
}
