// input.js: keyboard and mouse, folded into the same control shape the AI
// produces. Arrows / WASD drive, Shift drifts, Space or E fires the item,
// P/Esc pauses, M mutes, R restarts. The mouse is a real alternative, not a
// decoration: hold on the on-screen pedals (drawn by hud.js, hit-tested
// here), hold anywhere else on the track to steer toward the pointer while
// accelerating, and click the item slot to use the held item. Buttons on the
// menu / results screens are registered by hud.js and clicked through here.

'use strict';

(function () {
  const keys = Object.create(null);
  const pointer = { x: 0, y: 0, down: false, justDown: false };
  let buttons = [];       // {x, y, w, h, action} in logical canvas coords
  let pedalZones = [];    // {x, y, w, h, role: 'left'|'right'|'gas'|'brake'|'item'}
  let itemSlot = null;    // rect of the HUD item box, click to fire

  const PREVENT = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

  function attach(canvas) {
    window.addEventListener('keydown', (e) => {
      if (PREVENT.includes(e.code)) e.preventDefault();
      if (!e.repeat) keys[e.code + ':pressed'] = true;
      keys[e.code] = true;
      PM.audio.unlock();
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });
    window.addEventListener('blur', () => {
      for (const k in keys) keys[k] = false;
      pointer.down = false;
    });

    function toLogical(e) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / rect.width * PM.VIEW_W,
        y: (e.clientY - rect.top) / rect.height * PM.VIEW_H,
      };
    }
    canvas.addEventListener('pointerdown', (e) => {
      const p = toLogical(e);
      pointer.x = p.x; pointer.y = p.y;
      pointer.down = true; pointer.justDown = true;
      canvas.setPointerCapture(e.pointerId);
      PM.audio.unlock();
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = toLogical(e);
      pointer.x = p.x; pointer.y = p.y;
    });
    const release = () => { pointer.down = false; };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  function inRect(x, y, r) {
    return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  // hud.js publishes the clickable geometry each frame; input only reads it.
  function setButtons(list) { buttons = list; }
  function setPedals(list, slot) { pedalZones = list; itemSlot = slot; }

  // One-shot key check ("pressed since last frame"); callers consume it.
  function pressed(code) {
    if (keys[code + ':pressed']) { keys[code + ':pressed'] = false; return true; }
    return false;
  }

  // If the pointer was just pressed on a button, return its action name.
  function clickedButton() {
    if (!pointer.justDown) return null;
    for (const b of buttons) {
      if (inRect(pointer.x, pointer.y, b)) return b.action;
    }
    return null;
  }

  // Build the player's control input for this frame. `playerScreen` is where
  // the kart sits on screen, for steer-toward-pointer mouse driving.
  function playerInput(playerScreen) {
    const input = { steer: 0, throttle: 0, brake: 0, drift: false, useItem: false };
    if (keys.ArrowLeft || keys.KeyA) input.steer -= 1;
    if (keys.ArrowRight || keys.KeyD) input.steer += 1;
    if (keys.ArrowUp || keys.KeyW) input.throttle = 1;
    if (keys.ArrowDown || keys.KeyS) input.brake = 1;
    if (keys.ShiftLeft || keys.ShiftRight) input.drift = true;
    if (pressed('Space') || pressed('KeyE')) input.useItem = true;

    if (pointer.down) {
      let onPedal = false;
      for (const zone of pedalZones) {
        if (!inRect(pointer.x, pointer.y, zone)) continue;
        onPedal = true;
        if (zone.role === 'left') input.steer = -1;
        if (zone.role === 'right') input.steer = 1;
        if (zone.role === 'gas') input.throttle = 1;
        if (zone.role === 'brake') input.brake = 1;
        if (zone.role === 'drift') input.drift = true;
      }
      if (pointer.justDown && inRect(pointer.x, pointer.y, itemSlot)) {
        input.useItem = true;
      } else if (!onPedal && playerScreen) {
        // Hold on the track: accelerate and steer toward the pointer's
        // side of the kart. Dead-zone in the middle keeps it calm.
        input.throttle = 1;
        const dx = pointer.x - playerScreen.x;
        if (Math.abs(dx) > 26) input.steer = PM.clamp(dx / 190, -1, 1);
        if (pointer.y > playerScreen.y + 150) { input.throttle = 0; input.brake = 1; }
      }
    }
    return input;
  }

  // Called at the end of every frame so one-shot flags last exactly a frame.
  function endFrame() { pointer.justDown = false; }

  PM.input = {
    attach, pressed, clickedButton, playerInput, setButtons, setPedals,
    endFrame, pointer,
  };
})();
