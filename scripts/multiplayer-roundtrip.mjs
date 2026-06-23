import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { request } from 'node:http';
import { Socket } from 'node:net';
import { strict as assert } from 'node:assert';

const PORT = 8797;
const ROOM = `roundtrip-${Date.now()}`;

function installBrowserMocks() {
  const store = new Map();
  globalThis.localStorage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    }
  };
  globalThis.location = { protocol: 'http:', hostname: '127.0.0.1' };
}

async function verifyBrowserClientStateHandling() {
  installBrowserMocks();
  localStorage.setItem('artery-city-friend-code', 'BBBB2222');
  const { MultiplayerClient } = await import('../src/multiplayer/MultiplayerClient.js');
  let appliedSnapshot = null;
  const game = {
    sim: {
      multiplayerPlayers: new Map(),
      snapshot: () => ({ city: { buildings: [] } })
    },
    ui: {
      updateMultiplayer() {}
    },
    applyMultiplayerSnapshot(snapshot) {
      appliedSnapshot = snapshot;
      return true;
    }
  };
  const client = new MultiplayerClient(game);
  assert.equal(client.normalizeRelayUrl('192.168.1.20:8787'), 'ws://192.168.1.20:8787');
  client.connect('relay-room', 'Relay Tester', '192.168.1.20:8787');
  assert.equal(client.state().relayUrl, 'ws://192.168.1.20:8787');
  assert.equal(localStorage.getItem('artery-city-relay-url'), 'ws://192.168.1.20:8787');
  client.disconnect();
  assert.equal(client.addFriend('AAAA1111', 'Road Friend'), true);
  assert.equal(client.inviteFriend('AAAA1111'), 'artery-city-aaaa1111-bbbb2222');
  client.receive(JSON.stringify({
    type: 'room-state',
    snapshot: {
      city: {
        mapId: 'host-map',
        buildings: [{ id: 'host-building' }]
      }
    }
  }));
  assert.equal(appliedSnapshot.city.mapId, 'host-map');
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function healthCheck() {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: PORT, path: '/', timeout: 1000 }, (res) => {
      res.resume();
      res.on('end', () => resolve(true));
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Timed out waiting for multiplayer relay'));
    });
    req.end();
  });
}

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await healthCheck();
      return;
    } catch {
      await wait(100);
    }
  }
  throw new Error('Multiplayer relay did not start');
}

function encodeClientFrame(payload) {
  const data = Buffer.from(JSON.stringify(payload));
  const mask = randomBytes(4);
  let header;
  if (data.length < 126) {
    header = Buffer.from([0x81, 0x80 | data.length]);
  } else if (data.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(data.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(data.length), 2);
  }
  const masked = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 1) masked[i] = data[i] ^ mask[i % 4];
  return Buffer.concat([header, mask, masked]);
}

