/* ─── playerController.js ──────────────────────────────────────────────── */
class PlayerController {
  constructor(camera, map, network, weaponSystem) {
    this.camera      = camera;
    this.map         = map;
    this.network     = network;
    this.weapons     = weaponSystem;

    // Local player state
    this.position    = new THREE.Vector3(0, 1.8, 0);
    this.velocity    = new THREE.Vector3();
    this.yaw         = 0;
    this.pitch       = 0;
    this.isGrounded  = true;
    this.stance      = 'stand';   // stand | crouch | prone
    this.health      = PLAYER.health;
    this.alive       = true;
    this.spawnTime   = Date.now();

    // Camera heights per stance (eye level)
    this._targetHeight = PLAYER.height.stand;
    this._currentHeight= PLAYER.height.stand;

    // Remote players: id -> { mesh, label, weapon, ... }
    this.remotePlayers = new Map();
    this._scene = camera.parent; // scene

    // Bullets (visual tracers)
    this._tracers = [];

    // Raycaster for hit detection
    this._raycaster = new THREE.Raycaster();
    this._shootDir  = new THREE.Vector3();

    // Input throttle for network sends
    this._lastNetSend = 0;
  }

  // ── Spawn ────────────────────────────────────────────────────────────
  spawn(pos) {
    this.position.set(pos.x, pos.y, pos.z);
    this.velocity.set(0, 0, 0);
    this.health    = PLAYER.health;
    this.alive     = true;
    this.stance    = 'stand';
    this.spawnTime = Date.now();
    this._applyCamera();
  }

  respawn(pos) {
    this.spawn(pos);
  }

  // ── Update (called each frame) ────────────────────────────────────────
  update(input, dt) {
    if (!this.alive) return;
    this._handleLook(input);
    this._handleStance(input);
    this._handleMovement(input, dt);
    this._handlePhysics(dt);
    this._applyCamera();
    this._sendNetworkUpdate();
    this._updateTracers(dt);
    this._updateRemotePlayers();
  }

