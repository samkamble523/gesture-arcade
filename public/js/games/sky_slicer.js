/**
 * Sky Slicer — sweep your index finger (or pointer) across ascending plasma orbs
 * while dodging dark hazard cores.
 */

const ORB_PALETTE = ["#2dd4bf", "#38bdf8", "#fb7185", "#f59e0b"];

export class SkySlicerGame {
  constructor(sfx, particles, onEvent) {
    this.sfx = sfx;
    this.particles = particles;
    this.onEvent = onEvent;
    this.reset(960, 540);
  }

  reset(width, height) {
    this.width = width;
    this.height = height;
    this.orbs = [];
    this.halves = [];
    this.trail = [];
    this.score = 0;
    this.lives = 3;
    this.combo = 0;
    this.bestCombo = 0;
    this.comboTimer = 0;
    this.spawnTimer = 0.35;
    this.elapsed = 0;
    this.shake = 0;
    this.gameOver = false;
    this.particles.clear();
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  spawnWave() {
    const waveSize = Math.random() < Math.min(0.45, 0.15 + this.elapsed * 0.008) ? 2 : 1;
    for (let i = 0; i < waveSize; i++) {
      const roll = Math.random();
      const isBomb = roll < Math.min(0.24, 0.13 + this.elapsed * 0.002);
      const isGolden = !isBomb && roll > 0.88;
      const radius = isBomb ? 25 : isGolden ? 26 : 24 + Math.random() * 11;
      const x = this.width * (0.14 + Math.random() * 0.72);
      const driftTowardCenter = (this.width * 0.5 - x) * (0.35 + Math.random() * 0.35);
      const speedScale = Math.sqrt(this.height / 540);
      this.orbs.push({
        x,
        y: this.height + radius + 12,
        vx: driftTowardCenter + (Math.random() - 0.5) * 90,
        vy: -(520 + Math.random() * 145) * speedScale,
        radius,
        color: isBomb ? "#1f2937" : isGolden ? "#f59e0b" : ORB_PALETTE[Math.floor(Math.random() * ORB_PALETTE.length)],
        isBomb,
        isGolden,
        sliced: false,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 3.2,
      });
    }
  }

  sliceOrb(orb) {
    orb.sliced = true;
    if (orb.isBomb) {
      this.lives = Math.max(0, this.lives - 1);
      this.combo = 0;
      this.comboTimer = 0;
      this.shake = 12;
      this.sfx.bomb();
      this.particles.burst(orb.x, orb.y, "#fb7185", 22, 340);
      this.particles.popup(orb.x, orb.y - 10, "HAZARD -1", "#fb7185");
      this.onEvent?.(`Hazard hit. ${this.lives} lives left.`);
      if (this.lives <= 0) {
        this.gameOver = true;
      }
      return;
    }

    this.combo += 1;
    this.comboTimer = 1.45;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    const multiplier = Math.min(5, 1 + Math.floor((this.combo - 1) / 3));
    const base = orb.isGolden ? 25 : 10;
    const gained = base * multiplier;
    this.score += gained;
    this.sfx.slice(this.combo);
    this.particles.burst(orb.x, orb.y, orb.color, orb.isGolden ? 20 : 14, 290);
    this.particles.popup(
      orb.x,
      orb.y - 12,
      multiplier > 1 ? `+${gained} ×${multiplier}` : `+${gained}`,
      orb.isGolden ? "#fde68a" : "#eef2f6",
    );

    // Split visual halves
    for (const dir of [-1, 1]) {
      this.halves.push({
        x: orb.x,
        y: orb.y,
        vx: orb.vx + dir * (95 + Math.random() * 55),
        vy: orb.vy - 40,
        radius: orb.radius,
        color: orb.color,
        dir,
        life: 0.7,
        maxLife: 0.7,
      });
    }
  }

  segmentHitsCircle(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.0001) {
      t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / lenSq));
    }
    const px = x1 + t * dx;
    const py = y1 + t * dy;
    return Math.hypot(px - cx, py - cy) <= r;
  }

  update(dt, input) {
    if (this.gameOver) return;
    this.elapsed += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 36);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnWave();
      const baseGap = Math.max(0.55, 1.15 - this.elapsed * 0.01);
      this.spawnTimer = baseGap + Math.random() * 0.28;
    }

    // Blade trail tracking
    let prevPt = null;
    if (input.hasPointer) {
      const x = input.x * this.width;
      const y = input.y * this.height;
      prevPt = this.trail.length > 0 ? this.trail[this.trail.length - 1] : null;
      this.trail.push({ x, y, life: 0.2 });
      if (this.trail.length > 18) this.trail.shift();

      if (prevPt && Math.hypot(x - prevPt.x, y - prevPt.y) > 2) {
        for (const orb of this.orbs) {
          if (orb.sliced) continue;
          if (this.segmentHitsCircle(prevPt.x, prevPt.y, x, y, orb.x, orb.y, orb.radius + 14)) {
            this.sliceOrb(orb);
          }
        }
      }
    }

    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt;
      if (this.trail[i].life <= 0) this.trail.splice(i, 1);
    }

    const gravity = 460 * (this.height / 540);
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      if (orb.sliced) {
        this.orbs.splice(i, 1);
        continue;
      }
      orb.vy += gravity * dt;
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      orb.rot += orb.vrot * dt;

      if (orb.y > this.height + orb.radius + 40 && orb.vy > 0) {
        if (!orb.isBomb && !orb.isGolden) {
          this.combo = 0;
        }
        this.orbs.splice(i, 1);
      }
    }

    for (let i = this.halves.length - 1; i >= 0; i--) {
      const h = this.halves[i];
      h.life -= dt;
      if (h.life <= 0) {
        this.halves.splice(i, 1);
        continue;
      }
      h.vy += gravity * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
    }

    this.particles.update(dt);
  }

  draw(ctx) {
    const w = this.width;
    const h = this.height;
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    // Subtle radial arena glow
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.9, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, "#13222d");
    bgGrad.addColorStop(1, "#080c12");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Split orb halves
    for (const half of this.halves) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, half.life / half.maxLife);
      ctx.translate(half.x, half.y);
      ctx.fillStyle = half.color;
      ctx.beginPath();
      if (half.dir < 0) {
        ctx.arc(0, 0, half.radius, Math.PI * 0.5, Math.PI * 1.5);
      } else {
        ctx.arc(0, 0, half.radius, -Math.PI * 0.5, Math.PI * 0.5);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Active orbs
    for (const orb of this.orbs) {
      ctx.save();
      ctx.translate(orb.x, orb.y);
      ctx.rotate(orb.rot);

      if (orb.isBomb) {
        ctx.fillStyle = "#181f29";
        ctx.beginPath();
        ctx.arc(0, 0, orb.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#fb7185";
        ctx.stroke();

        // Hazard X mark
        ctx.strokeStyle = "#fb7185";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-9, -9);
        ctx.lineTo(9, 9);
        ctx.moveTo(9, -9);
        ctx.lineTo(-9, 9);
        ctx.stroke();
      } else {
        ctx.fillStyle = orb.color;
        ctx.beginPath();
        ctx.arc(0, 0, orb.radius, 0, Math.PI * 2);
        ctx.fill();

        // Specular highlight
        ctx.fillStyle = "rgba(255,255,255,0.38)";
        ctx.beginPath();
        ctx.arc(-orb.radius * 0.28, -orb.radius * 0.28, orb.radius * 0.26, 0, Math.PI * 2);
        ctx.fill();

        if (orb.isGolden) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#fef3c7";
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Blade trail
    if (this.trail.length > 1) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 1; i < this.trail.length; i++) {
        const p0 = this.trail[i - 1];
        const p1 = this.trail[i];
        const t = i / this.trail.length;
        ctx.strokeStyle = `rgba(45, 212, 191, ${0.85 * t})`;
        ctx.lineWidth = 2 + 12 * t;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      const tip = this.trail[this.trail.length - 1];
      ctx.fillStyle = "#eef2f6";
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    this.particles.draw(ctx);
    ctx.restore();
  }

  getHudState() {
    return {
      score: this.score,
      combo: Math.min(5, 1 + Math.floor(Math.max(0, this.combo - 1) / 3)),
      bestCombo: this.bestCombo,
      lives: this.lives,
      gameOver: this.gameOver,
    };
  }
}
