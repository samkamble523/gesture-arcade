"""Unit tests for the pure-Python 21-landmark hand gesture classifier."""

from __future__ import annotations

import pytest

from gesture_games.gestures import (
    classify_landmarks,
    detect_fingers,
    detect_swipe,
    gesture_to_rps,
)
from gesture_games.models import Landmark


def _build_hand(
    thumb: bool = False,
    index: bool = False,
    middle: bool = False,
    ring: bool = False,
    pinky: bool = False,
    pinch: bool = False,
    thumb_up: bool = False,
    scale: float = 1.0,
) -> list[Landmark]:
    """Construct a geometrically valid 21-landmark hand pose for testing."""
    pts: list[tuple[float, float]] = [(0.50, 0.85)]

    # Thumb (1..4)
    if pinch:
        pts.extend([(0.44, 0.77), (0.41, 0.69), (0.42, 0.56), (0.41, 0.24)])
    elif thumb_up:
        pts.extend([(0.44, 0.76), (0.42, 0.66), (0.41, 0.52), (0.40, 0.39)])
    elif thumb:
        pts.extend([(0.42, 0.77), (0.35, 0.68), (0.29, 0.59), (0.24, 0.50)])
    else:
        pts.extend([(0.45, 0.78), (0.46, 0.72), (0.49, 0.69), (0.52, 0.68)])

    # Helper for the 4 fingers (MCP, PIP, DIP, TIP)
    def finger_pts(x_base: float, y_mcp: float, extended: bool, dx_tip: float = 0.0) -> None:
        if extended:
            pts.extend([
                (x_base, y_mcp),
                (x_base + dx_tip * 0.35, y_mcp - 0.15),
                (x_base + dx_tip * 0.7, y_mcp - 0.28),
                (x_base + dx_tip, y_mcp - 0.39),
            ])
        else:
            # Curled back toward palm
            pts.extend([
                (x_base, y_mcp),
                (x_base, y_mcp + 0.04),
                (x_base, y_mcp + 0.09),
                (x_base, y_mcp + 0.12),
            ])

    if pinch:
        pts.extend([(0.43, 0.58), (0.42, 0.43), (0.41, 0.31), (0.41, 0.23)])
    else:
        finger_pts(0.43, 0.58, index, dx_tip=-0.03)
    finger_pts(0.50, 0.56, middle, dx_tip=0.0)
    finger_pts(0.57, 0.58, ring, dx_tip=0.03)
    finger_pts(0.64, 0.62, pinky, dx_tip=0.06)

    # Apply scaling around wrist for distance-invariance tests.
    wx, wy = pts[0]
    return [Landmark(x=wx + (x - wx) * scale, y=wy + (y - wy) * scale, z=0.0) for x, y in pts]


@pytest.mark.parametrize(
    ("pose_kwargs", "expected_gesture", "expected_rps"),
    [
        (
            {"thumb": True, "index": True, "middle": True, "ring": True, "pinky": True},
            "open_palm",
            "paper",
        ),
        ({}, "fist", "rock"),
        ({"index": True, "middle": True}, "peace", "scissors"),
        ({"index": True}, "point", None),
        ({"index": True, "middle": True, "ring": True}, "three", None),
        ({"index": True, "middle": True, "ring": True, "pinky": True}, "four", "paper"),
        ({"index": True, "pinky": True}, "rock_on", None),
        ({"thumb_up": True}, "thumbs_up", None),
        ({"pinch": True}, "pinch", None),
    ],
)
def test_classify_standard_gestures(pose_kwargs, expected_gesture, expected_rps) -> None:
    result = classify_landmarks(_build_hand(**pose_kwargs))
    assert result.gesture == expected_gesture
    assert result.rps_move == expected_rps
    assert 0.0 <= result.confidence <= 1.0


def test_scale_invariance() -> None:
    small_hand = _build_hand(index=True, middle=True, scale=0.45)
    large_hand = _build_hand(index=True, middle=True, scale=1.25)
    assert classify_landmarks(small_hand).gesture == "peace"
    assert classify_landmarks(large_hand).gesture == "peace"


def test_pinch_distance_detected() -> None:
    pinched = classify_landmarks(_build_hand(pinch=True))
    open_hand = classify_landmarks(
        _build_hand(thumb=True, index=True, middle=True, ring=True, pinky=True)
    )
    assert pinched.is_pinching is True
    assert open_hand.is_pinching is False
    assert pinched.pinch_distance < open_hand.pinch_distance


def test_detect_fingers_validation() -> None:
    with pytest.raises(ValueError, match="Expected 21"):
        detect_fingers([Landmark(x=0.5, y=0.5)])
    with pytest.raises(ValueError, match="Expected 21"):
        classify_landmarks([])


def test_gesture_to_rps_mapping() -> None:
    assert gesture_to_rps("fist") == "rock"
    assert gesture_to_rps("open_palm") == "paper"
    assert gesture_to_rps("four") == "paper"
    assert gesture_to_rps("peace") == "scissors"
    assert gesture_to_rps("point") is None


@pytest.mark.parametrize(
    ("points", "expected"),
    [
        ([(0.2, 0.5, 0.0), (0.6, 0.5, 0.2)], "right"),
        ([(0.8, 0.5, 0.0), (0.4, 0.5, 0.2)], "left"),
        ([(0.5, 0.8, 0.0), (0.5, 0.4, 0.2)], "up"),
        ([(0.5, 0.2, 0.0), (0.5, 0.6, 0.2)], "down"),
        ([(0.5, 0.5, 0.0), (0.55, 0.51, 0.2)], None),  # too short
        ([(0.1, 0.5, 0.0), (0.9, 0.5, 1.2)], None),  # too slow
        ([(0.5, 0.5, 0.0)], None),  # single sample
    ],
)
def test_detect_swipe(points, expected) -> None:
    assert detect_swipe(points) == expected
