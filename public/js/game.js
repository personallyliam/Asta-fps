/* ─── game.js ────────────────────────────────────────────────────────────
   Core engine: scene setup, render loop, game state.
   ────────────────────────────────────────────────────────────────────── */
class Game {
  constructor(network, hud) {
    this.network = network;
    this.hud     = hud;

    // State
    this.running  = false;
    this.paused   = false;
    this.myId     = null;
    this.roomId   = null;
    this.gameData = null;

    // Three.js core
    this.renderer = null;
    this.scene    = null;
    this.camera   = null;

    // Systems
    this.input   = null;
    this.map     = null;
    this.weapons = null;
    this.player  = null;

    // Timing
    this._lastTime = 0;
    this._rafId    = null;

    // Input debounce
    this._lastWeaponSwitch = 0;
    this._prevTabDown = false;

    this._bindNetworkHandlers();
  }

  // ── Scene setup ───────────────────────────────────────────────────────
  _initThree() {
    const canvas = document.getElementById('game-canvas');

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,   // off = crisp pixel look
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;  // retro sharp
    this.renderer.setClearColor(0x0a0a14);

    this.scene  = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x0a0a14, 40, 75);

    this.camera = new THREE.PerspectiveCamera(85, 1, 0.05, 150);
    this.scene.add(this.camera);

