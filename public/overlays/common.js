// Shared by all overlays: URL-param styling and preview mode.
import { params } from '../js/client.js';

const vars = { fontSize: ['--fs', (v) => `${Number(v)}px`], accent: ['--accent'], text: ['--text'], panel: ['--panel'] };
for (const [key, [cssVar, map]] of Object.entries(vars)) {
  const v = params.get(key);
  if (v && /^[#\w.(), %-]+$/.test(v)) document.documentElement.style.setProperty(cssVar, map ? map(v) : v);
}

// ?preview=1 is used by the dashboard's thumbnails: show sample content, don't connect.
export const isPreview = params.get('preview') === '1';
export const bool = (key, def) => (params.has(key) ? params.get(key) === '1' : def);

export const SAMPLE = [
  { uniqueId: 'pixelpanda', nickname: 'pixel panda', avatar: '' },
  { uniqueId: 'nova.cat', nickname: 'nova cat', avatar: '' },
  { uniqueId: 'mango_tango', nickname: 'mango tango', avatar: '' },
  { uniqueId: 'lumen_fox', nickname: 'lumen fox', avatar: '' },
];
export const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff4d00';
