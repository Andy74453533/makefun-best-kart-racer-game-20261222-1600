[![make.fun — best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Andy74453533/makefun-best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Andy74453533/makefun-best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

# Pasar Malam GP — Lantern Kart Cup

An original top-down kart racer set in an Indonesian night market (*pasar
malam*): lantern strings over the straights, batik-dotted kerbs, food-stall
awnings, coconut palms and a ferris wheel in the infield. Eight karts, three
laps, and a narrow lantern alley that cuts the eastern hairpin if you dare.

Built for the make.fun bounty: https://make.fun/bounty/best-kart-racer-game-20261222-1600

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and visit
the printed localhost address). No network, no libraries — plain Canvas 2D.

| Input | Action |
| --- | --- |
| WASD / arrow keys | Steer, accelerate, brake / reverse |
| SHIFT (while steering) | Drift — release after a charge for a mini-boost |
| SPACE or E | Use held item (or click the item slot) |
| Mouse | On-screen pedals, or hold on the track to steer toward the pointer |
| P / Esc | Pause |
| M | Mute |
| R | Restart race |

## Features

- **Full cup racing**: starting grid, 3-2-1-GO countdown, 3 laps, live
  position, lap timer with best lap, minimap with kart dots, speed readout,
  standings strip, and a results board with podium and lap times.
- **Four market items** from `?` baskets, weighted by race position:
  Sambal Boost (speed), Tempurung Shield (coconut-shell bubble that eats one
  hit), Kulit Pisang (banana peel dropped behind you), and Kembang Api (a
  homing firework that spins the kart ahead — once, with invulnerability
  after, so hits never chain).
- **Drifting and boost pads**, off-track slowdown, kart-on-kart bumps, and
  the lantern-alley shortcut: cobbles cap your speed, but the line is much
  shorter, with two bonus item baskets for threading it.
- **Seven AI rivals** with varied skill, corner braking, drifting, item use
  and mild rubber-banding. You start 4th; winning is very possible.
- **Procedural WebAudio**: pickup/boost/spin/countdown effects, an engine
  hum that follows your speed, and a pentatonic pluck music loop. No audio
  files; sound starts on first input, M mutes.
- **Pre-rendered scenery**: the whole market is painted once to an offscreen
  canvas, so each frame only draws the living things.

## Structure

- `game/index.html` — the page and canvas.
- `game/src/config.js` — tuning numbers, racers, palette.
- `game/src/track.js` — circuit spline, lantern alley, pads, item spots, grid.
- `game/src/karts.js` — kart physics, drift, spin-outs, collisions.
- `game/src/ai.js` — rival drivers.
- `game/src/items.js` — item boxes, peels, homing fireworks.
- `game/src/input.js` — keyboard + mouse pedals/pointer steering.
- `game/src/audio.js` — synthesised SFX, music loop, engine hum.
- `game/src/render.js` — market scenery, karts, particles.
- `game/src/hud.js` — lap/position/item HUD, minimap, menu, results.
- `game/src/race.js` — race state machine, laps, positions, finish order.
- `game/src/main.js` — boot, fixed-step loop, camera, screenshot staging.
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes
  `dossier.json` via the vendored make.fun library.
- `serve.ts` — tiny local static server for `game/`.
- `shots.json` — the screenshot staging URLs used for `screenshots/`.