  // ── Look ──────────────────────────────────────────────────────────────
  _handleLook(input) {
    const delta = input.getLookDelta();
    this.yaw   -= delta.x;
    this.pitch -= delta.y;
    this.pitch  = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, this.pitch));
  }

  // ── Stance ────────────────────────────────────────────────────────────
  _handleStance(input) {
    if (input.isProne()) {
      this.stance = this.stance === 'prone' ? 'stand' : 'prone';
    } else if (input.isCrouching()) {
      this.stance = 'crouch';
    } else {
      if (this.stance === 'crouch') this.stance = 'stand';
    }
    this._targetHeight = PLAYER.height[this.stance];
  }

  // ── Movement ──────────────────────────────────────────────────────────
  _handleMovement(input, dt) {
    const fwd   = input.getMoveForward();
    const right = input.getMoveRight();
    if (fwd === 0 && right === 0) { this._isMoving = false; return; }
    this._isMoving = true;

    const speed = PLAYER.speed[this.stance] * (input.isSprinting() ? 1.5 : 1);

    // Move relative to camera yaw
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const dx   = (sinY * fwd + cosY * right) * speed * dt;
    const dz   = (cosY * fwd - sinY * right) * speed * dt;

    const nextX = this.position.x + dx;
    const nextZ = this.position.z + dz;

    // Collision
    const push = this.map.checkCollision(
      { x: nextX, z: nextZ },
      0.35,
      this._targetHeight
    );

    this.position.x = nextX + push.x;
    this.position.z = nextZ + push.z;

    // World bounds
    this.position.x = Math.max(-39, Math.min(39, this.position.x));
    this.position.z = Math.max(-39, Math.min(39, this.position.z));
  }

  // ── Physics (gravity + jump) ──────────────────────────────────────────
  _handlePhysics(dt) {
    // Smooth height transition
    this._currentHeight = THREE.MathUtils.lerp(
      this._currentHeight, this._targetHeight, 12 * dt
    );

    // Gravity
    this.velocity.y += PLAYER.gravity * dt;
    this.position.y += this.velocity.y * dt;

    // Find floor
    const floor = this.map.floorAt(this.position.x, this.position.z);
    const groundY = floor + this._currentHeight;

    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.velocity.y  = 0;
      this.isGrounded  = true;
    } else {
      this.isGrounded = false;
    }
  }

  jump() {
    if (this.isGrounded && this.stance !== 'prone') {
      this.velocity.y = PLAYER.jumpVelocity;
      this.isGrounded = false;
      if (this.stance === 'crouch') this.stance = 'stand';
    }
  }

  // ── Apply to camera ───────────────────────────────────────────────────
  _applyCamera() {
    this.camera.position.copy(this.position);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  // ── Shoot ─────────────────────────────────────────────────────────────
  shoot(allPlayerMeshes, myId) {
    const spread  = this.weapons.getSpread();
    const dir     = new THREE.Vector3(
      (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * spread,
      -1
    ).normalize();
    dir.applyEuler(this.camera.rotation);

    this._raycaster.set(this.camera.position, dir);

    // Build list of player meshes to test
    const targets = [];
    allPlayerMeshes.forEach((mesh, id) => {
      if (id !== myId) targets.push(...mesh.children.filter(c => c.isMesh));
    });

    const intersects = this._raycaster.intersectObjects(targets, true);

    let hit = null;
    if (intersects.length > 0) {
      const obj  = intersects[0].object;
      const dist = intersects[0].distance;
      // Find which player was hit
      for (const [id, grp] of allPlayerMeshes) {
        if (id === myId) continue;
        if (grp.getObjectById(obj.id) || this._parentOf(obj, grp)) {
          const headshot = obj.userData.isHead || false;
          hit = { targetId: id, distance: dist, headshot };
          break;
        }
      }
    }

    // Visual tracer
    this._spawnTracer(this.camera.position.clone(), dir.clone());

    // Network: shoot event (visual only on remotes)
    this.network.sendShoot({
      origin:    { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      direction: { x: dir.x, y: dir.y, z: dir.z },
      weapon:    this.weapons.current
    });

    // If hit → send to server for damage
    if (hit) {
      this.network.sendHit({
        targetId: hit.targetId,
        weapon:   this.weapons.current,
        distance: hit.distance,
        headshot: hit.headshot
      });
    }

    return hit;
  }

  _parentOf(child, parent) {
    let node = child.parent;
    while (node) { if (node === parent) return true; node = node.parent; }
    return false;
  }

  // ── Tracers ───────────────────────────────────────────────────────────
  _spawnTracer(origin, direction) {
    const len  = 40;
    const end  = origin.clone().addScaledVector(direction, len);
    const pts  = [origin, end];
    const geo  = new THREE.BufferGeometry().setFromPoints(pts);
    const mat  = new THREE.LineBasicMaterial({ color: 0xffff88, transparent: true, opacity: 0.7 });
    const line = new THREE.Line(geo, mat);
    this._scene.add(line);
    this._tracers.push({ line, life: 0.08 });
  }

  spawnRemoteTracer(origin, dir) {
    const o = new THREE.Vector3(origin.x, origin.y, origin.z);
    const d = new THREE.Vector3(dir.x, dir.y, dir.z).normalize();
    this._spawnTracer(o, d);
  }

  _updateTracers(dt) {
    this._tracers = this._tracers.filter(t => {
      t.life -= dt;
      t.line.material.opacity = Math.max(0, t.life / 0.08 * 0.7);
      if (t.life <= 0) {
        this._scene.remove(t.line);
        t.line.geometry.dispose();
        return false;
      }
      return true;
    });
  }

  // ── Network update ────────────────────────────────────────────────────
  _sendNetworkUpdate() {
    const now = Date.now();
    if (now - this._lastNetSend < NETWORK.updateRate) return;
    this._lastNetSend = now;
    this.network.sendMove({
      position: { x: this.position.x, y: this.position.y, z: this.position.z },
      rotation: { x: this.pitch, y: this.yaw },
      stance:   this.stance,
      weapon:   this.weapons.current
    });
  }

  // ── Remote player management ──────────────────────────────────────────
  addRemotePlayer(playerData, scene) {
    if (this.remotePlayers.has(playerData.id)) return;
    const group = this._buildPlayerMesh(playerData.name);
    const pos   = playerData.position;
    group.position.set(pos.x, pos.y, pos.z);
    scene.add(group);
    this.remotePlayers.set(playerData.id, { group, data: playerData });
  }

  removeRemotePlayer(id, scene) {
    const rp = this.remotePlayers.get(id);
    if (!rp) return;
    scene.remove(rp.group);
    this.remotePlayers.delete(id);
  }

  updateRemotePlayer(id, data) {
    const rp = this.remotePlayers.get(id);
    if (!rp) return;
    rp.targetPos = new THREE.Vector3(data.position.x, data.position.y, data.position.z);
    rp.targetRotY = data.rotation.y;
    rp.stance     = data.stance;
  }

  _updateRemotePlayers() {
    this.remotePlayers.forEach((rp) => {
      if (!rp.targetPos) return;
      rp.group.position.lerp(rp.targetPos, 0.2);
      rp.group.rotation.y = THREE.MathUtils.lerp(
        rp.group.rotation.y, rp.targetRotY, 0.2
      );
      // Crouch / prone visuals
      const scaleY = rp.stance === 'prone' ? 0.4 : rp.stance === 'crouch' ? 0.7 : 1;
      rp.group.scale.y = THREE.MathUtils.lerp(rp.group.scale.y, scaleY, 0.15);
    });
  }

  getAllMeshes() {
    const map = new Map();
    this.remotePlayers.forEach((rp, id) => map.set(id, rp.group));
    return map;
  }

  // ── Build humanoid Asta mesh (retro blocky) ───────────────────────────
  _buildPlayerMesh(name) {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x1a3a5a });
    const headMat = new THREE.MeshLambertMaterial({ color: 0x2a5a8a });
    const visorMat= new THREE.MeshLambertMaterial({ color: 0x00ffcc, emissive: 0x00aa88 });
    const legMat  = new THREE.MeshLambertMaterial({ color: 0x0f2233 });
    const armMat  = new THREE.MeshLambertMaterial({ color: 0x1a3a5a });

    // Body
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.3), bodyMat);
    torso.position.y = 1.0;

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), headMat);
    head.position.y = 1.55;
    head.userData.isHead = true;

    // Visor (glowing)
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.05), visorMat);
    visor.position.set(0, 1.56, 0.2);

    // Legs
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.55, 0.22), legMat);
    legL.position.set(-0.13, 0.37, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.55, 0.22), legMat);
    legR.position.set( 0.13, 0.37, 0);

    // Arms
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.2), armMat);
    armL.position.set(-0.35, 1.0, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.2), armMat);
    armR.position.set( 0.35, 1.0, 0);

    // Glowing chest detail
    const chest = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.08, 0.05),
      new THREE.MeshLambertMaterial({ color: 0x00ff88, emissive: 0x00cc66 })
    );
    chest.position.set(0, 1.05, 0.16);

    // Name label (canvas sprite)
    const label = this._makeNameLabel(name);
    label.position.set(0, 2.1, 0);

    group.add(torso, head, visor, legL, legR, armL, armR, chest, label);

    // Shadow
    group.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });

    return group;
  }

  _makeNameLabel(name) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 48;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 8, 256, 32);
    ctx.fillStyle = '#00ff88';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(name.toUpperCase(), 128, 30);

    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(1.2, 0.25, 1);
    return spr;
  }
}
