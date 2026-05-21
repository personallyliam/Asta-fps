const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const os = require('os');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

// ─── Game Config ──────────────────────────────────────────────────────────────
const CFG = {
  MAX_PLAYERS: 8,
  PLAYER_HEALTH: 100,
  SPAWN_PROTECTION: 2000,
  WEAPONS: {
    heavy:  { damage: { close: 80, medium: 60, long: 45 }, fireRate: 800,  ammo: 6,  reserve: 30,  reload: 3000, auto: false, range: { close: 12, long: 35 } },
    ar:     { damage: { close: 35, medium: 35, long: 35 }, fireRate: 100,  ammo: 30, reserve: 150, reload: 2000, auto: true,  range: { close: 12, long: 35 } },
    pistol: { damage: { close: 45, medium: 25, long: 15 }, fireRate: 400,  ammo: 15, reserve: 90,  reload: 1500, auto: false, range: { close: 12, long: 35 } }
  },
  SPAWN_POINTS: [
    { x: -18, y: 1.8, z: -18 }, { x: 18, y: 1.8, z: 18 },
    { x: -18, y: 1.8, z: 18  }, { x: 18, y: 1.8, z: -18 },
    { x: 0,   y: 1.8, z: -20 }, { x: 0,  y: 1.8, z: 20  },
    { x: -20, y: 1.8, z: 0   }, { x: 20, y: 1.8, z: 0   }
  ]
};

// ─── Room Store ───────────────────────────────────────────────────────────────
const rooms = new Map();

function makeRoom(id, settings) {
  return { id, settings, players: new Map(), state: 'lobby', startTime: null, endTimer: null };
}

function kd(kills, deaths) {
  return deaths === 0 ? kills.toFixed(2) : (kills / deaths).toFixed(2);
}

function getSpawn(room) {
  const idx = room.players.size % CFG.SPAWN_POINTS.length;
  return { ...CFG.SPAWN_POINTS[idx] };
}

function broadcastRooms() {
  io.emit('roomList', Array.from(rooms.values()).map(r => ({
    id: r.id, players: r.players.size, state: r.state, settings: r.settings
  })));
}

function buildScoreboard(room) {
  return Array.from(room.players.values()).map(p => ({
    id: p.id, name: p.name, kills: p.kills, deaths: p.deaths, kd: kd(p.kills, p.deaths)
  })).sort((a, b) => parseFloat(b.kd) - parseFloat(a.kd));
}

function endGame(room) {
  if (room.state === 'ended') return;
  room.state = 'ended';
  const results = buildScoreboard(room);
  io.to(room.id).emit('gameOver', { results, winner: results[0] || null });
  setTimeout(() => { rooms.delete(room.id); broadcastRooms(); }, 30000);
}

