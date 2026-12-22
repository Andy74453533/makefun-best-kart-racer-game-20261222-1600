// karts.js: one kart's body and how it moves.
// Arcade model: velocity is a free vector, the engine pushes along the nose,
// and "grip" bleeds off the sideways component of velocity. Drifting simply
// lowers the grip and raises the turn rate, which is exactly what makes the
// kart slide wide and point into the corner; holding a drift long enough
// banks a mini-boost that fires on release.
//
// A kart object carries everything the race needs to know about it: pose,
// velocity, item in hand, timers (boost / shield / spin / invulnerability),
// lap bookkeeping and the control input for this frame. Player and AI fill
// the same `input` shape, so physics never asks who is driving.

'use strict';

(function () {
  const K = PM.KART;

  function makeKart(id) {
    const info = PM.RACERS[id];
    return {
      id,
      name: info.name,
      color: info.color,
      trim: info.trim,
      skill: info.skill,
      isPlayer: id === 0,
      x: 0, y: 0, angle: 0,
      vx: 0, vy: 0,
      speed: 0,               // forward speed, recomputed each step
      steerVis: 0,            // smoothed steering for the front wheels
      input: { steer: 0, throttle: 0, brake: 0, drift: false, useItem: false },
      surface: 'asphalt',
      trackIndex: 0,          // fractional centreline index (progress)
      progress: 0,            // unwrapped progress: laps * N + index
      lap: 1,
      lapStart: 0,
      lapTimes: [],
      finished: false,
      finishTime: null,
      position: id + 1,
      item: null,             // 'sambal' | 'shield' | 'peel' | 'firework'
      boostTimer: 0,
      shieldTimer: 0,
      spinTimer: 0,
      spinDir: 1,
      invulnTimer: 0,
      drifting: false,
      driftTime: 0,
      driftDir: 0,
      padCooldown: 0,
      itemCooldown: 0,        // AI waits a beat before firing an item
      aiOffset: 0,            // AI's preferred lateral line, wanders slowly
      aiWander: Math.random() * Math.PI * 2,
      wheelSpin: 0,
    };
  }

  // Put a kart on its grid slot, nose along the track, everything reset.
  function placeOnGrid(kart, slot) {
    const s = PM.track.gridSlot(slot);
    kart.x = s.x; kart.y = s.y; kart.angle = s.angle;
    kart.vx = 0; kart.vy = 0; kart.speed = 0;
    kart.trackIndex = s.index;
    // Progress starts slightly negative so crossing the line the first time
    // begins lap 1 rather than completing it.
    kart.progress = s.index - PM.track.count - slot * 0.5;
    kart.lap = 1;
    kart.lapStart = 0;
    kart.lapTimes = [];
    kart.finished = false;
    kart.finishTime = null;
    kart.item = null;
    kart.boostTimer = 0; kart.shieldTimer = 0;
    kart.spinTimer = 0; kart.invulnTimer = 0;
    kart.drifting = false; kart.driftTime = 0;
    kart.surface = 'asphalt';
  }

  function forwardSpeed(kart) {
    return kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
  }

  // One physics step. `dt` is seconds; `events` collects things the race
  // layer should announce (drift boost ready, pad hit) without karts.js
  // needing to know about sound or particles.
  function stepKart(kart, dt, events) {
    const input = kart.input;
    const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
    const fwd = kart.vx * fx + kart.vy * fy;
    kart.speed = fwd;

    // Timers always run down, even mid-spin.
    kart.boostTimer = Math.max(0, kart.boostTimer - dt);
    kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
    kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
    kart.padCooldown = Math.max(0, kart.padCooldown - dt);

    if (kart.spinTimer > 0) {
      // Spinning out: the kart pirouettes once, scrubs speed, no control.
      kart.spinTimer -= dt;
      kart.angle += kart.spinDir * (Math.PI * 2 / K.spinTime) * dt *
        (0.35 + 0.65 * Math.max(0, kart.spinTimer / K.spinTime));
      kart.vx *= Math.exp(-2.6 * dt);
      kart.vy *= Math.exp(-2.6 * dt);
      if (kart.spinTimer <= 0) kart.invulnTimer = K.invulnTime;
      kart.drifting = false; kart.driftTime = 0;
      integrate(kart, dt);
      return;
    }

    // --- Steering -------------------------------------------------------
    // Turn authority grows with speed (a parked kart cannot pirouette) and
    // flips naturally in reverse because forward speed goes negative.
    const speedFactor = PM.clamp(Math.abs(fwd) / 150, 0, 1);
    const wantDrift = input.drift && Math.abs(input.steer) > 0.15 && fwd > 190;
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(input.steer);
      kart.driftTime = 0;
    }
    if (kart.drifting) {
      if (!input.drift || fwd < 120) {
        // Released: cash in the drift if it was held long enough.
        if (kart.driftTime >= K.driftChargeTime) {
          kart.boostTimer = Math.max(kart.boostTimer, K.miniBoostTime);
          events.push({ type: 'driftBoost', kart });
        }
        kart.drifting = false;
        kart.driftTime = 0;
      } else {
        kart.driftTime += dt;
      }
    }
    const steerInput = kart.drifting
      ? kart.driftDir * (0.55 + 0.45 * Math.abs(input.steer))
      : input.steer;
    const turnRate = K.steerRate * (kart.drifting ? K.driftSteerBonus : 1);
    kart.angle += steerInput * turnRate * speedFactor * dt *
      (fwd < -5 ? -1 : 1);
    kart.steerVis = PM.lerp(kart.steerVis, input.steer, 1 - Math.exp(-10 * dt));

    // --- Engine ---------------------------------------------------------
    const boosting = kart.boostTimer > 0;
    let cap = boosting ? K.boostSpeed : K.maxSpeed;
    if (!boosting && kart.surface === 'off') cap = K.offTrackCap;
    if (!boosting && kart.surface === 'alley') cap = K.alleyCap;
    if (boosting) {
      // A boost is a shove, not just a higher ceiling.
      kart.vx += fx * 620 * dt;
      kart.vy += fy * 620 * dt;
    } else if (input.throttle > 0) {
      const push = K.accel * input.throttle *
        PM.clamp(1 - Math.max(0, fwd) / (cap * 1.12), 0.12, 1);
      kart.vx += fx * push * dt;
      kart.vy += fy * push * dt;
    }
    if (input.brake > 0) {
      if (fwd > 25) {
        kart.vx -= fx * K.brake * input.brake * dt;
        kart.vy -= fy * K.brake * input.brake * dt;
      } else if (fwd > -K.maxReverse) {
        kart.vx -= fx * K.accel * 0.55 * input.brake * dt;
        kart.vy -= fy * K.accel * 0.55 * input.brake * dt;
      }
    }

    // --- Grip: split velocity into forward / sideways, bleed sideways ---
    const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
    let vf = kart.vx * nfx + kart.vy * nfy;
    let vs = -kart.vx * nfy + kart.vy * nfx;
    const grip = kart.drifting ? K.driftGrip : K.grip;
    vs *= Math.exp(-grip * dt);
    // Surface drag: off-road and cobbles scrub forward speed toward the cap.
    if (kart.surface !== 'asphalt' && !boosting && vf > cap) {
      vf = PM.lerp(vf, cap, 1 - Math.exp(-2.4 * dt));
    }
    if (vf > cap && !boosting) vf = PM.lerp(vf, cap, 1 - Math.exp(-1.6 * dt));
    kart.vx = nfx * vf - nfy * vs;
    kart.vy = nfy * vf + nfx * vs;

    // Rolling resistance + gentle global drag.
    const dragK = Math.exp(-K.drag * 0.32 * dt);
    kart.vx *= dragK; kart.vy *= dragK;
    const sp = Math.hypot(kart.vx, kart.vy);
    if (sp > 1 && input.throttle === 0 && !boosting) {
      const cut = Math.min(sp, K.rolling * dt);
      kart.vx -= (kart.vx / sp) * cut;
      kart.vy -= (kart.vy / sp) * cut;
    }

    integrate(kart, dt);
    kart.wheelSpin += (fwd / 9) * dt;
  }

  function integrate(kart, dt) {
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    // The market fence: keep everyone inside the world rectangle.
    kart.x = PM.clamp(kart.x, 40, PM.WORLD_W - 40);
    kart.y = PM.clamp(kart.y, 40, PM.WORLD_H - 40);
  }

  // Kart-on-kart bumps: soft circle push-apart plus a velocity exchange so
  // rubbing through a corner feels physical instead of ghostly. A shielded
  // kart shoves harder; nobody spins from a mere bump.
  function collideKarts(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const min = K.radius * 2;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min || d2 === 0) return;
    const d = Math.sqrt(d2);
    const nx = dx / d, ny = dy / d;
    const overlap = (min - d) / 2;
    a.x -= nx * overlap; a.y -= ny * overlap;
    b.x += nx * overlap; b.y += ny * overlap;
    const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rel < 0) {
      const bounce = -rel * 0.55;
      const aShield = a.shieldTimer > 0 ? 1.7 : 1;
      const bShield = b.shieldTimer > 0 ? 1.7 : 1;
      a.vx -= nx * bounce * bShield; a.vy -= ny * bounce * bShield;
      b.vx += nx * bounce * aShield; b.vy += ny * bounce * aShield;
    }
  }

  // Start a spin-out unless the kart is shielded or still invulnerable.
  // Returns 'spun', 'blocked' or 'immune' so items can react (and sounds
  // can differ: a blocked hit clangs off the coconut shell).
  function trySpin(kart, dir) {
    if (kart.spinTimer > 0 || kart.invulnTimer > 0) return 'immune';
    if (kart.shieldTimer > 0) {
      kart.shieldTimer = 0; // the shell takes the hit and cracks away
      kart.invulnTimer = 0.8;
      return 'blocked';
    }
    kart.spinTimer = K.spinTime;
    kart.spinDir = dir || (Math.random() < 0.5 ? -1 : 1);
    kart.boostTimer = 0;
    return 'spun';
  }

  PM.karts = { makeKart, placeOnGrid, stepKart, collideKarts, trySpin, forwardSpeed };
})();
