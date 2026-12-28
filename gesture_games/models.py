"""Pydantic models shared across the gesture engine, game logic, and FastAPI API."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

GameId = Literal["sky_slicer", "rps_arena", "aero_paddle"]
GestureName = Literal[
    "open_palm",
    "fist",
    "peace",
    "point",
    "thumbs_up",
    "pinch",
    "three",
    "four",
    "rock_on",
    "unknown",
]
RPSMove = Literal["rock", "paper", "scissors"]
RPSOutcome = Literal["win", "loss", "draw"]
Handedness = Literal["Left", "Right", "Unknown"]


class Landmark(BaseModel):
    """Normalized 3D MediaPipe hand landmark coordinate."""

    x: float = Field(..., ge=-0.5, le=1.5)
    y: float = Field(..., ge=-0.5, le=1.5)
    z: float = Field(default=0.0)


class FingerStates(BaseModel):
    """Boolean extension state for each of the five fingers."""

    thumb: bool
    index: bool
    middle: bool
    ring: bool
    pinky: bool

    @property
    def extended_count(self) -> int:
        return sum((self.thumb, self.index, self.middle, self.ring, self.pinky))


class ClassifyRequest(BaseModel):
    """Payload containing the 21 MediaPipe hand landmarks to classify."""

    landmarks: list[Landmark] = Field(..., min_length=21, max_length=21)
    handedness: Handedness = "Unknown"


class GestureResult(BaseModel):
    """Result returned by the 21-landmark hand gesture classifier."""

    gesture: GestureName
    confidence: float = Field(..., ge=0.0, le=1.0)
    fingers: FingerStates
    extended_count: int = Field(..., ge=0, le=5)
    pinch_distance: float = Field(..., ge=0.0)
    is_pinching: bool
    rps_move: RPSMove | None = None
    pointer_x: float
    pointer_y: float
    palm_center_x: float
    palm_center_y: float


class GameMeta(BaseModel):
    """Public metadata describing a playable arcade game."""

    id: GameId
    title: str
    tagline: str
    description: str
    primary_gesture: str
    fallback_control: str
    accent: str
    max_plausible_score: int


class RPSRoundRequest(BaseModel):
    """Request to resolve a Rock-Paper-Scissors round against the adaptive AI."""

    player_move: RPSMove
    history: list[RPSMove] = Field(default_factory=list, max_length=30)
    difficulty: Literal["casual", "adaptive"] = "adaptive"


class RPSRoundResponse(BaseModel):
    """Outcome of a single Rock-Paper-Scissors round."""

    player_move: RPSMove
    ai_move: RPSMove
    outcome: RPSOutcome
    message: str
    strategy: str


class ScoreSubmission(BaseModel):
    """Leaderboard score submission payload."""

    game_id: GameId
    player_name: str = Field(..., min_length=1, max_length=20)
    score: int = Field(..., ge=0)
    best_combo: int = Field(default=0, ge=0, le=500)
    input_mode: Literal["camera", "pointer", "keyboard"] = "camera"


class LeaderboardEntry(BaseModel):
    """Stored leaderboard record."""

    id: str
    game_id: GameId
    player_name: str
    score: int
    best_combo: int
    input_mode: Literal["camera", "pointer", "keyboard"]
    created_at: datetime
    is_house_benchmark: bool = False
