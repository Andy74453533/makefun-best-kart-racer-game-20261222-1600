// render.js: drawing the pasar malam.
// The scenery that never moves — ground, stalls with striped awnings, palms,
// the ferris wheel, lantern strings, kerbs, asphalt, the alley cobbles, the
// start banner — is painted once onto an offscreen canvas the size of the
// world. Each frame then blits the camera's slice of it and draws only the
// living things on top: item boxes, peels, fireworks, particles and karts.
// That keeps 60fps trivial and makes the market feel dense for free.

'use strict';

(function () {
  const track = PM.track;
  let staticLayer = null;
  const particles = [];

  // --- small drawing helpers ----------------------------------------------
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function strokeCentreline(ctx, width, style, dash) {
    ctx.beginPath();
    const pts = track.centre;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // --- scenery pieces -------------------------------------------------------
  function drawStall(ctx, rng, x, y, angle) {
    // A food stall seen from above: counter box, striped awning, warm glow,
    // a couple of stools and crates. Colours rotate through market fabrics.
    const fabrics = [['#c9403d', '#f3ead8'], ['#1e7a6e', '#f3ead8'],
                     ['#e08a1e', '#7a2e0e'], ['#5b4bc4', '#ffd94d']];
    const [a, b] = fabrics[Math.floor(rng() * fabrics.length)];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 95);
    glow.addColorStop(0, 'rgba(255,190,90,0.30)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-95, -95, 190, 190);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, -44, -26, 92, 58, 6); ctx.fill();
    ctx.fillStyle = '#6e4a2f';
    roundRect(ctx, -46, -30, 92, 58, 6); ctx.fill();
    // Awning stripes.
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? a : b;
      ctx.fillRect(-46 + i * 15.4, -30, 15.4, 34);
    }
    ctx.fillStyle = 'rgba(255,220,150,0.9)';
    ctx.fillRect(-46, 2, 92, 5); // lit counter edge
    // Goods on the counter: little bright piles.
    const goods = ['#ffb84d', '#ff5a3c', '#37d67a', '#ffd94d', '#ff7ad9'];
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = goods[Math.floor(rng() * goods.length)];
      ctx.beginPath();
      ctx.arc(-36 + i * 12, 14 + (i % 2) * 6, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Stools and a crate out front.
    ctx.fillStyle = '#3f6ea5';
    [-28, -6, 16].forEach((sx) => { ctx.beginPath(); ctx.arc(sx, 40, 6, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = '#8a6238';
    ctx.fillRect(34, 30, 16, 16);
    ctx.restore();
  }

  function drawPalm(ctx, rng, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.ellipse(10, 12, 34, 20, 0.4, 0, Math.PI * 2); ctx.fill();
    const fronds = 9;
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * Math.PI * 2 + rng() * 0.3;
      const len = 44 + rng() * 18;
      ctx.strokeStyle = i % 2 ? '#1f7a4d' : '#27945e';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(
        Math.cos(a) * len * 0.6, Math.sin(a) * len * 0.6,
        Math.cos(a) * len, Math.sin(a) * len + 10);
      ctx.stroke();
    }
    ctx.fillStyle = '#6e4a2f';
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a6238';
    [[-6, 4], [6, 5], [0, -6]].forEach(([cx, cy]) => {
      ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }

  function drawFerrisWheel(ctx, cx, cy, r) {
    // Silhouette against the infield: rim, spokes, lit cabins, support legs.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(20,24,48,0.9)';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, r * 0.95); ctx.lineTo(0, 0);
    ctx.moveTo(r * 0.55, r * 0.95); ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.strokeStyle = '#232a52';
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2); ctx.stroke();
    const cabinColors = PM.PALETTE.lantern;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      ctx.strokeStyle = 'rgba(35,42,82,0.85)';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = cabinColors[i % cabinColors.length];
      roundRect(ctx, x - 13, y - 4, 26, 20, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,0.95)';
      ctx.fillRect(x - 8, y + 1, 16, 7);
    }
    // Rim bulbs.
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      ctx.fillStyle = cabinColors[i % cabinColors.length];
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawLanternString(ctx, rng, x1, y1, x2, y2) {
    // A sagging catenary-ish string of glowing paper lanterns.
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const count = Math.max(4, Math.floor(dist / 46));
    ctx.strokeStyle = 'rgba(10,10,20,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = PM.lerp(x1, x2, t);
      const y = PM.lerp(y1, y2, t) + Math.sin(t * Math.PI) * dist * 0.07;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const x = PM.lerp(x1, x2, t);
      const y = PM.lerp(y1, y2, t) + Math.sin(t * Math.PI) * dist * 0.07;
      const color = PM.PALETTE.lantern[Math.floor(rng() * PM.PALETTE.lantern.length)];
      const glow = ctx.createRadialGradient(x, y + 9, 2, x, y + 9, 26);
      glow.addColorStop(0, color + 'cc');
      glow.addColorStop(1, color + '00');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y + 9, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(x, y + 9, 8, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,246,220,0.9)';
      ctx.beginPath(); ctx.ellipse(x - 2, y + 6, 3, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Is a point clear of the asphalt and the alley (for placing scenery)?
  function clearOfRoad(x, y, margin) {
    const near = track.nearestIndex(x, y);
    const p = track.centre[near];
    if (Math.hypot(p.x - x, p.y - y) < track.halfWidth + margin) return false;
    for (const a of track.alleyPoints) {
      if (Math.hypot(a.x - x, a.y - y) < track.alleyHalfWidth + margin) return false;
    }
    return true;
  }

  // Paint the whole market once.
  function buildStaticLayer() {
    const c = document.createElement('canvas');
    c.width = PM.WORLD_W; c.height = PM.WORLD_H;
    const ctx = c.getContext('2d');
    const rng = PM.makeRng(20261222);

    // Ground: deep green with mown patches and worn market dirt.
    ctx.fillStyle = PM.PALETTE.ground;
    ctx.fillRect(0, 0, PM.WORLD_W, PM.WORLD_H);
    for (let i = 0; i < 260; i++) {
      const x = rng() * PM.WORLD_W, y = rng() * PM.WORLD_H;
      const r = 40 + rng() * 130;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(255,240,200,0.028)' : 'rgba(0,0,0,0.10)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, rng() * 3, 0, Math.PI * 2); ctx.fill();
    }
    // Infield fairground plaza.
    ctx.fillStyle = '#4a3a56';
    ctx.beginPath(); ctx.ellipse(1300, 900, 560, 400, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#54436a';
    ctx.beginPath(); ctx.ellipse(1300, 900, 500, 345, 0, 0, Math.PI * 2); ctx.fill();
    // Plaza paving rings.
    ctx.strokeStyle = 'rgba(255,220,160,0.10)';
    for (let r = 90; r < 500; r += 62) {
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(1300, 900, r, r * 0.69, 0, 0, Math.PI * 2); ctx.stroke();
    }

    drawFerrisWheel(ctx, 1150, 820, 235);

    // The lantern alley cobbles go down before the asphalt so its mouths
    // blend into the main road at both ends.
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const alleyPath = () => {
      ctx.beginPath();
      ctx.moveTo(track.alleyPoints[0].x, track.alleyPoints[0].y);
      for (const p of track.alleyPoints) ctx.lineTo(p.x, p.y);
    };
    alleyPath();
    ctx.lineWidth = track.alleyHalfWidth * 2 + 22;
    ctx.strokeStyle = '#5c4a33';
    ctx.stroke();
    alleyPath();
    ctx.lineWidth = track.alleyHalfWidth * 2;
    ctx.strokeStyle = '#7a6448';
    ctx.stroke();
    // Cobble speckle + lantern-gate posts pinching the alley.
    for (let i = 0; i < track.alleyPoints.length; i += 2) {
      const p = track.alleyPoints[i];
      for (let j = 0; j < 3; j++) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,235,200,0.12)';
        ctx.beginPath();
        ctx.arc(p.x + (rng() - 0.5) * 74, p.y + (rng() - 0.5) * 74, 4 + rng() * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Kerbs: a wide red band, then white dashes over it, then the asphalt.
    // The dash pattern reads as classic red/white kerbing all the way round.
    strokeCentreline(ctx, track.halfWidth * 2 + 30, PM.PALETTE.kerbRed);
    strokeCentreline(ctx, track.halfWidth * 2 + 30, PM.PALETTE.kerbWhite, [34, 34]);
    strokeCentreline(ctx, track.halfWidth * 2 + 6, PM.PALETTE.asphaltEdge);
    strokeCentreline(ctx, track.halfWidth * 2, PM.PALETTE.asphalt);
    // Worn racing-line sheen + centre dashes.
    strokeCentreline(ctx, track.halfWidth * 1.15, 'rgba(255,255,255,0.045)');
    strokeCentreline(ctx, 5, 'rgba(255,246,227,0.5)', [26, 30]);
    // Batik dots along the kerb edge, a little local signature.
    for (let i = 0; i < track.count; i += 6) {
      const p = track.centre[i];
      for (const side of [-1, 1]) {
        const x = p.x + p.nx * side * (track.halfWidth + 8);
        const y = p.y + p.ny * side * (track.halfWidth + 8);
        ctx.fillStyle = (i / 6) % 2 ? '#ffd94d' : '#57c8ff';
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Boost pads: glowing chevrons pointing up the road.
    for (const pad of track.boostPads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 74);
      glow.addColorStop(0, 'rgba(87,200,255,0.5)');
      glow.addColorStop(1, 'rgba(87,200,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-74, -74, 148, 148);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === 1 ? '#bdeaff' : '#57c8ff';
        ctx.beginPath();
        const ox = -30 + i * 30;
        ctx.moveTo(ox, -44); ctx.lineTo(ox + 26, 0); ctx.lineTo(ox, 44);
        ctx.lineTo(ox + 12, 0);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    // Start/finish chequer band + banner gantry.
    const s0 = track.centre[0];
    ctx.save();
    ctx.translate(s0.x, s0.y);
    ctx.rotate(Math.atan2(s0.ty, s0.tx));
    const sq = 15;
    for (let row = 0; row < 2; row++) {
      for (let col = -5; col < 6; col++) {
        ctx.fillStyle = (row + col) % 2 ? '#14161f' : '#fff6e3';
        ctx.fillRect(row * sq - sq, col * sq, sq, sq);
      }
    }
    ctx.restore();
    drawGantry(ctx, s0, 'PASAR MALAM GP');

    // Scenery scatter, kept clear of the road: stalls near the track edge,
    // palms further out, lantern strings strung across the straights.
    let placed = 0, guard = 0;
    while (placed < 46 && guard++ < 900) {
      const x = 90 + rng() * (PM.WORLD_W - 180);
      const y = 90 + rng() * (PM.WORLD_H - 180);
      if (!clearOfRoad(x, y, 66)) continue;
      const near = track.centre[track.nearestIndex(x, y)];
      const facing = Math.atan2(near.y - y, near.x - x) + Math.PI / 2;
      drawStall(ctx, rng, x, y, facing + (rng() - 0.5) * 0.5);
      placed++;
    }
    placed = 0; guard = 0;
    while (placed < 60 && guard++ < 900) {
      const x = 70 + rng() * (PM.WORLD_W - 140);
      const y = 70 + rng() * (PM.WORLD_H - 140);
      if (!clearOfRoad(x, y, 34)) continue;
      drawPalm(ctx, rng, x, y);
      placed++;
    }
    // Lantern strings across the road at intervals — the signature shot.
    for (let i = 30; i < track.count; i += 52) {
      const p = track.centre[i];
      const span = track.halfWidth + 78;
      drawLanternString(ctx, rng,
        p.x - p.nx * span, p.y - p.ny * span,
        p.x + p.nx * span, p.y + p.ny * span);
    }
    // Extra strings criss-crossing the alley gates.
    for (let i = 8; i < track.alleyPoints.length - 8; i += 13) {
      const p = track.alleyPoints[i];
      drawLanternString(ctx, rng, p.x - 72, p.y - 20, p.x + 72, p.y + 20);
    }
    // String lights around the plaza rim.
    for (let i = 0; i < 14; i++) {
      const a1 = (i / 14) * Math.PI * 2, a2 = ((i + 1) / 14) * Math.PI * 2;
      drawLanternString(ctx, rng,
        1300 + Math.cos(a1) * 540, 900 + Math.sin(a1) * 382,
        1300 + Math.cos(a2) * 540, 900 + Math.sin(a2) * 382);
    }
    return c;
  }

  // The start gantry: two bamboo poles and a banner with the cup name.
  function drawGantry(ctx, p, label) {
    const angle = Math.atan2(p.ty, p.tx);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#8a6238';
      ctx.fillRect(-6, side * (track.halfWidth + 26) - 6, 12, 12);
      ctx.fillStyle = '#c9403d';
      ctx.beginPath();
      ctx.arc(0, side * (track.halfWidth + 26), 11, 0, Math.PI * 2);
      ctx.fill();
    }
    // Banner cloth with a batik-ish border.
    const w = (track.halfWidth + 26) * 2;
    ctx.fillStyle = '#7a1030';
    roundRect(ctx, -26, -w / 2, 52, w, 8); ctx.fill();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    roundRect(ctx, -20, -w / 2 + 6, 40, w - 12, 6); ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    for (let y = -w / 2 + 18; y < w / 2 - 10; y += 22) {
      ctx.beginPath(); ctx.arc(-15, y, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(15, y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#fff6e3';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
    ctx.restore();
  }

  // --- dynamic pieces -------------------------------------------------------
  function spawnParticle(x, y, vx, vy, life, size, color, drag) {
    if (particles.length > 420) particles.shift();
    particles.push({ x, y, vx, vy, life, maxLife: life, size, color, drag: drag || 1.6 });
  }

  function stepParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy *= k;
    }
  }

  // Item icon glyphs, drawn (not emoji) so they read at HUD size and in the
  // world: chilli, coconut shell, banana peel, firework rocket.
  function drawItemIcon(ctx, kind, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    if (kind === 'sambal') {
      ctx.fillStyle = '#e83a1e';
      ctx.beginPath();
      ctx.moveTo(-4, -12);
      ctx.quadraticCurveTo(14, -6, 10, 8);
      ctx.quadraticCurveTo(7, 16, -6, 14);
      ctx.quadraticCurveTo(4, 4, -2, -4);
      ctx.quadraticCurveTo(-6, -9, -4, -12);
      ctx.fill();
      ctx.strokeStyle = '#2e9e4f';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -12);
      ctx.quadraticCurveTo(-2, -17, 4, -18);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(3, 0, 2.6, 6, 0.5, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'shield') {
      ctx.fillStyle = '#7a4a26';
      ctx.beginPath(); ctx.arc(0, 0, 13, Math.PI * 0.08, Math.PI * 0.92); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff3e0';
      ctx.beginPath(); ctx.arc(0, 0, 10, Math.PI * 0.08, Math.PI * 0.92); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#57c8ff';
      ctx.beginPath(); ctx.arc(0, -3, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(87,200,255,0.75)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, -2, 15, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    } else if (kind === 'peel') {
      ctx.fillStyle = '#ffd94d';
      for (const a of [-0.9, -0.3, 0.35, 0.95]) {
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, 2);
        ctx.quadraticCurveTo(6, -8, 3, -16);
        ctx.quadraticCurveTo(-1, -9, -3, 0);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#e8b91e';
      ctx.beginPath(); ctx.arc(0, 3, 5, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'firework') {
      ctx.rotate(0.7);
      ctx.fillStyle = '#ff7ad9';
      roundRect(ctx, -5, -14, 10, 20, 4); ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.moveTo(-5, -14); ctx.lineTo(0, -22); ctx.lineTo(5, -14);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff6e3';
      ctx.beginPath(); ctx.arc(0, -6, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ff9435';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (const dx of [-4, 0, 4]) {
        ctx.beginPath();
        ctx.moveTo(dx, 7);
        ctx.lineTo(dx * 1.7, 15 + Math.abs(dx));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawItemBoxes(ctx, time) {
    for (const spot of track.itemBoxSpots) {
      if (spot.timer > 0) continue;
      const bob = Math.sin(time * 3.2 + spot.x * 0.01) * 3;
      ctx.save();
      ctx.translate(spot.x, spot.y + bob);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 42);
      glow.addColorStop(0, 'rgba(255,217,77,0.55)');
      glow.addColorStop(1, 'rgba(255,217,77,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill();
      // A little woven basket crate with a glowing lid and a "?" of light.
      ctx.rotate(Math.sin(time * 1.7 + spot.y * 0.01) * 0.16);
      ctx.fillStyle = '#8a6238';
      roundRect(ctx, -16, -13, 32, 27, 5); ctx.fill();
      ctx.strokeStyle = '#6e4a2f';
      ctx.lineWidth = 2.4;
      for (const yy of [-5, 3, 11]) {
        ctx.beginPath(); ctx.moveTo(-16, yy); ctx.lineTo(16, yy); ctx.stroke();
      }
      ctx.fillStyle = '#ffd94d';
      roundRect(ctx, -17, -19, 34, 9, 4); ctx.fill();
      ctx.fillStyle = '#7a2e0e';
      ctx.font = '900 19px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 3);
      ctx.restore();
    }
  }

  function drawPeels(ctx) {
    for (const peel of PM.items.state.peels) {
      ctx.save();
      ctx.translate(peel.x, peel.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(2, 5, 15, 7, 0, 0, Math.PI * 2); ctx.fill();
      drawItemIcon(ctx, 'peel', 0, 2 + Math.sin(peel.wobble) * 1.4, 1.05);
      ctx.restore();
    }
  }

  function drawFireworks(ctx, time) {
    for (const fw of PM.items.state.fireworks) {
      const angle = Math.atan2(fw.vy, fw.vx);
      ctx.save();
      ctx.translate(fw.x, fw.y);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 60);
      glow.addColorStop(0, 'rgba(255,122,217,0.8)');
      glow.addColorStop(1, 'rgba(255,122,217,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 60, 0, Math.PI * 2); ctx.fill();
      ctx.rotate(angle + Math.PI / 2);
      drawItemIcon(ctx, 'firework', 0, 0, 1.55);
      // Flickering fuse sparks behind the rocket.
      ctx.fillStyle = '#ffd94d';
      for (let i = 0; i < 3; i++) {
        const d = 16 + ((time * 90 + i * 9) % 18);
        ctx.beginPath();
        ctx.arc((i - 1) * 4, d, 2.6 - i * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // One kart, top-down: shadow, wheels (front pair steers), body with trim,
  // seat, driver with helmet, spoiler, number roundel. Boost flames, drift
  // smoke and the shield bubble are layered by the caller via particles and
  // the bubble drawn here.
  function drawKart(ctx, kart, time) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    // Soft shadow offset down-right, as if lit by the lanterns.
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(5, 9, 27, 17, kart.angle, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(kart.angle);

    // Boost flames first so the body overlaps their roots.
    if (kart.boostTimer > 0) {
      const flick = 0.8 + Math.sin(time * 46 + kart.id * 3) * 0.25;
      for (const side of [-1, 1]) {
        const grad = ctx.createLinearGradient(-20, 0, -20 - 52 * flick, 0);
        grad.addColorStop(0, 'rgba(255,246,200,0.95)');
        grad.addColorStop(0.4, 'rgba(255,150,50,0.85)');
        grad.addColorStop(1, 'rgba(255,60,30,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-19, side * 8 - 5);
        ctx.lineTo(-20 - 54 * flick, side * 8);
        ctx.lineTo(-19, side * 8 + 5);
        ctx.closePath(); ctx.fill();
      }
    }

    // Wheels.
    ctx.fillStyle = '#14161f';
    const wheel = (x, y, steer) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(steer);
      roundRect(ctx, -8, -4.5, 16, 9, 3.5); ctx.fill();
      ctx.fillStyle = '#3c4257';
      ctx.fillRect(-2, -4.5, 4, 9);
      ctx.fillStyle = '#14161f';
      ctx.restore();
    };
    wheel(15, -16, kart.steerVis * 0.45);
    wheel(15, 16, kart.steerVis * 0.45);
    wheel(-15, -17, 0);
    wheel(-15, 17, 0);

    // Chassis + nose.
    ctx.fillStyle = kart.color;
    roundRect(ctx, -21, -14, 42, 28, 9); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(18, -10); ctx.lineTo(29, 0); ctx.lineTo(18, 10);
    ctx.closePath(); ctx.fill();
    // Trim stripe + side pods.
    ctx.fillStyle = kart.trim;
    roundRect(ctx, -21, -5, 44, 10, 4); ctx.fill();
    roundRect(ctx, -12, -17, 20, 6, 3); ctx.fill();
    roundRect(ctx, -12, 11, 20, 6, 3); ctx.fill();
    // Spoiler.
    ctx.fillStyle = kart.trim;
    roundRect(ctx, -27, -16, 7, 32, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(-26, -16, 2.4, 32);
    // Seat and driver.
    ctx.fillStyle = '#23273a';
    roundRect(ctx, -13, -9, 19, 18, 6); ctx.fill();
    ctx.fillStyle = kart.trim;
    ctx.beginPath(); ctx.arc(-3, 0, 8.5, 0, Math.PI * 2); ctx.fill(); // shoulders
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(1, 0, 7.6, 0, Math.PI * 2); ctx.fill();  // helmet
    ctx.fillStyle = 'rgba(20,22,31,0.9)';
    ctx.beginPath(); ctx.ellipse(4.6, 0, 3.4, 5.6, 0, 0, Math.PI * 2); ctx.fill(); // visor
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.ellipse(-1, -3.4, 3.6, 1.8, -0.5, 0, Math.PI * 2); ctx.fill();
    // Number roundel on the nose.
    ctx.fillStyle = '#fff6e3';
    ctx.beginPath(); ctx.arc(15, 0, 6.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#14161f';
    ctx.font = '900 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.id + 1), 15, 0.5);

    ctx.restore();

    // Shield bubble (screen-aligned, gently pulsing).
    if (kart.shieldTimer > 0) {
      const pulse = 1 + Math.sin(time * 6 + kart.id) * 0.05;
      ctx.save();
      ctx.translate(kart.x, kart.y);
      ctx.strokeStyle = 'rgba(87,200,255,0.9)';
      ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(87,200,255,0.16)';
      ctx.beginPath(); ctx.arc(0, 0, 36 * pulse, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, 0, 31 * pulse, -2.4, -1.5); ctx.stroke();
      ctx.restore();
    }

    // Player marker: bouncing arrow + name so you never lose yourself.
    if (kart.isPlayer) {
      const bounce = Math.sin(time * 5) * 4;
      ctx.save();
      ctx.translate(kart.x, kart.y - 52 + bounce);
      ctx.fillStyle = '#ffd94d';
      ctx.strokeStyle = '#7a2e0e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 14); ctx.lineTo(-11, -4); ctx.lineTo(-4, -4);
      ctx.lineTo(-4, -14); ctx.lineTo(4, -14); ctx.lineTo(4, -4);
      ctx.lineTo(11, -4);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.font = '900 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10,10,20,0.85)';
      ctx.strokeText('KAMU', 0, -22);
      ctx.fillStyle = '#fff6e3';
      ctx.fillText('KAMU', 0, -22);
      ctx.restore();
    }
  }

  // Drift smoke / boost sparks emitted by the race layer each frame.
  function emitKartFx(kart, dt) {
    if (kart.drifting && Math.abs(kart.speed) > 150) {
      const charged = kart.driftTime >= PM.KART.driftChargeTime;
      for (const side of [-1, 1]) {
        const bx = kart.x - Math.cos(kart.angle) * 16 - Math.sin(kart.angle) * side * 15;
        const by = kart.y - Math.sin(kart.angle) * 16 + Math.cos(kart.angle) * side * 15;
        spawnParticle(bx, by,
          -kart.vx * 0.16 + (Math.random() - 0.5) * 40,
          -kart.vy * 0.16 + (Math.random() - 0.5) * 40,
          charged ? 0.5 : 0.65, charged ? 5 : 8,
          charged ? 'rgba(255,180,60,0.85)' : 'rgba(235,235,245,0.5)', 2.2);
      }
    }
    if (kart.surface === 'off' && Math.abs(kart.speed) > 120 && Math.random() < dt * 22) {
      spawnParticle(kart.x, kart.y + 8,
        (Math.random() - 0.5) * 70, (Math.random() - 0.5) * 70,
        0.55, 6, 'rgba(120,160,110,0.55)', 2.4);
    }
  }

  function burstFx(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.85);
      spawnParticle(x, y, Math.cos(a) * v, Math.sin(a) * v,
        0.55 + Math.random() * 0.5, 3.4, color, 1.9);
    }
  }

  // Main world draw: camera slice of the static market + living things.
  function drawWorld(ctx, race, cam, time) {
    if (!staticLayer) staticLayer = buildStaticLayer();
    // Night vignette backdrop beyond the world edge.
    const grad = ctx.createLinearGradient(0, 0, 0, PM.VIEW_H);
    grad.addColorStop(0, PM.PALETTE.skyTop);
    grad.addColorStop(1, PM.PALETTE.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, PM.VIEW_W, PM.VIEW_H);

    ctx.save();
    ctx.translate(PM.VIEW_W / 2, PM.VIEW_H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ctx.drawImage(staticLayer, 0, 0);
    drawItemBoxes(ctx, time);
    drawPeels(ctx);
    // Particles under karts, then karts sorted so lower ones overlap upper.
    for (const p of particles) {
      ctx.globalAlpha = PM.clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const sorted = [...race.karts].sort((a, b) => a.y - b.y);
    for (const kart of sorted) drawKart(ctx, kart, time);
    drawFireworks(ctx, time);
    ctx.restore();
  }

  PM.render = {
    drawWorld, drawItemIcon, roundRect, spawnParticle, stepParticles,
    emitKartFx, burstFx,
  };
})();
