import { api, esc } from '../client.js';
import { $, $$, toast, pageHead, copy } from '../ui.js';

// Every overlay: id, name, what it does, suggested size, URL options, and a test event.
const METRICS = [['viewers', 'Viewers'], ['likes', 'Likes'], ['follows', 'Follows'], ['shares', 'Shares'], ['subs', 'Subscribers'], ['coins', 'Coins'], ['gifts', 'Gifts'], ['chats', 'Chat messages'], ['peakViewers', 'Peak viewers']];

function catalog(app) {
  return [
    { id: 'screen', name: 'Alert screens 1–8', desc: 'Shows the pictures, videos, text and sounds from your Actions. Each action picks a screen, so you can place alerts in different spots.', size: '1920×1080', test: 'follow',
      opts: [['n', 'Screen', 'select', [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, `Screen ${n}`])]] },
    { id: 'chat', name: 'Chat', desc: 'Live chat with avatars, gifts and bot replies.', size: '420×720', test: 'chat',
      opts: [['max', 'Messages shown', 'number', 12], ['hide', 'Hide after (sec, 0 = never)', 'number', 0], ['joins', 'Show joins', 'check'], ['gifts', 'Show gifts', 'check', true], ['bot', 'Show bot replies', 'check', true]] },
    { id: 'goal', name: 'Goal bar', desc: 'Progress toward a goal from the Goals page.', size: '800×120', test: 'like',
      opts: [['id', 'Goal', 'select', app.goals.map((g) => [g.id, g.label])]] },
    { id: 'counter', name: 'Counter', desc: 'A single live number: viewers, likes, follows, coins, a specific gift…', size: '400×140', test: 'like',
      opts: [['metric', 'Count', 'select', [...METRICS, ['gift:Rose', 'Gift: Rose (edit the URL for others)']]], ['label', 'Label', 'text', '']] },
    { id: 'last', name: 'Latest viewer', desc: 'Shows the most recent follower, gifter, sharer, subscriber or chatter.', size: '500×120', test: 'follow',
      opts: [['type', 'Show latest', 'select', [['follow', 'Follower'], ['gift', 'Gifter'], ['share', 'Sharer'], ['subscribe', 'Subscriber'], ['chat', 'Chatter']]]] },
    { id: 'leaderboard', name: 'Leaderboard', desc: 'Top gifters, likers or chatters this stream, or all-time points.', size: '420×520', test: 'gift',
      opts: [['by', 'Rank by', 'select', [['coins', 'Coins (top gifters)'], ['likes', 'Likes'], ['chats', 'Chat messages'], ['points', 'Points (all time)']]], ['count', 'How many', 'number', 5], ['title', 'Title', 'text', '']] },
    { id: 'feed', name: 'Activity feed', desc: 'Recent follows, shares, gifts and subs as a list.', size: '420×600', test: 'share',
      opts: [['types', 'Show (comma list)', 'text', 'follow,share,gift,subscribe'], ['max', 'Items', 'number', 8]] },
    { id: 'firework', name: 'Gift firework', desc: 'Gift pictures burst across the screen. Bigger gifts, bigger bursts.', size: '1920×1080', test: 'gift',
      opts: [['min', 'Minimum coins', 'number', 1]] },
    { id: 'coinjar', name: 'Coin jar', desc: 'Gifts drop into a jar and pile up with physics.', size: '500×700', test: 'gift',
      opts: [['min', 'Minimum coins', 'number', 1]] },
    { id: 'emojify', name: 'Emoji rain', desc: 'Emojis from chat float up the screen. Likes send hearts.', size: '1920×1080', test: 'chat',
      opts: [['likes', 'Hearts for likes', 'check', true]] },
    { id: 'timer', name: 'Timer', desc: 'Subathon countdown from the Timer page. Gifts and follows add time.', size: '600×180', test: 'gift', opts: [] },
    { id: 'wheel', name: 'Wheel of fortune', desc: 'Spins when an action, a chat command or the Wheel page says so.', size: '700×700', test: null, opts: [] },
    { id: 'songs', name: 'Song requests', desc: 'Player and queue for !sr YouTube requests. Open with player on in a browser or OBS to play the audio.', size: '600×200', test: null,
      opts: [['player', 'Play the songs here', 'check', false]] },
    { id: 'tts', name: 'Text to speech', desc: 'Plays TTS. With Google voices it works directly in OBS; with system voices keep it in a browser tab.', size: 'any', test: null, opts: [] },
    { id: 'banner', name: 'Banner / ticker', desc: 'Scrolling text: your own message or the latest events.', size: '1920×80', test: 'follow',
      opts: [['text', 'Text (empty = latest events)', 'text', ''], ['speed', 'Speed (px/sec)', 'number', 90]] },
    { id: 'giveaway', name: 'Giveaway', desc: 'Entry count and winner for the current giveaway.', size: '600×200', test: null, opts: [] },
  ];
}

