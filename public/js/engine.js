/**
 * Shared canvas utilities, particle/popup effects, Web Audio SFX, and hand skeleton overlay.
 */

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export function fitCanvasToContainer(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.max(320, Math.round(rect.width * dpr));
  const targetH = Math.max(240, Math.round(rect.height * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  return { width: rect.width, height: rect.height, dpr };
}

export class ParticleSystem {
  constructor() {
    this.particles = [];
    this.popups = [];
  }

  burst(x, y, color, count = 14, speed = 260) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const mag = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.7,
        size: 3 + Math.random() * 4,
        color,
      });
    }
  }

  popup(x, y, text, color = "#eef2f6") {
    this.popups.push({
      x,
      y,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y -= 52 * dt;
    }
  }

  draw(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha + 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const pop of this.popups) {
      const alpha = Math.max(0, pop.life / pop.maxLife);
      ctx.globalAlpha = alpha;
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillStyle = "#080c12";
      ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;
  }

  clear() {
    this.particles.length = 0;
    this.popups.length = 0;
  }
}

export function drawHandSkeleton(ctx, landmarks, width, height, accent = "#2dd4bf") {
  if (!landmarks || landmarks.length !== 21) return;

  ctx.save();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = "rgba(238, 242, 246, 0.28)";
  ctx.beginPath();
  for (const [a, b] of HAND_CONNECTIONS) {
    ctx.moveTo(landmarks[a].x * width, landmarks[a].y * height);
    ctx.lineTo(landmarks[b].x * width, landmarks[b].y * height);
  }
  ctx.stroke();

  for (let i = 0; i < landmarks.length; i++) {
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    ctx.fillStyle = i === 8 ? accent : isTip ? "#f59e0b" : "rgba(238, 242, 246, 0.55)";
    ctx.beginPath();
    ctx.arc(landmarks[i].x * width, landmarks[i].y * height, isTip ? 4.8 : 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export class SoundFX {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtor();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  tone(freq, endFreq, duration, type = "sine", volume = 0.09) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  slice(combo = 1) {
    const boost = Math.min(260, combo * 22);
    this.tone(420 + boost, 760 + boost, 0.11, "triangle", 0.08);
  }

  hit() {
    this.tone(240, 520, 0.08, "sine", 0.07);
  }

  bomb() {
    this.tone(170, 48, 0.3, "sawtooth", 0.12);
  }

  win() {
    this.tone(523, 659, 0.12, "triangle", 0.09);
    setTimeout(() => this.tone(659, 784, 0.16, "triangle", 0.09), 90);
  }

  lose() {
    this.tone(280, 180, 0.22, "sawtooth", 0.08);
  }

  draw() {
    this.tone(360, 360, 0.14, "sine", 0.06);
  }
}
