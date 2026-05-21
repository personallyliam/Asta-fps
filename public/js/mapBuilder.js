/* ─── mapBuilder.js ────────────────────────────────────────────────────── */
class MapBuilder {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];    // { minX, minY, minZ, maxX, maxY, maxZ }
    this.playerMeshes = []; // remote player meshes for raycasting
    this._build();
  }

  // ── Procedural retro textures ──────────────────────────────────────────
  _makeTexture(type, repeat = 4) {
    const S = 64;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');

    if (type === 'floor') {
      const dark  = '#12122a', mid = '#1a1a3a', light = '#24244a', accent = '#0a2a4a';
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? dark : mid;
        ctx.fillRect(x * 16, y * 16, 16, 16);
      }
      // Grid lines
      ctx.strokeStyle = light; ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath(); ctx.moveTo(i * 16, 0); ctx.lineTo(i * 16, S); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * 16); ctx.lineTo(S, i * 16); ctx.stroke();
      }
    }
    else if (type === 'wall') {
      ctx.fillStyle = '#252535';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#303045';
      // Brick rows
      for (let y = 0; y < 4; y++) {
        const off = (y % 2) * 8;
        for (let x = 0; x < 5; x++) {
          ctx.fillRect(x * 16 + off - 4, y * 16 + 2, 14, 12);
        }
      }
      ctx.strokeStyle = '#1a1a28'; ctx.lineWidth = 1;
      for (let y = 0; y <= 4; y++) { ctx.beginPath(); ctx.moveTo(0, y*16); ctx.lineTo(S, y*16); ctx.stroke(); }
    }
    else if (type === 'crate') {
      ctx.fillStyle = '#5c3b1e';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#7a5028';
      ctx.fillRect(4, 4, S - 8, S - 8);
      ctx.strokeStyle = '#3a2010'; ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, S - 8, S - 8);
      ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(S - 4, S - 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(S - 4, 4); ctx.lineTo(4, S - 4); ctx.stroke();
    }
    else if (type === 'metal') {
      ctx.fillStyle = '#334';
      ctx.fillRect(0, 0, S, S);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#3a3a50' : '#282838';
        ctx.fillRect(0, i * 8, S, 8);
      }
      ctx.fillStyle = '#446';
      ctx.fillRect(0, 0, S, 2);
    }
    else if (type === 'platform') {
      ctx.fillStyle = '#1e3a2e';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#2a5040';
      ctx.fillRect(2, 2, S - 4, S - 4);
      ctx.strokeStyle = '#00ff88'; ctx.lineWidth = 1; ctx.globalAlpha = 0.3;
      ctx.strokeRect(4, 4, S - 8, S - 8);
      ctx.globalAlpha = 1;
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  _mat(type, repeat) {
    return new THREE.MeshLambertMaterial({ map: this._makeTexture(type, repeat) });
  }

  // ── Box helper ────────────────────────────────────────────────────────
  _box(x, y, z, w, h, d, mat, { shadow = true, collide = true } = {}) {
    const geo  = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = shadow;
    mesh.castShadow    = shadow;
    this.scene.add(mesh);
    if (collide) {
      this.colliders.push({
        minX: x - w / 2, maxX: x + w / 2,
        minY: y - h / 2, maxY: y + h / 2,
        minZ: z - d / 2, maxZ: z + d / 2
      });
    }
    return mesh;
  }

  // ── Main build ────────────────────────────────────────────────────────
  _build() {
    const floorMat    = this._mat('floor', 20);
    const wallMat     = this._mat('wall', 4);
    const crateMat    = this._mat('crate', 1);
    const metalMat    = this._mat('metal', 3);
    const platformMat = this._mat('platform', 2);

    // ── Floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshLambertMaterial({ map: this._makeTexture('floor', 20) })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // ── Ceiling (partial — gives indoor feel)
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshLambertMaterial({ map: this._makeTexture('metal', 10), color: 0x333344 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 8;
    this.scene.add(ceil);

    // ── Outer walls (4 sides)
    const WH = 8, WT = 1.5, WL = 80;
    // North
    this._box( 0, WH/2, -40, WL, WH, WT, wallMat);
    // South
    this._box( 0, WH/2,  40, WL, WH, WT, wallMat);
    // East
    this._box( 40, WH/2, 0, WT, WH, WL, wallMat);
    // West
    this._box(-40, WH/2, 0, WT, WH, WL, wallMat);

    // ── Corner towers
    const tower = (x, z) => {
      this._box(x, 3,   z,    4, 6, 4, metalMat);
      this._box(x, 6.5, z, 4.2, 1, 4.2, metalMat);
    };
    tower(-36, -36); tower(36, -36); tower(-36, 36); tower(36, 36);

    // ── Central hub
    const HUB_H = 4;
    this._box( 0, HUB_H/2,  0,   14, HUB_H, 14, metalMat);         // base slab
    this._box( 0, HUB_H,    0,   12, 0.3,   12, platformMat, { collide: false }); // top
    // Hub openings (pillars instead of solid walls)
    [[-5,0],[ 5,0],[0,-5],[0, 5]].forEach(([ox,oz]) => {
      this._box(ox * 1.1, HUB_H/2, oz * 1.1, 1.5, HUB_H, 1.5, metalMat);
    });
    // Ramp to hub
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 8), metalMat);
    ramp.position.set(0, HUB_H/2, 11);
    ramp.rotation.x = Math.Atan2 ? 0 : Math.atan2(HUB_H, 8);
    ramp.position.y = HUB_H / 4;
    this.scene.add(ramp);

    // ── Crate clusters  (6 groups)
    const crateCluster = (cx, cz, rows) => {
      rows.forEach(([rx, rz, w, h, d]) => {
        this._box(cx + rx, h/2, cz + rz, w, h, d, crateMat);
      });
    };
    crateCluster(-18, -18, [[0,0,2,2,2],[2.2,0,2,1,2],[0,2.2,2,2,2]]);
    crateCluster( 18,  18, [[0,0,2,2,2],[-2.2,0,2,1,2]]);
    crateCluster(-18,  18, [[0,0,2,2,2],[2.2,1,2,1,2]]);
    crateCluster( 18, -18, [[0,0,2,2,2],[0,2.2,2,1,2]]);
    crateCluster( 0,  -22, [[0,0,3,1.5,1.5],[3.2,0,2,2,2]]);
    crateCluster( 0,   22, [[0,0,3,1.5,1.5],[-3.2,0,2,2,2]]);

    // ── Side bunkers (L-shaped cover)
    const bunker = (bx, bz, rotY) => {
      const g = new THREE.Group();
      const back  = new THREE.Mesh(new THREE.BoxGeometry(6, 2, 1.5), metalMat);
      back.position.set(0, 1, 0);
      const side  = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2, 4), metalMat);
      side.position.set(-2.25, 1, 2.75);
      g.add(back, side);
      g.position.set(bx, 0, bz);
      g.rotation.y = rotY;
      this.scene.add(g);
      // Approximate colliders (one big box per bunker)
      this._addCollider(bx - 3, 0, bz - 0.75, bx + 3, 2, bz + 0.75);
      this._addCollider(bx - 3, 0, bz + 0.75, bx - 1.5, 2, bz + 6);
    };
    bunker(-22,  0, 0);
    bunker( 22,  0, Math.PI);
    bunker(  0, -22, Math.PI / 2);
    bunker(  0,  22, -Math.PI / 2);

    // ── Raised sniper platform (two sides)
    const platform = (px, pz) => {
      this._box(px, 1,   pz,  6, 2,   6, metalMat);          // pillar
      this._box(px, 2.5, pz, 10, 0.4, 6, platformMat);        // top deck
      // railing (thin boxes)
      this._box(px + 5, 2.9, pz, 0.2, 0.8, 6, metalMat);
      this._box(px - 5, 2.9, pz, 0.2, 0.8, 6, metalMat);
      this._box(px, 2.9, pz + 3, 10, 0.8, 0.2, metalMat);
      this._box(px, 2.9, pz - 3, 10, 0.8, 0.2, metalMat);
    };
    platform(-28, 0);
    platform( 28, 0);
  }

  _addCollider(minX, minY, minZ, maxX, maxY, maxZ) {
    this.colliders.push({ minX, minY, minZ, maxX, maxY, maxZ });
  }

  // ── Public: check AABB collision for a point + radius ─────────────────
  checkCollision(pos, radius, height) {
    const pMinX = pos.x - radius, pMaxX = pos.x + radius;
    const pMinZ = pos.z - radius, pMaxZ = pos.z + radius;
    const pMinY = pos.y - height, pMaxY = pos.y + 0.2;

    let pushX = 0, pushZ = 0;

    for (const box of this.colliders) {
      if (pMaxX < box.minX || pMinX > box.maxX) continue;
      if (pMaxY < box.minY || pMinY > box.maxY) continue;
      if (pMaxZ < box.minZ || pMinZ > box.maxZ) continue;

      // Overlap amounts
      const ox1 = pMaxX - box.minX, ox2 = box.maxX - pMinX;
      const oz1 = pMaxZ - box.minZ, oz2 = box.maxZ - pMinZ;
      const ox = Math.min(ox1, ox2);
      const oz = Math.min(oz1, oz2);

      if (ox < oz) pushX += ox1 < ox2 ? -ox : ox;
      else         pushZ += oz1 < oz2 ? -oz : oz;
    }
    return { x: pushX, z: pushZ };
  }

  // ── Floor height at XZ ─────────────────────────────────────────────────
  floorAt(x, z) {
    // Check if standing on any box top
    for (const box of this.colliders) {
      if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) {
        return box.maxY;
      }
    }
    return 0;
  }
}
