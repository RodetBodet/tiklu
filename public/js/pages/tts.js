import { api } from '../client.js';
import { $, toast, pageHead, input, select, toggle, textarea, bindSettings } from '../ui.js';

export async function render(main, app) {
  const meta = await app.getMeta();
  const browserVoices = () => ('speechSynthesis' in window ? speechSynthesis.getVoices() : []);
  main.innerHTML = `
    ${pageHead('Chat & TTS', 'Text-to-speech reads chat aloud. It\'s free with no daily limit. Google voices play in OBS through the TTS overlay; system voices play in a browser tab.')}
    <div class="cols-2">
      <section class="stack">
        <div class="section-head"><h2>Text to speech</h2></div>
        ${toggle('tts.enabled', 'Read chat aloud')}
        <label class="check"><span class="switch"><input type="checkbox" id="here"><i></i></span>Play TTS in this dashboard tab</label>
        <div class="fields">
          ${select('tts.engine', 'Engine', [['google', 'Google voices (online, works in OBS)'], ['browser', 'System voices (offline)']], { wide: true })}
          ${select('tts.language', 'Google voice', meta.googleVoices.map((v) => [v.id, v.label]))}
          <label class="field"><span>System voice</span><select data-set="tts.voice" id="bvoice"></select></label>
          ${toggle('tts.randomVoice', 'Give every viewer their own voice')}
          ${input('tts.rate', 'Speed', { type: 'range', min: 0.5, max: 2, step: 0.05 })}
          ${input('tts.volume', 'Volume', { type: 'range', min: 0, max: 1, step: 0.05 })}
        </div>
        <div class="row"><input type="text" id="say" value="Hello chat, this is how I sound." style="flex:1"><button class="btn-ink" id="test">Speak</button><button id="skip">Skip</button></div>
      </section>
      <section class="stack">
        <div class="section-head"><h2>What gets read</h2></div>
        <div class="fields">
          ${select('tts.mode', 'Read', [['all', 'Every chat message'], ['command', 'Only messages with a command']])}
          ${input('tts.command', 'Command', { placeholder: '!tts' })}
          ${select('tts.who', 'Who can use TTS', [['everyone', 'Everyone'], ['followers', 'Followers'], ['subscribers', 'Subscribers'], ['moderators', 'Moderators'], ['teamLevel', 'Team level at least…']])}
          ${input('tts.minTeamLevel', 'Minimum team level', { type: 'number', min: 0 })}
          ${input('tts.template', 'Message template', { wide: true, hint: '{nickname}, {username}, {comment}' })}
          ${input('tts.maxLength', 'Max characters', { type: 'number', min: 10, max: 500 })}
          ${input('tts.userCooldownSec', 'Per-viewer cooldown (sec)', { type: 'number', min: 0 })}
        </div>
        ${toggle('tts.skipCommands', 'Skip messages starting with !')}
        ${toggle('tts.removeLinks', 'Remove links')}
        ${toggle('tts.removeEmojis', 'Remove emojis')}
        ${textarea('tts.bannedWords', 'Banned words (comma separated)', { hint: 'These words are removed before reading.' })}
        ${input('tts.ignoredUsers', 'Never read these users', { wide: true, placeholder: 'bot1, spammer2' })}
        ${toggle('tts.readGifts', 'Also read gifts')}
        ${input('tts.giftTemplate', 'Gift template', { wide: true })}
      </section>
    </div>
    <section class="section" style="margin-top: var(--s6)">
      <div class="section-head"><h2>Chat overlay &amp; bot</h2></div>
      <div class="fields">
        ${input('chat.maxMessages', 'Messages shown', { type: 'number', min: 1, max: 50 })}
        ${input('chat.hideAfterSec', 'Hide after (sec, 0 = never)', { type: 'number', min: 0 })}
        ${toggle('chat.showBot', 'Show bot replies in the chat overlay')}
      </div>
      <p class="hint" style="margin: 12px 0">The bot answers commands like <span class="mono">!points</span> and <span class="mono">!spin</span>. Its replies show in the chat overlay and dashboard, because posting into TikTok chat needs a paid signing plan.</p>
      <div class="row"><input type="text" id="bot" placeholder="Send a bot message to the chat overlay" style="flex:1"><button id="bot-send">Send</button></div>
    </section>`;

  const fillVoices = () => {
    $('#bvoice', main).innerHTML = `<option value="">Default</option>${browserVoices().map((v) => `<option value="${v.name}">${v.name} (${v.lang})</option>`).join('')}`;
    $('#bvoice', main).value = app.settings.tts.voice || '';
  };
  fillVoices();
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = fillVoices;
  bindSettings(main, app);

  $('#here', main).checked = app.ttsHere();
  $('#here', main).addEventListener('change', (e) => localStorage.setItem('tiklu.ttsHere', e.target.checked ? '1' : '0'));
  $('#test', main).addEventListener('click', async () => {
    if (!app.ttsHere()) toast('Playing on your TTS overlay. Turn on “Play TTS in this dashboard tab” to hear it here.');
    await api('POST', '/api/tts/say', { text: $('#say', main).value });
  });
  $('#skip', main).addEventListener('click', () => app.tts.skip());
  $('#bot-send', main).addEventListener('click', async () => {
    await api('POST', '/api/bot', { text: $('#bot', main).value });
    $('#bot', main).value = '';
  });
}
