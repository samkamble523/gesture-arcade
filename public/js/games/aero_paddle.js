/**
 * Aero Paddle — steer a kinetic deflector left/right with your palm
 * (or mouse / Arrow keys). Pinch or press Space to widen your paddle.
 */

const ROW_COLORS = ["#fb7185", "#f59e0b", "#2dd4bf", "#38bdf8"];

export class AeroPaddleGame {
  constructor(sfx, particles, onEvent) {
    this.sfx = sfx;
    this.particles = particles;
    this.onEvent = onEvent;
    this.reset(960, 540);
  }

  reset(width, height) {
    this.width = width;
    this.height = height;
    this.score = 0;
    this.lives = 3;
    this.combo = 0;
    this.bestCombo = 0;
    this.level = 1;
    this.gameOver = false;
    this.shake = 0;

    this.basePaddleW = Math.min(168, width * 0.17);
    this.paddleW = this.basePaddleW;
    this.paddleH = 14;
    this.paddleX = width * 0.5;
    this.paddleY = height - 42;

    this.buildBricks();
    this.resetBall();
    this.particles.clear();
  }

  resize(width, height) {
    const rx = this.width ? width / this.width : 1;
    const ry = this.height ? height / this.height : 1;
    this.width = width;
    this.height = height;
    this.basePaddleW = Math.min(168, width * 0.17);
    this.paddleX *= rx;
    this.paddleY = height - 42;
    this.ball.x *= rx;
    this.ball.y *= ry;
    for (const b of this.bricks) {
      b.x *= rx;
      b.y *= ry;
      b.w *= rx;
      b.h *= ry;
    }
  }

