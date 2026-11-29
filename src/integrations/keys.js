// Keystroke simulation, so gifts can control games and apps.
//   Format: "space", "ctrl+shift+a", "f5", or a sequence separated by commas: "w, w, space".
//   Optional hold: "w:500" holds W for 500 ms (macOS/Linux; Windows sends a single press).
// macOS uses osascript (grant Accessibility permission to your terminal), Windows uses
// PowerShell SendKeys, Linux uses xdotool (install it first). Keys go to the focused window.
import { execFile } from 'node:child_process';

const MODS = ['ctrl', 'shift', 'alt', 'cmd'];
const NAMED = ['enter', 'space', 'tab', 'esc', 'backspace', 'delete', 'up', 'down', 'left', 'right', 'home', 'end', 'pageup', 'pagedown',
  ...Array.from({ length: 12 }, (_, i) => `f${i + 1}`)];

export function parseKeys(input) {
  return String(input || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 20)
    .map((combo) => {
      const [keysPart, hold] = combo.split(':');
      const parts = keysPart.split('+').map((p) => p.trim()).map((p) => (p === 'control' ? 'ctrl' : p === 'option' ? 'alt' : p === 'command' || p === 'win' ? 'cmd' : p === 'return' ? 'enter' : p === 'escape' ? 'esc' : p));
      const key = parts.pop();
      if (!(NAMED.includes(key) || /^[a-z0-9]$/.test(key))) throw new Error(`Unknown key "${key}"`);
      for (const m of parts) if (!MODS.includes(m)) throw new Error(`Unknown modifier "${m}"`);
      return { mods: parts, key, holdMs: Math.min(Number(hold) || 0, 10_000) };
    });
}

const MAC_CODES = { enter: 36, space: 49, tab: 48, esc: 53, backspace: 51, delete: 117, up: 126, down: 125, left: 123, right: 124, home: 115, end: 119, pageup: 116, pagedown: 121,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111 };
const MAC_MODS = { ctrl: 'control down', shift: 'shift down', alt: 'option down', cmd: 'command down' };
const WIN_NAMES = { enter: '{ENTER}', space: ' ', tab: '{TAB}', esc: '{ESC}', backspace: '{BACKSPACE}', delete: '{DELETE}', up: '{UP}', down: '{DOWN}', left: '{LEFT}', right: '{RIGHT}', home: '{HOME}', end: '{END}', pageup: '{PGUP}', pagedown: '{PGDN}' };
const WIN_MODS = { ctrl: '^', shift: '+', alt: '%', cmd: '^{ESC}' };
const X_NAMES = { enter: 'Return', space: 'space', tab: 'Tab', esc: 'Escape', backspace: 'BackSpace', delete: 'Delete', up: 'Up', down: 'Down', left: 'Left', right: 'Right', home: 'Home', end: 'End', pageup: 'Prior', pagedown: 'Next' };
const X_MODS = { ctrl: 'ctrl', shift: 'shift', alt: 'alt', cmd: 'super' };

export function commandFor({ mods, key, holdMs }, platform = process.platform) {
  if (platform === 'darwin') {
    const using = mods.length ? ` using {${mods.map((m) => MAC_MODS[m]).join(', ')}}` : '';
    const press = MAC_CODES[key] !== undefined ? `key code ${MAC_CODES[key]}${using}` : `keystroke "${key}"${using}`;
    if (holdMs && !mods.length && MAC_CODES[key] === undefined) {
      return ['osascript', ['-e', `tell application "System Events"\nkey down "${key}"\ndelay ${holdMs / 1000}\nkey up "${key}"\nend tell`]];
    }
    return ['osascript', ['-e', `tell application "System Events" to ${press}`]];
  }
  if (platform === 'win32') {
    const k = WIN_NAMES[key] ?? (/^f\d+$/.test(key) ? `{${key.toUpperCase()}}` : key);
    const seq = mods.map((m) => WIN_MODS[m]).join('') + k;
    return ['powershell', ['-NoProfile', '-Command', `$w = New-Object -ComObject WScript.Shell; $w.SendKeys('${seq}')`]];
  }
  const k = X_NAMES[key] ?? (/^f\d+$/.test(key) ? key.toUpperCase() : key);
  const combo = [...mods.map((m) => X_MODS[m]), k].join('+');
  if (holdMs) return ['sh', ['-c', `xdotool keydown ${combo} && sleep ${holdMs / 1000} && xdotool keyup ${combo}`]];
  return ['xdotool', ['key', combo]];
}

export async function pressKeys(input) {
  for (const stroke of parseKeys(input)) {
    const [cmd, args] = commandFor(stroke);
    await new Promise((resolve, reject) =>
      execFile(cmd, args, { timeout: 15_000 }, (err, _o, stderr) => (err ? reject(new Error(stderr?.trim() || err.message)) : resolve()))
    );
  }
}
