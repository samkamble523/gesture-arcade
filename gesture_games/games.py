"""Core game catalog, adaptive RPS AI, combo math, and leaderboard store."""

from __future__ import annotations

import random
import threading
import uuid
from collections import Counter
from collections.abc import Sequence
from datetime import UTC, datetime

from .models import (
    GameId,
    GameMeta,
    LeaderboardEntry,
    RPSMove,
    RPSOutcome,
    RPSRoundResponse,
    ScoreSubmission,
)

GAME_CATALOG: tuple[GameMeta, ...] = (
    GameMeta(
        id="sky_slicer",
        title="Sky Slicer",
        tagline="Slice glowing orbs mid-air. Dodge hazard cores.",
        description=(
            "Sweep your index finger across ascending plasma orbs to build "
            "chain combos while dodging dark hazard cores."
        ),
        primary_gesture="Point / Index Trail",
        fallback_control="Mouse or touch drag",
        accent="#2dd4bf",
        max_plausible_score=25000,
    ),
    GameMeta(
        id="rps_arena",
        title="Gesture RPS Arena",
        tagline="Outsmart an adaptive Python opponent in best-of-5 duels.",
        description=(
            "Flash a Fist for Rock, Open Palm for Paper, or Peace sign for "
            "Scissors. Our Python AI studies your move patterns in real time."
        ),
        primary_gesture="Fist / Palm / Peace",
        fallback_control="Click or press 1 / 2 / 3",
        accent="#f59e0b",
        max_plausible_score=5000,
    ),
    GameMeta(
        id="aero_paddle",
        title="Aero Paddle",
        tagline="Steer your kinetic deflector with your palm across the stage.",
        description=(
            "Glide your hand left and right to deflect the kinetic pulse, "
            "shatter prism blocks, and trigger pinch-dash power-ups."
        ),
        primary_gesture="Open Palm Glide + Pinch",
        fallback_control="Mouse move or Arrow / A-D keys",
        accent="#38bdf8",
        max_plausible_score=20000,
    ),
)

GAME_MAP: dict[GameId, GameMeta] = {g.id: g for g in GAME_CATALOG}

BEATS: dict[RPSMove, RPSMove] = {
    "rock": "scissors",
    "paper": "rock",
    "scissors": "paper",
}

COUNTER_TO: dict[RPSMove, RPSMove] = {v: k for k, v in BEATS.items()}

OUTCOME_MESSAGES: dict[RPSOutcome, tuple[str, ...]] = {
    "win": (
        "Clean read! Point awarded.",
        "Sharp reflex — you took the round.",
        "AI outplayed on the draw.",
    ),
    "loss": (
        "AI anticipated your pattern.",
        "Caught by the counter-read.",
        "Close exchange — AI edges ahead.",
    ),
    "draw": (
        "Mirror lock! Go again.",
        "Stalemate — break the tie next throw.",
        "Matched move for move.",
    ),
}


