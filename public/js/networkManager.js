/* ─── networkManager.js ────────────────────────────────────────────────── */
class NetworkManager {
  constructor() {
    this.socket = null;
    this.myId   = null;
    this.ping   = 0;
    this._handlers = {};
    this._pingInterval = null;
    this._moveInterval = null;
    this._pendingMove  = null;
  }

  connect(url) {
    this.socket = io(url || window.location.origin, {
      transports: ['websocket', 'polling']
    });

    this.socket.on('connect', () => {
      console.log('[Net] Connected:', this.socket.id);
      this._emit('connected');
      this._startPing();
    });

    this.socket.on('disconnect', () => {
      console.log('[Net] Disconnected');
      this._emit('disconnected');
      this._stopPing();
    });

    // ── Proxy all game events ──────────────────────────────
    const events = [
      'serverConfig','roomList','roomCreated','roomJoined',
      'joinError','playerJoined','playerLeft','playerMoved',
      'bulletFired','damaged','hitConfirmed','killed',
      'scoreboard','countdown','gameStart','gameOver'
    ];
    events.forEach(ev => {
      this.socket.on(ev, data => this._emit(ev, data));
    });

    this.socket.on('pong', (ts) => {
      this.ping = Date.now() - ts;
      this._emit('pingUpdate', this.ping);
    });

    // Start batched move sending
    this._moveInterval = setInterval(() => {
      if (this._pendingMove) {
        this.socket.emit('move', this._pendingMove);
        this._pendingMove = null;
      }
    }, NETWORK.updateRate);

    return this;
  }

  disconnect() {
    this._stopPing();
    if (this._moveInterval) clearInterval(this._moveInterval);
    if (this.socket) this.socket.disconnect();
  }

  on(event, fn) {
    if (!this._handlers[event]) this._handlers[event] = [];
    this._handlers[event].push(fn);
    return this;
  }

  off(event, fn) {
    if (!this._handlers[event]) return;
    this._handlers[event] = this._handlers[event].filter(h => h !== fn);
  }

  _emit(event, data) {
    (this._handlers[event] || []).forEach(fn => fn(data));
  }

  // ── Outgoing ───────────────────────────────────────────
  createRoom(name, settings) { this.socket.emit('createRoom', { name, settings }); }
  joinRoom(roomId, name)     { this.socket.emit('joinRoom', { roomId, name }); }
  startGame()                { this.socket.emit('startGame'); }
  getRooms()                 { this.socket.emit('getRooms'); }

  /** Batch position updates — only latest position is sent */
  sendMove(data) { this._pendingMove = data; }

  sendShoot(data) { this.socket.emit('shoot', data); }
  sendHit(data)   { this.socket.emit('hit', data); }

  _startPing() {
    this._pingInterval = setInterval(() => {
      this.socket.emit('ping', Date.now());
    }, 2000);
  }

  _stopPing() {
    if (this._pingInterval) clearInterval(this._pingInterval);
  }

  get connected() { return this.socket?.connected || false; }
}
