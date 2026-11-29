// Builds one small SVG sprite (/icons.svg) from the Lucide icons the UI uses, instead of
// shipping the full 600 KB Lucide sprite. Use in HTML as <svg><use href="/icons.svg#zap"/></svg>.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

export const ICONS = [
  'radio', 'zap', 'layers', 'image', 'audio-lines', 'trophy', 'gift', 'target', 'timer', 'ferris-wheel', 'music', 'plug', 'settings',
  'play', 'pencil', 'copy', 'trash-2', 'external-link', 'plus', 'x', 'check', 'upload', 'search', 'users', 'heart', 'share-2',
  'user-plus', 'coins', 'message-circle', 'eye', 'sparkles', 'flask-conical', 'refresh-cw', 'power', 'volume-2', 'skip-forward',
  'chevron-down', 'crown', 'dices', 'pause', 'rotate-ccw', 'wifi-off', 'link', 'star', 'circle-help', 'shopping-bag', 'smile',
  'log-in', 'bot', 'activity', 'circle-alert',
];

let cached = null;

export function sprite() {
  if (cached) return cached;
  const dir = path.join(path.dirname(createRequire(import.meta.url).resolve('lucide-static/package.json')), 'icons');
  const symbols = ICONS.map((name) => {
    const svg = fs.readFileSync(path.join(dir, `${name}.svg`), 'utf8');
    const inner = svg.replace(/<!--.*?-->/gs, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
    return `<symbol id="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</symbol>`;
  });
  cached = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${symbols.join('')}</svg>`;
  return cached;
}
