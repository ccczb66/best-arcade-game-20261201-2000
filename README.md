# Starfall Arcade

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![make.fun · rank](https://make.fun/badge/best-arcade-game-20261201-2000/ccczb66/best-arcade-game-20261201-2000/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![make.fun · reward](https://make.fun/badge/best-arcade-game-20261201-2000/ccczb66/best-arcade-game-20261201-2000/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)

An original 2D canvas arcade game for the [make.fun "Make the best arcade game" bounty](https://make.fun/bounty/best-arcade-game-20261201-2000).

Pilot a little neon ship along the bottom of a starfield. **Catch falling stars** for points, **dodge burning meteors** — one hit costs a life. Waves get faster and denser, and chaining catches without a miss builds a **combo multiplier up to x5**. Golden stars are worth 5x. You have 3 lives; when they're gone, the game-over screen shows your final score and best score.

## How to run

```sh
node serve.ts
```

Then open <http://localhost:8080> in a browser. Static files only — no build step, no network requests at runtime, no external libraries. Sound is synthesized with WebAudio (no audio files).

## How to play

| Input | Action |
|---|---|
| ← → or A / D | Move the ship |
| Mouse | Steer the ship |
| Enter / Space / Click | Start the game |
| R | Restart after game over |
| P | Pause / resume |
| M | Mute / unmute |

Catch stars: **+10 points** (golden stars **+50**), multiplied by your combo (x1–x5). A star that hits the ground breaks your combo. A meteor hit costs **1 life** and resets the combo. Catch enough stars to advance to the next wave — each wave spawns faster and throws more meteors.

## Reproducible screenshots

The game uses a deterministic seeded RNG (`?seed=`). These queries stage the exact scenes in `screenshots/`:

| Shot | Query |
|---|---|
| Title screen | `?shot=title&seed=1` |
| Mid-wave action | `?shot=play&seed=1` |
| Late-wave chaos | `?shot=chaos&seed=1` |
| Game over | `?shot=gameover&seed=1` |

A headless self-test runs the real game logic (catch, combo, meteor hit, wave advance, game over, restart) with `?selftest=1` and reports PASS/FAIL in the page.

## Screenshots

![Title screen](screenshots/1-title.jpg)
![Mid-wave action](screenshots/2-play.jpg)
![Late-wave chaos](screenshots/3-chaos.jpg)
![Game over](screenshots/4-gameover.jpg)

## License

MIT — see [LICENSE](LICENSE).