function decodeServerFrames(buffer) {
  const messages = [];
  let cursor = 0;
  while (cursor < buffer.length) {
    const start = cursor;
    if (buffer.length - cursor < 2) break;
    const opcode = buffer[cursor] & 0x0f;
    cursor += 2;
    if (opcode === 0x8) continue;
    let length = buffer[start + 1] & 0x7f;
    if (length === 126) {
      if (buffer.length - cursor < 2) {
        cursor = start;
        break;
      }
      length = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (length === 127) {
      if (buffer.length - cursor < 8) {
        cursor = start;
        break;
      }
      length = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }
    if (buffer.length - cursor < length) {
      cursor = start;
      break;
    }
    const payload = buffer.subarray(cursor, cursor + length);
    cursor += length;
    messages.push(JSON.parse(payload.toString('utf8')));
  }
  return { messages, remaining: buffer.subarray(cursor) };
}

function createClient(name) {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const key = randomBytes(16).toString('base64');
    const expectedAccept = createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    const client = {
      name,
      messages: [],
      frameBuffer: Buffer.alloc(0),
      waiters: [],
      send(payload) {
        socket.write(encodeClientFrame(payload));
      },
      waitFor(predicate, timeout = 2000) {
        const existing = this.messages.find(predicate);
        if (existing) return Promise.resolve(existing);
        return new Promise((waitResolve, waitReject) => {
          const timer = setTimeout(() => waitReject(new Error(`${name} timed out waiting for message`)), timeout);
          this.waiters.push({ predicate, resolve: waitResolve, reject: waitReject, timer });
        });
      },
      close() {
        socket.end();
      }
    };
    let handshake = Buffer.alloc(0);
    socket.connect(PORT, '127.0.0.1', () => {
      socket.write([
        'GET / HTTP/1.1',
        `Host: 127.0.0.1:${PORT}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`,
        'Sec-WebSocket-Version: 13',
        '',
        ''
      ].join('\r\n'));
    });
    socket.on('data', (data) => {
      if (handshake !== null) {
        handshake = Buffer.concat([handshake, data]);
        const headerEnd = handshake.indexOf('\r\n\r\n');
        if (headerEnd === -1) return;
        const headers = handshake.subarray(0, headerEnd).toString('utf8');
        if (!headers.includes(`Sec-WebSocket-Accept: ${expectedAccept}`)) {
          reject(new Error(`${name} websocket handshake failed`));
          socket.destroy();
          return;
        }
        const rest = handshake.subarray(headerEnd + 4);
        handshake = null;
        resolve(client);
        if (rest.length === 0) return;
        data = rest;
      }
      const decoded = decodeServerFrames(Buffer.concat([client.frameBuffer, data]));
      client.frameBuffer = decoded.remaining;
      for (const message of decoded.messages) {
        client.messages.push(message);
        for (const waiter of [...client.waiters]) {
          if (!waiter.predicate(message)) continue;
          clearTimeout(waiter.timer);
          client.waiters = client.waiters.filter((item) => item !== waiter);
          waiter.resolve(message);
        }
      }
    });
    socket.on('error', reject);
  });
}

const server = spawn(process.execPath, ['scripts/multiplayer-server.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env, ARTERY_CITY_MULTIPLAYER_PORT: String(PORT) },
  stdio: ['ignore', 'ignore', 'inherit']
});

try {
  await verifyBrowserClientStateHandling();
  await waitForServer();
  const hostSnapshot = {
    mode: 'classic',
    city: { mapId: 'host-map', buildings: [{ id: 'host-building' }] },
    roads: [{ a: { x: 0, z: 0 }, b: { x: 1, z: 0 }, type: 'road', ownerId: 'host' }]
  };
  const updatedSnapshot = {
    ...hostSnapshot,
    roads: [...hostSnapshot.roads, { a: { x: 1, z: 0 }, b: { x: 2, z: 0 }, type: 'road', ownerId: 'host' }]
  };

  const host = await createClient('host');
  host.send({ type: 'join', room: ROOM, player: { id: 'host', name: 'Host', color: '#36a3ff' }, snapshot: hostSnapshot });
  await host.waitFor((message) => message.type === 'presence' && message.players.length === 1);

  const guest = await createClient('guest');
  guest.send({ type: 'join', room: ROOM, player: { id: 'guest', name: 'Guest', color: '#f2b84b' }, snapshot: { city: { mapId: 'guest-map', buildings: [] } } });
  const roomState = await guest.waitFor((message) => message.type === 'room-state');
  assert.equal(roomState.snapshot.city.mapId, 'host-map');
  assert.equal(roomState.snapshot.roads.length, 1);

  host.send({
    type: 'event',
    room: ROOM,
    event: {
      kind: 'road:add',
      senderId: 'host-client',
      player: { id: 'host', name: 'Host', color: '#36a3ff' },
      points: [{ x: 1, z: 0 }, { x: 2, z: 0 }],
      roadType: 'road',
      snapshot: updatedSnapshot
    }
  });
  const liveEvent = await guest.waitFor((message) => message.type === 'event' && message.event?.kind === 'road:add');
  assert.equal(liveEvent.event.snapshot.roads.length, 2);

  const lateJoiner = await createClient('late');
  lateJoiner.send({ type: 'join', room: ROOM, player: { id: 'late', name: 'Late', color: '#58d68d' }, snapshot: { city: { mapId: 'late-map', buildings: [] } } });
  const lateState = await lateJoiner.waitFor((message) => message.type === 'room-state');
  assert.equal(lateState.snapshot.city.mapId, 'host-map');
  assert.equal(lateState.snapshot.roads.length, 2);

  host.close();
  guest.close();
  lateJoiner.close();
  console.log('Multiplayer room-state round trip passed');
} finally {
  server.kill();
}
