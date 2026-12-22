// race.js: the cup's state machine and bookkeeping.
// States: menu (grid parked behind the title card) → countdown (3-2-1-GO,
// engines revving, no movement) → racing → finished (results board, karts
// cruising to a stop under AI control). Pause overlays any of them.
//
// Progress is the heart of it: each kart's centreline index is unwrapped
// into a continuous counter (laps × N + index), which drives positions,
// lap counting, firework targeting and the finish order from one number.
// Crossing the line is just the counter passing a multiple of N.

'use strict';

(function () {
  function makeRace() {
    const karts = [];
    for (let i = 0; i < PM.KART_COUNT; i++) karts.push(PM.karts.makeKart(i));
    return {
      karts,
      state: 'menu',       // menu | countdown | racing | finished
      paused: false,
      countdown: 0,
      raceTime: 0,
      message: '',
      messageTimer: 0,
      finishOrder: [],     // kart ids in the order they crossed the line
      wrongWayTimer: 0,
      lastCountBeep: 99,
      shotMode: null,      // set by main.js for deterministic screenshots
    };
  }

  // Grid order: player starts 4th — close enough to fight for the win,
  // far enough back that the first corner is busy. Rivals fill around.
  const GRID_ORDER = [1, 2, 3, 0, 4, 5, 6, 7]; // kart id per slot

  function resetRace(race) {
    PM.items.reset();
    race.raceTime = 0;
    race.message = '';
    race.messageTimer = 0;
    race.finishOrder = [];
    race.wrongWayTimer = 0;
    GRID_ORDER.forEach((kartId, slot) => {
      PM.karts.placeOnGrid(race.karts[kartId], slot);
    });
    updatePositions(race);
  }

  function startCountdown(race) {
    resetRace(race);
    race.state = 'countdown';
    race.countdown = 3.6;
    race.lastCountBeep = 99;
  }

  function say(race, message, seconds) {
    race.message = message;
    race.messageTimer = seconds || 2.2;
  }

  // Positions from unwrapped progress; finished karts keep their order.
  function updatePositions(race) {
    const ordered = [...race.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    ordered.forEach((kart, i) => { kart.position = i + 1; });
    return ordered;
  }

  // Refresh one kart's surface + unwrapped progress after it moves.
  // The index delta is taken the short way round the loop, so crossing
  // start/finish (index N-1 → 0) adds a few samples, not minus a lap.
  function updateProgress(race, kart, events) {
    const N = PM.track.count;
    const info = PM.track.surfaceAt(kart.x, kart.y, Math.round(kart.trackIndex));
    kart.surface = info.surface;
    let delta = info.index - kart.trackIndex;
    if (delta > N / 2) delta -= N;
    if (delta < -N / 2) delta += N;
    // Guard against teleport-sized jumps (shouldn't happen, cheap insurance).
    delta = PM.clamp(delta, -40, 40);
    const before = kart.progress;
    kart.progress += delta;
    kart.trackIndex = ((info.index % N) + N) % N;

    // Lap boundaries at progress = 0, N, 2N, 3N (grid starts just below 0).
    const lapBefore = Math.floor(before / N);
    const lapAfter = Math.floor(kart.progress / N);
    if (lapAfter > lapBefore && race.state === 'racing') {
      const lapDone = lapAfter; // laps completed
      if (lapDone >= 1 && lapDone <= PM.TOTAL_LAPS) {
        kart.lapTimes.push(race.raceTime - kart.lapStart);
        kart.lapStart = race.raceTime;
      }
      kart.lap = Math.min(PM.TOTAL_LAPS, lapDone + 1);
      if (lapDone >= PM.TOTAL_LAPS && !kart.finished) {
        kart.finished = true;
        kart.finishTime = race.raceTime;
        race.finishOrder.push(kart.id);
        events.push({ type: 'kartFinished', kart });
        if (kart.isPlayer) {
          race.state = 'finished';
          events.push({ type: 'playerFinished', kart });
        }
      } else if (kart.isPlayer && lapDone === PM.TOTAL_LAPS - 1) {
        say(race, 'FINAL LAP!', 2.4);
        events.push({ type: 'finalLap', kart });
      } else if (kart.isPlayer && lapDone >= 1) {
        say(race, 'LAP ' + kart.lap + ' / ' + PM.TOTAL_LAPS, 1.8);
        events.push({ type: 'lap', kart });
      }
    }
  }

  // Boost pads: driving over one fires a pad boost (with a cooldown so a
  // slow crawl across it doesn't retrigger every frame).
  function checkBoostPads(kart, events) {
    if (kart.padCooldown > 0 || kart.spinTimer > 0) return;
    for (const pad of PM.track.boostPads) {
      const dx = kart.x - pad.x, dy = kart.y - pad.y;
      if (dx * dx + dy * dy < 52 * 52) {
        kart.boostTimer = Math.max(kart.boostTimer, PM.KART.padBoostTime);
        kart.padCooldown = 1.6;
        events.push({ type: 'pad', kart, x: pad.x, y: pad.y });
        return;
      }
    }
  }

  // One simulation step for the whole field. Player input arrives ready-made
  // in karts[0].input (from input.js, or the AI in shot-staging mode).
  function stepRace(race, dt, events) {
    if (race.messageTimer > 0) race.messageTimer -= dt;

    if (race.state === 'countdown') {
      race.countdown -= dt;
      const beep = Math.ceil(race.countdown - 0.6);
      if (beep !== race.lastCountBeep && beep >= 1 && beep <= 3) {
        race.lastCountBeep = beep;
        events.push({ type: 'countBeep' });
      }
      if (race.countdown <= 0.6 && race.lastCountBeep !== 0) {
        race.lastCountBeep = 0;
        events.push({ type: 'goBeep' });
      }
      if (race.countdown <= 0) {
        race.state = 'racing';
        race.raceTime = 0;
        for (const kart of race.karts) kart.lapStart = 0;
        say(race, 'GO!', 0.9);
      }
      return; // karts stay parked until GO
    }

    if (race.state !== 'racing' && race.state !== 'finished') return;
    if (race.state === 'racing') race.raceTime += dt;

    for (const kart of race.karts) {
      // Rivals always drive themselves; after the finish the player kart
      // also cruises under AI so the results board has a living backdrop.
      if (!kart.isPlayer || race.state === 'finished' || race.shotMode) {
        PM.ai.driveAI(kart, race, dt);
      }
      if (kart.input.useItem) {
        const ev = PM.items.useItem(kart, race);
        if (ev) events.push(ev);
        kart.input.useItem = false;
      }
    }

    for (const kart of race.karts) {
      PM.karts.stepKart(kart, dt, events);
      PM.render.emitKartFx(kart, dt);
    }
    for (let i = 0; i < race.karts.length; i++) {
      for (let j = i + 1; j < race.karts.length; j++) {
        PM.karts.collideKarts(race.karts[i], race.karts[j]);
      }
    }
    for (const kart of race.karts) {
      updateProgress(race, kart, events);
      checkBoostPads(kart, events);
    }
    PM.items.stepItems(race, dt, events);
    updatePositions(race);

    // Wrong-way nudge for the player: heading against the track tangent
    // at speed for a sustained moment.
    const player = race.karts[0];
    if (race.state === 'racing' && !race.shotMode) {
      const p = PM.track.centre[Math.round(player.trackIndex) % PM.track.count];
      const dot = Math.cos(player.angle) * p.tx + Math.sin(player.angle) * p.ty;
      if (dot < -0.55 && Math.abs(player.speed) > 90) {
        race.wrongWayTimer += dt;
        if (race.wrongWayTimer > 0.7) say(race, 'WRONG WAY!', 0.8);
      } else {
        race.wrongWayTimer = 0;
      }
    }
  }

  PM.race = { makeRace, resetRace, startCountdown, stepRace, updatePositions, say };
})();
