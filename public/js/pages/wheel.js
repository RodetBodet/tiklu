import { api, esc } from '../client.js';
import { $, toast, pageHead, input, bindSettings, copy } from '../ui.js';

export function render(main, app) {
  main.innerHTML = `
    ${pageHead('Wheel of fortune', 'Viewers spin with a chat command (paid with points), actions can spin it, or you can spin it here. The result fires the <i>Wheel result</i> event.', '<button class="btn-quiet" id="url">Copy overlay URL</button><button class="btn-signal" id="spin">Spin now</button>')}
    <div class="cols">
      <section>
        <div class="section-head"><h2>Segments</h2><button class="btn-sm btn-ink" id="add">Add segment</button></div>
        <table><thead><tr><th>Label</th><th>Colour</th><th>Chance</th><th></th></tr></thead><tbody id="segs"></tbody></table>
        <div class="fields" style="margin-top: var(--s5)">
          ${input('wheel.command', 'Chat command')}
          ${input('wheel.commandCost', 'Points per spin', { type: 'number', min: 0 })}
          ${input('wheel.spinSeconds', 'Spin length (sec)', { type: 'number', min: 2, max: 20 })}
        </div>
      </section>
      <aside><div class="ov-preview" style="aspect-ratio:1"><iframe src="/overlays/wheel.html?preview=1" title="Wheel preview" style="width:400%;height:400%"></iframe></div></aside>
    </div>`;
  bindSettings(main, app);

  const segs = () => structuredClone(app.settings.wheel.segments || []);
  const save = async (list) => {
    await app.saveSettings({ wheel: { segments: list } });
    draw();
    $('iframe', main).contentWindow?.location.reload();
  };
  function draw() {
    const list = segs();
    const total = list.reduce((s, x) => s + (Number(x.weight) || 0), 0) || 1;
    $('#segs', main).innerHTML = list.map((s, i) => `<tr data-i="${i}">
      <td><input data-k="label" value="${esc(s.label)}"></td>
      <td><input type="color" data-k="color" value="${esc(s.color || '#888888')}"></td>
      <td><div class="row"><input type="number" data-k="weight" min="0" step="any" value="${s.weight}" style="width:80px"><span class="faint num small">${(((Number(s.weight) || 0) / total) * 100).toFixed(0)}%</span></div></td>
      <td class="actions"><button class="btn-sm btn-quiet btn-danger" data-del>Delete</button></td></tr>`).join('');
  }
  draw();

  main.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]');
    if (!tr) return;
    const list = segs();
    list[tr.dataset.i][e.target.dataset.k] = e.target.type === 'number' ? Number(e.target.value) : e.target.value;
    save(list);
  });
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'url') copy(`${location.origin}/overlays/wheel.html`);
    if (b.id === 'spin') api('POST', '/api/wheel/spin').catch((err) => toast(err.message, true));
    if (b.id === 'add') save([...segs(), { label: 'New prize', color: '#888888', weight: 1 }]);
    if (b.dataset.del !== undefined) {
      const list = segs();
      list.splice(Number(b.closest('tr').dataset.i), 1);
      save(list);
    }
  });
}
