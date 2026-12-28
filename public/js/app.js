import {
  ParticleSystem,
  SoundFX,
  drawHandSkeleton,
  fitCanvasToContainer,
} from "./engine.js";
import {
  HandTracker,
  buildSampleHandLandmarks,
} from "./hand_tracker.js";
import { SkySlicerGame } from "./games/sky_slicer.js";
import { RPSArenaGame } from "./games/rps_arena.js";
import { AeroPaddleGame } from "./games/aero_paddle.js";

const DEFAULT_GAMES = {
  sky_slicer: {
    id: "sky_slicer",
    title: "Sky Slicer",
    description:
      "Sweep your index finger across ascending plasma orbs to build chain combos while dodging dark hazard cores.",
    primary_gesture: "Point / Index Trail",
    fallback_control: "Mouse or touch drag",
    accent: "#2dd4bf",
  },
  rps_arena: {
    id: "rps_arena",
    title: "Gesture RPS Arena",
    description:
      "Flash a Fist for Rock, Open Palm for Paper, or Peace sign for Scissors. Our Python AI studies your move patterns in real time.",
    primary_gesture: "Fist / Palm / Peace",
    fallback_control: "Click or press 1 / 2 / 3",
    accent: "#f59e0b",
  },
  aero_paddle: {
    id: "aero_paddle",
    title: "Aero Paddle",
    description:
      "Glide your hand left and right to deflect the kinetic pulse, shatter prism blocks, and pinch to widen your deflector.",
    primary_gesture: "Open Palm Glide + Pinch",
    fallback_control: "Mouse move or Arrow / A-D keys",
    accent: "#38bdf8",
  },
};

const els = {
  canvas: document.getElementById("game-canvas"),
  stageOverlay: document.getElementById("stage-overlay"),
  overlayTitle: document.getElementById("overlay-title"),
  overlayDesc: document.getElementById("overlay-desc"),
  overlayStats: document.getElementById("overlay-stats"),
  finalScore: document.getElementById("final-score"),
  finalCombo: document.getElementById("final-combo"),
  scoreForm: document.getElementById("score-submit-form"),
  playerName: document.getElementById("player-name-input"),
  submitStatus: document.getElementById("score-submit-status"),
  btnPlay: document.getElementById("btn-play"),
  btnOverlayCamera: document.getElementById("btn-overlay-camera"),
  btnCamera: document.getElementById("btn-camera"),
  cameraBtnLabel: document.getElementById("camera-btn-label"),
  cameraStatusMsg: document.getElementById("camera-status-msg"),
  cameraPip: document.getElementById("camera-pip"),
  webcamVideo: document.getElementById("webcam-video"),
  pipLabel: document.getElementById("pip-label"),
  btnPipToggle: document.getElementById("btn-pip-toggle"),
  btnPause: document.getElementById("btn-pause"),
  btnRestart: document.getElementById("btn-restart"),
  btnSound: document.getElementById("btn-sound"),
  soundOn: document.getElementById("sound-icon-on"),
  soundOff: document.getElementById("sound-icon-off"),
  btnTheme: document.getElementById("btn-theme"),
  themeIcon: document.getElementById("theme-icon"),
  btnLeaderboard: document.getElementById("btn-leaderboard"),
  btnHelp: document.getElementById("btn-help"),
  hudScore: document.getElementById("hud-score"),
  hudCombo: document.getElementById("hud-combo"),
  hudLives: document.getElementById("hud-lives"),
  hudInputMode: document.getElementById("hud-input-mode"),
  hudGesture: document.getElementById("hud-gesture"),
  hudApiStatus: document.getElementById("hud-api-status"),
  gesturePrimary: document.getElementById("gesture-primary"),
  gestureFallback: document.getElementById("gesture-fallback"),
  rpsControls: document.getElementById("rps-controls"),
  announcer: document.getElementById("live-announcer"),
  btnVerifyPython: document.getElementById("btn-verify-python"),
  apiInspector: document.getElementById("api-inspector"),
  inspectorOutput: document.getElementById("inspector-output"),
  btnCloseInspector: document.getElementById("btn-close-inspector"),
  helpDialog: document.getElementById("help-dialog"),
  lbDialog: document.getElementById("leaderboard-dialog"),
  lbTbody: document.getElementById("lb-tbody"),
};

