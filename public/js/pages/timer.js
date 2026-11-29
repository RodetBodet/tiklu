import { api, clock } from '../client.js';
import { $, pageHead, input, bindSettings, copy } from '../ui.js';

export function render(main, app) {
  main.innerHTML = `
    ${pageHead('Timer', 'A subathon countdown. Gifts, follows, subs, shares and likes add time while it runs. When it hits zero, the <i>Timer ran out</i> event fires.', '<button class="btn-quiet" id="url">Copy overlay URL</button>')}
    <section class="box pad stack" style="align-items:flex-start; margin-bottom: var(--s6)">
      <span class="label" id="state">Stopped</span>
      <div class="big-clock" id="clock">0:00</div>
      <div class="row">
        <button class="btn-signal" data-op="start">▶ Start</button><button data-op="pause">Pause</button><button data-op="reset">Reset</button>
        <span style="width:16px"></span>
        <button class="btn-sm" data-add="-60">−1 min</button><button class="btn-sm" data-add="60">+1 min</button><button class="btn-sm" data-add="300">+5 min</button><button class="btn-sm" data-add="3600">+1 h</button>
      </div>
    </section>
    <section class="section">
      <div class="section-head"><h2>Rules</h2></div>
      <div class="fields">
        ${input('timer.title', 'Title')}
        ${input('timer.startSeconds', 'Start at (seconds)', { type: 'number', min: 0 })}
        ${input('timer.maxSeconds', 'Never above (sec, 0 = no cap)', { type: 'number', min: 0 })}
        ${input('timer.perCoin', 'Seconds per coin', { type: 'number', min: 0 })}
        ${input('timer.perFollow', 'Seconds per follow', { type: 'number', min: 0 })}
        ${input('timer.perSubscribe', 'Seconds per sub', { type: 'number', min: 0 })}
        ${input('timer.perShare', 'Seconds per share', { type: 'number', min: 0 })}
        ${input('timer.per100Likes', 'Seconds per 100 likes', { type: 'number', min: 0 })}
      </div>
    </section>`;
  bindSettings(main, app);

  const tick = () => {
    const t = app.timer;
    if (!t) return;
    const ms = t.running ? t.endsAt - Date.now() : t.remainingMs;
    $('#clock', main).textContent = clock(ms);
    $('#state', main).textContent = t.running ? 'Running' : ms <= 0 ? 'Finished' : 'Paused';
  };
  const iv = setInterval(tick, 250);
  tick();

  main.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'url') copy(`${location.origin}/overlays/timer.html`);
    if (b.dataset.op) api('POST', `/api/timer/${b.dataset.op}`);
    if (b.dataset.add) api('POST', '/api/timer/add', { seconds: Number(b.dataset.add) });
  });
  return () => clearInterval(iv);
}
