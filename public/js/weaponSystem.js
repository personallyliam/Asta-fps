/* ─── weaponSystem.js ──────────────────────────────────────────────────── */
class WeaponSystem {
  constructor(scene, camera) {
    this.scene  = scene;
    this.camera = camera;

    this.currentIndex = 1; // start on AR
    this.current      = 'ar';

    // Per-weapon state
    this.state = {};
    WEAPON_ORDER.forEach(w => {
      this.state[w] = {
        ammo:     WEAPONS[w].ammo,
        reserve:  WEAPONS[w].reserve,
        reloading: false,
        reloadStart: 0,
        lastShot: 0
      };
    });

    // Visual gun model attached to camera
    this._gunGroup = new THREE.Group();
    this._gunMeshes = {};
    this._buildGunModels();
    this.camera.add(this._gunGroup);

    // Muzzle flash
    this._muzzleLight = new THREE.PointLight(0xffaa00, 0, 2);
    this._muzzleLight.position.set(0, -0.08, -0.6);
    this._gunGroup.add(this._muzzleLight);

    // Bob animation state
    this._bob = { t: 0, swayX: 0, swayY: 0 };
    this._recoilOffset = 0;
    this._idleT = 0;

    this._selectWeapon(this.currentIndex);
  }

  // ── Build pixelated gun models ─────────────────────────────────────────
  _buildGunModels() {
    WEAPON_ORDER.forEach(key => {
      const cfg  = WEAPONS[key];
      const mat  = new THREE.MeshLambertMaterial({ color: cfg.color });
      const g    = new THREE.Group();

      // Body
      const body = new THREE.Mesh(new THREE.BoxGeometry(
        cfg.modelScale.x, cfg.modelScale.y, cfg.modelScale.z), mat);
      body.position.set(0, 0, -0.25);

      // Barrel
      const barrel = new THREE.Mesh(
        new THREE.BoxGeometry(cfg.modelScale.x * 0.4, cfg.modelScale.y * 0.4, cfg.modelScale.z * 0.55),
        new THREE.MeshLambertMaterial({ color: 0x222222 }));
      barrel.position.set(0, cfg.modelScale.y * 0.2, -cfg.modelScale.z * 0.55);

      // Stock / grip
      const grip = new THREE.Mesh(
        new THREE.BoxGeometry(cfg.modelScale.x * 0.6, cfg.modelScale.y * 0.8, cfg.modelScale.z * 0.15),
        new THREE.MeshLambertMaterial({ color: 0x111111 }));
      grip.position.set(0, -cfg.modelScale.y * 0.8, cfg.modelScale.z * 0.15);

      // Magazine (AR only)
      if (key === 'ar') {
        const mag = new THREE.Mesh(
          new THREE.BoxGeometry(0.04, 0.12, 0.08),
          new THREE.MeshLambertMaterial({ color: 0x333333 }));
        mag.position.set(0, -0.1, -0.15);
        g.add(mag);
      }

      // Sight dot (all guns)
      const sight = new THREE.Mesh(
        new THREE.BoxGeometry(0.012, 0.012, 0.012),
        new THREE.MeshLambertMaterial({ color: 0xff3333, emissive: 0xff0000 }));
      sight.position.set(0, cfg.modelScale.y * 0.55, -cfg.modelScale.z * 0.2);

      g.add(body, barrel, grip, sight);
      g.visible = false;
      this._gunGroup.add(g);
      this._gunMeshes[key] = g;
    });
  }

