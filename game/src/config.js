// Pasar Malam GP — Lantern Kart Cup
// config.js: every tuning number and shared constant for the cup in one place,
// so the physics, AI and rendering files never hide magic numbers of their own.

'use strict';

const PM = window.PM = window.PM || {};

// Canvas is a fixed logical stage; CSS scales it to the window while keeping
// the 16:10 shape, so HUD layout math never depends on the real screen size.
PM.VIEW_W = 1280;
PM.VIEW_H = 800;

// The race format: eight karts, three laps around the night-market loop.
PM.KART_COUNT = 8;
PM.TOTAL_LAPS = 3;

// World size in pixels. The track spline lives inside this rectangle and the
// camera roams over it; the static scenery is pre-rendered at this size once.
PM.WORLD_W = 2600;
PM.WORLD_H = 1800;

// Kart handling. Speeds are px/s, angles radians, times seconds.
PM.KART = {
  radius: 17,            // collision circle around a kart
  accel: 340,            // engine push along the nose
  brake: 520,            // braking / reverse push
  maxSpeed: 430,         // flat-out on asphalt
  maxReverse: 130,
  boostSpeed: 610,       // ceiling while any boost is burning
  drag: 0.55,            // exponential velocity decay per second
  rolling: 26,           // constant scrub so karts settle to a stop
  grip: 9.5,             // how fast sideways slide is killed (normal)
  driftGrip: 2.1,        // sideways slide kept while drifting
  steerRate: 2.55,       // rad/s at full lock and full speed
  driftSteerBonus: 1.45, // extra turn authority while drifting
  offTrackCap: 175,      // grass / market-floor speed ceiling
  alleyCap: 300,         // lantern-alley cobbles: quick, but not asphalt
  driftChargeTime: 0.85, // seconds of drift for a mini-boost on release
  miniBoostTime: 0.85,
  sambalBoostTime: 1.9,  // the Sambal Boost item
  padBoostTime: 1.15,    // a boost pad on the tarmac
  spinTime: 1.15,        // one full spin-out per hit, never chained
  invulnTime: 2.0,       // grace period after a spin ends
  shieldTime: 6.5,       // Tempurung Shield bubble lifetime
};

// Item kinds. The names are the whole joke: night-market snacks as weapons.
PM.ITEMS = {
  sambal:   { name: 'Sambal Boost',    short: 'SAMBAL',   color: '#ff5a3c' },
  shield:   { name: 'Tempurung Shield', short: 'SHIELD',  color: '#57c8ff' },
  peel:     { name: 'Kulit Pisang',    short: 'PEEL',     color: '#ffd94d' },
  firework: { name: 'Kembang Api',     short: 'FIREWORK', color: '#ff7ad9' },
};

// The eight entrants. Kart 0 is always the player ("Kamu" = you); the rest
// are market regulars with their own colours and a skill spread for the AI.
PM.RACERS = [
  { name: 'Kamu',   color: '#ffcf3f', trim: '#b33a1e', skill: 1.00 },
  { name: 'Sari',   color: '#ff5a7a', trim: '#7a1030', skill: 0.985 },
  { name: 'Bimo',   color: '#3fa7ff', trim: '#0d3f73', skill: 0.975 },
  { name: 'Rara',   color: '#9b6bff', trim: '#3d1a8a', skill: 0.965 },
  { name: 'Dimas',  color: '#37d67a', trim: '#0d5c31', skill: 0.955 },
  { name: 'Putri',  color: '#ff9435', trim: '#8a3d00', skill: 0.945 },
  { name: 'Eko',    color: '#2fd4c4', trim: '#075e57', skill: 0.935 },
  { name: 'Laras',  color: '#f2f2f2', trim: '#555f6e', skill: 0.925 },
];

// Night palette shared by the renderer and the HUD.
PM.PALETTE = {
  skyTop: '#141b3d',
  skyBottom: '#2a1e4f',
  ground: '#1d3a2e',
  groundDark: '#173025',
  asphalt: '#3b4054',
  asphaltEdge: '#2c3042',
  kerbRed: '#c9403d',
  kerbWhite: '#f3ead8',
  lantern: ['#ffb84d', '#ff7a59', '#ffd94d', '#ff7ad9', '#57c8ff'],
  ink: '#10131f',
  paper: '#fff6e3',
};

// Small deterministic RNG (mulberry32) so the market scenery — stalls, palms,
// lantern strings — is identical on every load and in every screenshot.
PM.makeRng = function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Angle helpers used by physics, AI and items alike.
PM.wrapAngle = function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
PM.clamp = function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
PM.lerp = function lerp(a, b, t) { return a + (b - a) * t; };

// Race clock formatting: m:ss.t — used by the HUD and the results board.
PM.formatTime = function formatTime(seconds) {
  if (!isFinite(seconds) || seconds == null) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
};

// 1st / 2nd / 3rd / 4th… for the position readout and podium.
PM.ordinal = function ordinal(n) {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (suffix[(v - 20) % 10] || suffix[v] || suffix[0]);
};
