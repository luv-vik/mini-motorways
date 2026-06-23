const PLAYER_COLORS = ['#36a3ff', '#f2b84b', '#58d68d', '#d66bff', '#ff6f91', '#66e0d1'];
const ALLOWED_RELAY_HOSTS = ['127.0.0.1', 'localhost'];

function safeId(prefix = 'player') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function isValidRelayUrl(url) {
  try {
    const parsed = new URL(url);
    if (!['ws:', 'wss:'].includes(parsed.protocol)) return false;
    // Allow localhost for development, otherwise require wss:// for production
    if (parsed.protocol === 'ws:' && !ALLOWED_RELAY_HOSTS.includes(parsed.hostname)) return false;
    // Reject non-standard ports for ws:// (security)
    if (parsed.protocol === 'ws:' && parsed.port && !['8787', '8080'].includes(parsed.port)) return false;
    return true;
  } catch {
    return false;
  }
}

export class MultiplayerClient {
  constructor(game) {
    this.game = game;
    this.clientId = safeId('client');
    this.player = {
      id: this.clientId,
      name: localStorage.getItem('artery-city-player-name') || `Planner ${this.clientId.slice(-3)}`,
      color: PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)],
      friendCode: localStorage.getItem('artery-city-friend-code') || safeId('friend').replace('friend-', '').toUpperCase()
    };
    localStorage.setItem('artery-city-friend-code', this.player.friendCode);
    this.room = localStorage.getItem('artery-city-room') || 'artery-city';
    const storedRelayUrl = localStorage.getItem('artery-city-relay-url');
    this.relayUrl = (storedRelayUrl && isValidRelayUrl(storedRelayUrl)) ? storedRelayUrl : this.defaultEndpoint();
    this.friends = this.loadFriends();
    this.players = new Map([[this.player.id, this.player]]);
    this.socket = null;
    this.connected = false;
    this.status = 'Offline';
  }

  defaultEndpoint() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${location.hostname || '127.0.0.1'}:8787`;
  }

  endpoint() {
    return this.relayUrl || this.defaultEndpoint();
  }

  normalizeRelayUrl(value) {
    const trimmed = String(value ?? '').trim();
    if (!trimmed) return this.defaultEndpoint();
    if (!/^wss?:\/\//i.test(trimmed)) {
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${trimmed}`;
    }
    return trimmed;
  }

  validateAndSetRelayUrl(url) {
    const normalized = this.normalizeRelayUrl(url);
    if (!isValidRelayUrl(normalized)) {
      throw new Error('Invalid relay URL. Must be ws://localhost or wss:// for production.');
    }
    return normalized;
  }

  connect(room = this.room, name = this.player.name, relayUrl = this.relayUrl) {
    this.disconnect();
    this.room = (room || 'artery-city').trim();
    this.relayUrl = this.validateAndSetRelayUrl(relayUrl);
    this.player = { ...this.player, name: (name || this.player.name).trim() || 'Planner' };
    localStorage.setItem('artery-city-room', this.room);
    localStorage.setItem('artery-city-player-name', this.player.name);
    localStorage.setItem('artery-city-relay-url', this.relayUrl);
    this.status = 'Connecting';
    this.notify();

    let socket;
    try {
      socket = new WebSocket(this.endpoint());
    } catch {
      this.connected = false;
      this.status = 'Invalid relay address';
      this.notify();
      return;
    }
    this.socket = socket;
    socket.addEventListener('open', () => {
      this.connected = true;
      this.status = 'Online';
      this.send({ type: 'join', room: this.room, player: this.player, snapshot: this.game.sim.snapshot() });
      this.notify();
    });
    socket.addEventListener('message', (message) => this.receive(message.data));
    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      this.connected = false;
      this.status = this.status === 'Connecting' ? 'Relay unreachable' : 'Offline';
      this.notify();
    });
    socket.addEventListener('error', () => {
      this.status = 'Connection failed';
      this.notify();
    });
  }

  disconnect() {
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.connected = false;
    this.status = 'Offline';
    this.notify();
  }

  loadFriends() {
    try {
      return JSON.parse(localStorage.getItem('artery-city-friends') ?? '[]');
    } catch {
      return [];
    }
  }

  saveFriends() {
    localStorage.setItem('artery-city-friends', JSON.stringify(this.friends));
  }

  addFriend(code, name = '') {
    const normalized = String(code ?? '').trim().toUpperCase();
    if (!normalized || normalized === this.player.friendCode) return false;
    const existing = this.friends.find((friend) => friend.code === normalized);
    if (existing) {
      existing.name = name.trim() || existing.name;
      this.saveFriends();
      this.notify();
      return true;
    }
    this.friends.push({
      code: normalized,
      name: name.trim() || `Friend ${normalized.slice(-4)}`,
      favoriteRoom: this.friendRoomFor(normalized)
    });
    this.saveFriends();
    this.notify();
    return true;
  }

  removeFriend(code) {
    const normalized = String(code ?? '').trim().toUpperCase();
    this.friends = this.friends.filter((friend) => friend.code !== normalized);
    this.saveFriends();
    this.notify();
  }

  inviteFriend(code) {
    const friend = this.friends.find((item) => item.code === code);
    if (!friend) return null;
    const room = friend.favoriteRoom || this.friendRoomFor(friend.code);
    this.room = room;
    localStorage.setItem('artery-city-room', room);
    this.notify();
    return room;
  }

  friendRoomFor(code) {
    return `artery-city-${[this.player.friendCode, code]
      .map((value) => String(value ?? '').trim().toUpperCase())
      .sort()
      .join('-')
      .toLowerCase()}`;
  }

  send(payload) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(payload));
  }

  broadcast(event) {
    if (!this.connected) return;
    this.send({
      type: 'event',
      room: this.room,
      event: {
        ...event,
        senderId: this.clientId,
        player: this.player,
        at: Date.now(),
        snapshot: this.game.sim.snapshot()
      }
    });
  }

  receive(raw) {
    let message = null;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (message.type === 'presence') {
      this.players = new Map((message.players ?? []).map((player) => [player.id, player]));
      this.players.set(this.player.id, this.player);
      this.notify();
      return;
    }
    if (message.type === 'room-state' && message.snapshot) {
      this.game.applyMultiplayerSnapshot(message.snapshot, message.owner?.name ?? 'teammate');
      return;
    }
    if (message.type === 'event' && message.event?.senderId !== this.clientId) {
      this.applyRemoteEvent(message.event);
    }
  }

  applyRemoteEvent(event) {
    const options = { ownerId: event.player?.id ?? event.ownerId ?? null, silent: true };
    if (event.kind === 'road:add') {
      this.game.sim.addRoadPath(event.points, event.roadType ?? 'road', false, false, options);
    } else if (event.kind === 'road:remove-path') {
      const points = event.points ?? [];
      for (let index = 1; index < points.length; index += 1) {
        this.game.sim.removeRoadSegment(points[index - 1], points[index], { silent: true });
      }
    } else if (event.kind === 'addon:place') {
      this.game.sim.placeAddon(event.point, event.addonType, options);
    } else if (event.kind === 'placed:remove') {
      this.game.sim.removePlacedElementNear(event.point, { silent: true });
    }
    if (event.player) {
      this.players.set(event.player.id, event.player);
      this.notify();
    }
    this.game.renderer.refreshStatic();
    this.game.ui.message(`${event.player?.name ?? 'A teammate'} updated the city.`);
  }

  notify() {
    this.game.sim.multiplayerPlayers = new Map(this.players);
    this.game.ui?.updateMultiplayer?.(this.state());
  }

  state() {
    return {
      connected: this.connected,
      status: this.status,
      relayUrl: this.relayUrl,
      room: this.room,
      self: this.player,
      players: [...this.players.values()],
      friends: this.friends
    };
  }

  playerColor(id) {
    return this.players.get(id)?.color ?? '#9aa7ad';
  }
}
