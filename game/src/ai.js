// ai.js: the seven rival drivers.
// Each rival steers toward a point a little way up the centreline (further
// ahead the faster it goes), brakes for curvature it can see coming, drifts
// the fast corners, and occasionally fires whatever item it picked up.
// Skill scales top speed and cornering bravery; a gentle rubber-band keeps
// the pack honest — rivals far behind get a small tailwind, leaders a small
// headwind — but never enough to feel rigged: a clean player lap still wins.

'use strict';

(function () {
  // Fill kart.input for one frame. `race` gives positions and the player's
  // progress for rubber-banding; `dt` drives the wander and item timers.
  function driveAI(kart, race, dt) {
    const input = kart.input;
    const track = PM.track;
    const N = track.count;

    // A slow lateral wander so rivals don't run in a perfect single file,
    // plus a nudge away from any kart directly alongside.
    kart.aiWander += dt * 0.35;
    let lateral = Math.sin(kart.aiWander + kart.id * 1.7) * 30;
    for (const other of race.karts) {
      if (other === kart) continue;
      const dx = other.x - kart.x, dy = other.y - kart.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 70 * 70 && d2 > 1) {
        const side = Math.sign(-dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle)) || 1;
        lateral -= side * 26;
      }
    }
    kart.aiOffset = PM.lerp(kart.aiOffset, PM.clamp(lateral, -52, 52), 1 - Math.exp(-1.6 * dt));

    // Aim point: lookahead grows with speed so steering stays smooth.
    const speed = Math.max(0, kart.speed);
    const look = Math.round(16 + speed * 0.055);
    const aimIndex = Math.round(kart.trackIndex) + look;
    const aim = track.pointAt(aimIndex, kart.aiOffset);
    const toAim = Math.atan2(aim.y - kart.y, aim.x - kart.x);
    const headingError = PM.wrapAngle(toAim - kart.angle);
    input.steer = PM.clamp(headingError * 2.1, -1, 1);

    // Corner speed from the sharpest curvature in the next stretch.
    let worstCurve = 0;
    for (let o = 6; o < 46; o += 5) {
      const c = track.centre[((Math.round(kart.trackIndex) + o) % N + N) % N].curve;
      if (c > worstCurve) worstCurve = c;
    }
    const bravery = 0.82 + kart.skill * 0.30;
    let targetSpeed = PM.KART.maxSpeed * kart.skill *
      PM.clamp(1.18 - worstCurve * 0.95 * (2 - bravery), 0.42, 1);

    // Mild rubber-banding around the player's progress.
    const player = race.karts[0];
    const gap = (player.progress - kart.progress) / N; // in laps
    targetSpeed *= PM.clamp(1 + gap * 0.16, 0.94, 1.07);

    // On the cobbles or the grass, respect the surface cap a little early.
    if (kart.surface === 'alley') targetSpeed = Math.min(targetSpeed, PM.KART.alleyCap + 30);
    if (kart.surface === 'off') targetSpeed = Math.min(targetSpeed, 240);

    if (speed < targetSpeed - 12) {
      input.throttle = 1; input.brake = 0;
    } else if (speed > targetSpeed + 55) {
      input.throttle = 0; input.brake = 0.75;
    } else {
      input.throttle = 0.55; input.brake = 0;
    }

    // Drift the committed corners: big steering at speed for a while, then
    // release on the straight to collect the mini-boost, like a player.
    const wantDrift = Math.abs(headingError) > 0.42 && speed > 265 && worstCurve > 0.30;
    input.drift = wantDrift || (kart.drifting && Math.abs(headingError) > 0.18 && speed > 210);

    // Items: fire after a short think, with judgement per kind — boosts on
    // straights, peels when someone is close behind, fireworks when a rival
    // is in range ahead, shields whenever trouble feels near.
    input.useItem = false;
    if (kart.item && race.state === 'racing') {
      kart.itemCooldown -= dt;
      if (kart.itemCooldown <= 0) {
        let fire = false;
        if (kart.item === 'sambal') fire = worstCurve < 0.35 && speed > 200;
        else if (kart.item === 'shield') fire = Math.random() < dt * 0.25;
        else if (kart.item === 'peel') {
          fire = race.karts.some((o) => o !== kart &&
            o.progress < kart.progress && kart.progress - o.progress < N * 0.05);
        } else if (kart.item === 'firework') {
          fire = race.karts.some((o) => o !== kart &&
            o.progress > kart.progress && o.progress - kart.progress < N * 0.16);
        }
        if (fire) {
          input.useItem = true;
          kart.itemCooldown = 1.5 + Math.random() * 2;
        }
      }
    }
  }

  PM.ai = { driveAI };
})();