const ctx = els.canvas.getContext("2d");
const sfx = new SoundFX();
const particles = new ParticleSystem();
const tracker = new HandTracker(els.webcamVideo);

function announce(text) {
  els.announcer.textContent = text;
}

const games = {
  sky_slicer: new SkySlicerGame(sfx, particles, announce),
  rps_arena: new RPSArenaGame(sfx, particles, announce),
  aero_paddle: new AeroPaddleGame(sfx, particles, announce),
};

let catalog = { ...DEFAULT_GAMES };
let activeGameId = "sky_slicer";
let mode = "idle"; // idle | playing | paused | gameover
let pipVisible = true;
let rafId = null;
let lastTs = performance.now();
let stageSize = { width: 960, height: 540, dpr: 1 };
let activeLbFilter = "sky_slicer";
let currentInputMode = "pointer";

const pointer = {
  hasPointer: false,
  x: 0.5,
  y: 0.5,
  isDown: false,
};

const keys = {
  left: false,
  right: false,
  space: false,
};

function setupDialogFallbacks() {
  // Fallback for browsers without native Invoker Commands (`command` / `commandfor`).
  if (!("commandForElement" in HTMLButtonElement.prototype)) {
    for (const btn of document.querySelectorAll("[command='show-modal'][commandfor]")) {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.getAttribute("commandfor"));
        if (target && typeof target.showModal === "function") target.showModal();
      });
    }
  }

  // Fallback for browsers without <dialog closedby="any">.
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const isOutside = (event, dialog) => {
      const r = dialog.getBoundingClientRect();
      return (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      );
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    }
  }
}

function resizeStage() {
  stageSize = fitCanvasToContainer(els.canvas);
  ctx.setTransform(stageSize.dpr, 0, 0, stageSize.dpr, 0, 0);
  for (const g of Object.values(games)) {
    g.resize(stageSize.width, stageSize.height);
  }
}

function syncHud() {
  const state = games[activeGameId].getHudState();
  els.hudScore.textContent = String(state.score);
  els.hudCombo.textContent = `${state.combo}×`;
  els.hudLives.textContent = String(state.lives);
}

function showOverlay(kind) {
  const meta = catalog[activeGameId];
  els.stageOverlay.hidden = false;
  els.scoreForm.hidden = true;
  els.submitStatus.hidden = true;
  els.overlayStats.hidden = true;
  els.rpsControls.hidden = true;
  els.btnPause.hidden = true;
  els.btnRestart.hidden = true;

  if (kind === "idle") {
    els.overlayTitle.textContent = meta.title;
    els.overlayDesc.textContent = meta.description;
    els.btnPlay.textContent = "Start Game";
    els.btnOverlayCamera.hidden = tracker.active;
  } else if (kind === "paused") {
    els.overlayTitle.textContent = "Paused";
    els.overlayDesc.textContent = "Take a breather. Resume whenever your hand is ready.";
    els.btnPlay.textContent = "Resume";
    els.btnOverlayCamera.hidden = true;
    els.btnRestart.hidden = false;
  } else if (kind === "gameover") {
    const state = games[activeGameId].getHudState();
    els.overlayTitle.textContent = "Round Complete";
    els.overlayDesc.textContent =
      activeGameId === "rps_arena"
        ? games.rps_arena.playerWins >= games.rps_arena.targetWins
          ? "You outplayed the adaptive Python AI!"
          : "The Python AI edged this match — rematch?"
        : "Solid run! Save your score or jump right back in.";
    els.finalScore.textContent = String(state.score);
    els.finalCombo.textContent = String(state.bestCombo);
    els.overlayStats.hidden = false;
    els.scoreForm.hidden = false;
    els.btnPlay.textContent = "Play Again";
    els.btnOverlayCamera.hidden = true;
    els.btnRestart.hidden = true;
  }
}

