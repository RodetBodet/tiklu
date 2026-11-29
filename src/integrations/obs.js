// Minimal OBS WebSocket v5 client (built into OBS 28+: Tools → WebSocket Server Settings).
import crypto from 'node:crypto';
import WebSocket from 'ws';

const sha256b64 = (s) => crypto.createHash('sha256').update(s).digest('base64');

export function obsAuth(password, salt, challenge) {
  return sha256b64(sha256b64(password + salt) + challenge);
}

export class OBS {
  constructor(getConfig) {
    this.getConfig = getConfig;
    this.ws = null;
    this.ready = null;
    this.pending = new Map();
    this.seq = 0;
    this.status = 'disconnected';
  }

  connect() {
    if (this.ready) return this.ready;
    const { url, password } = this.getConfig();
    this.ready = new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      const fail = (err) => {
        this.ready = null;
        this.status = 'error';
        reject(err instanceof Error ? err : new Error(String(err)));
      };
      const timer = setTimeout(() => {
        ws.terminate();
        fail(new Error('OBS did not answer. Is the WebSocket server enabled in OBS?'));
      }, 5000);
      ws.on('error', (e) => { clearTimeout(timer); fail(e); });
      ws.on('close', () => {
        this.ready = null;
        this.status = 'disconnected';
        for (const p of this.pending.values()) p.reject(new Error('OBS connection closed'));
        this.pending.clear();
      });
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw);
        if (msg.op === 0) {
          const auth = msg.d.authentication;
          if (auth && !password) return fail(new Error('OBS needs a password (set it under Integrations).'));
          ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 0, ...(auth ? { authentication: obsAuth(password, auth.salt, auth.challenge) } : {}) } }));
        } else if (msg.op === 2) {
          clearTimeout(timer);
          this.status = 'connected';
          resolve();
        } else if (msg.op === 7) {
          const p = this.pending.get(msg.d.requestId);
          if (!p) return;
          this.pending.delete(msg.d.requestId);
          if (msg.d.requestStatus.result) p.resolve(msg.d.responseData || {});
          else p.reject(new Error(msg.d.requestStatus.comment || `OBS error ${msg.d.requestStatus.code}`));
        }
      });
    });
    return this.ready;
  }

  async request(requestType, requestData = {}) {
    await this.connect();
    const requestId = String(++this.seq);
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      this.ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
      setTimeout(() => {
        if (this.pending.delete(requestId)) reject(new Error('OBS request timed out'));
      }, 5000);
    });
  }

  scene(sceneName) {
    return this.request('SetCurrentProgramScene', { sceneName });
  }

  // visible: 'show' | 'hide' | 'toggle'. sceneName defaults to the current scene.
  async source(sceneName, sourceName, visible = 'toggle') {
    if (!sceneName) sceneName = (await this.request('GetCurrentProgramScene')).currentProgramSceneName;
    const { sceneItemId } = await this.request('GetSceneItemId', { sceneName, sourceName });
    let enabled = visible === 'show';
    if (visible === 'toggle') enabled = !(await this.request('GetSceneItemEnabled', { sceneName, sceneItemId })).sceneItemEnabled;
    return this.request('SetSceneItemEnabled', { sceneName, sceneItemId, sceneItemEnabled: enabled });
  }

  async scenes() {
    const { scenes = [] } = await this.request('GetSceneList');
    return scenes.map((s) => s.sceneName).reverse();
  }

  close() {
    this.ws?.close();
  }
}
