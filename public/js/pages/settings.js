import { api, esc } from '../client.js';
import { $, toast, pageHead, download } from '../ui.js';

export function render(main, app) {
  main.innerHTML = `
    ${pageHead('Profiles & Settings', 'A profile is a complete set of actions, events, overlays and tool settings. Keep one per game or stream type and switch in the top bar. Viewers and points are shared by all profiles.')}
    <section class="section">
      <div class="section-head"><h2>Profiles</h2>
        <div class="row"><input id="new-name" placeholder="New profile name" style="width:200px"><button class="btn-sm" id="new">Create empty</button><button class="btn-sm btn-ink" id="copy">Copy current</button></div>
      </div>
      <table><tbody id="profiles"></tbody></table>
      <div class="row" style="margin-top:12px">
        <button class="btn-sm" id="export">Export current profile</button>
        <label class="btn btn-sm">Import into current profile<input type="file" id="import" accept="application/json" hidden></label>
      </div>
    </section>
    <section class="section">
      <div class="section-head"><h2>TikTok connection</h2></div>
      <p class="dim" style="margin-bottom:12px">tiklu connects with just a username, never your TikTok password. The connection is signed by Euler Stream's free tier. If you get rate-limited during long streams, add your own key from <a href="https://www.eulerstream.com" target="_blank" rel="noopener">eulerstream.com</a>.</p>
      <div class="row"><input type="password" id="key" placeholder="${app.settings.hasSignApiKey ? '•••••••• saved (type to replace)' : 'Euler Stream API key (optional)'}" style="max-width:360px" autocomplete="off"><button class="btn-sm" id="save-key">Save key</button><button class="btn-sm btn-quiet" id="clear-key">Remove</button></div>
    </section>
    <section class="section">
      <div class="section-head"><h2>About</h2></div>
      <p class="dim">tiklu is free and open source (MIT). Data lives in the <span class="mono">data/</span> folder next to the app. Back it up to keep your setup.</p>
      <p style="margin-top:8px"><a href="https://github.com/RodetBodet/tiklu" target="_blank" rel="noopener">github.com/RodetBodet/tiklu</a></p>
    </section>`;

  const draw = () => {
    const { active, profiles } = app.profiles;
    $('#profiles', main).innerHTML = profiles.map((p) => `<tr data-id="${esc(p.id)}">
      <td style="width:40%"><input value="${esc(p.name)}" data-rename></td>
      <td>${p.id === active ? '<span class="tag signal">active</span>' : ''}</td>
      <td class="actions">${p.id === active ? '' : `<button class="btn-sm" data-activate>Switch to</button><button class="btn-sm btn-quiet btn-danger" data-delete>Delete</button>`}</td></tr>`).join('');
  };
  const refresh = async () => {
    app.profiles = await api('GET', '/api/profiles');
    draw();
  };
  draw();

  const run = (fn) => fn().catch((err) => toast(err.message, true));
  main.addEventListener('click', (e) => run(async () => {
    const b = e.target.closest('button');
    if (!b) return;
    const id = b.closest('tr')?.dataset.id;
    const name = $('#new-name', main).value.trim() || 'New profile';
    if (b.id === 'new' || b.id === 'copy') {
      await api('POST', '/api/profiles', { name, copy: b.id === 'copy' });
      $('#new-name', main).value = '';
      await refresh();
      toast('Profile created');
    }
    if (b.dataset.activate !== undefined) await api('POST', `/api/profiles/${id}/activate`);
    if (b.dataset.delete !== undefined && confirm('Delete this profile and all its actions and settings?')) {
      await api('DELETE', `/api/profiles/${id}`);
      await refresh();
    }
    if (b.id === 'export') download('tiklu-profile.json', await api('GET', '/api/profile/export'));
    if (b.id === 'save-key') {
      await api('PUT', '/api/settings', { signApiKey: $('#key', main).value });
      $('#key', main).value = '';
      toast('Key saved. Reconnect to use it.');
    }
    if (b.id === 'clear-key') {
      await api('PUT', '/api/settings', { signApiKey: '' });
      toast('Key removed');
    }
  }));
  main.addEventListener('change', (e) => run(async () => {
    if (e.target.matches('[data-rename]')) {
      await api('PUT', `/api/profiles/${e.target.closest('tr').dataset.id}`, { name: e.target.value });
      await refresh();
    }
    if (e.target.id === 'import') {
      const file = e.target.files[0];
      if (!file || !confirm('Replace the current profile\'s actions, events and settings with this file?')) return;
      await api('POST', '/api/profile/import', JSON.parse(await file.text()));
      toast('Imported');
    }
  }));
}
