/* ─── config.js — Shared game constants ───────────────────────────────── */
const WEAPONS = {
  heavy: {
    name: 'Heavy Gun', icon: '🔫',
    damage: { close: 80, medium: 60, long: 45 },
    fireRate: 800, ammo: 6, reserve: 30, reloadTime: 3000,
    auto: false, range: { close: 12, long: 35 },
    color: 0x8B4513, spread: 0.04,
    modelScale: { x: 0.22, y: 0.14, z: 0.55 }
  },
  ar: {
    name: 'Assault Rifle', icon: '⚔️',
    damage: { close: 35, medium: 35, long: 35 },
    fireRate: 100, ammo: 30, reserve: 150, reloadTime: 2000,
    auto: true, range: { close: 12, long: 35 },
    color: 0x2d5a27, spread: 0.02,
    modelScale: { x: 0.14, y: 0.12, z: 0.52 }
  },
  pistol: {
    name: 'Pistol', icon: '🔑',
    damage: { close: 45, medium: 25, long: 15 },
    fireRate: 400, ammo: 15, reserve: 90, reloadTime: 1500,
    auto: false, range: { close: 12, long: 35 },
    color: 0x444444, spread: 0.01,
    modelScale: { x: 0.11, y: 0.10, z: 0.25 }
  }
};

const PLAYER = {
  health: 100,
  speed:  { stand: 6, crouch: 3.5, prone: 1.5 },
  height: { stand: 1.8, crouch: 1.1, prone: 0.45 },
  jumpVelocity: 6,
  gravity: -16,
  spawnProtection: 2000,
  mouseSensitivity: 0.002,
  gamepadSensitivity: 2.0
};

const NETWORK = {
  updateRate: 50   // ms
};

const WEAPON_ORDER = ['heavy', 'ar', 'pistol'];
