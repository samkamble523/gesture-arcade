"""Integration tests for the FastAPI endpoints and Vercel entrypoint."""

from __future__ import annotations

from fastapi.testclient import TestClient

from api.index import app as vercel_app
from gesture_games.server import app, leaderboard_store
from tests.test_gestures import _build_hand

client = TestClient(app)


def test_vercel_entrypoint_exports_fastapi_app() -> None:
    assert vercel_app is app


def test_health_endpoint() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "gesture-arcade"


def test_games_catalog_endpoint() -> None:
    resp = client.get("/api/games")
    assert resp.status_code == 200
    games = resp.json()
    assert [g["id"] for g in games] == ["sky_slicer", "rps_arena", "aero_paddle"]


def test_classify_gesture_endpoint() -> None:
    lms = [lm.model_dump() for lm in _build_hand(index=True, middle=True)]
    resp = client.post("/api/gestures/classify", json={"landmarks": lms, "handedness": "Right"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["gesture"] == "peace"
    assert body["rps_move"] == "scissors"
    assert body["extended_count"] == 2


def test_classify_gesture_rejects_wrong_landmark_count() -> None:
    resp = client.post("/api/gestures/classify", json={"landmarks": [{"x": 0.5, "y": 0.5}]})
    assert resp.status_code == 422


def test_rps_play_endpoint() -> None:
    resp = client.post(
        "/api/rps/play",
        json={"player_move": "rock", "history": ["rock", "paper"], "difficulty": "adaptive"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["player_move"] == "rock"
    assert body["outcome"] in ("win", "loss", "draw")
    assert "strategy" in body


def test_leaderboard_flow_and_validation() -> None:
    leaderboard_store.reset()

    initial = client.get("/api/leaderboard/sky_slicer")
    assert initial.status_code == 200
    assert len(initial.json()) >= 2

    created = client.post(
        "/api/leaderboard",
        json={
            "game_id": "sky_slicer",
            "player_name": "Sam",
            "score": 1450,
            "best_combo": 11,
            "input_mode": "camera",
        },
    )
    assert created.status_code == 201
    assert created.json()["player_name"] == "Sam"

    updated = client.get("/api/leaderboard/sky_slicer").json()
    assert updated[0]["player_name"] == "Sam"
    assert updated[0]["score"] == 1450

    too_high = client.post(
        "/api/leaderboard",
        json={"game_id": "rps_arena", "player_name": "Oops", "score": 999999},
    )
    assert too_high.status_code == 422

    bad_game = client.get("/api/leaderboard/unknown_game")
    assert bad_game.status_code == 422

    leaderboard_store.reset()


def test_serves_static_index() -> None:
    resp = client.get("/")
    assert resp.status_code == 200
    assert "Gesture Arcade" in resp.text
