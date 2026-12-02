// Deterministic screenshot staging for Starfall Arcade.
// Each ?shot= name builds a fixed scene (preset score / wave / lives,
// meteors frozen mid-fall) so the same URL always renders the same frame.
// The game clock is frozen by main.js before this runs, and no animation
// loop starts in shot mode, so the capture is pixel-stable.

export function stageShot(game, name) {
  const W = game.W;
  const H = game.H;
  // a known best score for the HUD / title / game-over screens
  game.best = 12800;

  if (name === 'title') {
    game.state = 'title';
    game.score = 0;
    game.lives = 3;
    game.wave = 1;
    game.combo = 0;
    // a few decorative fallers drifting behind the title card
    game.stars = [
      game.makeStar(W * 0.16, H * 0.22),
      game.makeStar(W * 0.84, H * 0.30),
      game.makeStar(W * 0.30, H * 0.62, true),
      game.makeStar(W * 0.72, H * 0.55),
    ];
    game.meteors = [
      game.makeMeteor(W * 0.55, H * 0.18),
      game.makeMeteor(W * 0.90, H * 0.68),
    ];
    game.particles = [];
    return;
  }

  if (name === 'play') {
    game.state = 'playing';
    game.score = 1250;
    game.lives = 3;
    game.wave = 2;
    game.combo = 6;
    game.catchesThisWave = 4;
    game.quota = 12;
    game.ship.x = W * 0.44;
    game.stars = [
      game.makeStar(W * 0.20, H * 0.30),
      game.makeStar(W * 0.44, H * 0.62),
      game.makeStar(W * 0.62, H * 0.18, true),
      game.makeStar(W * 0.78, H * 0.42),
      game.makeStar(W * 0.90, H * 0.70),
    ];
    game.meteors = [
      game.makeMeteor(W * 0.30, H * 0.28),
      game.makeMeteor(W * 0.68, H * 0.48),
      game.makeMeteor(W * 0.86, H * 0.22),
    ];
    game.particles = [];
    // a fresh catch burst right above the ship for a sense of action
    game.burst(W * 0.44, H - 150, '#7ee7ff', 12);
    return;
  }

  if (name === 'chaos') {
    game.state = 'playing';
    game.score = 8420;
    game.lives = 1;
    game.wave = 7;
    game.combo = 14;
    game.catchesThisWave = 9;
    game.quota = 22;
    game.ship.x = W * 0.55;
    game.stars = [
      game.makeStar(W * 0.08, H * 0.16),
      game.makeStar(W * 0.18, H * 0.46, true),
      game.makeStar(W * 0.30, H * 0.66),
      game.makeStar(W * 0.42, H * 0.24),
      game.makeStar(W * 0.55, H * 0.58),
      game.makeStar(W * 0.66, H * 0.12),
      game.makeStar(W * 0.78, H * 0.38),
      game.makeStar(W * 0.90, H * 0.60, true),
      game.makeStar(W * 0.95, H * 0.26),
    ];
    game.meteors = [
      game.makeMeteor(W * 0.12, H * 0.30),
      game.makeMeteor(W * 0.24, H * 0.56),
      game.makeMeteor(W * 0.36, H * 0.10),
      game.makeMeteor(W * 0.48, H * 0.40),
      game.makeMeteor(W * 0.62, H * 0.70),
      game.makeMeteor(W * 0.72, H * 0.22),
      game.makeMeteor(W * 0.84, H * 0.48),
      game.makeMeteor(W * 0.94, H * 0.74),
    ];
    game.particles = [];
    game.burst(W * 0.55, H - 160, '#7ee7ff', 16);
    game.burst(W * 0.24, H * 0.56, '#ff5a3c', 10);
    return;
  }

  if (name === 'gameover') {
    game.state = 'gameover';
    game.score = 8420;
    game.best = 12800;
    game.lives = 0;
    game.wave = 7;
    game.combo = 0;
    game.newBest = false;
    game.ship.x = W * 0.5;
    game.stars = [
      game.makeStar(W * 0.22, H * 0.24),
      game.makeStar(W * 0.80, H * 0.30),
    ];
    game.meteors = [
      game.makeMeteor(W * 0.35, H * 0.18),
      game.makeMeteor(W * 0.68, H * 0.62),
    ];
    game.particles = [];
    // the explosion that ended the run, frozen above the ship
    game.burst(W * 0.5, H - 130, '#ff5a3c', 22);
    return;
  }

  // unknown ?shot= falls back to the title screen
  game.state = 'title';
}
