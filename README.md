# tiklu

**Free, open-source toolkit for TikTok LIVE.** Alerts, overlays, text-to-speech, points, games and
integrations for your stream. It runs on your own computer, with no account, subscription, paywalled
features or usage limits.

> tiklu is an independent community project. It is not affiliated with or endorsed by TikTok or ByteDance.
> It reads public LIVE events using the open-source [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector) library.

---

## Contents

1. [Quick start](#quick-start)
2. [How it works](#how-it-works)
3. [The dashboard, page by page](#the-dashboard-page-by-page)
4. [Actions & Events in detail](#actions--events-in-detail)
5. [Overlays reference](#overlays-reference)
6. [Text-to-speech](#text-to-speech)
7. [Points, levels and chat commands](#points-levels-and-chat-commands)
8. [Integrations](#integrations)
9. [Event API for developers](#event-api-for-developers)
10. [Data, configuration and privacy](#data-configuration-and-privacy)
11. [Troubleshooting](#troubleshooting)
12. [Project structure](#project-structure)
13. [Development](#development)

---

## Quick start

You need [Node.js](https://nodejs.org) **20 or newer**.

```bash
git clone https://github.com/RodetBodet/tiklu.git
cd tiklu
npm install
npm start
```

1. Open **http://localhost:8710**.
2. Type your TikTok username in the top bar (without the `@` is fine) and press **Connect**.
   Turn on **Auto** to keep retrying until you go live and to reconnect after drops.
3. Go to **Overlays**, copy a URL, and add it to OBS as a **Browser Source**.
4. No live stream yet? Use **Live → Test events** to try everything with fake gifts, follows and chat.

Keep the terminal running while you stream. Close it with `Ctrl+C`.

---

## How it works

```
 TikTok LIVE ──► tiktok-live-connector ──► src/tiktok.js ──► handleEvent() in src/server.js
                 (WebSocket to TikTok,     (turns TikTok's      │
                  signed by Euler Stream)   protobuf messages   ├─► session stats (counters, leaderboards, last X)
                                            into simple events) ├─► viewer database + points (features/viewers.js)
                                                                ├─► timer adds time (features/timer.js)
                                                                ├─► Actions & Events engine (engine.js)
                                                                ├─► built-in chat commands (!points, !spin, !sr…)
                                                                ├─► TTS filters (features/tts.js)
                                                                └─► goals check (features/goals.js)
                                                                          │
                                          one local WebSocket (/ws) ◄─────┘
                                                    │
                     ┌──────────────────────────────┼──────────────────────────────┐
                 Dashboard                    OBS overlays                  Your own programs
             (http://localhost:8710)     (/overlays/*.html)               (Event API, webhooks)
```

1. **Connecting.** tiklu asks TikTok whether your account is live, then opens TikTok's own LIVE
   WebSocket. TikTok requires that connection to be *signed*. `tiktok-live-connector` does that through
   [Euler Stream](https://www.eulerstream.com)'s free tier, so you only ever enter a **username, never a password**.
2. **Normalizing.** TikTok sends binary protobuf messages. `src/tiktok.js` turns each one into a small
   event like `{ type: 'gift', user: { nickname, uniqueId, avatar, isFollower, isSubscriber, isModerator, teamLevel }, gift: { name, diamonds, count, image } }`.
   Gift combos (tapping a Rose 10 times) are merged so you get **one event with `count: 10`** when the combo ends.
3. **Processing.** `handleEvent()` updates counters, gives points, extends the timer, runs your
   Actions & Events, answers chat commands, queues TTS and checks goals.
4. **Broadcasting.** Everything is sent over one local WebSocket. The dashboard and every overlay are plain
   web pages that listen to it and draw what they're told. That's why overlays update instantly and why
   writing a new overlay is a single HTML file.
5. **Saving.** Your setup is plain JSON in `data/` (see [Data](#data-configuration-and-privacy)).

---

## The dashboard, page by page

| Page | What it's for |
| --- | --- |
| **Top bar** | Username, Connect/Disconnect, **Auto** (wait for live and auto-reconnect), connection status, and the **profile** switcher. |
| **01 Live** | Stream counters (viewers, likes, follows, shares, subs, coins, gifts, chats), a filterable activity feed, **test events**, leaderboards (coins / likes / chat) and a system log that shows integration errors. |
| **02 Actions & Events** | The heart of tiklu: decide what happens on stream and when. [Details below](#actions--events-in-detail). |
| **03 Overlays** | Every overlay with a live preview, options that build the URL for you, copy/open buttons and a test button. |
| **04 Media** | Upload pictures, GIFs, videos and sounds (drag and drop). They appear as choices in the action editor. No limit on count. |
| **05 Chat & TTS** | Text-to-speech engine, voice, speed, volume, who may use it, filters, plus chat overlay settings and sending bot messages. |
| **06 Points & Viewers** | Point rates, levels, command names, and a searchable viewer table where you can edit points and give a viewer their own TTS voice. Shows recent point transactions. |
| **07 Giveaway & Drops** | Keyword giveaways (with subscriber-only and minimum-level options) and *points drops* that the fastest viewers claim. |
| **08 Goals** | Any number of goal bars: likes, follows, shares, coins, gifts, subs, chats, a specific gift, or a manual counter. Each has its own overlay URL. |
| **09 Timer** | Subathon countdown: start/pause/reset, quick +/- buttons, and how many seconds each coin, follow, sub, share and 100 likes add. |
| **10 Wheel** | Wheel of fortune segments with colours and odds, the chat command and its point cost. |
| **11 Song requests** | YouTube song requests via chat, queue management and skip. |
| **12 Integrations** | OBS, Streamer.bot, Minecraft, keystrokes and webhooks, each with a **Test connection** button. |
| **13 Profiles & Settings** | Create, copy, rename, switch, delete, export and import profiles; optional Euler Stream API key. |

**Profiles.** A profile is a complete setup: actions, events, goals, timer, wheel, TTS, overlays and
integrations. Keep one per game or stream type and switch from the top bar. Viewers and points are shared
across profiles.

---

## Actions & Events in detail

tiklu separates **what happens** from **when it happens**, so one alert can be reused by many triggers.

### Actions: what happens

One action can do any combination of these. Empty fields are skipped.

| Part | What it does |
| --- | --- |
| **Overlay screen 1–8** | Which alert screen shows it. Add `/overlays/screen.html?n=2` etc. in OBS to put alerts in different places or scenes. |
| **Alert text** | Text on screen, with placeholders like `{nickname}`. |
| **Picture / GIF, Video, Sound** | An uploaded file or any URL. Volume 0–1. |
| **Seconds on screen, Fade** | How long it stays and whether it fades in and out. Alerts on the same screen queue up and never overlap. |
| **Read aloud (TTS)** | Speaks a line, e.g. `Thank you {nickname} for the {gift}!` |
| **Bot reply** | Posts a line in the chat overlay and dashboard. |
| **Give points** | Adds (or with a negative number, removes) points for the viewer who triggered it. |
| **Add to timer** | Seconds to add to (or remove from) the subathon timer. |
| **Add to goal** | Pushes a goal forward, useful with *Manual* goals. |
| **Spin the wheel** | Queues a wheel spin. |
| **OBS** | Switch to a scene, and/or show, hide or toggle a source. |
| **Minecraft** | Runs server commands over RCON, one per line, e.g. `summon minecraft:zombie ~ ~ ~`. |
| **Press keys** | Simulates key presses in the focused game, e.g. `space`, `ctrl+shift+a`, `w:500` (hold 500 ms), or a sequence `w, w, space`. |
| **Streamer.bot** | Runs a Streamer.bot action by name; event values are passed as arguments. |
| **Webhook** | POSTs the event as JSON to a URL. |

**Placeholders** work in every text field:

| Placeholder | Value |
| --- | --- |
| `{nickname}` / `{username}` | Display name / @handle |
| `{comment}` | The chat message |
| `{args}` | Text after a command, e.g. `!shout hello` → `hello` |
| `{gift}` `{count}` `{coins}` `{giftCoins}` | Gift name, combo count, total coins, coins for one gift |
| `{likes}` `{totalLikes}` | Likes in this event / stream total |
| `{points}` `{level}` `{currency}` | The viewer's points, level and your currency name |
| `{teamLevel}` | The viewer's fan-club (team) level |
| `{result}` `{goal}` | Wheel result / goal name (in wheel and goal events) |

### Events: when it happens

| Trigger | Options |
| --- | --- |
| **Gift received** | Any gift, a specific gift (name picker), minimum coin value. *Repeat for every gift in a combo* makes 5 Roses fire 5 times. |
| **New follower**, **Live shared**, **New subscriber**, **Viewer joined** | none |
| **Likes (every N)** | Fires every N likes across all viewers. |
| **First activity of a viewer** | The first time someone chats, likes, gifts, follows or shares this stream. Good for greetings. |
| **Chat command** | e.g. `!dance`. Optional **point cost**: the event only runs if the viewer can pay, and the points are taken. |
| **Chat message (contains)** | Any message, or ones containing a word. |
| **Subscriber emote**, **Q&A question**, **Shop purchase** | none |
| **Goal reached** | A specific goal or any goal. Fires once each time a goal is reached. |
| **Wheel result** | A specific segment or any. |
| **Timer ran out** | When the subathon timer hits zero. |
| **Viewer levelled up** | When a viewer's points reach a new level. |

**Who can trigger it:** everyone, followers, subscribers, moderators, the current top gifter, a minimum
team level, or one specific viewer.

**Runs:** all selected actions, or **one at random** (great for mystery boxes).

**Cooldowns:** a global cooldown (seconds between any two runs) and a per-viewer cooldown.

**Test** buttons on every action and event send a sample through to your overlays.

The starter profile includes four events: follow alert, every 100 likes, any gift, and subscriber alert.

---

## Overlays reference

Add them as a **Browser Source** in OBS or Streamlabs, or a **Link** source in TikTok LIVE Studio. All have
transparent backgrounds. The **Overlays** page builds these URLs for you; this table is the reference.

| Overlay | URL | Options |
| --- | --- | --- |
| Alert screen | `/overlays/screen.html?n=1` | `n` = 1–8 |
| Chat | `/overlays/chat.html` | `max`, `hide` (sec), `joins=1`, `gifts=0`, `bot=0` |
| Goal bar | `/overlays/goal.html?id=likes` | `id` from the Goals page |
| Counter | `/overlays/counter.html?metric=likes` | `metric` = viewers, likes, follows, shares, subs, coins, gifts, chats, peakViewers or `gift:Rose`; `label` |
| Latest viewer | `/overlays/last.html?type=follow` | `type` = follow, gift, share, subscribe, chat |
| Leaderboard | `/overlays/leaderboard.html?by=coins` | `by` = coins, likes, chats, points; `count`; `title` |
| Activity feed | `/overlays/feed.html` | `types=follow,share,gift,subscribe,join`, `max` |
| Gift firework | `/overlays/firework.html` | `min` coins |
| Coin jar | `/overlays/coinjar.html` | `min` coins |
| Emoji rain | `/overlays/emojify.html` | `likes=0` turns off like hearts |
| Timer | `/overlays/timer.html` | none |
| Wheel | `/overlays/wheel.html` | `always=1` keeps it visible between spins |
| Song requests | `/overlays/songs.html` | `player=1` also plays the songs |
| Text to speech | `/overlays/tts.html` | `show=0` hides the caption |
| Banner / ticker | `/overlays/banner.html` | `text` (empty = latest events), `speed` |
| Giveaway | `/overlays/giveaway.html` | none |

Every overlay also takes `fontSize=28`, `accent=%23ff4d00` (URL-encoded `#`), `text=%23ffffff` and
`panel=rgba(0,0,0,0.6)`.

**Tip:** in OBS, tick *Control audio via OBS* on overlays that make sound (alert screens, TTS, songs) so
they show up in your audio mixer.

---

## Text-to-speech

* **Google voices** (default): about 25 languages and accents, free, no limit. The server fetches the audio,
  so it **plays inside OBS** through the TTS overlay. Needs internet.
* **System voices**: your computer's built-in voices, offline. OBS browser sources usually can't use them,
  so keep the dashboard or `/overlays/tts.html` open in a normal browser tab.

**What gets read** is controlled on **Chat & TTS**:

* Every message, or only `!tts your message` (command mode).
* Who may use it: everyone, followers, subscribers, moderators, or a minimum team level.
* Filters: skip `!commands`, remove links, remove emojis, banned words, ignored users, max length, per-viewer cooldown.
* **Give every viewer their own voice**: each viewer gets a consistent random voice. You can also assign a voice to one viewer on the Points & Viewers page.
* Optionally read gifts aloud, and any action can speak its own line.

---

## Points, levels and chat commands

Viewers earn points automatically (all rates are adjustable):

| For | Default |
| --- | --- |
| Each coin gifted | 10 |
| Follow | 20 |
| Share | 5 |
| Each minute they chat | 1 |
| Each 100 likes | 1 |
| Subscribers | ×2 multiplier |

**Levels** come from points. Level 2 needs the *level curve* value (default 100), and each level after
needs more (`curve × level^1.5`). Levelling up fires the *Viewer levelled up* event.

**Spending points:** a chat command event with a point cost, `!spin` for the wheel, and `!sr` for songs.

**Built-in commands** (names are configurable):

| Command | Does |
| --- | --- |
| `!points` | Shows the viewer's points and level |
| `!top` | Top 3 by points |
| `!claim` | Claims an active points drop |
| `!join` | Enters an open giveaway (keyword set when opening) |
| `!spin` | Spins the wheel (costs points) |
| `!sr <YouTube link>` | Requests a song (when enabled) |
| `!tts <text>` | Speaks text (when TTS is in command mode) |

Bot replies show in the **chat overlay** and dashboard. They aren't posted into TikTok chat itself,
because posting needs a paid signing plan and a logged-in account.

---

## Integrations

| Integration | Setup |
| --- | --- |
| **OBS Studio** (28+) | OBS → *Tools → WebSocket Server Settings* → enable, copy password → tiklu *Integrations* → OBS. |
| **Streamer.bot** | Streamer.bot → *Servers/Clients → WebSocket Server* → start (default `ws://127.0.0.1:8080/`). Actions receive `%nickname%`, `%gift%`, `%coins%`, etc. |
| **Minecraft** | In `server.properties`: `enable-rcon=true`, `rcon.password=…`, `rcon.port=25575`, restart, then fill in tiklu. Works with Paper, Spigot, Fabric and vanilla. |
| **Keystrokes** | **macOS:** allow your terminal app under *System Settings → Privacy & Security → Accessibility*. **Windows:** works out of the box. **Linux:** install `xdotool`. Keys go to the focused window. |
| **Webhooks** | Any action can POST JSON to a URL: Discord bots, Home Assistant, IFTTT, Zapier, game mods (GTA, Roblox), or your own code. |

Webhook body:

```json
{
  "action": { "id": "a-gift", "name": "Gift alert" },
  "event": {
    "type": "gift",
    "user": { "uniqueId": "someone", "nickname": "Someone", "avatar": "https://…", "isFollower": true, "isSubscriber": false, "isModerator": false, "teamLevel": 3 },
    "gift": { "id": "5655", "name": "Rose", "diamonds": 1, "count": 5, "image": "https://…" }
  }
}
```

---

## Event API for developers

Connect any program to `ws://localhost:8710/ws` and you receive JSON messages with a `kind`:

| kind | Payload |
| --- | --- |
| `hello` | Full state on connect: `status, stats, goals, settings, recent, timer, songs, drop, giveaway, profiles` |
| `event` | `{ event }`: every live event (`chat`, `gift`, `giftStreak`, `like`, `follow`, `share`, `subscribe`, `join`, `emote`, `question`, `purchase`, `viewers`, `streamEnd`, `bot`) |
| `alert` | `{ screen, alert }`: an alert for an overlay screen |
| `tts` | `{ tts: { text, engine, voice, rate, volume } }` |
| `stats` | `{ stats, goals }`: counters, leaderboards, last X, gift counts |
| `status` | Connection state |
| `timer` `wheel` `songs` `points` `drop` `giveaway` `settings` `log` | Feature updates |

Minimal Node example:

```js
import WebSocket from 'ws';
const ws = new WebSocket('ws://localhost:8710/ws');
ws.on('message', (raw) => {
  const msg = JSON.parse(raw);
  if (msg.kind === 'event' && msg.event.type === 'gift') console.log(msg.event.user.nickname, msg.event.gift.name);
});
```

There is also a JSON HTTP API under `/api/*` (connect, simulate, timer, wheel, goals, songs, viewers, profiles…).
See `src/server.js`. Everything the dashboard does goes through it.

---

## Data, configuration and privacy

Everything is stored as JSON in `data/` (git-ignored):

| File | Contents |
| --- | --- |
| `data/global.json` | Active profile, profile list, optional Euler Stream key |
| `data/profiles/<id>.json` | A profile's settings, actions and events |
| `data/viewers.json` | Viewer database: points, totals, assigned voices |
| `data/gifts.json` | Gifts seen on your streams (name, coin value, picture) for the gift picker |
| `data/uploads/` | Your uploaded media |

Back up the `data/` folder to keep your setup. Export/import single profiles on *Profiles & Settings*.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8710` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` to load overlays from another PC (e.g. a dedicated streaming PC). Only do this on a trusted network: the dashboard has no login. |
| `TIKLU_DATA_DIR` | `./data` | Where data is stored |

**Privacy:** tiklu never asks for your TikTok password. The only outside services it talks to are TikTok
(the stream), Euler Stream (connection signing), Google Translate's TTS endpoint (only if you use Google
voices), YouTube (only for song requests) and the integrations or webhooks you configure.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| *"@name is not live right now"* | Start your LIVE first, or turn on **Auto** so tiklu connects when you go live. |
| *"Failed to sign a request" / rate limit* | The free signing tier is shared. Wait a minute, or add your own Euler Stream key under *Profiles & Settings*. |
| Overlay shows nothing | Is `npm start` still running? Use the overlay's **Send a test** button. In OBS, right-click the source → *Refresh*. |
| No TTS sound in OBS | Use the **Google voices** engine and the `/overlays/tts.html` browser source. For system voices, open the TTS page in a normal browser tab and click once. |
| Keystrokes don't work on Mac | Grant Accessibility permission to the app running `npm start` (Terminal, iTerm, VS Code…) and restart it. |
| Song requests don't play | Add `/overlays/songs.html?player=1` as a browser source (or open it in a browser and click once). Some videos block embedding. |

---

## Project structure

```
src/
  server.js              HTTP API, WebSocket broadcast, the event pipeline (start here)
  tiktok.js              TikTok connection, auto-reconnect, protobuf → simple events
  engine.js              Actions & Events: matching, permissions, cooldowns, running actions
  session.js             Per-stream counters, leaderboards, "last X", gift catalog
  store.js               Profiles, defaults, JSON persistence
  simulate.js            Fake events for testing
  util.js                Templates and small helpers
  features/
    viewers.js           Viewer database, points, levels
    tts.js               TTS filters, voices, Google TTS fetcher
    timer.js             Subathon timer
    wheel.js             Wheel of fortune
    goals.js             Goals
    games.js             Points drop, giveaway
    songs.js             YouTube song-request queue
  integrations/
    obs.js               OBS WebSocket v5 client
    streamerbot.js       Streamer.bot WebSocket client
    rcon.js              Minecraft RCON client
    keys.js              Keystroke simulation (macOS / Windows / Linux)
public/
  index.html, style.css  Dashboard shell and design
  js/app.js              Dashboard state, router, connection bar
  js/client.js           Shared browser code: WebSocket, API, TTS player
  js/ui.js               Form helpers (settings fields save automatically)
  js/pages/*.js          One file per dashboard page
  overlays/*.html        One file per overlay (+ overlay.css, common.js)
test/
  units.test.js          Templates, normalizers, levels, wheel odds, TTS filters, RCON, keystrokes…
  protobuf.test.js       Real TikTok protobuf round-trips (catches protocol field changes)
  server.test.js         End-to-end: API + WebSocket for every feature
```

**Writing your own overlay:** copy any file in `public/overlays/`, connect with
`connectTiklu({ onEvent, onAlert, onStats, … })` from `/js/client.js`, and draw whatever you like.

---

## Development

```bash
npm run dev    # restarts the server when files change
npm test       # runs all tests (no TikTok connection needed)
```

Contributions are welcome. Open an issue or a pull request.

## License

[MIT](LICENSE)
