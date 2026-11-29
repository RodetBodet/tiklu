import { api, esc } from '../client.js';
import { $, $$, toast, pageHead, readValue, getPath, icon } from '../ui.js';

const PLACEHOLDERS = '{nickname} {username} {comment} {args} {gift} {count} {coins} {giftCoins} {likes} {points} {level} {currency} {result} {goal} {teamLevel}';

export async function render(main, app) {
  const meta = await app.getMeta();
  let actions = (await api('GET', '/api/actions')).actions;
  let events = (await api('GET', '/api/events')).events;
  let uploads = await api('GET', '/api/uploads');

  main.innerHTML = `
    ${pageHead('Actions & Events', 'An <b>action</b> is what happens: an alert, a sound, TTS, an OBS change, points and more. An <b>event</b> decides when it happens and who can trigger it. Link one event to as many actions as you like.')}
    <section class="section">
      <div class="section-head"><h2>${icon('zap')}Events</h2><button class="btn-signal btn-sm" id="new-event">${icon('plus')}New event</button></div>
      <table><thead><tr><th style="width:48px">On</th><th>When</th><th>Who</th><th>Runs</th><th>Cooldown</th><th></th></tr></thead><tbody id="events"></tbody></table>
    </section>
    <section class="section">
      <div class="section-head"><h2>${icon('sparkles')}Actions</h2><button class="btn-sm" id="new-action">${icon('plus')}New action</button></div>
      <table><thead><tr><th>Name</th><th>Screen</th><th>Does</th><th></th></tr></thead><tbody id="actions"></tbody></table>
    </section>
    <p class="hint">Placeholders you can use in any text: <span class="mono">${PLACEHOLDERS}</span></p>
    <dialog class="drawer" id="drawer"></dialog>`;

  const drawer = $('#drawer', main);
  const actionName = (id) => actions.find((a) => a.id === id)?.name;

  function triggerText(t) {
    const base = meta.triggers[t.type] || t.type;
    switch (t.type) {
      case 'gift': return `${t.giftName ? `Gift: ${esc(t.giftName)}` : 'Any gift'}${t.minCoins > 1 ? ` · ≥${t.minCoins} coins` : ''}`;
      case 'like': return `Every ${t.likes || 1} likes`;
      case 'command': return `<span class="mono">${esc(t.command || '!?')}</span>${t.pointsCost ? ` · costs ${t.pointsCost}` : ''}`;
      case 'chat': return t.contains ? `Chat contains “${esc(t.contains)}”` : 'Any chat message';
      case 'goal': return `Goal reached: ${esc(app.goals.find((g) => g.id === t.goalId)?.label || 'any')}`;
      case 'wheel': return `Wheel lands on ${esc(t.segment || 'anything')}`;
      default: return base;
    }
  }
  function whoText(e) {
    if (e.who === 'user') return `@${esc(e.user)}`;
    if (e.who === 'teamLevel') return `Team lvl ≥ ${e.minTeamLevel}`;
    return meta.who[e.who] || e.who;
  }
  function does(a) {
    const parts = [];
    if (a.text) parts.push('Text');
    if (a.image) parts.push('Picture');
    if (a.video) parts.push('Video');
    if (a.sound) parts.push('Sound');
    if (a.tts) parts.push('TTS');
    if (a.chatbot) parts.push('Bot reply');
    if (a.points) parts.push(`${a.points > 0 ? '+' : ''}${a.points} pts`);
    if (a.timerSeconds) parts.push(`Timer ${a.timerSeconds > 0 ? '+' : ''}${a.timerSeconds}s`);
    if (a.goalId) parts.push('Goal');
    if (a.spinWheel) parts.push('Wheel');
    if (a.obsScene || a.obsSource) parts.push('OBS');
    if (a.webhook) parts.push('Webhook');
    if (a.minecraft) parts.push('Minecraft');
    if (a.keys) parts.push('Keys');
    if (a.streamerbot) parts.push('Streamer.bot');
    return parts.map((p) => `<span class="tag">${p}</span>`).join('') || '<span class="faint">Nothing yet</span>';
  }

  function renderTables() {
    $('#events', main).innerHTML = events.length
      ? events.map((e, i) => `<tr class="${e.enabled ? '' : 'off'}">
          <td><label class="switch" title="Enabled"><input type="checkbox" data-toggle="${i}" ${e.enabled ? 'checked' : ''}><i></i></label></td>
          <td>${triggerText(e.trigger)}${e.repeatCombo ? ' <span class="tag">×combo</span>' : ''}</td>
          <td class="dim">${whoText(e)}</td>
          <td>${e.actionIds.map((id) => `<span class="tag">${esc(actionName(id) || '?')}</span>`).join('') || '<span class="faint">No actions</span>'}${e.mode === 'random' ? ' <span class="tag signal">random</span>' : ''}</td>
          <td class="num dim">${e.cooldownSec ? `${e.cooldownSec}s` : '—'}${e.userCooldownSec ? ` / ${e.userCooldownSec}s user` : ''}</td>
          <td class="actions"><button class="btn-sm btn-quiet" data-test-event="${e.id}" title="Test">${icon('play')}Test</button><button class="btn-sm" data-edit-event="${i}">${icon('pencil')}Edit</button><button class="btn-sm btn-quiet btn-danger icon-btn" data-del-event="${i}" title="Delete" aria-label="Delete">${icon('trash-2')}</button></td>
        </tr>`).join('')
      : `<tr><td colspan="6" class="empty">No events. Add one to make your stream react.</td></tr>`;
    $('#actions', main).innerHTML = actions.length
      ? actions.map((a, i) => `<tr>
          <td><b>${esc(a.name)}</b></td>
          <td class="num">${a.text || a.image || a.video || a.sound ? a.screen : '—'}</td>
          <td>${does(a)}</td>
          <td class="actions"><button class="btn-sm btn-quiet" data-test-action="${a.id}">${icon('play')}Test</button><button class="btn-sm" data-edit-action="${i}">${icon('pencil')}Edit</button><button class="btn-sm btn-quiet icon-btn" data-dup-action="${i}" title="Duplicate" aria-label="Duplicate">${icon('copy')}</button><button class="btn-sm btn-quiet btn-danger icon-btn" data-del-action="${i}" title="Delete" aria-label="Delete">${icon('trash-2')}</button></td>
        </tr>`).join('')
      : `<tr><td colspan="4" class="empty">No actions yet.</td></tr>`;
  }
  renderTables();

  const saveActions = async () => ((actions = (await api('PUT', '/api/actions', { actions })).actions), (events = (await api('GET', '/api/events')).events));
  const saveEvents = async () => (events = (await api('PUT', '/api/events', { events })).events);

  // ---------- Drawer form helpers ----------
  const f = (key, label, { type = 'text', hint, wide, list, ...rest } = {}) =>
    `<label class="field${wide ? ' wide' : ''}"><span>${label}</span><input type="${type}" data-k="${key}" ${list ? `list="${list}"` : ''} ${type === 'number' ? 'step="any"' : ''} ${Object.entries(rest).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}>${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
  const sel = (key, label, opts, { wide, hint } = {}) =>
    `<label class="field${wide ? ' wide' : ''}"><span>${label}</span><select data-k="${key}">${opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
  const sw = (key, label) => `<label class="check"><span class="switch"><input type="checkbox" data-k="${key}"><i></i></span>${label}</label>`;
  const media = (key, label, kind) => {
    const files = uploads.filter((u) => u.kind === kind);
    return `<label class="field wide"><span>${label}</span><div class="picker"><input type="text" data-k="${key}" placeholder="Paste a URL or pick an uploaded file">
      <select data-pick="${key}" style="width:170px"><option value="">Uploaded…</option>${files.map((u) => `<option value="${esc(u.url)}">${esc(u.name)}</option>`).join('')}</select></div></label>`;
  };

  function openDrawer(title, body, draft, onSave) {
    drawer.innerHTML = `<form method="dialog" style="display:contents">
      <div class="drawer-head"><h2>${title}</h2><button class="btn-quiet icon-btn" value="cancel" formnovalidate aria-label="Close">${icon('x')}</button></div>
      <div class="drawer-body">${body}</div>
      <div class="drawer-foot"><button value="cancel" formnovalidate>Cancel</button><button class="btn-signal" value="save" id="drawer-save">${icon('check')}Save</button></div></form>`;
    for (const el of $$('[data-k]', drawer)) {
      const v = getPath(draft, el.dataset.k);
      if (el.type === 'checkbox') el.checked = Boolean(v);
      else el.value = v ?? '';
    }
    for (const el of $$('[data-ids]', drawer)) el.checked = draft.actionIds?.includes(el.value);
    const set = (path, value) => {
      const keys = path.split('.');
      let o = draft;
      keys.slice(0, -1).forEach((k) => (o = o[k] ??= {}));
      o[keys.at(-1)] = value;
    };
    drawer.oninput = drawer.onchange = (e) => {
      const el = e.target;
      if (el.dataset.k) set(el.dataset.k, readValue(el));
      if (el.dataset.pick && el.value) {
        const target = $(`[data-k="${el.dataset.pick}"]`, drawer);
        target.value = el.value;
        set(el.dataset.pick, el.value);
        el.value = '';
      }
      if (el.dataset.ids !== undefined) draft.actionIds = $$('[data-ids]', drawer).filter((c) => c.checked).map((c) => c.value);
      if (el.dataset.k === 'trigger.type' || el.dataset.k === 'who') syncVisibility();
    };
    const syncVisibility = () => {
      for (const el of $$('[data-when]', drawer)) el.hidden = !el.dataset.when.split(' ').includes(draft.trigger?.type);
      for (const el of $$('[data-who]', drawer)) el.hidden = el.dataset.who !== draft.who;
    };
    syncVisibility();
    // Animate the drawer out before closing (Save, Cancel, Close and Escape all go through here).
    const animateClose = (value) => {
      if (drawer.classList.contains('closing')) return;
      drawer.classList.add('closing');
      setTimeout(() => {
        drawer.classList.remove('closing');
        drawer.close(value);
      }, 230);
    };
    $('form', drawer).addEventListener('submit', (e) => {
      e.preventDefault();
      animateClose(e.submitter?.value || 'cancel');
    });
    drawer.oncancel = (e) => {
      e.preventDefault();
      animateClose('cancel');
    };
    drawer.onclose = async () => {
      if (drawer.returnValue !== 'save') return;
      try {
        await onSave(draft);
        renderTables();
        toast('Saved');
      } catch (err) {
        toast(err.message, true);
      }
    };
    drawer.showModal();
    $('input,select', drawer)?.focus();
  }

  // ---------- Action editor ----------
  function editAction(index) {
    const draft = structuredClone(index === -1 ? null : actions[index]) || null;
    const go = (d) =>
      openDrawer(index === -1 ? 'New action' : `Edit action`, `
        ${f('name', 'Name', { wide: true })}
        <fieldset><legend>On screen</legend>
          <div class="fields">
            ${sel('screen', 'Overlay screen', [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, `Screen ${n}`]), { hint: 'Add that screen\'s URL in OBS (Overlays page).' })}
            ${f('durationSec', 'Seconds on screen', { type: 'number', min: 1 })}
            ${f('volume', 'Volume (0–1)', { type: 'number', min: 0, max: 1 })}
          </div>
          ${f('text', 'Alert text', { wide: true, placeholder: '{nickname} sent {count}× {gift}' })}
          ${media('image', 'Picture / GIF', 'image')}
          ${media('video', 'Video', 'video')}
          ${media('sound', 'Sound', 'sound')}
          ${sw('fade', 'Fade in and out')}
        </fieldset>
        <fieldset><legend>Voice &amp; chat</legend>
          ${f('tts', 'Read aloud (TTS)', { wide: true, placeholder: 'Thank you {nickname}!' })}
          ${f('chatbot', 'Bot reply in chat overlay', { wide: true, placeholder: '@{nickname} you now have {points} {currency}' })}
        </fieldset>
        <fieldset><legend>Stream tools</legend>
          <div class="fields">
            ${f('points', 'Give points (negative takes)', { type: 'number' })}
            ${f('timerSeconds', 'Add to timer (seconds)', { type: 'number' })}
            ${sel('goalId', 'Add to goal', [['', 'None'], ...app.goals.map((g) => [g.id, g.label])])}
            ${f('goalAmount', 'Goal amount', { type: 'number' })}
          </div>
          ${sw('spinWheel', 'Spin the wheel')}
        </fieldset>
        <details class="more" ${d.obsScene || d.obsSource || d.webhook || d.minecraft || d.keys || d.streamerbot ? 'open' : ''}><summary>Integrations: OBS, Minecraft, keystrokes, Streamer.bot, webhook</summary>
          <div class="stack" style="margin-top: 12px">
            <div class="fields">
              ${f('obsScene', 'OBS: switch to scene')}
              ${f('obsSource', 'OBS: source to show/hide')}
              ${f('obsSourceScene', 'In scene (empty = current)')}
              ${sel('obsSourceVisible', 'Source', [['toggle', 'Toggle'], ['show', 'Show'], ['hide', 'Hide']])}
            </div>
            <label class="field wide"><span>Minecraft commands (one per line)</span><textarea data-k="minecraft" placeholder="say {nickname} sent {gift}!&#10;summon minecraft:zombie ~ ~ ~"></textarea></label>
            ${f('keys', 'Press keys', { wide: true, placeholder: 'space   ctrl+shift+a   w:500, w:500', hint: 'Comma-separated. key:ms holds the key. Turn on Keystrokes under Integrations.' })}
            ${f('streamerbot', 'Streamer.bot action name', { wide: true })}
            ${f('webhook', 'Webhook URL (POST)', { wide: true, type: 'url', placeholder: 'https://…' })}
          </div>
        </details>`, d, async (draftOut) => {
        if (index === -1) actions.push(draftOut);
        else actions[index] = draftOut;
        await saveActions();
      });
    if (draft) go(draft);
    else api('POST', '/api/actions/new').then(({ action }) => go(action));
  }

  // ---------- Event editor ----------
  function editEvent(index) {
    const go = (d) =>
      openDrawer(index === -1 ? 'New event' : 'Edit event', `
        ${sw('enabled', 'Enabled')}
        <fieldset><legend>When</legend>
          <div class="fields">
            ${sel('trigger.type', 'Trigger', Object.entries(meta.triggers), { wide: true })}
            <div data-when="gift" class="fields wide">${f('trigger.giftName', 'Specific gift (empty = any)', { list: 'gift-list' })}${f('trigger.minCoins', 'Minimum coin value', { type: 'number', min: 0 })}</div>
            <div data-when="like" class="wide">${f('trigger.likes', 'Every this many likes', { type: 'number', min: 1 })}</div>
            <div data-when="command" class="fields wide">${f('trigger.command', 'Command', { placeholder: '!dance' })}${f('trigger.pointsCost', 'Costs points', { type: 'number', min: 0 })}</div>
            <div data-when="chat" class="wide">${f('trigger.contains', 'Message contains (empty = any)')}</div>
            <div data-when="goal" class="wide">${sel('trigger.goalId', 'Goal', [['', 'Any goal'], ...app.goals.map((g) => [g.id, g.label])])}</div>
            <div data-when="wheel" class="wide">${f('trigger.segment', 'Wheel result (empty = any)', { list: 'segment-list' })}</div>
          </div>
          <div data-when="gift">${sw('repeatCombo', 'Repeat for every gift in a combo (5 roses = 5 alerts)')}</div>
        </fieldset>
        <fieldset><legend>Who can trigger it</legend>
          <div class="fields">
            ${sel('who', 'Allowed', Object.entries(meta.who))}
            <div data-who="user">${f('user', 'Username')}</div>
            <div data-who="teamLevel">${f('minTeamLevel', 'Minimum team level', { type: 'number', min: 0 })}</div>
          </div>
        </fieldset>
        <fieldset><legend>Do</legend>
          <div class="action-list">${actions.map((a) => `<label><input type="checkbox" data-ids value="${a.id}">${esc(a.name)}</label>`).join('') || '<span class="empty">Create an action first.</span>'}</div>
          ${sel('mode', 'Run', [['all', 'All selected actions'], ['random', 'One random action']])}
        </fieldset>
        <fieldset><legend>Cooldown</legend>
          <div class="fields">${f('cooldownSec', 'For everyone (sec)', { type: 'number', min: 0 })}${f('userCooldownSec', 'Per viewer (sec)', { type: 'number', min: 0 })}</div>
        </fieldset>
        <datalist id="gift-list">${meta.gifts.map((g) => `<option value="${esc(g.name)}">${g.diamonds} coins</option>`).join('')}</datalist>
        <datalist id="segment-list">${(app.settings.wheel?.segments || []).map((s) => `<option value="${esc(s.label)}">`).join('')}</datalist>`, d, async (draftOut) => {
        // Keep only the trigger fields that belong to the chosen trigger type.
        const KEEP = { gift: ['giftName', 'minCoins'], like: ['likes'], command: ['command', 'pointsCost'], chat: ['contains'], goal: ['goalId'], wheel: ['segment'] };
        const t = draftOut.trigger;
        draftOut.trigger = Object.fromEntries(Object.entries(t).filter(([k]) => k === 'type' || KEEP[t.type]?.includes(k)));
        if (index === -1) events.push(draftOut);
        else events[index] = draftOut;
        await saveEvents();
      });
    if (index === -1) api('POST', '/api/events/new').then(({ event }) => go(event));
    else go(structuredClone(events[index]));
  }

  // ---------- Table buttons ----------
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    try {
      if (b.id === 'new-action') editAction(-1);
      else if (b.id === 'new-event') editEvent(-1);
      else if (d.editAction) editAction(Number(d.editAction));
      else if (d.editEvent) editEvent(Number(d.editEvent));
      else if (d.dupAction) {
        const copy = { ...structuredClone(actions[d.dupAction]), id: undefined, name: `${actions[d.dupAction].name} copy` };
        actions.splice(Number(d.dupAction) + 1, 0, copy);
        await saveActions();
        renderTables();
      } else if (d.delAction) {
        if (!confirm(`Delete action “${actions[d.delAction].name}”? Events using it will stop running it.`)) return;
        actions.splice(Number(d.delAction), 1);
        await saveActions();
        renderTables();
      } else if (d.delEvent) {
        if (!confirm('Delete this event?')) return;
        events.splice(Number(d.delEvent), 1);
        await saveEvents();
        renderTables();
      } else if (d.testAction) {
        await api('POST', `/api/actions/${d.testAction}/test`);
        toast('Sent to overlays');
      } else if (d.testEvent) {
        await api('POST', `/api/events/${d.testEvent}/test`);
        toast('Sent to overlays');
      }
    } catch (err) {
      toast(err.message, true);
    }
  });
  main.addEventListener('change', async (e) => {
    const i = e.target.dataset.toggle;
    if (i === undefined) return;
    events[i].enabled = e.target.checked;
    await saveEvents();
    renderTables();
  });

  app.on(async (msg) => {
    if (msg.kind === 'hello') {
      actions = (await api('GET', '/api/actions')).actions;
      events = (await api('GET', '/api/events')).events;
      uploads = await api('GET', '/api/uploads');
      renderTables();
    }
  });
}
