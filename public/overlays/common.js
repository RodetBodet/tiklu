// Applies URL-param styling shared by all overlays: ?fontSize=, ?accent=, ?text=, ?panel=
import { params } from '../js/client.js';

const vars = { fontSize: ['--fs', (v) => `${Number(v)}px`], accent: ['--accent'], text: ['--text'], panel: ['--panel'] };
for (const [key, [cssVar, map]] of Object.entries(vars)) {
  const v = params.get(key);
  if (v && /^[#\w.(), %-]+$/.test(v)) document.documentElement.style.setProperty(cssVar, map ? map(v) : v);
}

export const isPreview = params.get('preview') === '1';

export const SAMPLE_USERS = [
  { uniqueId: 'pixelpanda', nickname: 'pixel panda', avatar: '' },
  { uniqueId: 'nova.cat', nickname: 'nova cat', avatar: '' },
  { uniqueId: 'mango_tango', nickname: 'mango tango', avatar: '' },
];