// ─── Socket Handlers ──────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[+] ${socket.id} connected`);
  let room = null;
  let player = null;

  socket.emit('serverConfig', { weapons: CFG.WEAPONS, maxPlayers: CFG.MAX_PLAYERS });
  broadcastRooms();

  // ── Create Room
  socket.on('createRoom', ({ name, settings }) => {
    const id = Math.random().toString(36).substr(2, 6).toUpperCase();
    room = makeRoom(id, settings || { duration: 5 });
    rooms.set(id, room);

    const spawn = getSpawn(room);
    player = {
      id: socket.id, name: name || 'Asta',
      health: CFG.PLAYER_HEALTH, kills: 0, deaths: 0,
      position: spawn, rotation: { x: 0, y: 0 },
      weapon: 'ar', stance: 'stand', team: 0,
      spawnTime: Date.now()
    };
    room.players.set(socket.id, player);
    socket.join(id);

    socket.emit('roomCreated', { roomId: id, yourId: socket.id, config: CFG, spawn, players: Array.from(room.players.values()) });
    broadcastRooms();
  });

  // ── Join Room
  socket.on('joinRoom', ({ roomId, name }) => {
    room = rooms.get(roomId);
    if (!room)                           { socket.emit('joinError', 'Room not found'); return; }
    if (room.state !== 'lobby')          { socket.emit('joinError', 'Game in progress'); return; }
    if (room.players.size >= CFG.MAX_PLAYERS) { socket.emit('joinError', 'Room full'); return; }

    const spawn = getSpawn(room);
    player = {
      id: socket.id, name: name || 'Asta',
      health: CFG.PLAYER_HEALTH, kills: 0, deaths: 0,
      position: spawn, rotation: { x: 0, y: 0 },
      weapon: 'ar', stance: 'stand', team: room.players.size % 2,
      spawnTime: Date.now()
    };
    room.players.set(socket.id, player);
    socket.join(roomId);

    socket.emit('roomJoined', { roomId, yourId: socket.id, config: CFG, spawn, players: Array.from(room.players.values()) });
    socket.to(roomId).emit('playerJoined', player);
    broadcastRooms();
  });

  // ── Start Game (host only)
  socket.on('startGame', () => {
    if (!room || room.state !== 'lobby') return;
    room.state = 'countdown';
    io.to(room.id).emit('countdown', 3);

    setTimeout(() => {
      room.state = 'playing';
      room.startTime = Date.now();
      const ms = (room.settings.duration || 5) * 60 * 1000;
      io.to(room.id).emit('gameStart', { duration: room.settings.duration || 5, startTime: room.startTime });
      room.endTimer = setTimeout(() => endGame(room), ms);
    }, 3500);
  });

  // ── Player Move
  socket.on('move', (data) => {
    if (!room || !player || room.state !== 'playing') return;
    player.position = data.position;
    player.rotation = data.rotation;
    player.stance   = data.stance;
    player.weapon   = data.weapon;
    socket.to(room.id).emit('playerMoved', { id: socket.id, position: data.position, rotation: data.rotation, stance: data.stance, weapon: data.weapon });
  });

  // ── Shoot (for visual effects)
  socket.on('shoot', (data) => {
    if (!room || room.state !== 'playing') return;
    socket.to(room.id).emit('bulletFired', { id: socket.id, origin: data.origin, direction: data.direction, weapon: data.weapon });
  });

  // ── Hit Registration
  socket.on('hit', (data) => {
    if (!room || !player || room.state !== 'playing') return;
    const target = room.players.get(data.targetId);
    if (!target) return;

    // Spawn protection
    if (Date.now() - target.spawnTime < CFG.SPAWN_PROTECTION) return;

    const wCfg = CFG.WEAPONS[data.weapon];
    if (!wCfg) return;

    const dist = Math.max(0, data.distance || 0);
    let dmg;
    if (dist <= wCfg.range.close)       dmg = wCfg.damage.close;
    else if (dist <= wCfg.range.long)   dmg = wCfg.damage.medium;
    else                                dmg = wCfg.damage.long;

    // Headshot bonus
    if (data.headshot) dmg = Math.round(dmg * 1.5);

    target.health = Math.max(0, target.health - dmg);

    // Hit feedback to shooter
    socket.emit('hitConfirmed', { targetId: data.targetId, damage: dmg, headshot: !!data.headshot });

    // Damage feedback to victim
    io.to(data.targetId).emit('damaged', { damage: dmg, shooterId: socket.id, newHealth: target.health, headshot: !!data.headshot });

    if (target.health <= 0) {
      // Kill
      player.kills++;
      target.deaths++;
      target.health = CFG.PLAYER_HEALTH;
      target.spawnTime = Date.now();

      const spawn = CFG.SPAWN_POINTS[Math.floor(Math.random() * CFG.SPAWN_POINTS.length)];
      target.position = { ...spawn };

      io.to(room.id).emit('killed', {
        killerId: socket.id, killerName: player.name,
        victimId: data.targetId, victimName: target.name,
        weapon: data.weapon, headshot: !!data.headshot, respawn: spawn
      });
      io.to(room.id).emit('scoreboard', buildScoreboard(room));
    }
  });

  // ── Ping
  socket.on('ping', (ts) => socket.emit('pong', ts));

  // ── Request rooms
  socket.on('getRooms', () => broadcastRooms());

  // ── Disconnect
  socket.on('disconnect', () => {
    console.log(`[-] ${socket.id} disconnected`);
    if (room) {
      room.players.delete(socket.id);
      io.to(room.id).emit('playerLeft', socket.id);
      io.to(room.id).emit('scoreboard', buildScoreboard(room));
      if (room.players.size === 0) {
        if (room.endTimer) clearTimeout(room.endTimer);
        rooms.delete(room.id);
      }
      broadcastRooms();
    }
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log('\n╔══════════════════════════════════════════╗');
  console.log('║        ASTA FPS — SERVER ONLINE          ║');
  console.log('╠══════════════════════════════════════════╣');
  console.log(`║  Local:   http://localhost:${PORT}           ║`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`║  Network: http://${net.address}:${PORT}`.padEnd(44) + '║');
      }
    }
  }
  console.log('╠══════════════════════════════════════════╣');
  console.log('║  Share the Network URL with friends on   ║');
  console.log('║  the same Wi-Fi to play together!        ║');
  console.log('╚══════════════════════════════════════════╝\n');
});
