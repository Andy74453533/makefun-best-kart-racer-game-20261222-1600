// track.js: the night-market circuit itself.
// A closed Catmull-Rom spline through hand-placed control points is sampled
// into ~720 centreline points. Everything else — lap progress, AI racing
// line, minimap, kerbs — is derived from those samples, so the drawn track
// and the driven track can never disagree.
//
// The lantern alley is a second, narrower polyline that cuts the big eastern
// hairpin. Its cobbles cap your speed below asphalt pace, but the line is so
// much shorter that a clean run through it still gains time — a real choice,
// not a trap. Progress through the alley is mapped back onto centreline
// indices so laps and positions stay honest whichever way you go.

'use strict';

(function () {
  // Control points, clockwise from the start straight (bottom centre).
  // The shape: long southern straight, sweeping west bends, a northern
  // esses, then the eastern hairpin the alley shortcuts, home down the east.
  const CONTROL = [
    [1300, 1520], [760, 1540], [420, 1460], [300, 1180], [380, 880],
    [300, 560], [520, 330], [900, 260], [1250, 380], [1560, 260],
    [1900, 320], [2200, 520], [2280, 860], [2050, 1080], [2180, 1330],
    [1950, 1540], [1620, 1500],
  ];

  const SAMPLES_PER_SPAN = 45;
  const HALF_WIDTH = 86;        // asphalt half-width
  const ALLEY_HALF_WIDTH = 46;  // the alley is a squeeze on purpose

  // Catmull-Rom interpolation between p1..p2 with neighbours p0 and p3.
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return [
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    ];
  }

  // Build the sampled centreline with tangent, normal and curvature per point.
  function buildCentreline() {
    const pts = [];
    const n = CONTROL.length;
    for (let i = 0; i < n; i++) {
      const p0 = CONTROL[(i - 1 + n) % n];
      const p1 = CONTROL[i];
      const p2 = CONTROL[(i + 1) % n];
      const p3 = CONTROL[(i + 2) % n];
      for (let s = 0; s < SAMPLES_PER_SPAN; s++) {
        const [x, y] = catmull(p0, p1, p2, p3, s / SAMPLES_PER_SPAN);
        pts.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, curve: 0 });
      }
    }
    const m = pts.length;
    for (let i = 0; i < m; i++) {
      const a = pts[(i - 1 + m) % m], b = pts[(i + 1) % m];
      let dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      pts[i].tx = dx; pts[i].ty = dy;
      pts[i].nx = -dy; pts[i].ny = dx;
    }
    // Curvature: how much the tangent turns over the next few samples.
    // The AI brakes by this; boost pads avoid the sharpest bends.
    for (let i = 0; i < m; i++) {
      const a = pts[i], b = pts[(i + 14) % m];
      pts[i].curve = Math.abs(PM.wrapAngle(
        Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx)));
    }
    return pts;
  }

  const centre = buildCentreline();
  const N = centre.length;

  // --- The lantern alley -------------------------------------------------
  // It leaves the centreline just before the eastern hairpin apex and
  // rejoins on the run home. Entry/exit are centreline indices; the alley
  // polyline bows inward (west) of the hairpin, through the food stalls.
  function nearestIndex(x, y) {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < N; i++) {
      const dx = centre[i].x - x, dy = centre[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  const alleyEntry = nearestIndex(2210, 640);
  const alleyExit = nearestIndex(2100, 1240);
  const alleyPoints = (() => {
    const a = centre[alleyEntry], b = centre[alleyExit];
    // Hand-bowed waypoints: dive west between the stalls, thread two tight
    // lantern gates, then spill back onto the home straight.
    const raw = [
      [a.x, a.y],
      [2060, 720],
      [1965, 880],
      [1975, 1040],
      [2045, 1160],
      [b.x, b.y],
    ];
    // Smooth the polyline a little so the cobble ribbon has no kinks.
    const smooth = [];
    for (let i = 0; i < raw.length - 1; i++) {
      const p0 = raw[Math.max(0, i - 1)], p1 = raw[i];
      const p2 = raw[i + 1], p3 = raw[Math.min(raw.length - 1, i + 2)];
      for (let s = 0; s < 16; s++) smooth.push(catmull(p0, p1, p2, p3, s / 16));
    }
    smooth.push(raw[raw.length - 1]);
    return smooth.map(([x, y]) => ({ x, y }));
  })();

  // Cumulative length along the alley, for progress mapping.
  const alleyLengths = [0];
  for (let i = 1; i < alleyPoints.length; i++) {
    const dx = alleyPoints[i].x - alleyPoints[i - 1].x;
    const dy = alleyPoints[i].y - alleyPoints[i - 1].y;
    alleyLengths.push(alleyLengths[i - 1] + Math.hypot(dx, dy));
  }
  const alleyTotal = alleyLengths[alleyLengths.length - 1];

  // Distance from a point to a polyline, plus how far along it the closest
  // point sits (0..1). Used for the alley surface test and its progress.
  function polylineInfo(points, lengths, total, x, y) {
    let bestD2 = Infinity, bestAlong = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const ax = points[i].x, ay = points[i].y;
      const bx = points[i + 1].x, by = points[i + 1].y;
      const abx = bx - ax, aby = by - ay;
      const len2 = abx * abx + aby * aby || 1;
      let t = ((x - ax) * abx + (y - ay) * aby) / len2;
      t = PM.clamp(t, 0, 1);
      const px = ax + abx * t, py = ay + aby * t;
      const d2 = (x - px) * (x - px) + (y - py) * (y - py);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestAlong = (lengths[i] + Math.sqrt(len2) * t) / total;
      }
    }
    return { dist: Math.sqrt(bestD2), along: bestAlong };
  }

  // --- Track furniture ----------------------------------------------------
  // Boost pads sit on straights (low curvature), three abreast lines of item
  // boxes wait at four spots around the lap, and the start line is index 0.
  function pointAt(index, lateral) {
    const p = centre[((index % N) + N) % N];
    return { x: p.x + p.nx * lateral, y: p.y + p.ny * lateral, angle: Math.atan2(p.ty, p.tx) };
  }

  const boostPads = [70, 300, 470, 640].map((idx) => {
    const p = pointAt(idx, 0);
    return { x: p.x, y: p.y, angle: p.angle, index: idx };
  });

  const itemBoxSpots = [];
  [120, 330, 540, 690].forEach((idx) => {
    [-44, 0, 44].forEach((lat) => {
      const p = pointAt(idx, lat);
      itemBoxSpots.push({ x: p.x, y: p.y, index: idx, timer: 0 });
    });
  });
  // Two extra boxes reward threading the alley.
  [0.38, 0.66].forEach((f) => {
    const i = Math.floor(f * (alleyPoints.length - 1));
    itemBoxSpots.push({ x: alleyPoints[i].x, y: alleyPoints[i].y, index: -1, timer: 0 });
  });

  // Where a kart sits on the starting grid: two columns behind the line,
  // pole position closest to it. Slot 0 is the front.
  function gridSlot(slot) {
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -40 : 40;
    const back = 74 + row * 84;
    // Walk backwards along the centreline from the start line
    // (samples sit roughly 8px apart, so back/8 is the sample count).
    const idx = ((N - Math.round(back / 8)) % N + N) % N;
    const p = pointAt(idx, col);
    return { x: p.x, y: p.y, angle: p.angle, index: idx };
  }

  // Nearest centreline sample near a hint index (karts move continuously, so
  // a ±70 sample window is plenty and keeps eight karts cheap every frame).
  function nearestNear(x, y, hint) {
    let best = hint, bestD = Infinity;
    for (let o = -70; o <= 70; o++) {
      const i = ((hint + o) % N + N) % N;
      const dx = centre[i].x - x, dy = centre[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  // Surface under a point: 'asphalt', 'alley' or 'off'. Also returns the
  // centreline index the point maps to (alley points map between entry and
  // exit), which is the single source of truth for laps and positions.
  function surfaceAt(x, y, hint) {
    const near = nearestNear(x, y, hint);
    const alley = polylineInfo(alleyPoints, alleyLengths, alleyTotal, x, y);
    const onAlley = alley.dist <= ALLEY_HALF_WIDTH;
    const onAsphalt = near.dist <= HALF_WIDTH;
    if (onAlley && (!onAsphalt || alley.dist < near.dist - 10)) {
      // Map alley fraction onto the centreline span it replaces. The span
      // may wrap past index 0, so measure it as a forward distance.
      const span = ((alleyExit - alleyEntry) % N + N) % N;
      const mapped = (alleyEntry + alley.along * span) % N;
      return { surface: 'alley', index: mapped, dist: alley.dist };
    }
    if (onAsphalt) return { surface: 'asphalt', index: near.index, dist: near.dist };
    // Off the road: still report the nearest index so progress never jumps.
    if (onAlley) {
      const span = ((alleyExit - alleyEntry) % N + N) % N;
      return { surface: 'alley', index: (alleyEntry + alley.along * span) % N, dist: alley.dist };
    }
    return { surface: 'off', index: near.index, dist: near.dist };
  }

  PM.track = {
    centre,
    count: N,
    halfWidth: HALF_WIDTH,
    alleyHalfWidth: ALLEY_HALF_WIDTH,
    alleyPoints,
    alleyEntry,
    alleyExit,
    boostPads,
    itemBoxSpots,
    pointAt,
    gridSlot,
    nearestNear,
    nearestIndex,
    surfaceAt,
  };
})();
