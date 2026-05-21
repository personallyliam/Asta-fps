# 🤖 ASTA FPS — Hunter Bot Multiplayer Shooter

A retro 32-bit styled local-network first-person shooter starring **Asta**, a Hunter Bot.

---

## 🖥️ Requirements

- **Node.js** v18 or later → https://nodejs.org
- **VS Code** (recommended)

---

## 📦 VS Code Extensions (recommended)

Install these from the Extensions panel (`Ctrl+Shift+X`):

| Extension | ID |
|---|---|
| ESLint | `dbaeumer.vscode-eslint` |
| Prettier | `esbenp.prettier-vscode` |
| Node.js Extension Pack | `waderyan.nodejs-extension-pack` |
| Thunder Client (API test) | `rangav.vscode-thunder-client` |
| Live Server (optional) | `ritwickdey.liveserver` |

---

## 🚀 Setup & Run

```bash
# 1. Navigate into the project folder
cd asta-fps

# 2. Install dependencies
npm install

# 3. Start the server
npm start

# OR for auto-reload during development:
npm run dev
```

The terminal will print something like:

```
╔══════════════════════════════════════════╗
║        ASTA FPS — SERVER ONLINE          ║
╠══════════════════════════════════════════╣
║  Local:   http://localhost:3000          ║
║  Network: http://192.168.1.42:3000       ║
╠══════════════════════════════════════════╣
║  Share the Network URL with friends on   ║
║  the same Wi-Fi to play together!        ║
╚══════════════════════════════════════════╝
```

---

## 🎮 Playing Locally with Friends

1. Start the server on **your machine**
2. Share the **Network URL** (e.g. `http://192.168.1.42:3000`) with anyone on the **same Wi-Fi**
3. One player clicks **CREATE ROOM**, others click **JOIN ROOM** and enter the 6-letter code
4. Host clicks **START GAME**

---

## 🕹️ Controls

### Keyboard & Mouse
| Key | Action |
|---|---|
| W A S D / Arrow Keys | Move |
| Mouse | Look |
| Left Click | Shoot |
| Space | Jump |
| C / Shift | Crouch (toggle) |
| Z | Prone (toggle) |
| R | Reload |
| 1 / 2 / 3 | Switch Weapon |
| Mouse Scroll | Cycle Weapon |
| Tab | Scoreboard |
| ESC | Pause |

### Controller (Gamepad)
| Input | Action |
|---|---|
| Left Stick | Move |
| Right Stick | Look |
| A Button | Jump |
| B Button | Crouch |
| X Button | Prone |
| Right Trigger | Shoot |
| RB | Reload |
| D-Pad Left/Right | Cycle Weapon |

### Mobile (Touch)
- **Left joystick** → Move
- **Right joystick** → Look
- **FIRE button** → Shoot
- **JUMP** → Jump
- **CROUCH / PRONE** → Toggle stance
- **RELOAD** → Reload
- **WPN** → Cycle weapon

---

## 🔫 Weapons

| Weapon | Close Dmg | Medium Dmg | Long Dmg | Fire Rate | Auto | Ammo |
|---|---|---|---|---|---|---|
| Heavy Gun 🔫 | 80 | 60 | 45 | Slow | No | 6 + 30 |
| Assault Rifle ⚔️ | 35 | 35 | 35 | Fast | Yes | 30 + 150 |
| Pistol 🔑 | 45 | 25 | 15 | Medium | No | 15 + 90 |

Headshots deal **1.5× damage**.

---

## 📊 Game Modes

- Match duration: **5, 10, 15, or 20 minutes** (set by host)
- Up to **8 players** per room
- Winner determined by **Kill/Death ratio**
- **2 second spawn protection** on respawn

---

## 📁 Project Structure

```
asta-fps/
├── server.js              ← Node.js + Socket.io server
├── package.json
└── public/
    ├── index.html
    ├── css/
    │   └── style.css
    └── js/
        ├── config.js       ← Weapon & player constants
        ├── inputHandler.js ← Keyboard, mouse, gamepad, touch
        ├── networkManager.js ← Socket.io client wrapper
        ├── mapBuilder.js   ← Three.js 3D arena
        ├── weaponSystem.js ← Weapon state & 3D gun models
        ├── playerController.js ← Movement, physics, raycasting
        ├── hud.js          ← All HUD/UI updates
        ├── game.js         ← Core game loop & Three.js scene
        └── main.js         ← Entry point & lobby UI
```

---

## 🛠️ Troubleshooting

**Friends can't connect?**
- Make sure they're on the **same Wi-Fi network**
- Check Windows Firewall: allow Node.js on private networks
- Try running: `netstat -an | find "3000"` to confirm server is listening

**Game runs slow?**
- Lower browser window size
- Close other GPU-heavy apps
- The game uses `pixelRatio: 1.5` max for performance

**Controller not detected?**
- Press any button on the controller first
- Chrome/Edge have the best Gamepad API support

---

## 🔧 Environment Variables

```bash
PORT=3000   # Change server port (default: 3000)
```

Example: `PORT=8080 npm start`
