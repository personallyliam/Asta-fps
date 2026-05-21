/* ─── hud.js ─────────────────────────────────────────────────────────────
   All HUD / UI updates go through this class.
   ────────────────────────────────────────────────────────────────────── */
class HUD {
  constructor() {
    this.myId       = null;
    this._killFeed  = [];
    this._hitMarkerTimer = 0;
    this._deathTimer     = 0;
    this._gameEndTime    = null;
    this._gameDuration   = 0;
    this._rafId          = null;
  }

  // ── Init ──────────────────────────────────────────────────────────────
  init(myId, gameDuration) {
    this.myId         = myId;
    this._gameDuration= gameDuration * 60 * 1000;
    this._gameEndTime = Date.now() + this._gameDuration;
    this._startTimerLoop();
  }

  // ── Health ────────────────────────────────────────────────────────────
  setHealth(hp) {
    const pct = Math.max(0, Math.min(100, hp));
    document.getElementById('hud-health-bar').style.width = pct + '%';
    document.getElementById('hud-health-num').textContent  = Math.ceil(pct);

    // Color shift: green → yellow → red
    const bar = document.getElementById('hud-health-bar');
    if (pct > 60)      bar.style.background = '#00ff88';
    else if (pct > 30) bar.style.background = '#ffcc00';
    else               bar.style.background = '#ff3355';
  }

  showDamageFlash() {
    const v = document.getElementById('damage-vignette');
    v.classList.remove('hidden');
    v.style.animation = 'none';
    v.offsetHeight; // reflow
    v.style.animation = 'vigFade 0.8s ease-out forwards';
    setTimeout(() => v.classList.add('hidden'), 800);
  }

  // ── Ammo ──────────────────────────────────────────────────────────────
  setAmmo(ammo, reserve) {
    document.getElementById('hud-ammo-cur').textContent = ammo;
    document.getElementById('hud-ammo-res').textContent = reserve;
    const cur = document.getElementById('hud-ammo-cur');
    cur.style.color = ammo === 0 ? '#ff3355' : ammo < 5 ? '#ffcc00' : '#ffcc00';
  }

  setWeapon(key) {
    const cfg  = WEAPONS[key];
    document.getElementById('hud-weapon-name').textContent = cfg.name.toUpperCase();
    document.getElementById('hud-weapon-icon').textContent = cfg.icon;
    // Crosshair size hint
    const ch = document.getElementById('crosshair');
    ch.style.transform = key === 'heavy'
      ? 'translate(-50%,-50%) scale(1.4)'
      : key === 'pistol'
      ? 'translate(-50%,-50%) scale(0.8)'
      : 'translate(-50%,-50%) scale(1)';
  }

  showReload(progress) {
    const wrap = document.getElementById('hud-reload-bar-wrap');
    const bar  = document.getElementById('hud-reload-bar');
    if (progress < 0) { wrap.classList.add('hidden'); return; }
    wrap.classList.remove('hidden');
    bar.style.width = (progress * 100) + '%';
  }

  // ── Stance icons ──────────────────────────────────────────────────────
  setStance(stance) {
    ['stand','crouch','prone'].forEach(s => {
      document.getElementById('stance-' + s).classList.toggle('active', s === stance);
    });
  }