  buildBricks() {
    this.bricks = [];
    const cols = 9;
    const rows = 4;
    const sidePad = this.width * 0.08;
    const gap = 8;
    const brickW = (this.width - sidePad * 2 - gap * (cols - 1)) / cols;
    const brickH = Math.max(18, this.height * 0.042);
    const startY = Math.max(76, this.height * 0.14);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.bricks.push({
          x: sidePad + c * (brickW + gap),
          y: startY + r * (brickH + gap),
          w: brickW,
          h: brickH,
          color: ROW_COLORS[r % ROW_COLORS.length],
          alive: true,
        });
      }
    }
  }

  resetBall() {
    const speed = 340 + (this.level - 1) * 45;
    const angle = -Math.PI * 0.32 - Math.random() * Math.PI * 0.36;
    this.ball = {
      x: this.width * 0.5,
      y: this.paddleY - 26,
      vx: Math.cos(angle) * speed * (Math.random() < 0.5 ? 1 : -1),
      vy: -Math.abs(Math.sin(angle) * speed),
      r: 9,
    };
  }

  update(dt, input) {
    if (this.gameOver) return;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 32);

    // Pinch or Space widens deflector smoothly
    const targetW = input.isPinching ? this.basePaddleW * 1.42 : this.basePaddleW;
    this.paddleW += (targetW - this.paddleW) * Math.min(1, dt * 12);

    if (input.hasPointer) {
      const targetX = input.x * this.width;
      this.paddleX += (targetX - this.paddleX) * Math.min(1, dt * 16);
    } else if (input.moveDir !== 0) {
      this.paddleX += input.moveDir * this.width * 0.85 * dt;
    }

    const half = this.paddleW * 0.5;
    this.paddleX = Math.max(half + 10, Math.min(this.width - half - 10, this.paddleX));

    // Ball motion
    const b = this.ball;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    if (b.x - b.r < 0) {
      b.x = b.r;
      b.vx = Math.abs(b.vx);
      this.sfx.hit();
    } else if (b.x + b.r > this.width) {
      b.x = this.width - b.r;
      b.vx = -Math.abs(b.vx);
      this.sfx.hit();
    }

    if (b.y - b.r < 0) {
      b.y = b.r;
      b.vy = Math.abs(b.vy);
      this.sfx.hit();
    }

    // Paddle bounce
    if (
      b.vy > 0 &&
      b.y + b.r >= this.paddleY &&
      b.y - b.r <= this.paddleY + this.paddleH &&
      b.x >= this.paddleX - half - b.r &&
      b.x <= this.paddleX + half + b.r
    ) {
      const rel = (b.x - this.paddleX) / half;
      const speed = Math.min(640, Math.hypot(b.vx, b.vy) * 1.015);
      const angle = rel * (Math.PI * 0.36);
      b.vx = Math.sin(angle) * speed;
      b.vy = -Math.cos(angle) * speed;
      b.y = this.paddleY - b.r - 1;
      this.combo = 0;
      this.sfx.hit();
      this.particles.burst(b.x, this.paddleY, "#38bdf8", 8, 170);
    }

    // Brick collisions
    let remaining = 0;
    for (const brick of this.bricks) {
      if (!brick.alive) continue;
      remaining += 1;
      const hitX = Math.max(brick.x, Math.min(b.x, brick.x + brick.w));
      const hitY = Math.max(brick.y, Math.min(b.y, brick.y + brick.h));
      if (Math.hypot(b.x - hitX, b.y - hitY) <= b.r) {
        brick.alive = false;
        remaining -= 1;
        this.combo += 1;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        const mult = Math.min(5, 1 + Math.floor((this.combo - 1) / 3));
        const pts = 25 * mult;
        this.score += pts;
        this.shake = 5;
        this.sfx.slice(this.combo);
        this.particles.burst(brick.x + brick.w * 0.5, brick.y + brick.h * 0.5, brick.color, 12, 240);
        this.particles.popup(brick.x + brick.w * 0.5, brick.y, `+${pts}`, brick.color);

        const overlapLeft = Math.abs(b.x - brick.x);
        const overlapRight = Math.abs(brick.x + brick.w - b.x);
        const overlapTop = Math.abs(b.y - brick.y);
        const overlapBottom = Math.abs(brick.y + brick.h - b.y);
        if (Math.min(overlapLeft, overlapRight) < Math.min(overlapTop, overlapBottom)) {
          b.vx = -b.vx;
        } else {
          b.vy = -b.vy;
        }
        break;
      }
    }

    if (remaining === 0) {
      this.level += 1;
      this.score += 200;
      this.particles.popup(this.width * 0.5, this.height * 0.5, `WAVE ${this.level}`, "#2dd4bf");
      this.onEvent?.(`Wave ${this.level} cleared.`);
      this.buildBricks();
      this.resetBall();
    }

    // Missed ball
    if (b.y - b.r > this.height + 16) {
      this.lives = Math.max(0, this.lives - 1);
      this.combo = 0;
      this.sfx.bomb();
      this.onEvent?.(`Ball missed. ${this.lives} lives remaining.`);
      if (this.lives <= 0) {
        this.gameOver = true;
      } else {
        this.resetBall();
      }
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

    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.85, 30, w * 0.5, h * 0.45, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, "#102030");
    bgGrad.addColorStop(1, "#080c12");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    for (const brick of this.bricks) {
      if (!brick.alive) continue;
      ctx.fillStyle = brick.color;
      ctx.beginPath();
      ctx.roundRect(brick.x, brick.y, brick.w, brick.h, 5);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.2)";
      ctx.fillRect(brick.x + 4, brick.y + 3, brick.w - 8, 3);
    }

    // Paddle
    const half = this.paddleW * 0.5;
    ctx.fillStyle = this.paddleW > this.basePaddleW * 1.1 ? "#f59e0b" : "#38bdf8";
    ctx.beginPath();
    ctx.roundRect(this.paddleX - half, this.paddleY, this.paddleW, this.paddleH, 7);
    ctx.fill();

    // Ball
    ctx.fillStyle = "#eef2f6";
    ctx.beginPath();
    ctx.arc(this.ball.x, this.ball.y, this.ball.r, 0, Math.PI * 2);
    ctx.fill();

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
