"""Pure-Python 21-landmark hand gesture classifier and swipe detector.

Uses scale-invariant Euclidean ratios derived from standard MediaPipe Hand
Landmarker indices so classification stays stable across hand sizes, camera
distances, and left/right handedness.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

from .models import FingerStates, GestureName, GestureResult, Landmark, RPSMove

# MediaPipe 21-landmark indices
WRIST = 0
THUMB_CMC = 1
THUMB_MCP = 2
THUMB_IP = 3
THUMB_TIP = 4
INDEX_MCP = 5
INDEX_PIP = 6
INDEX_DIP = 7
INDEX_TIP = 8
MIDDLE_MCP = 9
MIDDLE_PIP = 10
MIDDLE_DIP = 11
MIDDLE_TIP = 12
RING_MCP = 13
RING_PIP = 14
RING_DIP = 15
RING_TIP = 16
PINKY_MCP = 17
PINKY_PIP = 18
PINKY_DIP = 19
PINKY_TIP = 20

PINCH_THRESHOLD_RATIO = 0.36
FINGER_EXTEND_RATIO = 1.12
THUMB_SPREAD_RATIO = 1.18


def _dist2d(a: Landmark, b: Landmark) -> float:
    return math.hypot(a.x - b.x, a.y - b.y)


def _clamp01(value: float) -> float:
    return max(0.0, min(1.0, value))


def _palm_scale(landmarks: Sequence[Landmark]) -> float:
    """Estimate palm size to make thresholds invariant to distance from camera."""
    wrist_to_middle = _dist2d(landmarks[WRIST], landmarks[MIDDLE_MCP])
    wrist_to_pinky = _dist2d(landmarks[WRIST], landmarks[PINKY_MCP])
    index_to_pinky = _dist2d(landmarks[INDEX_MCP], landmarks[PINKY_MCP])
    return max(wrist_to_middle, wrist_to_pinky, index_to_pinky, 1e-4)


def _is_finger_extended(
    landmarks: Sequence[Landmark],
    tip_idx: int,
    pip_idx: int,
    mcp_idx: int,
) -> bool:
    """A finger is extended when its tip lies farther from the wrist than PIP & MCP."""
    wrist = landmarks[WRIST]
    tip_dist = _dist2d(wrist, landmarks[tip_idx])
    pip_dist = _dist2d(wrist, landmarks[pip_idx])
    mcp_dist = _dist2d(wrist, landmarks[mcp_idx])
    return tip_dist > pip_dist * FINGER_EXTEND_RATIO and tip_dist > mcp_dist * 1.18


def _is_thumb_extended(landmarks: Sequence[Landmark], palm: float) -> bool:
    """Thumb extension compares tip distance against IP distance from pinky MCP."""
    pinky_mcp = landmarks[PINKY_MCP]
    tip_to_pinky = _dist2d(landmarks[THUMB_TIP], pinky_mcp)
    ip_to_pinky = _dist2d(landmarks[THUMB_IP], pinky_mcp)
    tip_to_index_mcp = _dist2d(landmarks[THUMB_TIP], landmarks[INDEX_MCP])
    return (
        tip_to_pinky > ip_to_pinky * THUMB_SPREAD_RATIO
        and tip_to_index_mcp > palm * 0.42
    )


def detect_fingers(landmarks: Sequence[Landmark]) -> FingerStates:
    """Compute extension state for each finger from 21 hand landmarks."""
    if len(landmarks) != 21:
        raise ValueError(f"Expected 21 hand landmarks, got {len(landmarks)}")

    palm = _palm_scale(landmarks)
    return FingerStates(
        thumb=_is_thumb_extended(landmarks, palm),
        index=_is_finger_extended(landmarks, INDEX_TIP, INDEX_PIP, INDEX_MCP),
        middle=_is_finger_extended(landmarks, MIDDLE_TIP, MIDDLE_PIP, MIDDLE_MCP),
        ring=_is_finger_extended(landmarks, RING_TIP, RING_PIP, RING_MCP),
        pinky=_is_finger_extended(landmarks, PINKY_TIP, PINKY_PIP, PINKY_MCP),
    )


def gesture_to_rps(gesture: GestureName) -> RPSMove | None:
    """Map a classified hand gesture to a Rock-Paper-Scissors move if applicable."""
    if gesture == "fist":
        return "rock"
    if gesture in ("open_palm", "four"):
        return "paper"
    if gesture == "peace":
        return "scissors"
    return None


def _is_thumbs_up_pose(landmarks: Sequence[Landmark], fingers: FingerStates) -> bool:
    """Thumbs-up requires thumb extended upward while the four fingers stay curled."""
    if not (
        fingers.thumb
        and not fingers.index
        and not fingers.middle
        and not fingers.ring
        and not fingers.pinky
    ):
        return False
    # Lower y is higher on screen in normalized image coordinates.
    return landmarks[THUMB_TIP].y < landmarks[THUMB_MCP].y - 0.04


def classify_landmarks(landmarks: Sequence[Landmark]) -> GestureResult:
    """Classify a single frame of 21 MediaPipe hand landmarks into an arcade gesture."""
    if len(landmarks) != 21:
        raise ValueError(f"Expected 21 hand landmarks, got {len(landmarks)}")

    palm = _palm_scale(landmarks)
    fingers = detect_fingers(landmarks)
    pinch_ratio = _dist2d(landmarks[THUMB_TIP], landmarks[INDEX_TIP]) / palm
    is_pinching = pinch_ratio < PINCH_THRESHOLD_RATIO

    count = fingers.extended_count
    four_fingers = (fingers.index, fingers.middle, fingers.ring, fingers.pinky)

    gesture: GestureName = "unknown"
    confidence = 0.65

    if four_fingers == (False, False, False, False) and not fingers.thumb:
        gesture = "fist"
        confidence = 0.95
    elif is_pinching and not (fingers.index and fingers.middle and fingers.ring and fingers.pinky):
        gesture = "pinch"
        confidence = _clamp01(0.75 + (PINCH_THRESHOLD_RATIO - pinch_ratio) * 0.9)
    elif _is_thumbs_up_pose(landmarks, fingers):
        gesture = "thumbs_up"
        confidence = 0.92
    elif four_fingers == (True, True, True, True) and fingers.thumb:
        gesture = "open_palm"
        confidence = 0.96
    elif four_fingers == (True, True, True, True) and not fingers.thumb:
        gesture = "four"
        confidence = 0.88
    elif four_fingers == (True, True, False, False):
        gesture = "peace"
        confidence = 0.94
    elif four_fingers == (True, False, False, False):
        gesture = "point"
        confidence = 0.94
    elif four_fingers == (True, False, False, True):
        gesture = "rock_on"
        confidence = 0.90
    elif four_fingers == (True, True, True, False):
        gesture = "three"
        confidence = 0.89

    palm_points = (
        landmarks[WRIST],
        landmarks[INDEX_MCP],
        landmarks[MIDDLE_MCP],
        landmarks[RING_MCP],
        landmarks[PINKY_MCP],
    )
    palm_cx = sum(p.x for p in palm_points) / len(palm_points)
    palm_cy = sum(p.y for p in palm_points) / len(palm_points)

    return GestureResult(
        gesture=gesture,
        confidence=round(confidence, 3),
        fingers=fingers,
        extended_count=count,
        pinch_distance=round(pinch_ratio, 4),
        is_pinching=is_pinching,
        rps_move=gesture_to_rps(gesture),
        pointer_x=round(_clamp01(landmarks[INDEX_TIP].x), 4),
        pointer_y=round(_clamp01(landmarks[INDEX_TIP].y), 4),
        palm_center_x=round(_clamp01(palm_cx), 4),
        palm_center_y=round(_clamp01(palm_cy), 4),
    )


def detect_swipe(
    points: Sequence[tuple[float, float, float]],
    min_distance: float = 0.14,
    max_duration: float = 0.45,
) -> str | None:
    """Detect a fast directional swipe from (x, y, timestamp_sec) samples."""
    if len(points) < 2:
        return None
    x0, y0, t0 = points[0]
    x1, y1, t1 = points[-1]
    dt = t1 - t0
    if dt <= 0 or dt > max_duration:
        return None
    dx = x1 - x0
    dy = y1 - y0
    if math.hypot(dx, dy) < min_distance:
        return None
    if abs(dx) >= abs(dy):
        return "right" if dx > 0 else "left"
    return "down" if dy > 0 else "up"
