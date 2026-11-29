// Dashboard UI helpers: tiny HTML builders and auto-saving settings fields.
import { esc } from './client.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const icon = (name, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="/icons.svg#${name}"/></svg>`;

export function toast(msg, error = false) {
  $('#toast')?.remove();
  const t = document.createElement('div');
  t.id = 'toast';
  t.className = `toast${error ? ' error' : ''}`;
  t.setAttribute('role', 'status');
  t.innerHTML = `${icon(error ? 'circle-alert' : 'check')}<span></span>`;
  t.querySelector('span').textContent = msg;
  document.body.append(t);
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    t.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%, 12px) scale(0.96)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).onfinish = () => t.remove();
  }, error ? 5000 : 2200);
}

// Smoothly counts a number element up (or down) to `to`. `format` turns a number into text.
export function countTo(el, to, format = (n) => Math.round(n).toLocaleString()) {
  const from = Number(el.dataset.value ?? 0);
  el.dataset.value = to;
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = format(to);
    return;
  }
  cancelAnimationFrame(el._raf);
  const t0 = performance.now();
  const dur = Math.min(900, 300 + Math.log10(Math.abs(to - from) + 1) * 160);
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = format(from + (to - from) * e);
    if (p < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}

export const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
export function patchFor(path, value) {
  return path.split('.').reduceRight((acc, k) => ({ [k]: acc }), value);
}

const attrs = (o = {}) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== false && v !== null)
    .map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`))
    .join(' ');

// Settings fields. `path` is a dotted settings path, e.g. "tts.rate". They save on change.
export function input(path, label, { type = 'text', hint, wide, ...rest } = {}) {
  return `<label class="field${wide ? ' wide' : ''}"><span>${esc(label)}</span>
    <input type="${type}" data-set="${path}" ${attrs(type === 'number' ? { step: 'any', ...rest } : rest)}>${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
}
export function textarea(path, label, { hint, wide = true, ...rest } = {}) {
  return `<label class="field${wide ? ' wide' : ''}"><span>${esc(label)}</span><textarea data-set="${path}" ${attrs(rest)}></textarea>${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
}
export function select(path, label, options, { hint, wide } = {}) {
  const opts = options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  return `<label class="field${wide ? ' wide' : ''}"><span>${esc(label)}</span><select data-set="${path}">${opts}</select>${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
}
export function toggle(path, label, hint) {
  return `<label class="check"><span class="switch"><input type="checkbox" data-set="${path}"><i></i></span><span>${esc(label)}${hint ? ` <span class="hint">${hint}</span>` : ''}</span></label>`;
}

export function readValue(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.type === 'number' || el.type === 'range') return el.value === '' ? 0 : Number(el.value);
  return el.value;
}

// Fill every [data-set] field under root from settings, and save changes as they happen.
export function bindSettings(root, app) {
  for (const el of $$('[data-set]', root)) {
    const v = getPath(app.settings, el.dataset.set);
    if (el.type === 'checkbox') el.checked = Boolean(v);
    else el.value = v ?? '';
  }
  const pending = {};
  let timer;
  const flush = async () => {
    const patch = {};
    for (const [path, value] of Object.entries(pending)) {
      const parts = path.split('.');
      let o = patch;
      parts.slice(0, -1).forEach((k) => (o = o[k] ??= {}));
      o[parts.at(-1)] = value;
      delete pending[path];
    }
    try {
      await app.saveSettings(patch);
      for (const s of $$('.saved', root)) {
        s.classList.add('show');
        setTimeout(() => s.classList.remove('show'), 1200);
      }
    } catch (err) {
      toast(err.message, true);
    }
  };
  const onChange = (e) => {
    const el = e.target.closest('[data-set]');
    if (!el || !root.contains(el)) return;
    pending[el.dataset.set] = readValue(el);
    clearTimeout(timer);
    timer = setTimeout(flush, e.type === 'input' && el.tagName !== 'SELECT' && el.type !== 'checkbox' ? 500 : 0);
  };
  root.addEventListener('input', onChange);
  root.addEventListener('change', onChange);
}

const PAGE_META = {
  live: ['radio', 'Stream'], actions: ['zap', 'Stream'], overlays: ['layers', 'Stream'], media: ['image', 'Stream'],
  tts: ['audio-lines', 'Audience'], points: ['trophy', 'Audience'], giveaway: ['gift', 'Audience'],
  goals: ['target', 'Tools'], timer: ['timer', 'Tools'], wheel: ['ferris-wheel', 'Tools'], songs: ['music', 'Tools'],
  integrations: ['plug', 'Setup'], settings: ['settings', 'Setup'],
};
export function pageHead(title, desc, right = '') {
  const [ic, group] = PAGE_META[location.hash.slice(1) || 'live'] || ['sparkles', ''];
  return `<header class="page-head"><div><div class="eyebrow">${icon(ic)}${group}</div><h1>${esc(title)}</h1>${desc ? `<p>${desc}</p>` : ''}</div>
    <div class="row"><span class="saved">${icon('check')}Saved</span>${right}</div></header>`;
}

export function copy(text) {
  navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => toast(text));
}

export function download(name, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
