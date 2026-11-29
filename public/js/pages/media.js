import { api, esc } from '../client.js';
import { $, toast, pageHead, copy, icon } from '../ui.js';

export async function render(main) {
  main.innerHTML = `
    ${pageHead('Media', 'Pictures, GIFs, videos and sounds for your alerts. Files are stored in <span class="mono">data/uploads</span> on this computer, with no limit on how many.')}
    <label class="drop" id="drop">
      <input type="file" id="file" multiple accept="image/*,video/mp4,video/webm,video/quicktime,audio/*" hidden>
      ${icon('upload')}<b>Drop files here</b> or click to choose<span class="hint">png, jpg, gif, webp, svg, mp4, webm, mov, mp3, wav, ogg, m4a</span>
    </label>
    <div class="section" style="margin-top: var(--s5)">
      <div class="section-head"><h2>Library</h2><span class="label" id="count"></span></div>
      <div class="media-grid" id="grid"></div>
    </div>`;

  async function load() {
    const files = await api('GET', '/api/uploads');
    $('#count', main).textContent = `${files.length} files`;
    $('#grid', main).innerHTML = files.length
      ? files.map((f) => `<figure>
          <div class="thumb">${f.kind === 'image' ? `<img src="${esc(f.url)}" alt="">` : f.kind === 'video' ? `<video src="${esc(f.url)}" muted preload="metadata"></video>` : '<span class="label">Sound</span>'}</div>
          <figcaption title="${esc(f.name)}">${esc(f.name)} · ${(f.size / 1024).toFixed(0)} KB</figcaption>
          <div class="row">${f.kind !== 'image' ? `<button class="btn-sm" data-play="${esc(f.url)}">Play</button>` : ''}<button class="btn-sm btn-quiet" data-copy="${esc(f.url)}">Copy URL</button><button class="btn-sm btn-quiet btn-danger" data-del="${esc(f.name)}">Delete</button></div>
        </figure>`).join('')
      : '<p class="empty" style="grid-column: 1/-1">No files yet.</p>';
  }

  async function upload(files) {
    for (const file of files) {
      try {
        await api('POST', `/api/uploads?name=${encodeURIComponent(file.name)}`, file);
      } catch (err) {
        toast(`${file.name}: ${err.message}`, true);
      }
    }
    toast('Uploaded');
    load();
  }

  const drop = $('#drop', main);
  $('#file', main).addEventListener('change', (e) => upload([...e.target.files]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); upload([...e.dataTransfer.files]); });

  let playing;
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.copy) copy(location.origin + b.dataset.copy);
    if (b.dataset.play) {
      playing?.pause();
      playing = /\.(mp4|webm|mov)$/i.test(b.dataset.play) ? null : new Audio(b.dataset.play);
      if (playing) playing.play();
      else window.open(b.dataset.play, '_blank');
    }
    if (b.dataset.del && confirm(`Delete ${b.dataset.del}?`)) {
      await api('DELETE', `/api/uploads/${encodeURIComponent(b.dataset.del)}`);
      load();
    }
  });
  await load();
  return () => playing?.pause();
}
