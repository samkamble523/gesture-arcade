/**
 * Gesture RPS Arena — best-of-5 Rock-Paper-Scissors duel powered by
 * the adaptive Python FastAPI AI (/api/rps/play).
 */

const MOVE_META = {
  rock: { label: "ROCK", gesture: "Fist", color: "#fb7185" },
  paper: { label: "PAPER", gesture: "Open Palm", color: "#2dd4bf" },
  scissors: { label: "SCISSORS", gesture: "Peace", color: "#f59e0b" },
};

const BEATS = { rock: "scissors", paper: "rock", scissors: "paper" };

export class RPSArenaGame {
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
    this.playerWins = 0;
    this.aiWins = 0;
    this.streak = 0;
    this.bestCombo = 0;
    this.targetWins = 5;
    this.history = [];
    this.lastRound = null;
    this.busy = false;
    this.holdMove = null;
    this.holdProgress = 0;
    this.cooldown = 0;
    this.gameOver = false;
    this.statusLine = "Show Fist, Open Palm, or Peace — or press 1 / 2 / 3";
    this.particles.clear();
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  async submitMove(move) {
    if (this.busy || this.gameOver || !MOVE_META[move]) return;
    this.busy = true;
    this.holdProgress = 0;
    this.holdMove = null;

    let result;
    try {
      const resp = await fetch("/api/rps/play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player_move: move,
          history: this.history.slice(-20),
          difficulty: "adaptive",
        }),
      });
      if (!resp.ok) throw new Error("API unavailable");
      result = await resp.json();
    } catch {
      const choices = ["rock", "paper", "scissors"];
      const aiMove = choices[Math.floor(Math.random() * choices.length)];
      const outcome = move === aiMove ? "draw" : BEATS[move] === aiMove ? "win" : "loss";
      result = {
        player_move: move,
        ai_move: aiMove,
        outcome,
        message:
          outcome === "win" ? "Clean throw!" : outcome === "loss" ? "AI took the round." : "Mirror lock!",
        strategy: "local_fallback",
      };
    }

    this.history.push(move);
    this.lastRound = result;
    this.statusLine = result.message;

    if (result.outcome === "win") {
      this.playerWins += 1;
      this.streak += 1;
      if (this.streak > this.bestCombo) this.bestCombo = this.streak;
      const pts = 100 + Math.max(0, this.streak - 1) * 25;
      this.score += pts;
      this.sfx.win();
      this.particles.burst(this.width * 0.28, this.height * 0.44, "#2dd4bf", 20, 290);
      this.particles.popup(this.width * 0.5, this.height * 0.28, `+${pts}`, "#2dd4bf");
    } else if (result.outcome === "loss") {
      this.aiWins += 1;
      this.streak = 0;
      this.sfx.lose();
      this.particles.burst(this.width * 0.72, this.height * 0.44, "#fb7185", 16, 260);
    } else {
      this.sfx.draw();
    }

    this.onEvent?.(`You played ${move}, AI played ${result.ai_move}: ${result.outcome}.`);

    if (this.playerWins >= this.targetWins || this.aiWins >= this.targetWins) {
      this.gameOver = true;
      if (this.playerWins >= this.targetWins) {
        this.score += 150;
      }
    }

    this.cooldown = 0.85;
    this.busy = false;
  }

  update(dt, input) {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);

    if (!this.gameOver && !this.busy && this.cooldown <= 0) {
      const candidate = input.rpsMove;
      if (candidate && MOVE_META[candidate]) {
        if (this.holdMove === candidate) {
          this.holdProgress += dt / 0.72;
          if (this.holdProgress >= 1) {
            this.submitMove(candidate);
          }
        } else {
          this.holdMove = candidate;
          this.holdProgress = 0.08;
        }
      } else {
        this.holdMove = null;
        this.holdProgress = Math.max(0, this.holdProgress - dt * 2.5);
      }
    }

    this.particles.update(dt);
  }

  drawEmblem(ctx, move, cx, cy, r, accent) {
    ctx.save();
    ctx.translate(cx, cy);

    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#eef2f6";
    ctx.fillStyle = accent;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (move === "rock") {
      // Compact geometric fist emblem
      ctx.beginPath();
      ctx.roundRect(-r * 0.34, -r * 0.24, r * 0.68, r * 0.56, 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, -r * 0.08);
      ctx.lineTo(-r * 0.2, -r * 0.34);
      ctx.moveTo(0, -r * 0.08);
      ctx.lineTo(0, -r * 0.38);
      ctx.moveTo(r * 0.2, -r * 0.08);
      ctx.lineTo(r * 0.2, -r * 0.34);
      ctx.stroke();
    } else if (move === "paper") {
      // Open palm spread sheet emblem
      ctx.beginPath();
      ctx.roundRect(-r * 0.28, -r * 0.36, r * 0.56, r * 0.72, 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -r * 0.12);
      ctx.lineTo(r * 0.14, -r * 0.12);
      ctx.moveTo(-r * 0.14, r * 0.06);
      ctx.lineTo(r * 0.14, r * 0.06);
      ctx.moveTo(-r * 0.14, r * 0.22);
      ctx.lineTo(r * 0.04, r * 0.22);
      ctx.stroke();
    } else if (move === "scissors") {
      // Victory / blades emblem
      ctx.beginPath();
      ctx.moveTo(-r * 0.26, -r * 0.32);
      ctx.lineTo(r * 0.22, r * 0.18);
      ctx.moveTo(r * 0.26, -r * 0.32);
      ctx.lineTo(-r * 0.22, r * 0.18);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-r * 0.22, r * 0.24, r * 0.12, 0, Math.PI * 2);
      ctx.arc(r * 0.22, r * 0.24, r * 0.12, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.font = `700 ${Math.round(r * 0.65)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = "rgba(238,242,246,0.35)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 0, 2);
    }

    ctx.restore();
  }

  draw(ctx) {
    const w = this.width;
    const h = this.height;
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.38, 30, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, "#1c1f28");
    bgGrad.addColorStop(1, "#080c12");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const cardR = Math.min(w * 0.11, h * 0.18, 86);
    const leftX = w * 0.28;
    const rightX = w * 0.72;
    const centerY = h * 0.44;

    const pMove = this.lastRound?.player_move || this.holdMove;
    const aMove = this.lastRound?.ai_move;

    // Labels
    ctx.textAlign = "center";
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillStyle = "#9fb0c4";
    ctx.fillText(`YOU · ${this.playerWins}/${this.targetWins}`, leftX, centerY - cardR - 22);
    ctx.fillText(`PYTHON AI · ${this.aiWins}/${this.targetWins}`, rightX, centerY - cardR - 22);

    this.drawEmblem(
      ctx,
      pMove,
      leftX,
      centerY,
      cardR,
      pMove ? MOVE_META[pMove].color : "rgba(238,242,246,0.22)",
    );
    this.drawEmblem(
      ctx,
      aMove,
      rightX,
      centerY,
      cardR,
      aMove ? MOVE_META[aMove].color : "rgba(238,242,246,0.22)",
    );

    // Hold countdown ring for webcam gesture lock-in
    if (this.holdMove && this.holdProgress > 0.02) {
      ctx.save();
      ctx.strokeStyle = MOVE_META[this.holdMove].color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(
        leftX,
        centerY,
        cardR + 10,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.holdProgress),
      );
      ctx.stroke();
      ctx.restore();
    }

    // Center VS / Outcome badge
    ctx.font = '700 22px "Space Grotesk", sans-serif';
    if (this.lastRound) {
      const outcomeColor =
        this.lastRound.outcome === "win"
          ? "#2dd4bf"
          : this.lastRound.outcome === "loss"
            ? "#fb7185"
            : "#f59e0b";
      ctx.fillStyle = outcomeColor;
      ctx.fillText(this.lastRound.outcome.toUpperCase(), w * 0.5, centerY - 6);
      ctx.font = '500 12px "JetBrains Mono", monospace';
      ctx.fillStyle = "#9fb0c4";
      ctx.fillText(`ai: ${this.lastRound.strategy}`, w * 0.5, centerY + 18);
    } else {
      ctx.fillStyle = "rgba(238,242,246,0.35)";
      ctx.fillText("VS", w * 0.5, centerY + 4);
    }

    // Status message above controls
    ctx.font = '600 15px "Space Grotesk", sans-serif';
    ctx.fillStyle = "#eef2f6";
    ctx.fillText(this.statusLine, w * 0.5, h * 0.72);

    this.particles.draw(ctx);
  }

  getHudState() {
    return {
      score: this.score,
      combo: Math.max(1, this.streak),
      bestCombo: this.bestCombo,
      lives: Math.max(0, this.targetWins - this.aiWins),
      gameOver: this.gameOver,
    };
  }
}
