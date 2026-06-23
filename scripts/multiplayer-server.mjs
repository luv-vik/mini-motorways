import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';

const PORT = Number(process.env.ARTERY_CITY_MULTIPLAYER_PORT ?? 8787);
const rooms = new Map();

function encodeFrame(payload) {
  const data = Buffer.from(JSON.stringify(payload));
  if (data.length < 126) return Buffer.concat([Buffer.from([0x81, data.length]), data]);
  if (data.length < 65536) {
    const header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(data.length, 2);
    return Buffer.concat([header, data]);
  }
  const header = Buffer.alloc(10);
  header[0] = 0x81;
  header[1] = 127;
  header.writeBigUInt64BE(BigInt(data.length), 2);
  return Buffer.concat([header, data]);
}

function decodeFrames(buffer) {
  const messages = [];
  let cursor = 0;
  while (cursor < buffer.length) {
    const start = cursor;
    if (buffer.length - cursor < 2) break;
    const opcode = buffer[cursor] & 0x0f;
    if (opcode === 0x8) {
      messages.push({ type: 'close' });
      cursor += 2;
      continue;
    }
    cursor += 2;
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
    const masked = Boolean(buffer[start + 1] & 0x80);
    if (masked && buffer.length - cursor < 4) {
      cursor = start;
      break;
    }
    const mask = masked ? buffer.subarray(cursor, cursor + 4) : null;
    if (masked) cursor += 4;
    if (buffer.length - cursor < length) {
      cursor = start;
      break;
    }
    const payload = buffer.subarray(cursor, cursor + length);
    cursor += length;
    const data = Buffer.alloc(payload.length);
    for (let i = 0; i < payload.length; i += 1) {
      data[i] = masked ? payload[i] ^ mask[i % 4] : payload[i];
    }
    try {
      messages.push(JSON.parse(data.toString('utf8')));
    } catch {
      messages.push(null);
    }
  }
  return { messages, remaining: buffer.subarray(cursor) };
}

function roomFor(name) {
  const room = name || 'artery-city';
  if (!rooms.has(room)) {
    rooms.set(room, {
      clients: new Set(),
      snapshot: null,
      owner: null,
      revision: 0
    });
  }
  return rooms.get(room);
}

function send(client, payload) {
  if (!client.socket.destroyed) client.socket.write(encodeFrame(payload));
}

function broadcast(roomName, payload, except = null) {
  for (const client of roomFor(roomName).clients) {
    if (client !== except) send(client, payload);
  }
}

function presence(roomName) {
  const room = roomFor(roomName);
  return {
    type: 'presence',
    room: roomName,
    players: [...room.clients].map((client) => client.player).filter(Boolean),
    revision: room.revision
  };
}

function rememberRoomState(roomName, snapshot, owner) {
  if (!snapshot) return;
  const room = roomFor(roomName);
  room.snapshot = snapshot;
  room.owner = owner ?? null;
  room.revision += 1;
}

const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ ok: true, service: 'artery-city-multiplayer', rooms: rooms.size }));
});

server.on('upgrade', (request, socket) => {
  const key = request.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');
  socket.write([
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${accept}`,
    '',
    ''
  ].join('\r\n'));

  const client = { id: randomUUID(), socket, room: null, player: null, buffer: Buffer.alloc(0) };
  socket.on('data', (data) => {
    const decoded = decodeFrames(Buffer.concat([client.buffer, data]));
    client.buffer = decoded.remaining;
    for (const message of decoded.messages) {
      if (!message || message.type === 'close') {
        socket.end();
        return;
      }
    if (message.type === 'join') {
      if (client.room) {
        const previousRoom = roomFor(client.room);
        previousRoom.clients.delete(client);
        broadcast(client.room, presence(client.room));
        if (previousRoom.clients.size === 0) rooms.delete(client.room);
      }
      client.room = message.room || 'artery-city';
      client.player = message.player ?? { id: client.id, name: 'Planner', color: '#9aa7ad' };
      const room = roomFor(client.room);
      const existingSnapshot = room.snapshot;
      if (!existingSnapshot) rememberRoomState(client.room, message.snapshot, client.player);
      room.clients.add(client);
      broadcast(client.room, presence(client.room));
      if (existingSnapshot) {
        send(client, {
          type: 'room-state',
          room: client.room,
          snapshot: existingSnapshot,
          owner: room.owner,
          revision: room.revision
        });
      }
      return;
    }
    if (message.type === 'event' && client.room) {
      rememberRoomState(client.room, message.event?.snapshot, message.event?.player ?? client.player);
      broadcast(client.room, { type: 'event', room: client.room, event: message.event }, client);
    }
    }
  });
  socket.on('close', () => {
    if (!client.room) return;
    const room = roomFor(client.room);
    room.clients.delete(client);
    broadcast(client.room, presence(client.room));
    if (room.clients.size === 0) rooms.delete(client.room);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Artery City multiplayer relay listening on ws://0.0.0.0:${PORT}`);
});