function startGame() {
  sfx.unlock();
  if (mode === "paused") {
    mode = "playing";
    els.stageOverlay.hidden = true;
    els.btnPause.hidden = false;
    els.btnRestart.hidden = false;
    els.btnPause.textContent = "Pause";
    els.rpsControls.hidden = activeGameId !== "rps_arena";
    return;
  }

  games[activeGameId].reset(stageSize.width, stageSize.height);
  mode = "playing";
  els.stageOverlay.hidden = true;
  els.btnPause.hidden = false;
  els.btnRestart.hidden = false;
  els.btnPause.textContent = "Pause";
  els.rpsControls.hidden = activeGameId !== "rps_arena";
  syncHud();
  announce(`Started ${catalog[activeGameId].title}.`);
}

function pauseGame() {
  if (mode !== "playing") return;
  mode = "paused";
  showOverlay("paused");
}

function selectGame(gameId) {
  if (!games[gameId]) return;
  activeGameId = gameId;
  activeLbFilter = gameId;

  for (const tab of document.querySelectorAll(".game-tab")) {
    const active = tab.dataset.game === gameId;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  }

  const meta = catalog[gameId];
  els.gesturePrimary.textContent = meta.primary_gesture;
  els.gestureFallback.textContent = meta.fallback_control;

  games[gameId].reset(stageSize.width, stageSize.height);
  mode = "idle";
  syncHud();
  showOverlay("idle");
}

async function toggleCamera() {
  sfx.unlock();
  if (tracker.active) {
    tracker.stop();
    els.btnCamera.setAttribute("aria-pressed", "false");
    els.cameraBtnLabel.textContent = "Enable Camera";
    els.cameraPip.hidden = true;
    els.btnPipToggle.hidden = true;
    els.hudInputMode.textContent = "Mouse / Keys";
    els.hudGesture.textContent = "—";
    els.cameraStatusMsg.textContent = "";
    currentInputMode = "pointer";
    return;
  }

  try {
    els.btnCamera.disabled = true;
    els.btnOverlayCamera.disabled = true;
    await tracker.start((msg) => {
      els.cameraStatusMsg.textContent = msg;
    });
    els.btnCamera.setAttribute("aria-pressed", "true");
    els.cameraBtnLabel.textContent = "Camera Live";
    els.cameraPip.hidden = !pipVisible;
    els.btnPipToggle.hidden = false;
    els.hudInputMode.textContent = "Webcam Hand";
    els.btnOverlayCamera.hidden = true;
    currentInputMode = "camera";
    announce("Webcam hand tracking enabled.");
  } catch (err) {
    els.cameraStatusMsg.textContent =
      err?.message || "Could not start camera. You can still play with mouse or keyboard.";
    els.btnCamera.setAttribute("aria-pressed", "false");
    currentInputMode = "pointer";
  } finally {
    els.btnCamera.disabled = false;
    els.btnOverlayCamera.disabled = false;
  }
}

async function fetchApiMetadata() {
  try {
    const [healthResp, gamesResp] = await Promise.all([
      fetch("/api/health"),
      fetch("/api/games"),
    ]);
    if (!healthResp.ok) throw new Error("health failed");
    const health = await healthResp.json();
    els.hudApiStatus.textContent = `v${health.version} OK`;

    if (gamesResp.ok) {
      const list = await gamesResp.json();
      for (const item of list) {
        catalog[item.id] = item;
      }
      const meta = catalog[activeGameId];
      els.gesturePrimary.textContent = meta.primary_gesture;
      els.gestureFallback.textContent = meta.fallback_control;
      if (mode === "idle") {
        els.overlayTitle.textContent = meta.title;
        els.overlayDesc.textContent = meta.description;
      }
    }
  } catch {
    els.hudApiStatus.textContent = "Offline";
  }
}

