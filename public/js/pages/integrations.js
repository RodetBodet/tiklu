import { api, esc } from '../client.js';
import { $, toast, pageHead, input, toggle, bindSettings } from '../ui.js';

export async function render(main, app) {
  app.platform = (await app.getMeta()).platform;
  const block = (id, title, desc, fields) => `
    <section class="section">
      <div class="section-head"><h2>${title}</h2><button class="btn-sm" data-test="${id}">Test connection</button></div>
      <p class="dim" style="margin-bottom:12px">${desc}</p>
      ${fields}
      <p class="hint mono" data-result="${id}" style="margin-top:8px"></p>
    </section>`;
  main.innerHTML = `
    ${pageHead('Integrations', 'Let your stream control other software. After turning one on, use it from any action (Actions &amp; Events → action → Integrations).')}
    ${block('obs', 'OBS Studio', 'Switch scenes and show/hide sources. In OBS open <b>Tools → WebSocket Server Settings</b>, enable it and copy the password.',
      `${toggle('integrations.obs.enabled', 'Enabled')}<div class="fields" style="margin-top:12px">${input('integrations.obs.url', 'Address')}${input('integrations.obs.password', 'Password', { type: 'password' })}</div>`)}
    ${block('streamerbot', 'Streamer.bot', 'Run Streamer.bot actions. Start its WebSocket server under <b>Servers/Clients → WebSocket Server</b>. Event values are passed as arguments, e.g. <span class="mono">%nickname%</span>, <span class="mono">%gift%</span>.',
      `${toggle('integrations.streamerbot.enabled', 'Enabled')}<div class="fields" style="margin-top:12px">${input('integrations.streamerbot.url', 'Address')}</div>`)}
    ${block('minecraft', 'Minecraft', 'Run server commands. In <span class="mono">server.properties</span> set <span class="mono">enable-rcon=true</span>, <span class="mono">rcon.password</span> and <span class="mono">rcon.port</span>, then restart the server.',
      `${toggle('integrations.minecraft.enabled', 'Enabled')}<div class="fields" style="margin-top:12px">${input('integrations.minecraft.host', 'Host')}${input('integrations.minecraft.port', 'RCON port', { type: 'number' })}${input('integrations.minecraft.password', 'RCON password', { type: 'password' })}</div>`)}
    ${block('keystrokes', 'Keystrokes', `Press keys in the focused game or app. <b>${{ darwin: 'macOS: allow your terminal under System Settings → Privacy &amp; Security → Accessibility.', win32: 'Windows: works out of the box.', linux: 'Linux: install xdotool.' }[app.platform] || 'macOS needs Accessibility permission; Linux needs xdotool.'}</b>`,
      `${toggle('integrations.keystrokes.enabled', 'Enabled')}<div class="fields" style="margin-top:12px"><label class="field"><span>Test keys</span><input id="test-keys" value="shift"></label></div>`)}
    ${block('webhook', 'Webhooks', 'Any action can POST the event as JSON to a URL: Discord bots, Home Assistant, IFTTT, Zapier, Roblox or GTA mods, or your own code.',
      `<div class="fields"><label class="field wide"><span>Test URL</span><input id="test-url" placeholder="https://…"></label></div>`)}
    <section class="section">
      <div class="section-head"><h2>Event API</h2></div>
      <p class="dim">Your own programs can listen to everything live by connecting to <span class="mono">ws://${esc(location.host)}/ws</span>. Each message is JSON with a <span class="mono">kind</span> (<span class="mono">event</span>, <span class="mono">alert</span>, <span class="mono">tts</span>, <span class="mono">stats</span>, …). See the README for the format.</p>
    </section>`;
  bindSettings(main, app);

  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-test]');
    if (!b) return;
    const id = b.dataset.test;
    const out = $(`[data-result="${id}"]`, main);
    out.textContent = 'Testing…';
    out.style.color = '';
    try {
      const body = id === 'keystrokes' ? { keys: $('#test-keys', main).value } : id === 'webhook' ? { url: $('#test-url', main).value } : {};
      out.textContent = (await api('POST', `/api/integrations/${id}/test`, body)).message;
      out.style.color = 'var(--good)';
    } catch (err) {
      out.textContent = err.message;
      out.style.color = 'var(--bad)';
      toast(err.message, true);
    }
  });
}
