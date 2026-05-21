/* ─── inputHandler.js ─────────────────────────────────────────────────── */
class InputHandler {
  constructor() {
    this.keys = {};
    this.mouseButtons = {};
    this.mouseDelta = { x: 0, y: 0 };
    this.scrollDelta = 0;

    // State flags (consumed per frame)
    this.shootPressed  = false;
    this.reloadPressed = false;
    this.jumpPressed   = false;

    // Touch state
    this.touchLeft  = { active: false, id: null, startX: 0, startY: 0, dx: 0, dy: 0 };
    this.touchRight = { active: false, id: null, startX: 0, startY: 0, dx: 0, dy: 0 };
    this.touchShoot = false;
    this.touchJump  = false;
    this.touchReload= false;
    this.touchCrouch= false;
    this.touchProne = false;
    this.touchWeaponSwitch = false;

    this.isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
                    (navigator.maxTouchPoints > 1 && window.innerWidth < 900);

    this._setupKeyboard();
    this._setupMouse();
    this._setupScroll();
    if (this.isMobile) this._setupTouch();
  }

  _setupKeyboard() {
    window.addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (e.code === 'Tab') e.preventDefault();
      if (e.code === 'KeyR') this.reloadPressed = true;
      if (e.code === 'Space') this.jumpPressed = true;
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
  }

  _setupMouse() {
    document.addEventListener('mousemove', e => {
      if (document.pointerLockElement) {
        this.mouseDelta.x += e.movementX;
        this.mouseDelta.y += e.movementY;
      }
    });
    document.addEventListener('mousedown', e => {
      this.mouseButtons[e.button] = true;
      if (e.button === 0) this.shootPressed = true;
    });
    document.addEventListener('mouseup', e => { this.mouseButtons[e.button] = false; });
  }

  _setupScroll() {
    window.addEventListener('wheel', e => { this.scrollDelta += e.deltaY; }, { passive: true });
  }