    this._setupLighting();
    this._onResize();
    window.addEventListener('resize', () => this._onResize());
  }

  _setupLighting() {
    // Ambient — low, moody
    const ambient = new THREE.AmbientLight(0x223344, 0.6);
    this.scene.add(ambient);

    // Main directional (sun)
    const sun = new THREE.DirectionalLight(0xaabbcc, 0.8);
    sun.position.set(15, 30, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.width  = 512;
    sun.shadow.mapSize.height = 512;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far  = 100;
    sun.shadow.camera.left = sun.shadow.camera.bottom = -50;
    sun.shadow.camera.right = sun.shadow.camera.top   =  50;
    this.scene.add(sun);

    // Green accent (techy)
    const accent = new THREE.PointLight(0x00ff88, 0.4, 30);
    accent.position.set(0, 6, 0);
    this.scene.add(accent);

    // Corner fill lights
    [[-30,-30],[30,-30],[-30,30],[30,30]].forEach(([x,z]) => {
      const l = new THREE.PointLight(0x334455, 0.3, 20);
      l.position.set(x, 4, z);
      this.scene.add(l);
    });
  }

  _onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.camera) this.camera.aspect = w / h, this.camera.updateProjectionMatrix();
  }

  // ── Start game session ────────────────────────────────────────────────
  startSession(myId, spawn, allPlayers, gameData) {
    this.myId     = myId;
    this.gameData = gameData;

    // Build scene if first time
    if (!this.renderer) this._initThree();

    // Systems
    this.input   = new InputHandler();
    this.map     = new MapBuilder(this.scene);
    this.weapons = new WeaponSystem(this.scene, this.camera);
    this.player  = new PlayerController(this.camera, this.map, this.network, this.weapons);

    // Spawn self
    this.player.spawn(spawn);

    // Add remote players
    allPlayers.forEach(p => {
      if (p.id !== myId) this.player.addRemotePlayer(p, this.scene);
    });

    // HUD
    this.hud.init(myId, gameData.duration);
    this.hud.setHealth(PLAYER.health);
    this.hud.setWeapon(this.weapons.current);
    this.hud.setAmmo(WEAPONS['ar'].ammo, WEAPONS['ar'].reserve);
    this.hud.setStance('stand');

    this.running = true;
    this.paused  = false;

    // Start render loop
    this._lastTime = performance.now();
    this._loop(this._lastTime);

    // Pointer lock
    const canvas = document.getElementById('game-canvas');
    if (!this.input.isMobile) {
      document.getElementById('lock-prompt').classList.remove('hidden');
      canvas.addEventListener('click', () => {
        if (!this.paused && this.running) canvas.requestPointerLock();
      });
      document.addEventListener('pointerlockchange', () => {
        const locked = document.pointerLockElement === canvas;
        document.getElementById('lock-prompt').classList.toggle('hidden', locked);
      });
    } else {
      document.getElementById('lock-prompt').classList.add('hidden');
    }
  }

  // ── Main loop ─────────────────────────────────────────────────────────
  _loop(now) {
    this._rafId = requestAnimationFrame(t => this._loop(t));
    const dt = Math.min((now - this._lastTime) / 1000, 0.05);
    this._lastTime = now;

    if (!this.running) return;
    if (this.paused) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this._processInput(dt);
    this.player.update(this.input, dt);
    this.weapons.update(
      this.player._isMoving,
      this.player.isGrounded,
      dt,
      this.player.stance
    );

    this.renderer.render(this.scene, this.camera);
  }

  // ── Input processing ──────────────────────────────────────────────────
  _processInput(dt) {
    const input = this.input;

    // Tab → scoreboard
    const tabNow = input.isTabDown();
    if (tabNow !== this._prevTabDown) {
      this.hud.toggleScoreboard(tabNow);
      this._prevTabDown = tabNow;
    }

    // ESC → pause
    if (input.keys['Escape']) {
      input.keys['Escape'] = false;
      this._togglePause();
    }

    if (this.paused) return;

    // Jump
    if (input.isJumping()) this.player.jump();

    // Weapon switch
    const ws = input.getWeaponSwitch();
    const now = Date.now();
    if (ws !== null && now - this._lastWeaponSwitch > 200) {
      const changed = this.weapons.switchWeapon(ws);
      if (changed) {
        const ammoSt = this.weapons.getAmmoState();
        this.hud.setWeapon(this.weapons.current);
        this.hud.setAmmo(ammoSt.ammo, ammoSt.reserve);
        this._lastWeaponSwitch = now;
      }
    }

    // Reload
    if (input.isReloading()) {
      this.weapons.startReload();
    }

    // Shoot
    const cfg   = WEAPONS[this.weapons.current];
    let   fired = false;
    if (cfg.auto && input.isShooting() && this.player.alive) {
      fired = this.weapons.tryAutoShoot();
    } else if (!cfg.auto && input.isShootJustPressed() && this.player.alive) {
      fired = this.weapons.tryShoot(false);
      // Mark pressed consumed
    }

    if (fired) {
      this.player.shoot(this.player.getAllMeshes(), this.myId);
      const ammoSt = this.weapons.getAmmoState();
      this.hud.setAmmo(ammoSt.ammo, ammoSt.reserve);
    }

    // Reload progress
    const ammoSt = this.weapons.getAmmoState();
    if (ammoSt.reloading) {
      this.hud.showReload(ammoSt.reloadProgress);
    } else {
      this.hud.showReload(-1);
    }

    // Stance HUD
    this.hud.setStance(this.player.stance);
  }

  // ── Pause ─────────────────────────────────────────────────────────────
  _togglePause() {
    this.paused = !this.paused;
    document.getElementById('pause-menu').classList.toggle('hidden', !this.paused);
    if (this.paused) {
      document.exitPointerLock?.();
    }
  }

  resume() {
    this.paused = false;
    document.getElementById('pause-menu').classList.add('hidden');
  }

  quitToLobby() {
    this.stop();
    document.getElementById('game-wrap').classList.add('hidden');
    document.getElementById('lobby').classList.remove('hidden');
    document.getElementById('waiting-room').classList.add('hidden');
    document.getElementById('lobby-main').classList.remove('hidden');
  }

  stop() {
    this.running = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this.hud.stopTimer();
    document.exitPointerLock?.();
  }

  // ── Network event handlers ────────────────────────────────────────────
  _bindNetworkHandlers() {
    this.network
      .on('playerJoined', p => {
        if (p.id === this.myId || !this.running) return;
        this.player?.addRemotePlayer(p, this.scene);
        this.hud.setPlayerCount(this.player?.remotePlayers.size + 1);
      })
      .on('playerLeft', id => {
        this.player?.removeRemotePlayer(id, this.scene);
        this.hud.setPlayerCount(this.player?.remotePlayers.size + 1);
      })
      .on('playerMoved', data => {
        this.player?.updateRemotePlayer(data.id, data);
      })
      .on('bulletFired', data => {
        if (data.id === this.myId) return;
        this.player?.spawnRemoteTracer(data.origin, data.direction);
      })
      .on('hitConfirmed', data => {
        this.hud.showHitMarker(data.headshot);
      })
      .on('damaged', data => {
        if (!this.player) return;
        this.player.health = data.newHealth;
        this.hud.setHealth(data.newHealth);
        this.hud.showDamageFlash();
      })
      .on('killed', data => {
        const isMine = data.killerId === this.myId;
        this.hud.addKillFeedEntry(data.killerName, data.victimName, data.weapon, data.headshot, isMine);

        if (data.victimId === this.myId) {
          // We died
          this.player.alive = false;
          this.hud.showDeathScreen(3000);
          setTimeout(() => {
            if (this.player) {
              this.player.respawn(data.respawn);
              this.hud.setHealth(PLAYER.health);
            }
          }, 3000);
        }
      })
      .on('scoreboard', rows => {
        this.hud.updateScoreboard(rows);
      })
      .on('pingUpdate', ms => {
        this.hud.setPing(ms);
        this.hud.setLobbyStatus(true, ms);
      })
      .on('gameOver', data => {
        this.stop();
        this._showResults(data);
      });
  }

  _showResults(data) {
    document.getElementById('game-wrap').classList.add('hidden');
    const res = document.getElementById('results-screen');
    res.classList.remove('hidden');

    const winner = data.winner;
    document.getElementById('results-winner').textContent =
      winner ? `🏆 WINNER: ${winner.name.toUpperCase()} — K/D: ${winner.kd}` : 'DRAW';

    const table = document.getElementById('results-table');
    table.innerHTML =
      `<div class="rt-row rt-header"><span>#</span><span>PLAYER</span><span>KILLS</span><span>DEATHS</span><span>K/D</span></div>` +
      data.results.map((p, i) =>
        `<div class="rt-row ${i === 0 ? 'rt-gold' : ''}">
          <span class="rt-rank">${i + 1}</span>
          <span>${p.name}</span>
          <span>${p.kills}</span>
          <span>${p.deaths}</span>
          <span>${p.kd}</span>
        </div>`
      ).join('');
  }
}
