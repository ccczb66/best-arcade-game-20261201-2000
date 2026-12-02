// Starfall Arcade — an original 2D canvas arcade game.
// Pilot a little ship along the bottom, catch falling stars for points,
// dodge falling meteors. Waves get faster and denser; consecutive catches
// build a combo multiplier. 3 lives. Static files only, no network, no libs.
import { stageShot } from './shots.js';

// ---- deterministic RNG (mulberry32) ---------------------------------------
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function starPath(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function heartPath(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.2, y, x - s * 0.6, y - s, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.6, y - s, x + s * 1.2, y, x, y + s * 0.9);
  ctx.closePath();
}

// ---- the game ---------------------------------------------------------------
export class Game {
  constructor(canvas, seed = 1) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1280;
    this.H = 800;
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.muted = false;
    this.audio = null;
    this.newBest = false;
    this.best = 0;
    try {
      this.best = Number(localStorage.getItem('starfall-best') || 0) || 0;
    } catch (e) {
      this.best = 0;
    }
    this.state = 'title'; // title | playing | paused | gameover
    this.time = 0;
    this.shake = 0;
    this.bannerT = 0;
    this.bannerText = '';
    this.invuln = 0;
    this.keys = { left: false, right: false };
    this.mouseX = null;
    this.mouseActive = false;
    this.mouseIdleT = 0;
    this.lastStatus = '';
    this.reset();
    this.buildBackground();
  }

  reset() {
    this.score = 0;
    this.lives = 3;
    this.wave = 1;
    this.combo = 0;
    this.catchesThisWave = 0;
    this.quota = 10;
    this.stars = [];
    this.meteors = [];
    this.particles = [];
    this.spawnT = 0.6;
    this.invuln = 0;
    this.shake = 0;
    this.bannerT = 0;
    this.ship = { x: this.W / 2, y: this.H - 90, w: 110, h: 34 };
    this.newBest = false;
  }

  startGame() {
    this.reset();
    this.state = 'playing';
    this.showBanner('WAVE 1');
    this.ensureAudio();
  }

  resize(w, h) {
    this.W = w;
    this.H = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ship.y = h - 90;
    this.ship.x = clamp(this.ship.x, this.ship.w / 2, w - this.ship.w / 2);
    this.buildBackground();
  }

  buildBackground() {
    const r = mulberry32(this.seed ^ 0x9e3779b9);
    this.bgStars = [];
    for (let i = 0; i < 140; i++) {
      this.bgStars.push({
        x: r() * this.W,
        y: r() * this.H,
        r: 0.6 + r() * 1.8,
        phase: r() * TAU,
        speed: 0.5 + r() * 2,
      });
    }
    this.nebulae = [];
    for (let i = 0; i < 5; i++) {
      this.nebulae.push({
        x: r() * this.W,
        y: r() * this.H * 0.7,
        r: 180 + r() * 260,
        hue: [265, 310, 190, 340, 230][i],
      });
    }
  }

  multiplier() {
    return 1 + Math.min(4, Math.floor(this.combo / 5));
  }

  showBanner(text) {
    this.bannerText = text;
    this.bannerT = 2.0;
  }

  // -- entity factories (used by the spawner, the shot stager and the tests) --
  makeStar(x, y, golden = false) {
    return {
      x, y,
      vy: 150 + this.wave * 24 + this.rng() * 70,
      r: golden ? 20 : 14 + this.rng() * 4,
      golden,
      phase: this.rng() * TAU,
      rot: this.rng() * TAU,
    };
  }

  makeMeteor(x, y) {
    const verts = [];
    for (let i = 0; i < 9; i++) verts.push(0.75 + this.rng() * 0.45);
    return {
      x, y,
      vy: (170 + this.wave * 28 + this.rng() * 80) * 1.25,
      r: 20 + this.rng() * 14,
      rot: this.rng() * TAU,
      vr: (this.rng() - 0.5) * 2.4,
      verts,
    };
  }

  debugStar(x, y, golden = false) {
    const s = this.makeStar(x, y, golden);
    s.vy = 60;
    this.stars.push(s);
    return s;
  }

  debugMeteor(x, y) {
    const m = this.makeMeteor(x, y);
    m.vy = 60;
    this.meteors.push(m);
    return m;
  }

  // -- audio (tiny WebAudio synth, no files) ----------------------------------
  ensureAudio() {
    if (this.audio) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.audio = new AC();
    } catch (e) {
      this.audio = null;
    }
  }

  blip(freq, dur, type = 'sine', vol = 0.12, slideTo = 0) {
    if (this.muted || !this.audio) return;
    try {
      if (this.audio.state === 'suspended') void this.audio.resume();
      const t = this.audio.currentTime;
      const o = this.audio.createOscillator();
      const g = this.audio.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.audio.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch (e) {
      /* audio is best-effort */
    }
  }

  // -- core loop ---------------------------------------------------------------
  step(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
    if (this.bannerT > 0) this.bannerT -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    this.updateParticles(dt);

    if (this.state === 'title' || this.state === 'gameover') {
      // gentle ambient drift behind the overlays
      for (const s of this.stars) s.y += s.vy * 0.4 * dt;
      for (const m of this.meteors) { m.y += m.vy * 0.4 * dt; m.rot += m.vr * dt; }
      return;
    }
    if (this.state !== 'playing') return;

    // ship movement: keyboard wins, otherwise follow the mouse
    const speed = 560;
    if (this.keys.left) { this.ship.x -= speed * dt; this.mouseActive = false; }
    if (this.keys.right) { this.ship.x += speed * dt; this.mouseActive = false; }
    if (this.mouseActive && this.mouseX !== null) {
      const dx = this.mouseX - this.ship.x;
      this.ship.x += clamp(dx, -speed * dt * 1.4, speed * dt * 1.4);
    }
    this.ship.x = clamp(this.ship.x, this.ship.w / 2 + 6, this.W - this.ship.w / 2 - 6);
    this.mouseIdleT += dt;
    if (this.mouseIdleT > 3) this.mouseActive = false;

    // spawning: faster and denser as waves climb
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = Math.max(0.26, 0.85 - this.wave * 0.06) * (0.7 + this.rng() * 0.6);
      const meteorChance = Math.min(0.45, 0.16 + this.wave * 0.03);
      const x = 30 + this.rng() * (this.W - 60);
      if (this.rng() < meteorChance) this.meteors.push(this.makeMeteor(x, -30));
      else this.stars.push(this.makeStar(x, -30, this.rng() < 0.08));
    }

    // stars: fall, sway, catch or miss
    const sx0 = this.ship.x - this.ship.w / 2;
    const sx1 = this.ship.x + this.ship.w / 2;
    const sy0 = this.ship.y - this.ship.h / 2 - 6;
    const sy1 = this.ship.y + this.ship.h / 2 + 6;
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i];
      s.y += s.vy * dt;
      s.x += Math.sin(this.time * 2 + s.phase) * 24 * dt;
      s.rot += dt * 1.2;
      if (s.y > this.H + 24) {
        this.stars.splice(i, 1);
        if (this.combo > 0) this.combo = 0; // a missed star breaks the combo
        continue;
      }
      if (s.x > sx0 && s.x < sx1 && s.y > sy0 && s.y < sy1) {
        this.stars.splice(i, 1);
        this.onCatch(s);
      }
    }

    // meteors: fall, spin, hit or pass
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.y += m.vy * dt;
      m.rot += m.vr * dt;
      if (m.y > this.H + 40) { this.meteors.splice(i, 1); continue; }
      const dx = m.x - this.ship.x;
      const dy = m.y - this.ship.y;
      const rr = m.r + 22;
      if (dx * dx + dy * dy < rr * rr && this.invuln <= 0) {
        this.meteors.splice(i, 1);
        this.onHit(m);
        if (this.state !== 'playing') break;
      }
    }
  }

  onCatch(s) {
    this.combo += 1;
    const mult = this.multiplier();
    const pts = (s.golden ? 50 : 10) * mult;
    this.score += pts;
    this.catchesThisWave += 1;
    this.burst(s.x, s.y, s.golden ? '#ffd94a' : '#7ee7ff', s.golden ? 26 : 14);
    this.blip(s.golden ? 880 : 620, 0.12, 'sine', 0.14, s.golden ? 1320 : 940);
    if (this.catchesThisWave >= this.quota) this.nextWave();
  }

  nextWave() {
    this.wave += 1;
    this.catchesThisWave = 0;
    this.quota = 8 + this.wave * 2;
    this.showBanner('WAVE ' + this.wave);
    this.blip(523, 0.1, 'triangle', 0.14);
    setTimeout(() => this.blip(659, 0.1, 'triangle', 0.14), 90);
    setTimeout(() => this.blip(784, 0.16, 'triangle', 0.14), 180);
  }

  onHit(m) {
    this.lives -= 1;
    this.combo = 0;
    this.invuln = 1.6;
    this.shake = 16;
    this.burst(m.x, m.y, '#ff5a3c', 30);
    this.burst(this.ship.x, this.ship.y, '#ffb347', 18);
    this.blip(180, 0.35, 'sawtooth', 0.22, 60);
    if (this.lives <= 0) this.gameOver();
  }

  gameOver() {
    this.state = 'gameover';
    if (this.score > this.best) {
      this.best = this.score;
      this.newBest = true;
      try { localStorage.setItem('starfall-best', String(this.best)); } catch (e) { /* ignore */ }
    }
    this.blip(392, 0.18, 'triangle', 0.16);
    setTimeout(() => this.blip(311, 0.18, 'triangle', 0.16), 160);
    setTimeout(() => this.blip(233, 0.4, 'triangle', 0.16), 320);
  }

  burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = this.rng() * TAU;
      const sp = 60 + this.rng() * 260;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        life: 0.5 + this.rng() * 0.5,
        max: 1,
        r: 1.5 + this.rng() * 3,
        color,
      });
    }
    // cap particles so a long session stays cheap
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
    }
  }

  // -- rendering ---------------------------------------------------------------
  render() {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const u = Math.min(W / 1280, H / 800); // scale unit for the 1280x800 design
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((this.rng() - 0.5) * this.shake, (this.rng() - 0.5) * this.shake);
    }

    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b0626');
    sky.addColorStop(0.55, '#120a3d');
    sky.addColorStop(1, '#050510');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    // nebulae
    for (const n of this.nebulae) {
      const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
      g.addColorStop(0, `hsla(${n.hue}, 90%, 55%, 0.16)`);
      g.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
    }

    // starfield with twinkle
    for (const s of this.bgStars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(this.time * s.speed + s.phase));
      ctx.globalAlpha = a;
      ctx.fillStyle = '#cfe8ff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // horizon glow
    const hg = ctx.createLinearGradient(0, H - 160, 0, H);
    hg.addColorStop(0, 'rgba(80, 40, 180, 0)');
    hg.addColorStop(1, 'rgba(120, 60, 255, 0.18)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, H - 160, W, 160);

    this.drawMeteors(ctx);
    this.drawStars(ctx);
    this.drawParticles(ctx);
    if (this.state !== 'title') this.drawShip(ctx, u);
    if (this.state === 'playing' || this.state === 'paused') this.drawHud(ctx, u);
    if (this.bannerT > 0 && this.state === 'playing') this.drawBanner(ctx, u);

    ctx.restore();

    if (this.state === 'title') this.drawTitle(ctx, u);
    if (this.state === 'gameover') this.drawGameOver(ctx, u);
    if (this.state === 'paused') this.drawPaused(ctx, u);
  }

  drawShip(ctx, u) {
    const s = this.ship;
    const blink = this.invuln > 0 && Math.floor(this.time * 12) % 2 === 0;
    if (blink) return; // invulnerability blink
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.shadowColor = '#37e0ff';
    ctx.shadowBlur = 22;

    // engine flame
    const fl = 16 + Math.sin(this.time * 31) * 7 + (this.keys.left || this.keys.right ? 8 : 0);
    const fg = ctx.createLinearGradient(0, s.h / 2, 0, s.h / 2 + fl + 14);
    fg.addColorStop(0, '#ffe27a');
    fg.addColorStop(0.5, '#ff9a3c');
    fg.addColorStop(1, 'rgba(255, 80, 40, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-9, s.h / 2 - 2);
    ctx.lineTo(0, s.h / 2 + fl + 12);
    ctx.lineTo(9, s.h / 2 - 2);
    ctx.closePath();
    ctx.fill();

    // hull
    const hull = ctx.createLinearGradient(0, -s.h / 2, 0, s.h / 2);
    hull.addColorStop(0, '#b8f6ff');
    hull.addColorStop(0.45, '#37b6ff');
    hull.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(0, -s.h / 2 - 10);
    ctx.lineTo(s.w * 0.32, -s.h * 0.1);
    ctx.lineTo(s.w / 2, s.h / 2);
    ctx.lineTo(s.w * 0.18, s.h / 2 - 4);
    ctx.lineTo(-s.w * 0.18, s.h / 2 - 4);
    ctx.lineTo(-s.w / 2, s.h / 2);
    ctx.lineTo(-s.w * 0.32, -s.h * 0.1);
    ctx.closePath();
    ctx.fill();

    // cockpit
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#eafcff';
    ctx.beginPath();
    ctx.arc(0, -6, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#0b2a4a';
    ctx.beginPath();
    ctx.arc(0, -6, 4, 0, TAU);
    ctx.fill();

    // wing lights
    ctx.fillStyle = '#ff5ad1';
    ctx.beginPath();
    ctx.arc(-s.w * 0.38, s.h * 0.28, 3.5, 0, TAU);
    ctx.arc(s.w * 0.38, s.h * 0.28, 3.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawStars(ctx) {
    for (const s of this.stars) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.shadowColor = s.golden ? '#ffd94a' : '#ffe98a';
      ctx.shadowBlur = 16;
      ctx.fillStyle = s.golden ? '#ffd94a' : '#fff3a0';
      starPath(ctx, 0, 0, s.r, s.rot);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = s.golden ? '#fff7c0' : '#ffffff';
      starPath(ctx, 0, 0, s.r * 0.45, s.rot);
      ctx.fill();
      ctx.restore();
    }
  }

  drawMeteors(ctx) {
    for (const m of this.meteors) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      ctx.shadowColor = '#ff6a2a';
      ctx.shadowBlur = 18;
      const g = ctx.createRadialGradient(-m.r * 0.3, -m.r * 0.3, m.r * 0.1, 0, 0, m.r * 1.15);
      g.addColorStop(0, '#8a6a55');
      g.addColorStop(0.6, '#5a4034');
      g.addColorStop(1, '#2c1c16');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let i = 0; i < m.verts.length; i++) {
        const a = (i / m.verts.length) * TAU;
        const rad = m.r * m.verts[i];
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      // glowing cracks
      ctx.strokeStyle = 'rgba(255, 122, 40, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-m.r * 0.4, -m.r * 0.2);
      ctx.lineTo(0, 0);
      ctx.lineTo(m.r * 0.45, m.r * 0.25);
      ctx.stroke();
      ctx.restore();
      // ember trail
      ctx.fillStyle = 'rgba(255, 140, 60, 0.5)';
      ctx.beginPath();
      ctx.arc(m.x, m.y - m.r - 14, 2.5, 0, TAU);
      ctx.fill();
    }
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawHud(ctx, u) {
    const W = this.W;
    ctx.save();
    // top strip
    ctx.fillStyle = 'rgba(5, 5, 20, 0.55)';
    ctx.fillRect(0, 0, W, 64 * u + 8);
    ctx.fillStyle = 'rgba(120, 220, 255, 0.35)';
    ctx.fillRect(0, 64 * u + 8, W, 2);

    ctx.textBaseline = 'middle';

    // lives, top-left: hearts + count
    ctx.textAlign = 'left';
    for (let i = 0; i < 3; i++) {
      const hx = 30 * u + i * 34 * u;
      const hy = 34 * u;
      ctx.save();
      ctx.shadowColor = i < this.lives ? '#ff4d6d' : '#444';
      ctx.shadowBlur = i < this.lives ? 12 : 0;
      ctx.fillStyle = i < this.lives ? '#ff4d6d' : 'rgba(255,255,255,0.18)';
      heartPath(ctx, hx, hy, 11 * u);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#ffd7de';
    ctx.font = `bold ${Math.round(15 * u)}px 'Courier New', monospace`;
    ctx.fillText('LIVES', 30 * u, 58 * u);

    // score, top-center
    ctx.textAlign = 'center';
    ctx.shadowColor = '#37e0ff';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(30 * u)}px 'Courier New', monospace`;
    ctx.fillText('SCORE  ' + String(this.score).padStart(6, '0'), W / 2, 30 * u);
    ctx.shadowBlur = 0;
    if (this.multiplier() > 1) {
      ctx.fillStyle = '#ffb347';
      ctx.font = `bold ${Math.round(17 * u)}px 'Courier New', monospace`;
      ctx.fillText(`COMBO x${this.multiplier()}  (${this.combo} in a row)`, W / 2, 56 * u);
    } else if (this.combo > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = `${Math.round(15 * u)}px 'Courier New', monospace`;
      ctx.fillText(`COMBO ${this.combo}`, W / 2, 56 * u);
    }

    // wave + best, top-right
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c9a7ff';
    ctx.font = `bold ${Math.round(24 * u)}px 'Courier New', monospace`;
    ctx.fillText('WAVE ' + this.wave, W - 28 * u, 28 * u);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = `${Math.round(14 * u)}px 'Courier New', monospace`;
    ctx.fillText('BEST ' + String(Math.max(this.best, this.score)).padStart(6, '0'), W - 28 * u, 54 * u);

    // bottom hint
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `${Math.round(13 * u)}px 'Courier New', monospace`;
    ctx.fillText('← → / A D move · mouse steers · P pause · M sound', 16 * u, this.H - 16 * u);
    ctx.restore();
  }

  drawBanner(ctx, u) {
    const a = clamp(this.bannerT / 2, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#b26bff';
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(64 * u)}px 'Arial Black', Arial, sans-serif`;
    ctx.fillText(this.bannerText, this.W / 2, this.H * 0.34);
    ctx.restore();
  }

  drawTitle(ctx, u) {
    const W = this.W;
    const H = this.H;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 4, 16, 0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const grad = ctx.createLinearGradient(W / 2 - 320, 0, W / 2 + 320, 0);
    grad.addColorStop(0, '#37e0ff');
    grad.addColorStop(0.5, '#ffffff');
    grad.addColorStop(1, '#ff5ad1');
    ctx.shadowColor = '#7b2fff';
    ctx.shadowBlur = 34;
    ctx.fillStyle = grad;
    ctx.font = `900 ${Math.round(104 * u)}px 'Arial Black', Arial, sans-serif`;
    ctx.fillText('STARFALL', W / 2, H * 0.30);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffd94a';
    ctx.font = `900 ${Math.round(44 * u)}px 'Arial Black', Arial, sans-serif`;
    ctx.fillText('· A R C A D E ·', W / 2, H * 0.30 + 74 * u);

    ctx.fillStyle = '#dff6ff';
    ctx.font = `${Math.round(22 * u)}px Arial, sans-serif`;
    ctx.fillText('Catch the falling stars. Dodge the burning meteors.', W / 2, H * 0.47);
    ctx.fillStyle = '#ffb347';
    ctx.font = `bold ${Math.round(19 * u)}px Arial, sans-serif`;
    ctx.fillText('Chain catches to build your combo — up to x5!', W / 2, H * 0.47 + 34 * u);

    // controls card
    const cw = 460 * u;
    const ch = 132 * u;
    const cx = W / 2 - cw / 2;
    const cy = H * 0.56;
    ctx.fillStyle = 'rgba(10, 14, 40, 0.75)';
    ctx.strokeStyle = 'rgba(120, 220, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, 14 * u);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `${Math.round(18 * u)}px 'Courier New', monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('← →  or  A / D .... move ship', cx + 28 * u, cy + 32 * u);
    ctx.fillText('Mouse ............ steer ship', cx + 28 * u, cy + 62 * u);
    ctx.fillText('P pause · M mute · R restart', cx + 28 * u, cy + 92 * u);

    if (this.best > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd94a';
      ctx.font = `bold ${Math.round(20 * u)}px 'Courier New', monospace`;
      ctx.fillText('BEST  ' + String(this.best).padStart(6, '0'), W / 2, cy + ch + 36 * u);
    }

    const blink = Math.floor(this.time * 2) % 2 === 0;
    if (blink) {
      ctx.textAlign = 'center';
      ctx.shadowColor = '#37e0ff';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(26 * u)}px 'Courier New', monospace`;
      ctx.fillText('▶  PRESS ENTER OR CLICK TO START', W / 2, H * 0.86);
    }
    ctx.restore();
  }

  drawGameOver(ctx, u) {
    const W = this.W;
    const H = this.H;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 2, 12, 0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.shadowColor = '#ff2e4d';
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#ff5a6e';
    ctx.font = `900 ${Math.round(84 * u)}px 'Arial Black', Arial, sans-serif`;
    ctx.fillText('GAME OVER', W / 2, H * 0.28);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#9fb4ff';
    ctx.font = `bold ${Math.round(22 * u)}px 'Courier New', monospace`;
    ctx.fillText('FINAL SCORE', W / 2, H * 0.44);
    ctx.shadowColor = '#ffd94a';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffd94a';
    ctx.font = `bold ${Math.round(64 * u)}px 'Courier New', monospace`;
    ctx.fillText(String(this.score).padStart(6, '0'), W / 2, H * 0.44 + 58 * u);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#ffffff';
    ctx.font = `${Math.round(22 * u)}px 'Courier New', monospace`;
    ctx.fillText('BEST  ' + String(this.best).padStart(6, '0'), W / 2, H * 0.44 + 118 * u);
    if (this.newBest) {
      ctx.fillStyle = '#7dff9a';
      ctx.font = `bold ${Math.round(24 * u)}px 'Courier New', monospace`;
      ctx.fillText('★ NEW BEST! ★', W / 2, H * 0.44 + 156 * u);
    }

    ctx.fillStyle = '#9fb4ff';
    ctx.font = `${Math.round(19 * u)}px 'Courier New', monospace`;
    ctx.fillText('You reached WAVE ' + this.wave, W / 2, H * 0.44 + 196 * u);

    const blink = Math.floor(this.time * 2) % 2 === 0;
    if (blink) {
      ctx.shadowColor = '#37e0ff';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(24 * u)}px 'Courier New', monospace`;
      ctx.fillText('PRESS R OR CLICK TO RESTART', W / 2, H * 0.84);
    }
    ctx.restore();
  }

  drawPaused(ctx, u) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 4, 16, 0.6)';
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#37e0ff';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(64 * u)}px 'Arial Black', Arial, sans-serif`;
    ctx.fillText('PAUSED', this.W / 2, this.H * 0.42);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#dff6ff';
    ctx.font = `${Math.round(20 * u)}px Arial, sans-serif`;
    ctx.fillText('Press P to resume', this.W / 2, this.H * 0.42 + 56 * u);
    ctx.restore();
  }

  // -- input wiring (only the primary game instance gets this) -----------------
  bindInput() {
    const status = document.getElementById('status');
    const announce = () => {
      if (!status) return;
      const text = `Score ${this.score}, wave ${this.wave}, lives ${this.lives}, ${this.state}`;
      if (text !== this.lastStatus) {
        this.lastStatus = text;
        status.textContent = text;
      }
    };
    this.announce = announce;

    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        this.keys.left = true;
        e.preventDefault();
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        this.keys.right = true;
        e.preventDefault();
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (this.state === 'title' || this.state === 'gameover') this.startGame();
        e.preventDefault();
      } else if (e.key === 'r' || e.key === 'R') {
        if (this.state === 'gameover' || this.state === 'paused') this.startGame();
      } else if (e.key === 'p' || e.key === 'P') {
        if (this.state === 'playing') this.state = 'paused';
        else if (this.state === 'paused') this.state = 'playing';
      } else if (e.key === 'm' || e.key === 'M') {
        this.muted = !this.muted;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
    });
    const steer = (clientX) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = clientX - rect.left;
      this.mouseActive = true;
      this.mouseIdleT = 0;
    };
    window.addEventListener('mousemove', (e) => steer(e.clientX));
    window.addEventListener('mousedown', (e) => {
      this.ensureAudio();
      steer(e.clientX);
      if (this.state === 'title' || this.state === 'gameover') this.startGame();
    });
    window.addEventListener('touchstart', (e) => {
      this.ensureAudio();
      if (e.touches.length > 0) steer(e.touches[0].clientX);
      if (this.state === 'title' || this.state === 'gameover') this.startGame();
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
      if (e.touches.length > 0) steer(e.touches[0].clientX);
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('resize', () => {
      this.resize(window.innerWidth, window.innerHeight);
    });
  }

  startLoop() {
    let last = performance.now();
    const frame = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      this.step(dt);
      this.render();
      if (this.announce) this.announce();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}

// ---- headless self-test (?selftest=1) ----------------------------------------
function runSelfTest(canvas) {
  const lines = [];
  const check = (name, fn) => {
    try {
      const detail = fn();
      lines.push(`PASS ${name}${detail ? ' — ' + detail : ''}`);
    } catch (err) {
      lines.push(`FAIL ${name} — ${err.message}`);
    }
  };
  const assert = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };

  check('catch increases score', () => {
    const g = new Game(canvas, 7);
    g.startGame();
    const before = g.score;
    g.debugStar(g.ship.x, g.ship.y);
    g.step(0.016);
    assert(g.score > before, `score stayed ${before}`);
    return `score ${before} -> ${g.score}`;
  });

  check('combo builds on consecutive catches', () => {
    const g = new Game(canvas, 7);
    g.startGame();
    g.debugStar(g.ship.x, g.ship.y);
    g.step(0.016);
    g.debugStar(g.ship.x, g.ship.y);
    g.step(0.016);
    assert(g.combo === 2, `combo is ${g.combo}, expected 2`);
    return `combo=${g.combo} score=${g.score}`;
  });

  check('missed star resets combo', () => {
    const g = new Game(canvas, 7);
    g.startGame();
    g.combo = 5;
    const s = g.debugStar(50, g.H - 5);
    s.vy = 800; // step() clamps dt to 0.05, so 800 * 0.05 = 40px past the bottom
    g.step(0.1);
    assert(g.combo === 0, `combo is ${g.combo}, expected 0`);
    return 'combo reset to 0';
  });

  check('meteor hit loses a life', () => {
    const g = new Game(canvas, 7);
    g.startGame();
    g.debugMeteor(g.ship.x, g.ship.y);
    g.step(0.016);
    assert(g.lives === 2, `lives is ${g.lives}, expected 2`);
    assert(g.state === 'playing', `state is ${g.state}`);
    return 'lives 3 -> 2';
  });

  check('wave advances after quota catches', () => {
    const g = new Game(canvas, 7);
    g.startGame();
    g.catchesThisWave = g.quota - 1;
    g.debugStar(g.ship.x, g.ship.y);
    g.step(0.016);
    assert(g.wave === 2, `wave is ${g.wave}, expected 2`);
    return 'wave 1 -> 2';
  });

  check('combo multiplier raises points', () => {
    const g = new Game(canvas, 7);
    g.startGame();
    g.combo = 10;
    assert(g.multiplier() === 3, `multiplier is ${g.multiplier()}, expected 3`);
    const before = g.score;
    g.debugStar(g.ship.x, g.ship.y);
    g.step(0.016);
    assert(g.score - before === 30, `gained ${g.score - before}, expected 30`);
    return '10 pts x3 = 30';
  });

  check('game over triggers at 0 lives', () => {
    const g = new Game(canvas, 7);
    g.startGame();
    g.lives = 1;
    g.debugMeteor(g.ship.x, g.ship.y);
    g.step(0.016);
    assert(g.lives === 0, `lives is ${g.lives}`);
    assert(g.state === 'gameover', `state is ${g.state}, expected gameover`);
    return 'state=gameover';
  });

  check('restart works after game over', () => {
    const g = new Game(canvas, 7);
    g.startGame();
    g.lives = 1;
    g.debugMeteor(g.ship.x, g.ship.y);
    g.step(0.016);
    assert(g.state === 'gameover', 'not gameover before restart');
    g.startGame();
    assert(g.state === 'playing', `state is ${g.state}`);
    assert(g.score === 0 && g.lives === 3 && g.wave === 1,
      `score=${g.score} lives=${g.lives} wave=${g.wave}`);
    return 'playing, score 0, lives 3, wave 1';
  });

  const failed = lines.filter((l) => l.startsWith('FAIL')).length;
  const verdict = failed === 0 ? 'SELFTEST PASS' : `SELFTEST FAIL (${failed})`;
  const text = `${verdict}\n${lines.join('\n')}`;
  const el = document.getElementById('selftest');
  if (el) el.textContent = text;
  document.title = verdict;
  console.log(text);
}

// ---- boot --------------------------------------------------------------------
const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);
const seed = Number.parseInt(params.get('seed') || '1', 10) || 1;

const game = new Game(canvas, seed);
game.resize(window.innerWidth, window.innerHeight);
game.bindInput();

const shot = params.get('shot');
if (shot) {
  game.time = 2.0; // frozen clock: identical pixels every run; blink phase ON so the prompts show
  stageShot(game, shot);
  game.render();
} else if (params.get('selftest') === '1') {
  runSelfTest(canvas);
} else {
  game.startLoop();
}