async function loadLeaderboard(gameId) {
  activeLbFilter = gameId;
  for (const btn of document.querySelectorAll(".lb-filter")) {
    btn.classList.toggle("active", btn.dataset.lbGame === gameId);
  }
  els.lbTbody.innerHTML = '<tr><td colspan="5" class="lb-empty">Loading scores…</td></tr>';

  try {
    const resp = await fetch(`/api/leaderboard/${gameId}`);
    if (!resp.ok) throw new Error("Failed");
    const rows = await resp.json();
    if (!rows.length) {
      els.lbTbody.innerHTML = '<tr><td colspan="5" class="lb-empty">No scores yet. Play a round!</td></tr>';
      return;
    }
    els.lbTbody.innerHTML = "";
    rows.forEach((entry, idx) => {
      const tr = document.createElement("tr");
      const nameTd = document.createElement("td");
      nameTd.textContent = entry.player_name;
      if (entry.is_house_benchmark) {
        const tag = document.createElement("span");
        tag.className = "bench-tag";
        tag.textContent = "target";
        nameTd.appendChild(tag);
      }

      const rankTd = document.createElement("td");
      rankTd.className = "mono";
      rankTd.textContent = String(idx + 1);

      const scoreTd = document.createElement("td");
      scoreTd.className = "mono";
      scoreTd.textContent = String(entry.score);

      const comboTd = document.createElement("td");
      comboTd.className = "mono";
      comboTd.textContent = `${entry.best_combo}×`;

      const modeTd = document.createElement("td");
      modeTd.textContent = entry.input_mode;

      tr.append(rankTd, nameTd, scoreTd, comboTd, modeTd);
      els.lbTbody.appendChild(tr);
    });
  } catch {
    els.lbTbody.innerHTML = '<tr><td colspan="5" class="lb-empty">Could not reach leaderboard API.</td></tr>';
  }
}

async function handleScoreSubmit(event) {
  event.preventDefault();
  const state = games[activeGameId].getHudState();
  const name = els.playerName.value.trim() || "Player";
  const submitBtn = document.getElementById("btn-save-score");
  submitBtn.disabled = true;

  try {
    const resp = await fetch("/api/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        game_id: activeGameId,
        player_name: name,
        score: state.score,
        best_combo: state.bestCombo,
        input_mode: currentInputMode,
      }),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.detail || "Save failed");
    }
    els.submitStatus.textContent = "Saved to leaderboard!";
    els.submitStatus.hidden = false;
    els.scoreForm.hidden = true;
    announce("Score saved to leaderboard.");
  } catch (err) {
    els.submitStatus.textContent = err?.message || "Could not save score.";
    els.submitStatus.hidden = false;
  } finally {
    submitBtn.disabled = false;
  }
}

async function inspectPythonClassifier() {
  els.apiInspector.hidden = false;
  els.inspectorOutput.textContent = "Sending 21 hand landmarks to Python API…";
  const landmarks = tracker.latestLandmarks
    ? tracker.latestLandmarks.map(({ x, y, z }) => ({ x, y, z }))
    : buildSampleHandLandmarks(activeGameId === "rps_arena" ? "peace" : "open_palm");

  try {
    const resp = await fetch("/api/gestures/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ landmarks, handedness: "Right" }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`HTTP ${resp.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`);
    }
    const data = await resp.json();
    els.inspectorOutput.textContent = JSON.stringify(
      { source: tracker.latestLandmarks ? "live_webcam" : "sample_pose", result: data },
      null,
      2,
    );
  } catch (err) {
    els.inspectorOutput.textContent = `Error: ${err?.message || "API unreachable"}`;
  }
}

function buildInputState(handResult) {
  const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (handResult) {
    const usePalm = activeGameId === "aero_paddle";
    return {
      hasPointer: true,
      x: usePalm ? handResult.palmCenterX : handResult.pointerX,
      y: usePalm ? handResult.palmCenterY : handResult.pointerY,
      isPinching: handResult.isPinching,
      rpsMove: handResult.rpsMove,
      moveDir,
    };
  }
  return {
    hasPointer: pointer.hasPointer && moveDir === 0,
    x: pointer.x,
    y: pointer.y,
    isPinching: pointer.isDown || keys.space,
    rpsMove: null,
    moveDir,
  };
}

function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
  lastTs = now;

  const handResult = tracker.update(now);
  if (tracker.active) {
    if (handResult) {
      const label = handResult.gesture.replace("_", " ").toUpperCase();
      els.hudGesture.textContent = label;
      els.pipLabel.textContent = label;
    } else {
      els.hudGesture.textContent = "NO HAND";
      els.pipLabel.textContent = "SHOW HAND";
    }
  }

  const input = buildInputState(handResult);
  const activeGame = games[activeGameId];

  if (mode === "playing") {
    activeGame.update(dt, input);
    syncHud();
    if (activeGame.getHudState().gameOver) {
      mode = "gameover";
      showOverlay("gameover");
    }
  }

  activeGame.draw(ctx);

  if (tracker.active && tracker.latestLandmarks) {
    drawHandSkeleton(ctx, tracker.latestLandmarks, stageSize.width, stageSize.height, catalog[activeGameId].accent);
  }

  rafId = requestAnimationFrame(loop);
}

