// Minecraft RCON client. Enable in server.properties: enable-rcon=true, rcon.password=..., rcon.port=25575
import net from 'node:net';

const LOGIN = 3;
const COMMAND = 2;

export function encodePacket(id, type, body) {
  const payload = Buffer.from(body, 'utf8');
  const buf = Buffer.alloc(14 + payload.length);
  buf.writeInt32LE(10 + payload.length, 0);
  buf.writeInt32LE(id, 4);
  buf.writeInt32LE(type, 8);
  payload.copy(buf, 12);
  return buf; // last two bytes are already 0x00 0x00
}

export function decodePackets(buf) {
  const packets = [];
  let off = 0;
  while (buf.length - off >= 4) {
    const len = buf.readInt32LE(off);
    if (buf.length - off < len + 4) break;
    packets.push({ id: buf.readInt32LE(off + 4), type: buf.readInt32LE(off + 8), body: buf.toString('utf8', off + 12, off + 4 + len - 2) });
    off += len + 4;
  }
  return { packets, rest: buf.subarray(off) };
}

// Opens a connection, logs in, runs the commands, closes. Returns the server's replies.
export function rcon({ host, port, password }, commands) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port: Number(port) });
    let buf = Buffer.alloc(0);
    let id = 1;
    const replies = [];
    const queue = [...commands];
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('Minecraft RCON timed out')); }, 5000);
    const done = (err) => { clearTimeout(timer); sock.end(); err ? reject(err) : resolve(replies); };
    const sendNext = () => {
      const cmd = queue.shift();
      if (cmd === undefined) return done();
      sock.write(encodePacket(++id, COMMAND, cmd));
    };
    sock.on('connect', () => sock.write(encodePacket(1, LOGIN, password || '')));
    sock.on('error', (e) => done(e));
    sock.on('data', (chunk) => {
      const { packets, rest } = decodePackets(Buffer.concat([buf, chunk]));
      buf = rest;
      for (const p of packets) {
        if (p.id === -1) return done(new Error('Minecraft RCON password is wrong'));
        if (p.id === 1) sendNext();
        else { replies.push(p.body); sendNext(); }
      }
    });
  });
}
