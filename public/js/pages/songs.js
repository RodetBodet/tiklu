import { api, esc } from '../client.js';
import { $, toast, pageHead, input, toggle, bindSettings, copy } from '../ui.js';

export function render(main, app) {
  main.innerHTML = `
    ${pageHead('Song requests', 'Viewers request YouTube songs with a chat command, e.g. <span class="mono">!sr https://youtu.be/…</span>. The songs overlay with “play” on plays the queue. No Spotify Premium or API key needed.', '<button class="btn-quiet" id="url">Copy player URL</button>')}
    <section class="section">
      ${toggle('songs.enabled', 'Accept song requests')}
      <div class="fields" style="margin-top:12px">
        ${input('songs.command', 'Command')}
        ${input('songs.cost', 'Points per request', { type: 'number', min: 0 })}
        ${input('songs.maxQueue', 'Max queue length', { type: 'number', min: 1 })}
        ${input('songs.maxPerUser', 'Max per viewer', { type: 'number', min: 1 })}
      </div>
    </section>
    <section class="section">
      <div class="section-head"><h2>Now playing</h2><div class="row"><button class="btn-sm" id="next">Skip</button><button class="btn-sm btn-quiet btn-danger" id="clear">Clear all</button></div></div>
      <div id="now" class="box pad"></div>
    </section>
    <section class="section">
      <div class="section-head"><h2>Queue</h2></div>
      <div class="row" style="margin-bottom:12px"><input id="add-url" placeholder="Add a YouTube link" style="flex:1"><button class="btn-ink" id="add">Add</button></div>
      <table><tbody id="queue"></tbody></table>
    </section>`;
  bindSettings(main, app);

  const draw = () => {
    const s = app.songs || {};
    $('#now', main).innerHTML = s.current ? `<b>${esc(s.current.title)}</b> <span class="dim">· ${esc(s.current.user?.nickname || 'you')}</span>` : '<span class="faint">Nothing playing</span>';
    $('#queue', main).innerHTML = (s.queue || []).map((q, i) => `<tr><td class="num faint" style="width:32px">${i + 1}</td><td>${esc(q.title)}</td><td class="dim">${esc(q.user?.nickname || 'you')}</td><td class="actions"><button class="btn-sm btn-quiet btn-danger" data-rm="${esc(q.id)}">Remove</button></td></tr>`).join('') || '<tr><td class="empty">Queue is empty</td></tr>';
  };
  draw();
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.id === 'url') copy(`${location.origin}/overlays/songs.html?player=1`);
      if (b.id === 'next') await api('POST', '/api/songs/next');
      if (b.id === 'clear') await api('POST', '/api/songs/clear');
      if (b.id === 'add') {
        await api('POST', '/api/songs', { url: $('#add-url', main).value });
        $('#add-url', main).value = '';
      }
      if (b.dataset.rm) await api('DELETE', `/api/songs/${encodeURIComponent(b.dataset.rm)}`);
    } catch (err) {
      toast(err.message, true);
    }
  });
  app.on((m) => m.kind === 'songs' && draw());
}
