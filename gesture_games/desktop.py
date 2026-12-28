"""Optional local Python webcam arcade runner using OpenCV and MediaPipe.

Install desktop dependencies first:
    pip install -r requirements-desktop.txt

Run locally:
    python -m gesture_games.desktop
"""

from __future__ import annotations

import math
import random
import time
from collections import deque
from dataclasses import dataclass

from .gestures import classify_landmarks
from .models import Landmark


@dataclass
class Orb:
    x: float
    y: float
    vx: float
    vy: float
    radius: int
    is_bomb: bool = False
    sliced: bool = False
    color: tuple[int, int, int] = (191, 212, 45)


def run_desktop_slicer(camera_index: int = 0) -> None:
    """Launch Sky Slicer natively with OpenCV + MediaPipe hand tracking."""
    try:
        import cv2
        import mediapipe as mp
    except ImportError as exc:  # pragma: no cover - optional hardware deps
        raise SystemExit(
            "Desktop CV mode requires OpenCV and MediaPipe.\n"
            "Install them with: pip install -r requirements-desktop.txt"
        ) from exc

    cap = cv2.VideoCapture(camera_index)
    if not cap.isOpened():
        raise SystemExit(f"Could not open webcam at index {camera_index}.")

    mp_hands = mp.solutions.hands
    mp_draw = mp.solutions.drawing_utils
    hands = mp_hands.Hands(
        max_num_hands=1,
        min_detection_confidence=0.65,
        min_tracking_confidence=0.6,
    )

    trail: deque[tuple[int, int]] = deque(maxlen=16)
    orbs: list[Orb] = []
    score = 0
    lives = 3
    last_spawn = time.monotonic()
    prev_frame = time.monotonic()
    palette = [(191, 212, 45), (11, 158, 245), (133, 113, 251), (248, 189, 56)]

    try:
        while lives > 0:
            ok, frame = cap.read()
            if not ok:
                break

            now = time.monotonic()
            dt = min(0.05, max(0.001, now - prev_frame))
            prev_frame = now

            frame = cv2.flip(frame, 1)
            h, w = frame.shape[:2]
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            result = hands.process(rgb)

            gesture_label = "NO HAND"
            cursor: tuple[int, int] | None = None

            if result.multi_hand_landmarks:
                hand_lms = result.multi_hand_landmarks[0]
                mp_draw.draw_landmarks(frame, hand_lms, mp_hands.HAND_CONNECTIONS)
                landmarks = [Landmark(x=lm.x, y=lm.y, z=lm.z) for lm in hand_lms.landmark]
                classified = classify_landmarks(landmarks)
                gesture_label = classified.gesture.upper().replace("_", " ")
                cx = int(classified.pointer_x * w)
                cy = int(classified.pointer_y * h)
                cursor = (cx, cy)
                trail.append(cursor)
            else:
                if trail:
                    trail.popleft()

            if now - last_spawn > 0.85:
                last_spawn = now
                is_bomb = random.random() < 0.16
                orbs.append(
                    Orb(
                        x=random.uniform(w * 0.15, w * 0.85),
                        y=float(h + 36),
                        vx=random.uniform(-90, 90),
                        vy=-random.uniform(h * 0.95, h * 1.25),
                        radius=26 if is_bomb else random.randint(24, 34),
                        is_bomb=is_bomb,
                        color=(48, 48, 60) if is_bomb else random.choice(palette),
                    )
                )

            alive_orbs: list[Orb] = []
            for orb in orbs:
                orb.vy += h * 1.1 * dt
                orb.x += orb.vx * dt
                orb.y += orb.vy * dt

                if cursor is not None and not orb.sliced:
                    if math.hypot(cursor[0] - orb.x, cursor[1] - orb.y) <= orb.radius + 14:
                        orb.sliced = True
                        if orb.is_bomb:
                            lives -= 1
                        else:
                            score += 10
                        continue

                if orb.y < h + 60:
                    alive_orbs.append(orb)
                    center = (int(orb.x), int(orb.y))
                    cv2.circle(frame, center, orb.radius, orb.color, -1)
                    border = (80, 80, 255) if orb.is_bomb else (255, 255, 255)
                    cv2.circle(frame, center, orb.radius, border, 2)

            orbs = alive_orbs

            for i in range(1, len(trail)):
                thickness = max(2, int(10 * (i / len(trail))))
                cv2.line(frame, trail[i - 1], trail[i], (191, 212, 45), thickness)

            cv2.putText(
                frame,
                f"SCORE: {score}   LIVES: {lives}   GESTURE: {gesture_label}",
                (20, 40),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.78,
                (245, 245, 245),
                2,
                cv2.LINE_AA,
            )
            cv2.imshow("Gesture Arcade — Sky Slicer (Press Q to quit)", frame)
            if cv2.waitKey(1) & 0xFF in (ord("q"), 27):
                break
    finally:
        hands.close()
        cap.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    run_desktop_slicer()
