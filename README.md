# Gesture Arcade

Play real-time hand gesture arcade games powered by **Python**, **FastAPI**, **MediaPipe Hand Landmarker**, and **HTML5 Canvas**.

Deployable straight to **Vercel** (Python serverless API + static arcade stage) and runnable locally in **Python + OpenCV + MediaPipe** webcam mode.

## Games Included

1. **Sky Slicer** — Sweep your index finger (`Point`) across ascending plasma orbs to chain combos while dodging hazard cores.
2. **Gesture RPS Arena** — Flash a `Fist` (Rock), `Open Palm` (Paper), or `Peace` (Scissors) to duel an adaptive Python AI (`POST /api/rps/play`) using Markov transition & frequency counters.
3. **Aero Paddle** — Glide your hand left/right to steer the kinetic deflector, shatter prism blocks, and `Pinch` to widen your paddle.

Every game also supports **mouse, touch, and keyboard fallback** so you can play immediately without a webcam.

## Architecture

```text
api/index.py                 # Vercel Python serverless entrypoint
gesture_games/
  models.py                  # Shared Pydantic v2 schemas
  gestures.py                # Pure-Python 21-landmark classifier & swipe detector
  games.py                   # Game catalog, combo math, adaptive RPS AI, leaderboard store
  server.py                  # FastAPI server (+ local static file serving)
  desktop.py                 # Optional local OpenCV + MediaPipe desktop runner
public/
  index.html                 # Responsive HTML5 Arcade UI + accessible native dialogs
  styles.css                 # Vanilla CSS tokens (dark/light) & reduced-motion support
  js/
    app.js                   # App controller, dialogs, audio, API integration
    engine.js                # Particles, popups, Web Audio SFX, hand skeleton overlay
    hand_tracker.js          # Browser MediaPipe Tasks Vision wrapper + local mirror classifier
    games/                   # Sky Slicer, Gesture RPS Arena, Aero Paddle
tests/                       # Pytest unit & FastAPI integration suite
```

## Quick Start (Web + Python API)

```bash
pip install -r requirements-dev.txt
uvicorn gesture_games.server:app --reload --port 8000
```

Open `http://localhost:8000` in your browser. Click **Enable Camera** to activate local in-browser MediaPipe hand tracking (video frames never leave your device), or click **Start Game** to play with mouse/keyboard.

## Optional Local Python + OpenCV Mode

```bash
pip install -r requirements-desktop.txt
python -m gesture_games.desktop
```

## Running Tests & Lint

```bash
ruff check gesture_games api tests
pytest
```

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service status and version |
| `GET` | `/api/games` | Metadata for all arcade games |
| `POST` | `/api/gestures/classify` | Classify 21 MediaPipe hand landmarks in Python |
| `POST` | `/api/rps/play` | Resolve a Rock-Paper-Scissors round vs adaptive AI |
| `GET` | `/api/leaderboard/{game_id}` | Fetch ranked scores for a game |
| `POST` | `/api/leaderboard` | Validate and store a new score |

> Note: Leaderboard entries are stored in memory per serverless instance for zero-config deployment. House benchmark targets are explicitly labeled.

## License

MIT
