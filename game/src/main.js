// main.js: boot, the frame loop, camera, event fan-out (sound + particles),
// and deterministic screenshot staging (?shot=cover|grid|item|finish).
//
// The camera follows the player with a lookahead in the direction of travel
// and a speed-sensitive zoom: pulled in for the grid, breathing out on the
// straights so the next corner and the pack stay readable. Simulation runs
// on a fixed 120 Hz step decoupled from the display refresh, so handling is
// identical on 60 Hz and 144 Hz screens.

'use strict';

(function () {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  canvas.width = PM.VIEW_W;
  canvas.height = PM.VIEW_H;

  const race = PM.race.makeRace();
  PM.race.resetRace(race);
  PM.input.attach(canvas);

  const cam = { x: race.karts[0].x, y: race.karts[0].y, zoom: 1.0 };
  let time = 0;
  let lastTimestamp = null;
  let accumulator = 0;
  const STEP = 1 / 120;

  // Where the player kart is on screen (for mouse steer-toward-pointer).
  function playerScreenPos() {
    const p = race.karts[0];
    return {
      x: PM.VIEW_W / 2 + (p.x - cam.x) * cam.zoom,
      y: PM.VIEW_H / 2 + (p.y - cam.y) * cam.zoom,
    };
  }

  // Turn simulation events into sound and particles. Only sounds near the
  // player are played at full presence; distant rival chaos stays visual.
  function handleEvents(events) {
    const player = race.karts[0];
    const nearPlayer = (ev) => {
      if (ev.kart) return ev.kart.isPlayer ||
        Math.hypot(ev.kart.x - player.x, ev.kart.y - player.y) < 620;
      if (ev.x != null) return Math.hypot(ev.x - player.x, ev.y - player.y) < 700;
      return true;
    };
    for (const ev of events) {
      switch (ev.type) {
        case 'pickup':
          PM.render.burstFx(ev.x, ev.y, '#ffd94d', 12, 150);
          if (ev.kart.isPlayer) PM.audio.sfx.pickup();
          break;
        case 'sambal':
          if (nearPlayer(ev)) PM.audio.sfx.boost();
          break;
        case 'pad':
          if (nearPlayer(ev)) PM.audio.sfx.pad();
          break;
        case 'driftBoost':
          if (ev.kart.isPlayer) PM.audio.sfx.driftBoost();
          break;
        case 'shieldUp':
          if (nearPlayer(ev)) PM.audio.sfx.shieldUp();
          break;
        case 'peelDrop':
          if (nearPlayer(ev)) PM.audio.sfx.peelDrop();
          break;
        case 'fireworkLaunch':
          if (nearPlayer(ev)) PM.audio.sfx.launch();
          break;
        case 'burst':
          PM.render.burstFx(ev.x, ev.y, '#ff7ad9', 26, 300);
          PM.render.burstFx(ev.x, ev.y, '#ffd94d', 16, 210);
          if (nearPlayer(ev)) PM.audio.sfx.burst();
          break;
        case 'spark':
          PM.render.spawnParticle(ev.x, ev.y,
            (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60,
            0.4, 3, ev.color || '#ffd94d', 1.2);
          break;
        case 'spin':
          PM.render.burstFx(ev.x, ev.y, '#fff6e3', 14, 190);
          if (nearPlayer(ev)) PM.audio.sfx.spin();
          if (ev.kart.isPlayer) PM.race.say(race, 'SPUN OUT!', 1.4);
          break;
        case 'blocked':
          PM.render.burstFx(ev.x, ev.y, '#57c8ff', 14, 200);
          if (nearPlayer(ev)) PM.audio.sfx.blocked();
          if (ev.kart.isPlayer) PM.race.say(race, 'SHIELD SAVED YOU!', 1.4);
          break;
        case 'countBeep': PM.audio.sfx.countBeep(); break;
        case 'goBeep': PM.audio.sfx.goBeep(); break;
        case 'lap':
        case 'finalLap':
          PM.audio.sfx.lap();
          break;
        case 'playerFinished':
          PM.audio.sfx.fanfare();
          PM.audio.stopMusic();
          break;
        default:
          break;
      }
    }
  }

  // Global keys + button clicks, by state.
  function handleControls() {
    if (PM.input.pressed('KeyM')) PM.audio.toggleMute();
    const clicked = PM.input.clickedButton();
    if (race.state === 'menu') {
      if (clicked === 'start' || PM.input.pressed('Enter') || PM.input.pressed('Space')) {
        PM.audio.unlock();
        PM.race.startCountdown(race);
        PM.audio.startMusic();
      }
    } else if (race.state === 'finished') {
      if (clicked === 'restart' || PM.input.pressed('KeyR') || PM.input.pressed('Enter')) {
        PM.race.startCountdown(race);
        PM.audio.startMusic();
      }
    } else {
      if (PM.input.pressed('KeyP') || PM.input.pressed('Escape')) {
        race.paused = !race.paused;
      }
      if (PM.input.pressed('KeyR')) {
        race.paused = false;
        PM.race.startCountdown(race);
        PM.audio.startMusic();
      }
    }
    if (race.state === 'racing' || race.state === 'countdown') {
      PM.input.setButtons([]);
    }
  }

  function updateCamera(dt) {
    const player = race.karts[0];
    // Look ahead along velocity so corners arrive with warning.
    const lookX = player.x + player.vx * 0.42;
    const lookY = player.y + player.vy * 0.42;
    const k = 1 - Math.exp(-4.2 * dt);
    cam.x = PM.lerp(cam.x, lookX, k);
    cam.y = PM.lerp(cam.y, lookY, k);
    const speedRatio = PM.clamp(Math.abs(player.speed) / PM.KART.boostSpeed, 0, 1);
    const targetZoom = race.state === 'menu' ? 0.92 : 1.06 - speedRatio * 0.20;
    cam.zoom = PM.lerp(cam.zoom, targetZoom, 1 - Math.exp(-1.8 * dt));
    // Keep the view mostly inside the market.
    const halfW = PM.VIEW_W / 2 / cam.zoom;
    const halfH = PM.VIEW_H / 2 / cam.zoom;
    cam.x = PM.clamp(cam.x, halfW - 130, PM.WORLD_W - halfW + 130);
    cam.y = PM.clamp(cam.y, halfH - 130, PM.WORLD_H - halfH + 130);
  }

  function frame(timestamp) {
    requestAnimationFrame(frame);
    if (lastTimestamp == null) lastTimestamp = timestamp;
    let dt = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;
    time += dt;

    handleControls();

    if (!race.paused) {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= STEP && guard++ < 24) {
        accumulator -= STEP;
        if (race.state === 'racing' && !race.shotMode) {
          race.karts[0].input = PM.input.playerInput(playerScreenPos());
        }
        const events = [];
        PM.race.stepRace(race, STEP, events);
        handleEvents(events);
      }
      PM.render.stepParticles(dt);
      updateCamera(dt);
    }

    PM.audio.setEngine(
      PM.clamp(Math.abs(race.karts[0].speed) / PM.KART.boostSpeed, 0, 1),
      (race.state === 'racing' || race.state === 'countdown') && !race.paused);

    PM.render.drawWorld(ctx, race, cam, time);
    if (race.state === 'menu') {
      PM.hud.drawMenu(ctx, race, time);
    } else {
      PM.hud.drawRaceHud(ctx, race, time);
      if (race.state === 'countdown') PM.hud.drawCountdown(ctx, race);
      if (race.state === 'finished') PM.hud.drawResults(ctx, race, time);
    }
    if (race.paused) PM.hud.drawPaused(ctx);
    PM.input.endFrame();
  }

  // --- Screenshot staging --------------------------------------------------
  // ?shot=cover|grid|item|finish builds a genuine race moment and simulates
  // it forward with the AI driving everyone (player included), then freezes
  // on a lively frame. Nothing is composited: the pixels are the game.
  function stageShot(name) {
    race.shotMode = name;
    PM.race.startCountdown(race);
    race.state = 'racing';
    race.countdown = 0;

    // Teleport the field to a centreline index, staggered like a real pack,
    // already at racing speed, then let the simulation settle it.
    function placePack(centreIndex, spread, playerOffset) {
      race.karts.forEach((kart, i) => {
        const back = (i - 3.5) * spread + (kart.isPlayer ? playerOffset : 0);
        const idx = Math.round(centreIndex + back);
        const lat = ((i * 37) % 5 - 2) * 26;
        const p = PM.track.pointAt(idx, lat);
        kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
        kart.vx = Math.cos(p.angle) * 360;
        kart.vy = Math.sin(p.angle) * 360;
        kart.trackIndex = ((idx % PM.track.count) + PM.track.count) % PM.track.count;
        kart.progress = PM.track.count + kart.trackIndex; // lap 2
        kart.lap = 2;
        kart.lapStart = 0;
      });
      race.raceTime = 17.4;
      race.karts[0].lapTimes = [15.9];
      PM.race.updatePositions(race);
    }

    function simulate(seconds) {
      const steps = Math.round(seconds / STEP);
      for (let s = 0; s < steps; s++) {
        const events = [];
        PM.race.stepRace(race, STEP, events);
        // Particles only; no audio in a headless still.
        for (const ev of events) {
          if (ev.type === 'burst') PM.render.burstFx(ev.x, ev.y, '#ff7ad9', 22, 280);
          if (ev.type === 'spark') {
            PM.render.spawnParticle(ev.x, ev.y, 0, 0, 0.4, 3, '#ff7ad9', 1.2);
          }
          if (ev.type === 'pickup') PM.render.burstFx(ev.x, ev.y, '#ffd94d', 10, 140);
        }
        if (s % 2 === 0) PM.render.stepParticles(STEP * 2);
      }
      time += seconds;
    }

    if (name === 'grid') {
      PM.race.resetRace(race);
      race.state = 'countdown';
      race.countdown = 2.35; // shows "2" over the full grid
      race.raceTime = 0;
      // Slight revving shuffle: nudge karts a touch so the grid feels alive.
      race.karts.forEach((kart, i) => { kart.steerVis = (i % 3 - 1) * 0.3; });
    } else if (name === 'cover') {
      // Mid-race on the northern esses: player boosting through the pack
      // with a firework in hand, item boxes and lanterns in frame.
      placePack(252, 10, 12);
      const player = race.karts[0];
      player.item = 'firework';
      player.boostTimer = 1.1;
      player.drifting = true;
      player.driftTime = 1.0;
      PM.race.say(race, 'LAP 2 / 3', 2.0);
      simulate(0.55);
      player.item = 'firework'; // guarantee the HUD slot reads in the shot
      if (player.boostTimer < 0.5) player.boostTimer = 0.9;
    } else if (name === 'item') {
      // Item chaos: shield bubble up on the player, a firework inbound on
      // the kart ahead, a peel on the tarmac behind.
      placePack(512, 8, 2);
      const player = race.karts[0];
      player.shieldTimer = 5.5;
      player.item = 'sambal';
      const ahead = [...race.karts]
        .filter((k) => k.progress > player.progress)
        .sort((a, b) => a.progress - b.progress)[0] || race.karts[1];
      PM.items.state.fireworks.push({
        x: player.x + Math.cos(player.angle) * 30,
        y: player.y + Math.sin(player.angle) * 30,
        vx: Math.cos(player.angle) * 430,
        vy: Math.sin(player.angle) * 430,
        owner: 0, target: ahead, life: 5, trail: 0,
      });
      PM.items.state.peels.push({
        x: player.x - Math.cos(player.angle) * 88 - Math.sin(player.angle) * 34,
        y: player.y - Math.sin(player.angle) * 88 + Math.cos(player.angle) * 34,
        owner: 0, armTimer: 0, wobble: 1,
      });
      simulate(0.32);
      player.shieldTimer = Math.max(player.shieldTimer, 4.5);
      player.item = 'sambal';
    } else if (name === 'finish') {
      // Just crossed the line in 1st: results board over the home straight.
      placePack(6, 10, 14);
      race.raceTime = 46.8;
      const player = race.karts[0];
      player.lap = 3;
      player.lapTimes = [15.9, 15.1, 15.8];
      player.finished = true;
      player.finishTime = 46.8;
      player.progress = PM.track.count * 3 + 12;
      race.finishOrder = [0];
      // Two rivals home shortly after, the rest still racing.
      const rivals = race.karts.slice(1).sort((a, b) => b.progress - a.progress);
      rivals[0].finished = true; rivals[0].finishTime = 48.2; rivals[0].progress = PM.track.count * 3 + 5;
      rivals[1].finished = true; rivals[1].finishTime = 49.6; rivals[1].progress = PM.track.count * 3 + 2;
      // The rest are on their final lap, a few seconds from the line.
      rivals.slice(2).forEach((kart, i) => {
        kart.progress = PM.track.count * 2 + 718 - i * 9;
        kart.lap = 3;
      });
      race.state = 'finished';
      PM.race.updatePositions(race);
      simulate(0.8);
      race.state = 'finished';
      PM.race.updatePositions(race);
    }

    // Frame the player exactly as gameplay would, then hold still.
    const player = race.karts[0];
    cam.x = player.x + player.vx * 0.30;
    cam.y = player.y + player.vy * 0.30;
    cam.zoom = name === 'grid' ? 0.88 : 0.94;
    const halfW = PM.VIEW_W / 2 / cam.zoom;
    const halfH = PM.VIEW_H / 2 / cam.zoom;
    cam.x = PM.clamp(cam.x, halfW - 130, PM.WORLD_W - halfW + 130);
    cam.y = PM.clamp(cam.y, halfH - 130, PM.WORLD_H - halfH + 130);
  }

  const shot = new URLSearchParams(window.location.search).get('shot');
  if (shot) stageShot(shot);

  requestAnimationFrame(frame);
})();
