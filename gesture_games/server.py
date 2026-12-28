"""FastAPI server for Gesture Arcade API and local static hosting."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .games import GAME_CATALOG, GAME_MAP, LeaderboardStore, play_rps_round
from .gestures import classify_landmarks
from .models import (
    ClassifyRequest,
    GameId,
    GameMeta,
    GestureResult,
    LeaderboardEntry,
    RPSRoundRequest,
    RPSRoundResponse,
    ScoreSubmission,
)

BASE_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = BASE_DIR / "public"

leaderboard_store = LeaderboardStore()

app = FastAPI(
    title="Gesture Arcade API",
    version=__version__,
    description=(
        "Python hand-gesture classification, adaptive RPS AI, and arcade leaderboard API "
        "for Gesture Arcade."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Return service status and package version."""
    return {
        "status": "ok",
        "service": "gesture-arcade",
        "version": __version__,
    }


@app.get("/api/games", response_model=list[GameMeta])
def list_games() -> list[GameMeta]:
    """Return metadata for all playable hand-gesture games."""
    return list(GAME_CATALOG)


@app.post("/api/gestures/classify", response_model=GestureResult)
def classify_gesture(payload: ClassifyRequest) -> GestureResult:
    """Classify 21 normalized hand landmarks using the pure-Python gesture engine."""
    try:
        return classify_landmarks(payload.landmarks)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/rps/play", response_model=RPSRoundResponse)
def rps_play(payload: RPSRoundRequest) -> RPSRoundResponse:
    """Play one round of Rock-Paper-Scissors against the adaptive Python AI."""
    return play_rps_round(
        player_move=payload.player_move,
        history=payload.history,
        difficulty=payload.difficulty,
    )


@app.get("/api/leaderboard", response_model=list[LeaderboardEntry])
def get_all_leaderboards() -> list[LeaderboardEntry]:
    """Return top scores across all games."""
    return leaderboard_store.list_entries()


@app.get("/api/leaderboard/{game_id}", response_model=list[LeaderboardEntry])
def get_game_leaderboard(game_id: GameId) -> list[LeaderboardEntry]:
    """Return top scores for a specific game."""
    if game_id not in GAME_MAP:
        raise HTTPException(status_code=404, detail=f"Unknown game: {game_id}")
    return leaderboard_store.list_entries(game_id)


@app.post("/api/leaderboard", response_model=LeaderboardEntry, status_code=201)
def submit_score(payload: ScoreSubmission) -> LeaderboardEntry:
    """Validate and record a finished game score."""
    try:
        return leaderboard_store.submit(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


if PUBLIC_DIR.is_dir():
    @app.get("/", include_in_schema=False)
    def serve_index() -> FileResponse:
        return FileResponse(PUBLIC_DIR / "index.html")

    app.mount("/", StaticFiles(directory=str(PUBLIC_DIR), html=True), name="public")
