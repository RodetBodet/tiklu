# tiklu

Free, open-source TikTok LIVE toolkit. Alerts, chat overlay, goal bar, top gifters, text-to-speech and
event-triggered actions for OBS, TikTok LIVE Studio or Streamlabs. Everything runs on your own computer:
no account, no subscription, no paywalled features.

> Tiklu is an independent community project. It is not affiliated with or endorsed by TikTok or ByteDance.
> It reads public LIVE events through the unofficial [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector) library.

## Features

- **Live dashboard**: connect to any public TikTok LIVE by username and see chat, gifts, follows, shares, likes and joins in real time, with viewer, like, follow, share, gift and diamond counters.
- **Actions**: "when X happens, do Y" rules.
  - Triggers: gift (any, by name, or above a diamond value), follow, share, every N likes, chat message or `!command`, viewer join, subscribe.
  - Actions: on-screen alert (text, image/GIF, sound), text-to-speech, play a sound, POST to a webhook.
  - Per-rule cooldowns and placeholders like `{nickname}`, `{gift}`, `{count}`, `{comment}`.
- **OBS overlays** (transparent browser sources): alerts, chat, goal bar, top gifters, event feed.
- **Text-to-speech**: reads chat aloud using your browser's built-in voices. Free and offline on most systems.
- **Test events**: fire fake gifts, follows and chats to design your setup without going live.

## Quick start

Requires [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/RodetBodet/tiklu.git
cd tiklu
npm install
npm start
```

Open **http://localhost:8710**, type a TikTok username that is currently live, and press **Connect**.

## Adding overlays to OBS

1. In the dashboard, open **Overlays** and copy a URL, e.g. `http://localhost:8710/overlays/alerts.html`.
2. In OBS: **Sources → + → Browser**, paste the URL, set the size shown on the card.
3. Keep `npm start` running while you stream.

| Overlay | URL | Options (URL params) |
| --- | --- | --- |
| Alerts | `/overlays/alerts.html` | |
| Chat | `/overlays/chat.html` | `max=12`, `hide=30` (seconds), `joins=1` |
| Goal bar | `/overlays/goal.html` | `metric=likes\|follows\|shares\|diamonds\|gifts`, `target=500`, `label=...` |
| Top gifters | `/overlays/gifters.html` | `count=5`, `title=...` |
| Event feed | `/overlays/feed.html` | `types=follow,share,gift,subscribe`, `max=8` |
| Text to speech | `/overlays/tts.html` | open in a normal browser tab |

Every overlay also accepts `fontSize=28`, `accent=%23ff8a00`, `text=%23ffffff` and `panel=rgba(0,0,0,0.6)`.

**About TTS:** OBS browser sources usually can't use the system voices, so play TTS from the
dashboard tab (Text to speech → "Play speech in this dashboard tab") or open `/overlays/tts.html` in Chrome/Edge/Safari and click **Start speaking**.
Capture that browser's audio in OBS if you want viewers to hear it.

## Webhooks

A webhook action sends a `POST` with JSON to your URL whenever the rule fires:

```json
{
  "rule": { "id": "gift-alert", "name": "Any gift alert" },
  "event": {
    "type": "gift",
    "user": { "uniqueId": "someone", "nickname": "Someone", "avatar": "https://..." },
    "gift": { "id": "5655", "name": "Rose", "diamonds": 1, "count": 5, "image": "https://..." }
  }
}
```

Use it to drive Streamer.bot, Home Assistant, a Minecraft plugin, a Discord bot, or anything else that accepts HTTP.

## Configuration

Settings and actions are saved to `data/config.json` (git-ignored). Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8710` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address. Set `0.0.0.0` to reach overlays from another PC on your network. |
| `TIKLU_DATA_DIR` | `./data` | Where config is stored |

Connecting to TikTok needs a signing service. `tiktok-live-connector` uses the free tier of
[Euler Stream](https://www.eulerstream.com) by default. If you get rate-limited, add your own API key under **Settings**.

## Project layout

```
src/
  server.js     HTTP API, WebSocket fan-out, event pipeline
  tiktok.js     TikTok LIVE connection and event normalization
  rules.js      Actions engine (triggers → alerts / TTS / sound / webhook)
  stats.js      Session counters and top gifters
  simulate.js   Fake events for testing
  store.js      JSON persistence
public/
  index.html, js/app.js, style.css   Dashboard
  js/client.js                       Shared browser helpers (WebSocket, TTS)
  overlays/                          OBS browser-source overlays
```

All pages talk to the server over one WebSocket at `/ws`. Messages are `{ kind: 'hello' | 'event' | 'action' | 'stats' | 'status' | 'settings', ... }`,
so writing a new overlay is a single HTML file. Copy one from `public/overlays/` to start.

## Roadmap ideas

- Keystroke / hotkey actions (trigger game controls from gifts)
- OBS WebSocket actions (switch scenes, toggle sources)
- Viewer points and leaderboards that persist across streams
- Gift-controlled timers, wheel spins and polls
- Packaged desktop app (no Node install needed)

Contributions are welcome: open an issue or a pull request.

## License

[MIT](LICENSE)