function bindEvents() {
  window.addEventListener("resize", resizeStage);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && mode === "playing") pauseGame();
  });

  for (const tab of document.querySelectorAll(".game-tab")) {
    tab.addEventListener("click", () => selectGame(tab.dataset.game));
  }

  els.btnPlay.addEventListener("click", startGame);
  els.btnPause.addEventListener("click", pauseGame);
  els.btnRestart.addEventListener("click", () => {
    mode = "idle";
    startGame();
  });

  els.btnCamera.addEventListener("click", toggleCamera);
  els.btnOverlayCamera.addEventListener("click", toggleCamera);

  els.btnPipToggle.addEventListener("click", () => {
    pipVisible = !pipVisible;
    els.cameraPip.hidden = !pipVisible || !tracker.active;
    els.btnPipToggle.textContent = pipVisible ? "Hide Cam" : "Show Cam";
    els.btnPipToggle.setAttribute("aria-pressed", String(pipVisible));
  });

  els.btnSound.addEventListener("click", () => {
    sfx.enabled = !sfx.enabled;
    els.btnSound.setAttribute("aria-pressed", String(sfx.enabled));
    els.soundOn.hidden = !sfx.enabled;
    els.soundOff.hidden = sfx.enabled;
  });

  els.btnTheme.addEventListener("click", () => {
    const root = document.documentElement;
    const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    els.themeIcon.textContent = next === "light" ? "☾" : "◐";
  });

  els.btnLeaderboard.addEventListener("click", () => loadLeaderboard(activeLbFilter));
  for (const btn of document.querySelectorAll(".lb-filter")) {
    btn.addEventListener("click", () => loadLeaderboard(btn.dataset.lbGame));
  }

  els.scoreForm.addEventListener("submit", handleScoreSubmit);
  els.btnVerifyPython.addEventListener("click", inspectPythonClassifier);
  els.btnCloseInspector.addEventListener("click", () => {
    els.apiInspector.hidden = true;
  });

  for (const btn of document.querySelectorAll(".rps-btn")) {
    btn.addEventListener("click", () => {
      if (activeGameId === "rps_arena" && mode === "playing") {
        games.rps_arena.submitMove(btn.dataset.move);
      }
    });
  }

  // Pointer input on canvas
  const updatePointer = (e) => {
    const rect = els.canvas.getBoundingClientRect();
    pointer.x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    pointer.y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    pointer.hasPointer = true;
  };
  els.canvas.addEventListener("pointermove", updatePointer);
  els.canvas.addEventListener("pointerdown", (e) => {
    sfx.unlock();
    pointer.isDown = true;
    updatePointer(e);
  });
  window.addEventListener("pointerup", () => {
    pointer.isDown = false;
  });
  els.canvas.addEventListener("pointerleave", () => {
    pointer.hasPointer = false;
  });

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (document.activeElement?.tagName === "INPUT") return;
    if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") {
      keys.left = true;
      currentInputMode = tracker.active ? "camera" : "keyboard";
    } else if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") {
      keys.right = true;
      currentInputMode = tracker.active ? "camera" : "keyboard";
    } else if (e.key === " ") {
      keys.space = true;
    } else if (activeGameId === "rps_arena" && mode === "playing") {
      if (e.key === "1") games.rps_arena.submitMove("rock");
      if (e.key === "2") games.rps_arena.submitMove("paper");
      if (e.key === "3") games.rps_arena.submitMove("scissors");
    } else if (e.key.toLowerCase() === "p" && (mode === "playing" || mode === "paused")) {
      if (mode === "playing") pauseGame();
      else startGame();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") keys.left = false;
    else if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = false;
    else if (e.key === " ") keys.space = false;
  });
}

setupDialogFallbacks();
resizeStage();
bindEvents();
selectGame("sky_slicer");
fetchApiMetadata();
if (!rafId) rafId = requestAnimationFrame(loop);
