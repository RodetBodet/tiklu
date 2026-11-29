// Streamer.bot WebSocket server client (Streamer.bot → Servers/Clients → WebSocket Server, default port 8080).
import WebSocket from 'ws';

export class StreamerBot {
  constructor(getConfig) {
    this.getConfig = getConfig;
    this.ws = null;
    this.ready = null;
    this.pending = new Map();
    this.seq = 0;
  }

  connect() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const ws = new WebSocket(this.getConfig().url);
      this.ws = ws;
      const timer = setTimeout(() => {
        ws.terminate();
        this.ready = null;
        reject(new Error('Streamer.bot did not answer. Is its WebSocket server started?'));
      }, 5000);
      ws.on('open', () => { clearTimeout(timer); resolve(); });
      ws.on('error', (e) => { clearTimeout(timer); this.ready = null; reject(e); });
      ws.on('close', () => { this.ready = null; });
      ws.on('message', (raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch { return; }
        const p = msg.id && this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          msg.status === 'error' ? p.reject(new Error(msg.error || 'Streamer.bot error')) : p.resolve(msg);
        }
      });
    });
    return this.ready;
  }

  async request(body) {
    await this.connect();
    const id = `tiklu-${++this.seq}`;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ ...body, id }));
      setTimeout(() => this.pending.delete(id) && resolve({}), 5000);
    });
  }

  // `action` is the action's name (or its id if it looks like a GUID). args are available in Streamer.bot as %name%.
  doAction(action, args = {}) {
    const isId = /^[0-9a-f-]{36}$/i.test(action);
    return this.request({ request: 'DoAction', action: isId ? { id: action } : { name: action }, args });
  }

  async actions() {
    const res = await this.request({ request: 'GetActions' });
    return (res.actions || []).map((a) => a.name);
  }
}