  // ── Timer ─────────────────────────────────────────────────────────────
  _startTimerLoop() {
    const tick = () => {
      if (!this._gameEndTime) return;
      const remaining = Math.max(0, this._gameEndTime - Date.now());
      const mins = Math.floor(remaining / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);
      const str  = String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
      document.getElementById('hud-timer').textContent = str;

      // Red flash at < 60 sec
      const timerEl = document.getElementById('hud-timer');
      timerEl.style.color = remaining < 60000 ? '#ff3355' : '#ffcc00';

      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  stopTimer() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._gameEndTime = null;
  }

  // ── Kill feed ─────────────────────────────────────────────────────────
  addKillFeedEntry(killerName, victimName, weapon, headshot, isMine) {
    const feed = document.getElementById('kill-feed');
    const el   = document.createElement('div');
    el.className = 'kf-entry' + (isMine ? ' friendly' : '');
    el.innerHTML =
      `<span class="kf-killer">${this._esc(killerName)}</span>` +
      `<span class="kf-weapon">[${weapon.toUpperCase()}]</span>` +
      `<span class="kf-victim">${this._esc(victimName)}</span>` +
      (headshot ? `<span class="kf-hs">HEADSHOT</span>` : '');
    feed.appendChild(el);
    this._killFeed.push(el);
    if (this._killFeed.length > 5) { this._killFeed.shift()?.remove(); }
    setTimeout(() => { el.remove(); this._killFeed = this._killFeed.filter(e => e !== el); }, 5000);
  }

  // ── Hit marker ────────────────────────────────────────────────────────
  showHitMarker(headshot) {
    const hm = document.getElementById('hit-marker');
    hm.classList.remove('hidden');
    hm.style.borderColor = headshot ? '#ff8800' : '#ff3355';
    clearTimeout(this._hitTimer);
    this._hitTimer = setTimeout(() => hm.classList.add('hidden'), 200);
  }

  // ── Death / respawn ───────────────────────────────────────────────────
  showDeathScreen(respawnDelay = 3000) {
    const el      = document.getElementById('death-msg');
    const counter = document.getElementById('respawn-count');
    el.classList.remove('hidden');
    let remaining = respawnDelay / 1000;
    counter.textContent = `Respawning in ${remaining}s`;
    const interval = setInterval(() => {
      remaining = Math.max(0, remaining - 1);
      counter.textContent = remaining > 0 ? `Respawning in ${remaining}s` : 'Respawning…';
      if (remaining <= 0) clearInterval(interval);
    }, 1000);
    setTimeout(() => el.classList.add('hidden'), respawnDelay + 500);
  }

  // ── Scoreboard ────────────────────────────────────────────────────────
  updateScoreboard(rows) {
    const el = document.getElementById('sb-rows');
    el.innerHTML = rows.map((p, i) =>
      `<div class="sb-row ${p.id === this.myId ? 'you' : ''} ${i === 0 ? 'top' : ''}">
        <span>${p.name}</span>
        <span>${p.kills}</span>
        <span>${p.deaths}</span>
        <span>${p.kd}</span>
      </div>`
    ).join('');

    // Mini score top-right
    const me = rows.find(p => p.id === this.myId);
    if (me) {
      document.getElementById('hud-score-mini').textContent =
        `K:${me.kills} D:${me.deaths} KD:${me.kd}`;
    }
  }

  toggleScoreboard(show) {
    document.getElementById('scoreboard').classList.toggle('hidden', !show);
  }

  // ── Network stats ─────────────────────────────────────────────────────
  setPing(ms) {
    const el = document.getElementById('hud-ping');
    el.textContent = ms + 'ms';
    el.style.color = ms < 60 ? '#00ff88' : ms < 120 ? '#ffcc00' : '#ff3355';
  }

  setPlayerCount(n) {
    document.getElementById('hud-players-count').textContent = n + 'P';
  }

  // ── Countdown overlay ─────────────────────────────────────────────────
  showCountdown(n, onDone) {
    const el = document.getElementById('countdown-display');
    el.classList.remove('hidden');
    let val = n;
    const tick = () => {
      el.textContent = val > 0 ? val : 'GO!';
      el.style.animation = 'none'; el.offsetHeight;
      el.style.animation = 'countPulse 1s ease-out';
      val--;
      if (val >= -1) setTimeout(tick, 1000);
      else { el.classList.add('hidden'); onDone?.(); }
    };
    tick();
  }

  // ── Lobby network panel ───────────────────────────────────────────────
  setLobbyStatus(connected, ping) {
    const status = document.getElementById('net-status');
    const pingEl = document.getElementById('net-ping');
    status.textContent = connected ? '✅ Online' : '🔴 Offline';
    status.style.color  = connected ? '#00ff88' : '#ff3355';
    if (ping != null) pingEl.textContent = ping + ' ms';
  }

  setLobbyServer(url) {
    document.getElementById('net-server').textContent = url;
  }

  setLobbyPlayers(n) {
    document.getElementById('net-players').textContent = n;
  }

  // ── Helper ────────────────────────────────────────────────────────────
  _esc(str) { return str.replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  setLobbyMsg(msg, isError = true) {
    const el = document.getElementById('lobby-msg');
    el.textContent = msg;
    el.style.color  = isError ? '#ff3355' : '#00ff88';
    if (msg) setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 4000);
  }
}
