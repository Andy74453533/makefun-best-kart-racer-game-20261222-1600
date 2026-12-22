// items.js: item boxes, the four market weapons, and what they leave behind.
// Boxes sit in rows across the track (plus two in the lantern alley); driving
// through one with empty hands deals a random item, weighted so the back of
// the pack draws stronger cards. Peels stay on the tarmac as hazards, and a
// Kembang Api firework hunts the next kart ahead by race progress, arcing
// toward it with a spark trail — visible long before it arrives, so a shield
// or a swerve is a fair answer. Every hit spins its victim exactly once.

'use strict';

(function () {
  // Live hazards/projectiles for the current race. race.js resets these.
  const state = {
    peels: [],      // {x, y, owner, armTimer}
    fireworks: [],  // {x, y, vx, vy, owner, target, life}
  };

  function reset() {
    state.peels.length = 0;
    state.fireworks.length = 0;
    for (const spot of PM.track.itemBoxSpots) spot.timer = 0;
  }

  // Weighted draw: leaders mostly get defence, stragglers get fireworks.
  function rollItem(kart) {
    const r = Math.random();
    if (kart.position <= 2) {
      if (r < 0.34) return 'peel';
      if (r < 0.62) return 'shield';
      if (r < 0.88) return 'sambal';
      return 'firework';
    }
    if (kart.position >= 6) {
      if (r < 0.40) return 'firework';
      if (r < 0.72) return 'sambal';
      if (r < 0.88) return 'shield';
      return 'peel';
    }
    if (r < 0.30) return 'sambal';
    if (r < 0.55) return 'firework';
    if (r < 0.78) return 'shield';
    return 'peel';
  }

  // Fire the held item. Returns an event for sound/particles, or null.
  function useItem(kart, race) {
    if (!kart.item || kart.spinTimer > 0) return null;
    const kind = kart.item;
    kart.item = null;
    if (kind === 'sambal') {
      kart.boostTimer = Math.max(kart.boostTimer, PM.KART.sambalBoostTime);
      return { type: 'sambal', kart };
    }
    if (kind === 'shield') {
      kart.shieldTimer = PM.KART.shieldTime;
      return { type: 'shieldUp', kart };
    }
    if (kind === 'peel') {
      const back = 34;
      state.peels.push({
        x: kart.x - Math.cos(kart.angle) * back,
        y: kart.y - Math.sin(kart.angle) * back,
        owner: kart.id,
        armTimer: 0.7, // don't slip on your own peel the instant it drops
        wobble: Math.random() * Math.PI * 2,
      });
      return { type: 'peelDrop', kart };
    }
    if (kind === 'firework') {
      // Target: the kart immediately ahead on progress (or the leader if
      // somehow already first — then it just fizzles up the road).
      let target = null;
      for (const other of race.karts) {
        if (other === kart || other.finished) continue;
        if (other.progress > kart.progress &&
            (!target || other.progress < target.progress)) target = other;
      }
      state.fireworks.push({
        x: kart.x + Math.cos(kart.angle) * 26,
        y: kart.y + Math.sin(kart.angle) * 26,
        vx: Math.cos(kart.angle) * 380 + kart.vx * 0.4,
        vy: Math.sin(kart.angle) * 380 + kart.vy * 0.4,
        owner: kart.id,
        target,
        life: 5.5,
        trail: 0,
      });
      return { type: 'fireworkLaunch', kart };
    }
    return null;
  }

  // Advance boxes, peels and fireworks; test them against every kart.
  // Events describe pickups and hits for the race layer to announce.
  function stepItems(race, dt, events) {
    // Item boxes: respawn after a few seconds, pickup on touch.
    for (const spot of PM.track.itemBoxSpots) {
      if (spot.timer > 0) { spot.timer -= dt; continue; }
      for (const kart of race.karts) {
        if (kart.item || kart.finished) continue;
        const dx = kart.x - spot.x, dy = kart.y - spot.y;
        if (dx * dx + dy * dy < 34 * 34) {
          kart.item = rollItem(kart);
          kart.itemCooldown = 0.8 + Math.random() * 1.6;
          spot.timer = 4.5;
          events.push({ type: 'pickup', kart, item: kart.item, x: spot.x, y: spot.y });
          break;
        }
      }
    }

    // Banana peels wait patiently; anyone (eventually even the owner)
    // who touches one spins, unless shielded or still invulnerable.
    for (let i = state.peels.length - 1; i >= 0; i--) {
      const peel = state.peels[i];
      peel.armTimer -= dt;
      peel.wobble += dt * 3;
      if (peel.armTimer > 0) continue;
      for (const kart of race.karts) {
        if (kart.finished) continue;
        const dx = kart.x - peel.x, dy = kart.y - peel.y;
        if (dx * dx + dy * dy < 30 * 30) {
          const result = PM.karts.trySpin(kart, dx > 0 ? 1 : -1);
          if (result !== 'immune') {
            events.push({ type: result === 'spun' ? 'spin' : 'blocked', kart, x: peel.x, y: peel.y, cause: 'peel' });
            state.peels.splice(i, 1);
          }
          break;
        }
      }
    }

    // Fireworks home with a capped turn rate, so a sharp swerve or a
    // shield can still save you; they burst on contact or when spent.
    for (let i = state.fireworks.length - 1; i >= 0; i--) {
      const fw = state.fireworks[i];
      fw.life -= dt;
      fw.trail -= dt;
      if (fw.trail <= 0) {
        fw.trail = 0.03;
        events.push({ type: 'spark', x: fw.x, y: fw.y, color: '#ff7ad9' });
      }
      if (fw.target && !fw.target.finished) {
        const want = Math.atan2(fw.target.y - fw.y, fw.target.x - fw.x);
        const now = Math.atan2(fw.vy, fw.vx);
        const turn = PM.clamp(PM.wrapAngle(want - now), -2.6 * dt, 2.6 * dt);
        const speed = Math.min(560, Math.hypot(fw.vx, fw.vy) + 320 * dt);
        fw.vx = Math.cos(now + turn) * speed;
        fw.vy = Math.sin(now + turn) * speed;
      }
      fw.x += fw.vx * dt;
      fw.y += fw.vy * dt;
      let burst = fw.life <= 0;
      if (!burst) {
        for (const kart of race.karts) {
          if (kart.id === fw.owner || kart.finished) continue;
          const dx = kart.x - fw.x, dy = kart.y - fw.y;
          if (dx * dx + dy * dy < 36 * 36) {
            const result = PM.karts.trySpin(kart, Math.random() < 0.5 ? -1 : 1);
            events.push({
              type: result === 'spun' ? 'spin' : 'blocked',
              kart, x: fw.x, y: fw.y, cause: 'firework',
            });
            burst = true;
            break;
          }
        }
      }
      if (burst) {
        events.push({ type: 'burst', x: fw.x, y: fw.y });
        state.fireworks.splice(i, 1);
      }
    }
  }

  PM.items = { state, reset, rollItem, useItem, stepItems };
})();