def compute_combo_bonus(base_points: int, combo: int) -> int:
    """Scale slice or brick points cleanly by streak multiplier (capped at 5x)."""
    if base_points < 0:
        raise ValueError("base_points cannot be negative")
    multiplier = min(5, 1 + max(0, combo - 1) // 3)
    return base_points * multiplier


def resolve_rps_round(player_move: RPSMove, ai_move: RPSMove) -> RPSOutcome:
    """Determine round outcome from the player's perspective."""
    if player_move == ai_move:
        return "draw"
    if BEATS[player_move] == ai_move:
        return "win"
    return "loss"


def choose_ai_move(
    history: Sequence[RPSMove],
    difficulty: str = "adaptive",
    rng: random.Random | None = None,
) -> tuple[RPSMove, str]:
    """Choose the AI's Rock-Paper-Scissors move using transition & frequency analysis."""
    generator = rng or random.Random()
    moves: tuple[RPSMove, ...] = ("rock", "paper", "scissors")

    if difficulty == "casual" or len(history) < 2:
        return generator.choice(moves), "random_opening"

    # Check if the player has a strong recent repeat or transition habit.
    last_move = history[-1]
    transitions: Counter[RPSMove] = Counter()
    for prev_move, next_move in zip(history, history[1:], strict=False):
        if prev_move == last_move:
            transitions[next_move] += 1

    if transitions and generator.random() < 0.72:
        predicted, freq = transitions.most_common(1)[0]
        if freq >= 1:
            return COUNTER_TO[predicted], "markov_counter"

    counts = Counter(history)
    most_common_move, _ = counts.most_common(1)[0]
    if generator.random() < 0.65:
        return COUNTER_TO[most_common_move], "frequency_counter"

    return generator.choice(moves), "mixed_probe"


def play_rps_round(
    player_move: RPSMove,
    history: Sequence[RPSMove],
    difficulty: str = "adaptive",
    rng: random.Random | None = None,
) -> RPSRoundResponse:
    """Run one complete RPS round against the AI and return a structured response."""
    generator = rng or random.Random()
    ai_move, strategy = choose_ai_move(history, difficulty=difficulty, rng=generator)
    outcome = resolve_rps_round(player_move, ai_move)
    message = generator.choice(OUTCOME_MESSAGES[outcome])
    return RPSRoundResponse(
        player_move=player_move,
        ai_move=ai_move,
        outcome=outcome,
        message=message,
        strategy=strategy,
    )


def sanitize_player_name(name: str) -> str:
    """Strip control characters and collapse whitespace for safe leaderboard display."""
    chars = (
        " " if ch.isspace() else ch
        for ch in name
        if ch.isprintable() or ch.isspace()
    )
    cleaned = " ".join("".join(chars).split())
    return cleaned[:20] if cleaned else "Player"


class LeaderboardStore:
    """Thread-safe in-memory leaderboard with labeled house benchmark entries."""

    def __init__(self, max_per_game: int = 25) -> None:
        self._max_per_game = max_per_game
        self._lock = threading.Lock()
        self._entries: dict[GameId, list[LeaderboardEntry]] = {}
        self.reset()

    def reset(self) -> None:
        """Reset store to initial labeled house benchmarks."""
        now = datetime.now(UTC)
        with self._lock:
            self._entries = {
                "sky_slicer": [
                    LeaderboardEntry(
                        id="bench-slicer-1",
                        game_id="sky_slicer",
                        player_name="Benchmark · Gold",
                        score=1200,
                        best_combo=12,
                        input_mode="camera",
                        created_at=now,
                        is_house_benchmark=True,
                    ),
                    LeaderboardEntry(
                        id="bench-slicer-2",
                        game_id="sky_slicer",
                        player_name="Benchmark · Silver",
                        score=650,
                        best_combo=7,
                        input_mode="camera",
                        created_at=now,
                        is_house_benchmark=True,
                    ),
                ],
                "rps_arena": [
                    LeaderboardEntry(
                        id="bench-rps-1",
                        game_id="rps_arena",
                        player_name="Benchmark · Gold",
                        score=500,
                        best_combo=4,
                        input_mode="camera",
                        created_at=now,
                        is_house_benchmark=True,
                    ),
                    LeaderboardEntry(
                        id="bench-rps-2",
                        game_id="rps_arena",
                        player_name="Benchmark · Silver",
                        score=300,
                        best_combo=2,
                        input_mode="camera",
                        created_at=now,
                        is_house_benchmark=True,
                    ),
                ],
                "aero_paddle": [
                    LeaderboardEntry(
                        id="bench-paddle-1",
                        game_id="aero_paddle",
                        player_name="Benchmark · Gold",
                        score=1800,
                        best_combo=15,
                        input_mode="camera",
                        created_at=now,
                        is_house_benchmark=True,
                    ),
                    LeaderboardEntry(
                        id="bench-paddle-2",
                        game_id="aero_paddle",
                        player_name="Benchmark · Silver",
                        score=900,
                        best_combo=8,
                        input_mode="camera",
                        created_at=now,
                        is_house_benchmark=True,
                    ),
                ],
            }

    def list_entries(self, game_id: GameId | None = None) -> list[LeaderboardEntry]:
        with self._lock:
            if game_id is not None:
                return list(self._entries.get(game_id, []))
            all_entries: list[LeaderboardEntry] = []
            for items in self._entries.values():
                all_entries.extend(items)
            all_entries.sort(key=lambda e: (-e.score, e.created_at))
            return all_entries[: self._max_per_game]

    def submit(self, payload: ScoreSubmission) -> LeaderboardEntry:
        meta = GAME_MAP[payload.game_id]
        if payload.score > meta.max_plausible_score:
            raise ValueError(
                f"Score {payload.score} exceeds max allowed {meta.max_plausible_score} "
                f"for {payload.game_id}"
            )

        entry = LeaderboardEntry(
            id=uuid.uuid4().hex[:12],
            game_id=payload.game_id,
            player_name=sanitize_player_name(payload.player_name),
            score=payload.score,
            best_combo=payload.best_combo,
            input_mode=payload.input_mode,
            created_at=datetime.now(UTC),
            is_house_benchmark=False,
        )

        with self._lock:
            bucket = self._entries.setdefault(payload.game_id, [])
            bucket.append(entry)
            bucket.sort(key=lambda e: (-e.score, e.created_at))
            del bucket[self._max_per_game :]
        return entry
