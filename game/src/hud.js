// hud.js: everything drawn over the world — lap/position/timer, the held
// item slot, speed, the minimap with live dots, countdown numerals, menu and
// results panels, pause/mute badges and the mouse pedals. It also publishes
// the clickable rectangles (buttons, pedals, item slot) to input.js each
// frame, so what you see is exactly what you can click.

'use strict';

(function () {
  const { roundRect, drawItemIcon } = PM.render;

  function panel(ctx, x, y, w, h, alpha) {
    ctx.fillStyle = 'rgba(16,19,31,' + (alpha == null ? 0.78 : alpha) + ')';
    roundRect(ctx, x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,77,0.55)';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 14); ctx.stroke();
  }

  function text(ctx, str, x, y, size, color, align, weight) {
    ctx.font = (weight || 900) + ' ' + size + 'px system-ui, sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, size / 7);
    ctx.strokeStyle = 'rgba(10,10,20,0.8)';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color || '#fff6e3';
    ctx.fillText(str, x, y);
  }

  // Minimap: track outline + alley, dots for every kart (player ringed).
  function drawMinimap(ctx, race, x, y, w, h) {
    panel(ctx, x, y, w, h, 0.72);
    const sx = (wx) => x + 12 + (wx / PM.WORLD_W) * (w - 24);
    const sy = (wy) => y + 12 + (wy / PM.WORLD_H) * (h - 24);
    ctx.strokeStyle = 'rgba(255,246,227,0.85)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    PM.track.centre.forEach((p, i) => {
      if (i === 0) ctx.moveTo(sx(p.x), sy(p.y)); else ctx.lineTo(sx(p.x), sy(p.y));
    });
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,184,77,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    PM.track.alleyPoints.forEach((p, i) => {
      if (i === 0) ctx.moveTo(sx(p.x), sy(p.y)); else ctx.lineTo(sx(p.x), sy(p.y));
    });
    ctx.stroke();
    // Start tick.
    const s0 = PM.track.centre[0];
    ctx.fillStyle = '#ffd94d';
    ctx.fillRect(sx(s0.x) - 3, sy(s0.y) - 3, 6, 6);
    for (const kart of race.karts) {
      ctx.fillStyle = kart.color;
      ctx.strokeStyle = kart.isPlayer ? '#fff6e3' : 'rgba(10,10,20,0.8)';
      ctx.lineWidth = kart.isPlayer ? 2.6 : 1.4;
      ctx.beginPath();
      ctx.arc(sx(kart.x), sy(kart.y), kart.isPlayer ? 6 : 4.6, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    text(ctx, 'LANTERN ALLEY = SHORTCUT', x + w / 2, y + h - 12, 11, '#ffb84d', 'center', 800);
  }

  // The held-item slot: icon + name, or a dim "no item" prompt. Clickable.
  function drawItemSlot(ctx, race, time) {
    const player = race.karts[0];
    const x = PM.VIEW_W - 196, y = 18, w = 178, h = 86;
    panel(ctx, x, y, w, h, 0.82);
    text(ctx, 'ITEM  [SPACE]', x + w / 2, y + 16, 13, '#ffb84d', 'center', 800);
    if (player.item) {
      const pulse = 1 + Math.sin(time * 5) * 0.06;
      drawItemIcon(ctx, player.item, x + 42, y + 54, 1.25 * pulse);
      const info = PM.ITEMS[player.item];
      text(ctx, info.short, x + 70, y + 46, 18.5, info.color, 'left');
      text(ctx, info.name, x + 70, y + 70, 12.5, '#fff6e3', 'left', 700);
    } else {
      ctx.globalAlpha = 0.45;
      text(ctx, '— empty —', x + w / 2, y + 52, 19, '#fff6e3', 'center', 800);
      ctx.globalAlpha = 1;
      text(ctx, 'grab a ? basket', x + w / 2, y + 74, 12.5, '#cfd6ff', 'center', 700);
    }
    return { x, y, w, h };
  }

  // Mouse pedals: steering left, gas/brake/drift right. Always visible so
  // mouse players discover them; keyboard players can ignore them.
  function drawPedals(ctx, race) {
    const zones = [];
    const btn = (x, y, w, h, label, role, color) => {
      ctx.fillStyle = 'rgba(16,19,31,0.62)';
      roundRect(ctx, x, y, w, h, 16); ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      roundRect(ctx, x, y, w, h, 16); ctx.stroke();
      text(ctx, label, x + w / 2, y + h / 2, 17, '#fff6e3', 'center', 900);
      zones.push({ x, y, w, h, role });
    };
    btn(22, PM.VIEW_H - 118, 84, 96, '◀', 'left', 'rgba(255,246,227,0.6)');
    btn(118, PM.VIEW_H - 118, 84, 96, '▶', 'right', 'rgba(255,246,227,0.6)');
    btn(PM.VIEW_W - 118, PM.VIEW_H - 196, 96, 84, 'DRIFT', 'drift', 'rgba(255,122,217,0.8)');
    btn(PM.VIEW_W - 118, PM.VIEW_H - 102, 96, 80, 'GAS', 'gas', 'rgba(55,214,122,0.85)');
    btn(PM.VIEW_W - 226, PM.VIEW_H - 102, 96, 80, 'BRAKE', 'brake', 'rgba(255,90,60,0.85)');
    return zones;
  }

  // Live standings strip (left edge): coloured chips in race order.
  function drawStandings(ctx, race) {
    const x = 18, y = 128;
    panel(ctx, x, y, 158, 8 * 27 + 16, 0.66);
    const ordered = [...race.karts].sort((a, b) => a.position - b.position);
    ordered.forEach((kart, i) => {
      const cy = y + 22 + i * 27;
      text(ctx, String(i + 1), x + 16, cy, 16, kart.isPlayer ? '#ffd94d' : '#cfd6ff', 'center');
      ctx.fillStyle = kart.color;
      ctx.strokeStyle = 'rgba(10,10,20,0.8)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x + 40, cy, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      text(ctx, kart.name, x + 56, cy, 16,
        kart.isPlayer ? '#ffd94d' : '#fff6e3', 'left', kart.isPlayer ? 900 : 700);
      if (kart.finished) text(ctx, 'FIN', x + 146, cy, 12, '#37d67a', 'right', 900);
    });
  }

  function drawRaceHud(ctx, race, time) {
    const player = race.karts[0];
    // Top-left: lap + position + clock.
    panel(ctx, 18, 18, 300, 96, 0.82);
    text(ctx, 'LAP ' + Math.min(player.lap, PM.TOTAL_LAPS) + '/' + PM.TOTAL_LAPS,
      36, 46, 34, '#fff6e3', 'left');
    text(ctx, PM.ordinal(player.position) + ' / ' + PM.KART_COUNT,
      300, 46, 34, player.position === 1 ? '#ffd94d' : '#57c8ff', 'right');
    text(ctx, 'TIME ' + PM.formatTime(race.raceTime), 36, 88, 19, '#cfd6ff', 'left', 800);
    const best = player.lapTimes.length ? Math.min(...player.lapTimes) : null;
    text(ctx, best ? 'BEST ' + PM.formatTime(best) : 'BEST --:--.-',
      300, 88, 19, '#ffb84d', 'right', 800);

    const slot = drawItemSlot(ctx, race, time);
    drawMinimap(ctx, race, PM.VIEW_W - 268, 118, 250, 188);
    drawStandings(ctx, race);

    // Speedometer, bottom centre.
    const kmh = Math.round(Math.abs(player.speed) * 0.36);
    panel(ctx, PM.VIEW_W / 2 - 92, PM.VIEW_H - 84, 184, 64, 0.78);
    text(ctx, String(kmh), PM.VIEW_W / 2 - 12, PM.VIEW_H - 52, 40,
      player.boostTimer > 0 ? '#ffb84d' : '#fff6e3', 'right');
    text(ctx, 'km/h', PM.VIEW_W / 2 + 2, PM.VIEW_H - 44, 17, '#cfd6ff', 'left', 800);
    if (player.drifting) {
      const charged = player.driftTime >= PM.KART.driftChargeTime;
      text(ctx, charged ? 'DRIFT BOOST READY!' : 'DRIFTING…',
        PM.VIEW_W / 2, PM.VIEW_H - 104, 19, charged ? '#ffb84d' : '#ff7ad9', 'center');
    } else if (player.boostTimer > 0) {
      text(ctx, 'BOOST!', PM.VIEW_W / 2, PM.VIEW_H - 104, 19, '#ffb84d', 'center');
    }

    // Transient centre message (Final lap! Wrong way! …).
    if (race.message && race.messageTimer > 0) {
      const a = PM.clamp(race.messageTimer, 0, 1);
      ctx.globalAlpha = a;
      text(ctx, race.message, PM.VIEW_W / 2, 150, 44, '#ffd94d', 'center');
      ctx.globalAlpha = 1;
    }

    // Controls reminder + mute state, small at the very bottom.
    text(ctx, 'WASD/arrows drive · SHIFT drift · SPACE item · P pause · M mute · R restart',
      PM.VIEW_W / 2, PM.VIEW_H - 10, 13.5, 'rgba(255,246,227,0.85)', 'center', 700);
    if (PM.audio.isMuted()) {
      text(ctx, 'MUTED (M)', PM.VIEW_W - 24, PM.VIEW_H - 222, 15, '#ff7a59', 'right', 900);
    }
    const zones = drawPedals(ctx, race);
    PM.input.setPedals(zones, slot);
  }

  // Countdown numerals with a scale-pop as each second lands.
  function drawCountdown(ctx, race) {
    const t = race.countdown; // 3.6 → 0
    let label, color = '#fff6e3';
    if (t > 0.6) label = String(Math.ceil(t - 0.6));
    else { label = 'GO!'; color = '#37d67a'; }
    const frac = t > 0.6 ? (t - 0.6) % 1 : 1;
    const scale = 1 + (1 - frac) * 0.35;
    ctx.save();
    ctx.translate(PM.VIEW_W / 2, PM.VIEW_H / 2 - 185);
    ctx.scale(scale, scale);
    text(ctx, label, 0, 0, label === 'GO!' ? 120 : 150, color, 'center');
    ctx.restore();
    text(ctx, 'PASAR MALAM GP — 3 laps · 8 karts · lantern alley cuts the hairpin',
      PM.VIEW_W / 2, PM.VIEW_H / 2 - 92, 21, '#ffd94d', 'center', 800);
  }

  function drawMenu(ctx, race, time) {
    // Dim the grid behind the title card.
    ctx.fillStyle = 'rgba(10,12,28,0.45)';
    ctx.fillRect(0, 0, PM.VIEW_W, PM.VIEW_H);
    const w = 760, h = 520;
    const x = (PM.VIEW_W - w) / 2, y = (PM.VIEW_H - h) / 2 - 16;
    panel(ctx, x, y, w, h, 0.92);
    // Lantern row across the card top.
    for (let i = 0; i < 9; i++) {
      const lx = x + 60 + i * ((w - 120) / 8);
      const ly = y + 44 + Math.sin(time * 2 + i) * 4;
      ctx.fillStyle = PM.PALETTE.lantern[i % PM.PALETTE.lantern.length];
      ctx.beginPath(); ctx.ellipse(lx, ly, 13, 16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,246,220,0.9)';
      ctx.beginPath(); ctx.ellipse(lx - 3, ly - 4, 4.5, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    text(ctx, 'PASAR MALAM GP', PM.VIEW_W / 2, y + 118, 64, '#ffd94d', 'center');
    text(ctx, '— Lantern Kart Cup —', PM.VIEW_W / 2, y + 164, 27, '#ff7ad9', 'center', 800);
    const lines = [
      'Eight karts, three laps through the night market.',
      'Grab ? baskets for Sambal Boosts, coconut shields,',
      'banana peels and homing Kembang Api fireworks.',
      'Drift the corners (SHIFT) to bank a mini-boost,',
      'and try the lantern alley — it cuts the hairpin!',
    ];
    lines.forEach((line, i) =>
      text(ctx, line, PM.VIEW_W / 2, y + 212 + i * 31, 20.5, '#fff6e3', 'center', 700));
    // Item legend with real icons.
    const kinds = ['sambal', 'shield', 'peel', 'firework'];
    kinds.forEach((kind, i) => {
      const lx = x + 120 + i * 175;
      drawItemIcon(ctx, kind, lx, y + 392, 1.35);
      text(ctx, PM.ITEMS[kind].short, lx, y + 428, 15, PM.ITEMS[kind].color, 'center', 900);
    });
    // Start button (also Enter / Space).
    const bw = 300, bh = 62;
    const bx = PM.VIEW_W / 2 - bw / 2, by = y + h - 84;
    ctx.fillStyle = '#c9403d';
    roundRect(ctx, bx, by, bw, bh, 16); ctx.fill();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    roundRect(ctx, bx, by, bw, bh, 16); ctx.stroke();
    text(ctx, 'START RACE', PM.VIEW_W / 2, by + bh / 2, 29, '#fff6e3', 'center');
    text(ctx, 'WASD / arrows · SHIFT drift · SPACE item · mouse pedals work too',
      PM.VIEW_W / 2, y + h + 30, 16, '#cfd6ff', 'center', 700);
    PM.input.setButtons([{ x: bx, y: by, w: bw, h: bh, action: 'start' }]);
  }

  function drawResults(ctx, race, time) {
    ctx.fillStyle = 'rgba(10,12,28,0.42)';
    ctx.fillRect(0, 0, PM.VIEW_W, PM.VIEW_H);
    const player = race.karts[0];
    const w = 620, h = 612;
    const x = (PM.VIEW_W - w) / 2, y = (PM.VIEW_H - h) / 2 - 6;
    panel(ctx, x, y, w, h, 0.93);
    const headline = player.position === 1
      ? 'YOU WIN THE LANTERN CUP!'
      : 'You finished ' + PM.ordinal(player.position);
    text(ctx, headline, PM.VIEW_W / 2, y + 52, 40,
      player.position === 1 ? '#ffd94d' : '#fff6e3', 'center');
    // Podium blocks for the top three.
    const ordered = [...race.karts].sort((a, b) => a.position - b.position);
    const podium = [ordered[1], ordered[0], ordered[2]];
    const heights = [64, 96, 48];
    const places = [2, 1, 3];
    podium.forEach((kart, i) => {
      if (!kart) return;
      const bw = 118;
      const bx = PM.VIEW_W / 2 - bw * 1.5 + i * bw + (i - 1) * 8;
      const by = y + 254 - heights[i];
      ctx.fillStyle = ['#c0c8d8', '#ffd94d', '#e08a4e'][i];
      roundRect(ctx, bx, by, bw, heights[i], 8); ctx.fill();
      text(ctx, String(places[i]), bx + bw / 2, by + heights[i] / 2, 36, '#14161f', 'center');
      ctx.fillStyle = kart.color;
      ctx.strokeStyle = 'rgba(10,10,20,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(bx + bw / 2, by - 34, 17, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      text(ctx, kart.name, bx + bw / 2, by - 66, 19,
        kart.isPlayer ? '#ffd94d' : '#fff6e3', 'center');
    });
    // Full classification with finish times / gaps.
    ordered.forEach((kart, i) => {
      const cy = y + 292 + i * 26;
      text(ctx, String(i + 1) + '.', x + 84, cy, 18, '#cfd6ff', 'right');
      ctx.fillStyle = kart.color;
      ctx.beginPath(); ctx.arc(x + 112, cy, 8, 0, Math.PI * 2); ctx.fill();
      text(ctx, kart.name, x + 132, cy, 18,
        kart.isPlayer ? '#ffd94d' : '#fff6e3', 'left', kart.isPlayer ? 900 : 700);
      const when = kart.finishTime != null
        ? PM.formatTime(kart.finishTime)
        : '+' + ((ordered[0].progress - kart.progress) / PM.track.count).toFixed(2) + ' lap';
      text(ctx, when, x + w - 84, cy, 18, '#cfd6ff', 'right', 800);
    });
    // Player lap times.
    const laps = player.lapTimes.map((t, i) => 'L' + (i + 1) + ' ' + PM.formatTime(t)).join('   ');
    if (laps) text(ctx, laps, PM.VIEW_W / 2, y + h - 92, 17, '#ffb84d', 'center', 800);
    // Race-again button (also R / Enter).
    const bw = 300, bh = 56;
    const bx = PM.VIEW_W / 2 - bw / 2, by = y + h - 62;
    ctx.fillStyle = '#1e7a6e';
    roundRect(ctx, bx, by, bw, bh, 15); ctx.fill();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    roundRect(ctx, bx, by, bw, bh, 15); ctx.stroke();
    text(ctx, 'RACE AGAIN (R)', PM.VIEW_W / 2, by + bh / 2, 25, '#fff6e3', 'center');
    PM.input.setButtons([{ x: bx, y: by, w: bw, h: bh, action: 'restart' }]);
  }

  function drawPaused(ctx) {
    ctx.fillStyle = 'rgba(10,12,28,0.55)';
    ctx.fillRect(0, 0, PM.VIEW_W, PM.VIEW_H);
    text(ctx, 'PAUSED', PM.VIEW_W / 2, PM.VIEW_H / 2 - 30, 72, '#ffd94d', 'center');
    text(ctx, 'P / Esc to resume · R to restart · M to mute',
      PM.VIEW_W / 2, PM.VIEW_H / 2 + 34, 22, '#fff6e3', 'center', 800);
  }

  PM.hud = { drawRaceHud, drawCountdown, drawMenu, drawResults, drawPaused, text, panel };
})();
