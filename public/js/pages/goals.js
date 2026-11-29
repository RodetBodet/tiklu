import { api, esc, fmt } from '../client.js';
import { $, toast, pageHead, copy } from '../ui.js';

const METRICS = [['likes', 'Likes'], ['follows', 'Follows'], ['shares', 'Shares'], ['coins', 'Coins'], ['gifts', 'Gifts (any)'], ['gift', 'A specific gift'], ['subs', 'Subscribers'], ['chats', 'Chat messages'], ['manual', 'Manual (actions add to it)']];

export function render(main, app) {
  main.innerHTML = `
    ${pageHead('Goals', 'Progress bars for your stream. Each goal has its own overlay URL. When a goal is reached, the <i>Goal reached</i> event fires so you can celebrate with an action.', '<button class="btn-signal" id="add">+ Add goal</button>')}
    <section><table><thead><tr><th>Label</th><th>Counts</th><th>Gift</th><th>Target</th><th style="width:28%">Progress</th><th></th></tr></thead><tbody id="list"></tbody></table></section>`;

  const goals = () => structuredClone(app.settings.goals || []);
  const save = async (list) => {
    await app.saveSettings({ goals: list });
    draw();
  };

  function draw() {
    const live = Object.fromEntries((app.goals || []).map((g) => [g.id, g.value]));
    $('#list', main).innerHTML = goals().map((g, i) => {
      const value = live[g.id] ?? 0;
      const pct = Math.min(100, (value / (g.target || 1)) * 100);
      return `<tr data-i="${i}">
        <td><input data-k="label" value="${esc(g.label)}"></td>
        <td><select data-k="metric">${METRICS.map(([v, l]) => `<option value="${v}" ${v === g.metric ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
        <td><input data-k="gift" value="${esc(g.gift)}" ${g.metric === 'gift' ? '' : 'disabled'} placeholder="Rose"></td>
        <td><input data-k="target" type="number" min="1" value="${g.target}" style="width:100px"></td>
        <td><div class="spread small"><span class="num">${fmt(value)} / ${fmt(g.target)}</span><span class="num faint">${pct.toFixed(0)}%</span></div><div class="progress"><i style="width:${pct}%"></i></div></td>
        <td class="actions"><button class="btn-sm" data-op="add" title="Add 1">+1</button><button class="btn-sm" data-op="reset">Reset</button><button class="btn-sm btn-quiet" data-op="url">URL</button><button class="btn-sm btn-quiet btn-danger" data-op="del">Delete</button></td>
      </tr>`;
    }).join('') || '<tr><td colspan="6" class="empty">No goals yet.</td></tr>';
  }
  draw();

  main.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]');
    if (!tr) return;
    const list = goals();
    const g = list[tr.dataset.i];
    g[e.target.dataset.k] = e.target.type === 'number' ? Number(e.target.value) : e.target.value;
    save(list).catch((err) => toast(err.message, true));
  });
  main.addEventListener('click', async (e) => {
    if (e.target.id === 'add') {
      const list = goals();
      list.push({ id: `g-${Date.now().toString(36)}`, label: 'New goal', metric: 'likes', target: 1000, gift: '', start: 0, manual: 0 });
      return save(list);
    }
    const b = e.target.closest('[data-op]');
    if (!b) return;
    const i = Number(b.closest('tr').dataset.i);
    const g = goals()[i];
    if (b.dataset.op === 'url') return copy(`${location.origin}/overlays/goal.html?id=${encodeURIComponent(g.id)}`);
    if (b.dataset.op === 'del') {
      if (!confirm(`Delete “${g.label}”?`)) return;
      const list = goals();
      list.splice(i, 1);
      return save(list);
    }
    await api('POST', `/api/goals/${encodeURIComponent(g.id)}/${b.dataset.op}`, { amount: 1 });
  });
  app.on((m) => (m.kind === 'stats' || m.kind === 'settings') && !main.contains(document.activeElement?.closest('tr')) && draw());
}