const STYLE_OPTS = [['fontSize', 'Font size (px)', 'number', ''], ['accent', 'Accent colour', 'color', '#ff2e7e']];

export function render(main, app) {
  const list = catalog(app);
  main.innerHTML = `
    ${pageHead('Overlays', 'Add these to OBS, Streamlabs or TikTok LIVE Studio as a <b>Browser Source</b> (LIVE Studio: <i>Link</i> source). They have transparent backgrounds and update instantly. Your dashboard must stay running.')}
    ${list.map((o) => `
      <section class="ov" data-ov="${o.id}">
        <div class="ov-preview"><iframe loading="lazy" title="${esc(o.name)} preview" data-src="/overlays/${o.id}.html"></iframe></div>
        <div class="stack">
          <div class="spread"><h2>${esc(o.name)}</h2><span class="label">${o.size}</span></div>
          <p class="dim">${o.desc}</p>
          <div class="fields">
            ${[...o.opts, ...STYLE_OPTS].map(([k, label, type, def]) => {
              if (type === 'select') return `<label class="field"><span>${label}</span><select data-p="${k}">${def.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></label>`;
              if (type === 'check') return `<label class="check"><span class="switch"><input type="checkbox" data-p="${k}" ${def ? 'checked' : ''} data-default="${def ? 1 : 0}"><i></i></span>${label}</label>`;
              if (type === 'color') return `<label class="field"><span>${label}</span><input type="color" data-p="${k}" value="${def}" data-default="${def}"></label>`;
              return `<label class="field"><span>${label}</span><input type="${type}" data-p="${k}" value="${esc(def)}" data-default="${esc(def)}"></label>`;
            }).join('')}
          </div>
          <div class="url"><input type="text" readonly aria-label="Overlay URL"><button class="btn-ink btn-sm" data-copy>Copy URL</button><a class="btn btn-sm" target="_blank" data-open>Open</a></div>
          ${o.test ? `<div><button class="btn-sm btn-quiet" data-test="${o.test}">Send a test ${o.test}</button></div>` : ''}
        </div>
      </section>`).join('')}`;

  function urlFor(section, preview = false) {
    const p = new URLSearchParams();
    for (const el of $$('[data-p]', section)) {
      if (el.type === 'checkbox') {
        if (String(Number(el.checked)) !== el.dataset.default) p.set(el.dataset.p, el.checked ? '1' : '0');
      } else if (el.value !== '' && el.value !== el.dataset.default) p.set(el.dataset.p, el.value);
      else if (el.tagName === 'SELECT') p.set(el.dataset.p, el.value);
    }
    if (preview) p.set('preview', '1');
    const q = p.toString();
    return `${preview ? '' : location.origin}/overlays/${section.dataset.ov}.html${q ? `?${q}` : ''}`;
  }

  function update(section) {
    const url = urlFor(section);
    $('.url input', section).value = url;
    $('[data-open]', section).href = url;
    const frame = $('iframe', section);
    const src = urlFor(section, true);
    if (frame.dataset.loaded && frame.getAttribute('src') !== src) frame.src = src;
  }

  // Load previews only when scrolled into view.
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const section = en.target;
      const frame = $('iframe', section);
      frame.dataset.loaded = '1';
      frame.src = urlFor(section, true);
      io.unobserve(section);
    }
  }, { rootMargin: '200px' });

  for (const section of $$('[data-ov]', main)) {
    update(section);
    io.observe(section);
  }

  main.addEventListener('input', (e) => {
    const s = e.target.closest('[data-ov]');
    if (s) update(s);
  });
  main.addEventListener('change', (e) => {
    const s = e.target.closest('[data-ov]');
    if (s) update(s);
  });
  main.addEventListener('click', (e) => {
    const s = e.target.closest('[data-ov]');
    if (e.target.closest('[data-copy]')) copy($('.url input', s).value);
    const t = e.target.closest('[data-test]');
    if (t) api('POST', '/api/simulate', { type: t.dataset.test }).then(() => toast('Test event sent'), (err) => toast(err.message, true));
  });

  return () => io.disconnect();
}