  _selectWeapon(index) {
    this.currentIndex = ((index % WEAPON_ORDER.length) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.current      = WEAPON_ORDER[this.currentIndex];
    Object.values(this._gunMeshes).forEach(m => m.visible = false);
    this._gunMeshes[this.current].visible = true;
    this._positionGun(this.current);
  }

  _positionGun(key) {
    const g = this._gunGroup;
    if (key === 'heavy')  g.position.set( 0.22, -0.20, -0.45);
    else if (key === 'ar') g.position.set( 0.20, -0.18, -0.40);
    else                   g.position.set( 0.18, -0.16, -0.35);
  }

  // ── Switch weapon ─────────────────────────────────────────────────────
  switchWeapon(val) {
    // val is 0/1/2 (absolute) or +1/-1 (relative)
    if (val === null) return false;
    if (val === 0 || val === 1 || val === 2) {
      if (val === this.currentIndex) return false;
      this._selectWeapon(val);
    } else {
      this._selectWeapon(this.currentIndex + val);
    }
    return true;
  }

  // ── Try to fire ───────────────────────────────────────────────────────
  tryShoot(auto) {
    const s   = this.state[this.current];
    const cfg = WEAPONS[this.current];

    if (s.reloading)                     return false;
    if (s.ammo <= 0)                     { this.startReload(); return false; }
    if (Date.now() - s.lastShot < cfg.fireRate) return false;
    if (!auto && cfg.auto)               return false; // handled differently
    if (auto  && !cfg.auto)              return false;

    s.ammo--;
    s.lastShot = Date.now();
    this._muzzleFlash();
    this._applyRecoil();
    return true;
  }

  // Auto-fire: called every frame when mouse held
  tryAutoShoot() {
    const s   = this.state[this.current];
    const cfg = WEAPONS[this.current];
    if (!cfg.auto)                       return false;
    if (s.reloading)                     return false;
    if (s.ammo <= 0)                     { this.startReload(); return false; }
    if (Date.now() - s.lastShot < cfg.fireRate) return false;

    s.ammo--;
    s.lastShot = Date.now();
    this._muzzleFlash();
    this._applyRecoil();
    return true;
  }

  startReload() {
    const s   = this.state[this.current];
    const cfg = WEAPONS[this.current];
    if (s.reloading || s.reserve <= 0 || s.ammo === cfg.ammo) return;
    s.reloading  = true;
    s.reloadStart= Date.now();
    setTimeout(() => {
      const needed = cfg.ammo - s.ammo;
      const take   = Math.min(needed, s.reserve);
      s.ammo      += take;
      s.reserve   -= take;
      s.reloading  = false;
    }, cfg.reloadTime);
  }

  getAmmoState() {
    const s = this.state[this.current];
    return { ammo: s.ammo, reserve: s.reserve, reloading: s.reloading,
             reloadProgress: s.reloading ? (Date.now() - s.reloadStart) / WEAPONS[this.current].reloadTime : 0 };
  }

  getSpread() {
    return WEAPONS[this.current].spread;
  }

  // ── Muzzle flash ──────────────────────────────────────────────────────
  _muzzleFlash() {
    this._muzzleLight.intensity = 3;
    setTimeout(() => { this._muzzleLight.intensity = 0; }, 60);

    // Pixel flash sprite (2D overlay handled in HUD, just a quick geometry here)
    const flash = new THREE.Mesh(
      new THREE.PlaneGeometry(0.04, 0.04),
      new THREE.MeshBasicMaterial({ color: 0xffff88, transparent: true, opacity: 0.9 })
    );
    flash.position.copy(this._muzzleLight.position);
    this._gunGroup.add(flash);
    setTimeout(() => { this._gunGroup.remove(flash); flash.geometry.dispose(); }, 60);
  }

  _applyRecoil() {
    this._recoilOffset = -0.05;
  }

  // ── Per-frame update: bob & sway animation ───────────────────────────
  update(isMoving, isGrounded, dt, stance) {
    const g = this._gunGroup;
    this._idleT += dt;

    // Recoil recovery
    this._recoilOffset = THREE.MathUtils.lerp(this._recoilOffset, 0, 15 * dt);

    if (isMoving && isGrounded) {
      this._bob.t += dt * (stance === 'crouch' ? 5 : stance === 'prone' ? 2 : 8);
      const bobX = Math.sin(this._bob.t) * 0.008;
      const bobY = Math.abs(Math.cos(this._bob.t)) * 0.006;
      this._bob.swayX = THREE.MathUtils.lerp(this._bob.swayX, bobX, 8 * dt);
      this._bob.swayY = THREE.MathUtils.lerp(this._bob.swayY, bobY, 8 * dt);
    } else {
      const idleX = Math.sin(this._idleT * 0.8) * 0.003;
      const idleY = Math.cos(this._idleT * 0.5) * 0.002;
      this._bob.swayX = THREE.MathUtils.lerp(this._bob.swayX, idleX, 4 * dt);
      this._bob.swayY = THREE.MathUtils.lerp(this._bob.swayY, idleY, 4 * dt);
    }

    // Crouch / prone adjustment
    let baseY = -0.18;
    if (stance === 'crouch') baseY = -0.14;
    if (stance === 'prone')  baseY = -0.10;

    g.position.y = baseY + this._bob.swayY + this._recoilOffset;
    g.position.x = (this.current === 'heavy' ? 0.22 : this.current === 'ar' ? 0.20 : 0.18) + this._bob.swayX;
    g.position.z = (this.current === 'heavy' ? -0.45 : this.current === 'ar' ? -0.40 : -0.35) + this._recoilOffset * 0.5;
    g.rotation.z = this._bob.swayX * 2;
  }

  // ── Build a remote player's weapon mesh (simple) ──────────────────────
  makeRemoteWeaponMesh(weaponKey) {
    const cfg = WEAPONS[weaponKey] || WEAPONS.ar;
    const mat = new THREE.MeshLambertMaterial({ color: cfg.color });
    const m   = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.modelScale.x, cfg.modelScale.y, cfg.modelScale.z * 0.8),
      mat
    );
    return m;
  }
}
