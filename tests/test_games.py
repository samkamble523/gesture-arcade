"""Unit tests for game logic, adaptive RPS AI, and leaderboard validation."""

from __future__ import annotations

import random

import pytest

from gesture_games.games import (
    LeaderboardStore,
    choose_ai_move,
    compute_combo_bonus,
    play_rps_round,
    resolve_rps_round,
    sanitize_player_name,
)
from gesture_games.models import ScoreSubmission


def test_compute_combo_bonus_caps_at_5x() -> None:
    assert compute_combo_bonus(10, 0) == 10
    assert compute_combo_bonus(10, 1) == 10
    assert compute_combo_bonus(10, 4) == 20
    assert compute_combo_bonus(10, 7) == 30
    assert compute_combo_bonus(10, 20) == 50
    with pytest.raises(ValueError):
        compute_combo_bonus(-5, 1)


@pytest.mark.parametrize(
    ("player", "ai", "expected"),
    [
        ("rock", "scissors", "win"),
        ("paper", "rock", "win"),
        ("scissors", "paper", "win"),
        ("rock", "paper", "loss"),
        ("paper", "scissors", "loss"),
        ("scissors", "rock", "loss"),
        ("rock", "rock", "draw"),
    ],
)
def test_resolve_rps_round(player, ai, expected) -> None:
    assert resolve_rps_round(player, ai) == expected


def test_adaptive_ai_counters_repeated_transition() -> None:
    history = ["rock", "paper", "rock", "paper", "rock"]
    rng = random.Random(1)
    move, strategy = choose_ai_move(history, difficulty="adaptive", rng=rng)
    assert strategy == "markov_counter"
    assert move == "scissors"  # beats predicted paper


def test_casual_ai_uses_random_opening() -> None:
    move, strategy = choose_ai_move(
        ["rock", "rock", "rock"], difficulty="casual", rng=random.Random(7)
    )
    assert strategy == "random_opening"
    assert move in ("rock", "paper", "scissors")


def test_play_rps_round_returns_valid_response() -> None:
    resp = play_rps_round("rock", ["paper", "scissors"], rng=random.Random(3))
    assert resp.player_move == "rock"
    assert resp.ai_move in ("rock", "paper", "scissors")
    assert resp.outcome in ("win", "loss", "draw")
    assert resp.message


def test_sanitize_player_name() -> None:
    assert sanitize_player_name("  Ada\tLovelace\x00 ") == "Ada Lovelace"
    assert sanitize_player_name("   \n  ") == "Player"
    assert len(sanitize_player_name("A" * 40)) == 20


def test_leaderboard_store_ranking_and_bounds() -> None:
    store = LeaderboardStore(max_per_game=5)
    entry = store.submit(
        ScoreSubmission(
            game_id="sky_slicer",
            player_name="TestPlayer",
            score=1500,
            best_combo=9,
            input_mode="pointer",
        )
    )
    assert entry.player_name == "TestPlayer"
    entries = store.list_entries("sky_slicer")
    assert entries[0].id == entry.id

    with pytest.raises(ValueError, match="exceeds max allowed"):
        store.submit(
            ScoreSubmission(
                game_id="rps_arena",
                player_name="Cheater",
                score=999999,
            )
        )