  _setupTouch() {
    document.getElementById('touch-controls').classList.remove('hidden');
    const zone = (id, touch) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('touchstart', e => {
        e.preventDefault();
        const t = e.changedTouches[0];
        touch.active = true; touch.id = t.identifier;
        touch.startX = t.clientX; touch.startY = t.clientY;
        touch.dx = 0; touch.dy = 0;
      }, { passive: false });
      el.addEventListener('touchmove', e => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === touch.id) {
            touch.dx = t.clientX - touch.startX;
            touch.dy = t.clientY - touch.startY;
          }
        }
      }, { passive: false });
      el.addEventListener('touchend', () => { touch.active = false; touch.dx = 0; touch.dy = 0; });
    };

    zone('joystick-left',  this.touchLeft);
    zone('joystick-right', this.touchRight);

    this._touchBtn('tb-shoot',  () => { this.touchShoot = true; },  () => { this.touchShoot = false; });
    this._touchBtn('tb-jump',   () => { this.touchJump  = true; this.jumpPressed = true; }, () => { this.touchJump = false; });
    this._touchBtn('tb-reload', () => { this.reloadPressed = true; }, () => {});
    this._touchBtn('tb-crouch', () => { this.keys['KeyC'] = !this.keys['KeyC']; }, () => {});
    this._touchBtn('tb-prone',  () => { this.keys['KeyZ'] = !this.keys['KeyZ']; }, () => {});
    this._touchBtn('tb-weapon', () => { this.touchWeaponSwitch = true; }, () => { this.touchWeaponSwitch = false; });

    // Update knob visuals
    this._animateKnob('joystick-left-knob',  this.touchLeft);
    this._animateKnob('joystick-right-knob', this.touchRight);
  }

  _touchBtn(id, onDown, onUp) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('touchstart', e => { e.preventDefault(); onDown(); }, { passive: false });
    el.addEventListener('touchend',   e => { e.preventDefault(); onUp();   }, { passive: false });
    el.addEventListener('touchcancel',e => { e.preventDefault(); onUp();   }, { passive: false });
  }

  _animateKnob(id, touch) {
    const el = document.getElementById(id);
    if (!el) return;
    const update = () => {
      const MAX = 35;
      const dx = Math.max(-MAX, Math.min(MAX, touch.dx));
      const dy = Math.max(-MAX, Math.min(MAX, touch.dy));
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      requestAnimationFrame(update);
    };
    update();
  }

  // ── Getters ──────────────────────────────────────────────
  getMoveForward() {
    const pad = this._pad();
    if (pad) { const v = pad.axes[1]; if (Math.abs(v) > 0.15) return -v; }
    if (this.isMobile) return -Math.max(-1, Math.min(1, this.touchLeft.dy / 35));
    if (this.keys['KeyW'] || this.keys['ArrowUp'])   return 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) return -1;
    return 0;
  }

  getMoveRight() {
    const pad = this._pad();
    if (pad) { const v = pad.axes[0]; if (Math.abs(v) > 0.15) return v; }
    if (this.isMobile) return Math.max(-1, Math.min(1, this.touchLeft.dx / 35));
    if (this.keys['KeyD'] || this.keys['ArrowRight']) return 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft'])  return -1;
    return 0;
  }

  getLookDelta() {
    // Keyboard/mouse
    const dx = this.mouseDelta.x;
    const dy = this.mouseDelta.y;
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;

    // Gamepad right stick
    const pad = this._pad();
    let gpx = 0, gpy = 0;
    if (pad) {
      const rx = pad.axes[2], ry = pad.axes[3];
      if (Math.abs(rx) > 0.15) gpx = rx * PLAYER.gamepadSensitivity;
      if (Math.abs(ry) > 0.15) gpy = ry * PLAYER.gamepadSensitivity;
    }

    // Touch right stick
    let tx = 0, ty = 0;
    if (this.isMobile && this.touchRight.active) {
      tx = this.touchRight.dx * 0.003;
      ty = this.touchRight.dy * 0.003;
    }

    return {
      x: dx * PLAYER.mouseSensitivity + gpx * 0.04 + tx,
      y: dy * PLAYER.mouseSensitivity + gpy * 0.04 + ty
    };
  }

  isJumping() {
    const pad = this._pad();
    const gpJump = pad && pad.buttons[0]?.pressed;
    const result = this.jumpPressed || this.touchJump || gpJump;
    this.jumpPressed = false;
    return result;
  }

  isCrouching() {
    const pad = this._pad();
    const gpCrouch = pad && pad.buttons[1]?.pressed;
    return this.keys['KeyC'] || this.keys['ShiftLeft'] || this.keys['ShiftRight'] || gpCrouch;
  }

  isProne() {
    const pad = this._pad();
    const gpProne = pad && pad.buttons[2]?.pressed;
    return this.keys['KeyZ'] || gpProne;
  }

  isShooting() {
    const pad = this._pad();
    const gpShoot = pad && (pad.buttons[7]?.pressed || pad.buttons[5]?.pressed);
    return this.mouseButtons[0] || this.touchShoot || gpShoot;
  }

  isShootJustPressed() {
    const r = this.shootPressed;
    this.shootPressed = false;
    return r;
  }

  isReloading() {
    const r = this.reloadPressed;
    this.reloadPressed = false;
    return r;
  }

  isSprinting() {
    return this.keys['ShiftLeft'] && !this.isCrouching();
  }

  isTabDown() { return this.keys['Tab']; }

  getWeaponSwitch() {
    // 1/2/3 keys
    if (this.keys['Digit1']) return 0;
    if (this.keys['Digit2']) return 1;
    if (this.keys['Digit3']) return 2;
    // Scroll
    if (this.scrollDelta !== 0) {
      const dir = this.scrollDelta > 0 ? 1 : -1;
      this.scrollDelta = 0;
      return dir; // relative
    }
    // Gamepad d-pad right/left
    const pad = this._pad();
    if (pad) {
      if (pad.buttons[15]?.pressed) return 1;
      if (pad.buttons[14]?.pressed) return -1;
    }
    // Touch
    if (this.touchWeaponSwitch) {
      this.touchWeaponSwitch = false;
      return 1;
    }
    return null;
  }

  _pad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    return pads[0] || null;
  }
}
