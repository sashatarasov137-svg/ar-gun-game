// Rooms and messages. Uses the global `Peer` from vendor/peerjs.
const PREFIX = 'zap-squad-v1-';
// No I, L, O, 0 or 1: they are easy to mix up.
export const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;
const PING_MS = 2000;
const LOST_MS = 9000;
const CONNECT_MS = 15000;

export function makeCode() {
  const bytes = crypto.getRandomValues(new Uint32Array(CODE_LENGTH));
  return [...bytes].map((b) => LETTERS[b % LETTERS.length]).join('');
}

export function cleanCode(text) {
  return [...text.toUpperCase()].filter((c) => LETTERS.includes(c)).join('').slice(0, CODE_LENGTH);
}

const newPeer = (id) => {
  const options = globalThis.ZAP_PEER_OPTIONS ?? {};
  return id ? new Peer(id, options) : new Peer(options);
};

// Wraps one connection: JSON messages plus "is my friend still there?" pings.
function link(conn, { onMessage, onLost }) {
  let heard = performance.now();
  let done = false;
  const timer = setInterval(() => {
    if (performance.now() - heard > LOST_MS) lost();
    else if (conn.open) conn.send({ t: 'ping' });
  }, PING_MS);
  const stop = () => { done = true; clearInterval(timer); };
  function lost() {
    if (done) return;
    stop();
    conn.close();
    onLost();
  }
  conn.on('data', (msg) => {
    if (done) return;
    heard = performance.now();
    if (msg && typeof msg.t === 'string' && msg.t !== 'ping') onMessage(msg);
  });
  conn.on('close', lost);
  conn.on('error', lost);
  return { send: (msg) => { if (!done && conn.open) conn.send(msg); }, stop };
}

// Makes a room. Resolves once friends can join.
export function hostRoom({ onJoin, onMessage, onLost }) {
  return new Promise((resolve, reject) => {
    let peer, current = null, settled = false, closed = false;
    const timer = setTimeout(() => fail('network'), CONNECT_MS);
    const fail = (why) => { if (!settled) { settled = true; clearTimeout(timer); peer.destroy(); reject(new Error(why)); } };
    const room = {
      code: '',
      send: (msg) => current?.send(msg),
      close: () => { closed = true; current?.stop(); peer.destroy(); },
    };
    const open = () => {
      const code = makeCode();
      peer = newPeer(PREFIX + code);
      peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        room.code = code;
        resolve(room);
      });
      // Safari drops this when the phone sleeps. Rejoin so friends can still find the room.
      peer.on('disconnected', () => { setTimeout(() => { if (settled && !closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000); });
      peer.on('error', (e) => {
        if (settled) return;
        if (e.type === 'unavailable-id') { peer.destroy(); open(); } else fail('network');
      });
      peer.on('connection', (conn) => {
        conn.on('open', () => {
          if (current) {
            conn.send({ t: 'full' });
            setTimeout(() => conn.close(), 500);
            return;
          }
          current = link(conn, { onMessage, onLost: () => { current = null; onLost(); } });
          onJoin();
        });
      });
    };
    open();
  });
}

export function joinRoom(code, { onMessage, onLost }) {
  return new Promise((resolve, reject) => {
    const peer = newPeer();
    let settled = false; // success or failure has been decided
    let joined = false;
    const timer = setTimeout(() => fail('network'), CONNECT_MS);
    const fail = (why) => { if (!settled) { settled = true; clearTimeout(timer); peer.destroy(); reject(new Error(why)); } };
    peer.on('error', (e) => fail(e.type === 'peer-unavailable' ? 'no-room' : 'network'));
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      const l = link(conn, {
        onMessage: (msg) => {
          if (joined) return onMessage(msg);
          if (settled) return;
          if (msg.t === 'full') return fail('full');
          // The host says hello first, so we know we really got in.
          settled = joined = true;
          clearTimeout(timer);
          resolve({ send: l.send, close: () => { l.stop(); peer.destroy(); } });
          onMessage(msg);
        },
        onLost: () => { if (joined) { peer.destroy(); onLost(); } else fail('network'); },
      });
    });
  });
}
