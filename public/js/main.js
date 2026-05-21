/* ─── main.js ────────────────────────────────────────────────────────────
   Entry point: wires lobby UI ↔ network ↔ Game
   ────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const net  = new NetworkManager();
  const hud  = new HUD();
  const game = new Game(net, hud);

  let isHost   = false;
  let myRoomId = null;

  // ── Connect ──────────────────────────────────────────────────────────
  net.connect();
  hud.setLobbyServer(window.location.host);

  // ── Network status ───────────────────────────────────────────────────
  net.on('connected', () => {
    hud.setLobbyStatus(true, null);
    net.getRooms();
  });

  net.on('disconnected', () => {
    hud.setLobbyStatus(false, null);
  });

  net.on('pingUpdate', ms => {
    hud.setLobbyStatus(true, ms);
  });

  // ── Room list ────────────────────────────────────────────────────────
  net.on('roomList', rooms => {
    hud.setLobbyPlayers(rooms.reduce((n, r) => n + r.players, 0));
    renderRoomList(rooms);
  });

  function renderRoomList(rooms) {
    const el = document.getElementById('room-list');
    if (!rooms.length) { el.innerHTML = '<div class="no-rooms">No rooms found. Create one!</div>'; return; }
    el.innerHTML = rooms.map(r =>
      `<div class="room-item" data-id="${r.id}">
        <span class="room-code">${r.id}</span>
        <span class="room-info">${r.players}/${8} players · ${r.state} · ${r.settings?.duration || 5}min</span>
      </div>`
    ).join('');
    el.querySelectorAll('.room-item').forEach(item => {
      item.addEventListener('click', () => {
        document.getElementById('join-code').value = item.dataset.id;
      });
    });
  }

  // ── Create room ──────────────────────────────────────────────────────
  document.getElementById('btn-create').addEventListener('click', () => {
    const name = playerName();
    if (!name) { hud.setLobbyMsg('Enter a callsign first!'); return; }
    const duration = parseInt(document.getElementById('game-duration').value);
    net.createRoom(name, { duration });
  });

  net.on('roomCreated', data => {
    net.myId  = data.yourId;
    myRoomId  = data.roomId;
    isHost    = true;
    showWaitingRoom(data.roomId, data.players, true);
  });

  // ── Join room ─────────────────────────────────────────────────────────
  document.getElementById('btn-join').addEventListener('click', () => {
    const code = document.getElementById('join-code').value.trim().toUpperCase();
    const name = playerName();
    if (!name)  { hud.setLobbyMsg('Enter a callsign first!');    return; }
    if (!code)  { hud.setLobbyMsg('Enter a room code!'); return; }
    net.joinRoom(code, name);
  });

  net.on('roomJoined', data => {
    net.myId  = data.yourId;
    myRoomId  = data.roomId;
    isHost    = false;
    showWaitingRoom(data.roomId, data.players, false);
  });

  net.on('joinError', msg => hud.setLobbyMsg(msg));

  net.on('playerJoined', p => {
    addWaitingPlayer(p);
  });

  net.on('playerLeft', id => {
    const el = document.querySelector(`.waiting-player[data-id="${id}"]`);
    el?.remove();
  });

  // ── Waiting room ──────────────────────────────────────────────────────
  function showWaitingRoom(roomId, players, host) {
    document.getElementById('lobby-main').classList.add('hidden');
    document.getElementById('waiting-room').classList.remove('hidden');
    document.getElementById('room-code-display').textContent = roomId;
    document.getElementById('waiting-players').innerHTML = '';
    players.forEach(p => addWaitingPlayer(p));

    const startBtn = document.getElementById('btn-start');
    startBtn.style.display = host ? 'block' : 'none';
  }

  function addWaitingPlayer(p) {
    const el = document.createElement('div');
    el.className = 'waiting-player';
    el.dataset.id = p.id;
    el.textContent = p.name;
    document.getElementById('waiting-players').appendChild(el);
  }

  document.getElementById('btn-start').addEventListener('click', () => {
    net.startGame();
  });

  document.getElementById('btn-leave').addEventListener('click', () => {
    net.disconnect();
    setTimeout(() => {
      net.connect();
      net.on('connected', () => { net.getRooms(); });
    }, 500);
    backToLobbyUI();
  });

  // ── Countdown → game start ────────────────────────────────────────────
  net.on('countdown', n => {
    hud.showCountdown(n, null);
  });

  net.on('gameStart', data => {
    // Hide lobby, show game
    document.getElementById('lobby').classList.add('hidden');
    document.getElementById('game-wrap').classList.remove('hidden');
    document.getElementById('results-screen').classList.add('hidden');

    // We need our spawn & the player list — grab from cached data
    // (server sends gameStart after roomCreated/roomJoined which has spawn & players)
    const spawnData = window._cachedSpawn || { x: 0, y: 1.8, z: 0 };
    const playersData = window._cachedPlayers || [];

    game.startSession(net.myId, spawnData, playersData, data);
    hud.setPlayerCount(playersData.length);
  });

  // Cache spawn / players from room join responses
  net.on('roomCreated', data => {
    window._cachedSpawn   = data.spawn;
    window._cachedPlayers = data.players;
  });
  net.on('roomJoined', data => {
    window._cachedSpawn   = data.spawn;
    window._cachedPlayers = data.players;
  });

  // ── Refresh rooms ─────────────────────────────────────────────────────
  document.getElementById('btn-refresh').addEventListener('click', () => {
    net.getRooms();
  });

  // ── In-game UI buttons ────────────────────────────────────────────────
  document.getElementById('btn-resume').addEventListener('click', () => game.resume());
  document.getElementById('btn-quit').addEventListener('click', () => {
    game.quitToLobby();
    backToLobbyUI();
    net.getRooms();
  });
  document.getElementById('btn-back-lobby').addEventListener('click', () => {
    document.getElementById('results-screen').classList.add('hidden');
    document.getElementById('lobby').classList.remove('hidden');
    backToLobbyUI();
    net.getRooms();
  });

  // ── Helpers ───────────────────────────────────────────────────────────
  function playerName() {
    return (document.getElementById('player-name').value || '').trim().substring(0, 16) || '';
  }

  function backToLobbyUI() {
    document.getElementById('waiting-room').classList.add('hidden');
    document.getElementById('lobby-main').classList.remove('hidden');
    myRoomId = null;
    isHost   = false;
  }

  // ── Auto-refresh rooms every 5s when in lobby ─────────────────────────
  setInterval(() => {
    if (!document.getElementById('lobby').classList.contains('hidden') &&
        document.getElementById('lobby-main') &&
        !document.getElementById('lobby-main').classList.contains('hidden')) {
      net.getRooms();
    }
  }, 5000);

})();
