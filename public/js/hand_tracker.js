/**
 * Browser MediaPipe Hand Landmarker wrapper with local gesture classifier
 * mirroring gesture_games/gestures.py for zero-latency 60fps tracking.
 */

const MEDIAPIPE_VISION_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs";
const MEDIAPIPE_WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const PINCH_THRESHOLD_RATIO = 0.36;
const FINGER_EXTEND_RATIO = 1.12;
const THUMB_SPREAD_RATIO = 1.18;

function dist2d(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function palmScale(lm) {
  return Math.max(
    dist2d(lm[0], lm[9]),
    dist2d(lm[0], lm[17]),
    dist2d(lm[5], lm[17]),
    1e-4,
  );
}

function isFingerExtended(lm, tip, pip, mcp) {
  const wrist = lm[0];
  const tipDist = dist2d(wrist, lm[tip]);
  return (
    tipDist > dist2d(wrist, lm[pip]) * FINGER_EXTEND_RATIO &&
    tipDist > dist2d(wrist, lm[mcp]) * 1.18
  );
}

function isThumbExtended(lm, palm) {
  const pinkyMcp = lm[17];
  return (
    dist2d(lm[4], pinkyMcp) > dist2d(lm[3], pinkyMcp) * THUMB_SPREAD_RATIO &&
    dist2d(lm[4], lm[5]) > palm * 0.42
  );
}

export function classifyLandmarksLocal(landmarks) {
  if (!landmarks || landmarks.length !== 21) return null;

  const palm = palmScale(landmarks);
  const fingers = {
    thumb: isThumbExtended(landmarks, palm),
    index: isFingerExtended(landmarks, 8, 6, 5),
    middle: isFingerExtended(landmarks, 12, 10, 9),
    ring: isFingerExtended(landmarks, 16, 14, 13),
    pinky: isFingerExtended(landmarks, 20, 18, 17),
  };

  const pinchDistance = dist2d(landmarks[4], landmarks[8]) / palm;
  const isPinching = pinchDistance < PINCH_THRESHOLD_RATIO;
  const allFourUp = fingers.index && fingers.middle && fingers.ring && fingers.pinky;

  let gesture = "unknown";
  if (!allFourUp && !fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky && !fingers.thumb) {
    gesture = "fist";
  } else if (isPinching && !allFourUp) {
    gesture = "pinch";
  } else if (
    fingers.thumb &&
    !fingers.index &&
    !fingers.middle &&
    !fingers.ring &&
    !fingers.pinky &&
    landmarks[4].y < landmarks[2].y - 0.04
  ) {
    gesture = "thumbs_up";
  } else if (allFourUp && fingers.thumb) {
    gesture = "open_palm";
  } else if (allFourUp && !fingers.thumb) {
    gesture = "four";
  } else if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky) {
    gesture = "peace";
  } else if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
    gesture = "point";
  } else if (fingers.index && !fingers.middle && !fingers.ring && fingers.pinky) {
    gesture = "rock_on";
  } else if (fingers.index && fingers.middle && fingers.ring && !fingers.pinky) {
    gesture = "three";
  }

  let rpsMove = null;
  if (gesture === "fist") rpsMove = "rock";
  else if (gesture === "open_palm" || gesture === "four") rpsMove = "paper";
  else if (gesture === "peace") rpsMove = "scissors";

  const palmPts = [landmarks[0], landmarks[5], landmarks[9], landmarks[13], landmarks[17]];
  const palmCenterX = palmPts.reduce((s, p) => s + p.x, 0) / palmPts.length;
  const palmCenterY = palmPts.reduce((s, p) => s + p.y, 0) / palmPts.length;

  return {
    gesture,
    fingers,
    pinchDistance,
    isPinching,
    rpsMove,
    pointerX: clamp01(landmarks[8].x),
    pointerY: clamp01(landmarks[8].y),
    palmCenterX: clamp01(palmCenterX),
    palmCenterY: clamp01(palmCenterY),
  };
}

/**
 * Generates a realistic synthetic 21-landmark open palm pose so developers can
 * test POST /api/gestures/classify even when no webcam is connected.
 */
export function buildSampleHandLandmarks(pose = "open_palm") {
  if (pose === "peace") {
    return [
      { x: 0.50, y: 0.85, z: 0 },
      { x: 0.43, y: 0.78, z: 0 }, { x: 0.41, y: 0.69, z: 0 }, { x: 0.46, y: 0.64, z: 0 }, { x: 0.50, y: 0.63, z: 0 },
      { x: 0.44, y: 0.58, z: 0 }, { x: 0.41, y: 0.43, z: 0 }, { x: 0.39, y: 0.30, z: 0 }, { x: 0.37, y: 0.19, z: 0 },
      { x: 0.50, y: 0.56, z: 0 }, { x: 0.52, y: 0.40, z: 0 }, { x: 0.54, y: 0.27, z: 0 }, { x: 0.56, y: 0.16, z: 0 },
      { x: 0.56, y: 0.59, z: 0 }, { x: 0.56, y: 0.63, z: 0 }, { x: 0.54, y: 0.68, z: 0 }, { x: 0.53, y: 0.71, z: 0 },
      { x: 0.61, y: 0.63, z: 0 }, { x: 0.61, y: 0.67, z: 0 }, { x: 0.59, y: 0.71, z: 0 }, { x: 0.58, y: 0.74, z: 0 },
    ];
  }
  return [
    { x: 0.50, y: 0.85, z: 0 },
    { x: 0.42, y: 0.77, z: 0 }, { x: 0.35, y: 0.68, z: 0 }, { x: 0.29, y: 0.59, z: 0 }, { x: 0.24, y: 0.50, z: 0 },
    { x: 0.43, y: 0.58, z: 0 }, { x: 0.42, y: 0.43, z: 0 }, { x: 0.41, y: 0.30, z: 0 }, { x: 0.40, y: 0.19, z: 0 },
    { x: 0.50, y: 0.56, z: 0 }, { x: 0.50, y: 0.40, z: 0 }, { x: 0.50, y: 0.27, z: 0 }, { x: 0.50, y: 0.16, z: 0 },
    { x: 0.57, y: 0.58, z: 0 }, { x: 0.58, y: 0.43, z: 0 }, { x: 0.59, y: 0.31, z: 0 }, { x: 0.60, y: 0.21, z: 0 },
    { x: 0.64, y: 0.63, z: 0 }, { x: 0.67, y: 0.50, z: 0 }, { x: 0.69, y: 0.39, z: 0 }, { x: 0.71, y: 0.30, z: 0 },
  ];
}

export class HandTracker {
  constructor(videoElement) {
    this.video = videoElement;
    this.landmarker = null;
    this.stream = null;
    this.active = false;
    this.lastVideoTime = -1;
    this.latestLandmarks = null;
    this.latestResult = null;
  }

  async start(onStatus) {
    if (this.active) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Webcam API is unavailable in this browser. Play with mouse or keys.");
    }

    onStatus?.("Requesting camera access…");
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();

    if (!this.landmarker) {
      onStatus?.("Loading MediaPipe hand tracker…");
      const vision = await import(MEDIAPIPE_VISION_CDN);
      const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
      try {
        this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      } catch {
        this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      }
    }

    this.active = true;
    this.lastVideoTime = -1;
    onStatus?.("");
    return true;
  }

  stop() {
    this.active = false;
    this.latestLandmarks = null;
    this.latestResult = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
  }

  update(nowMs) {
    if (!this.active || !this.landmarker || !this.video || this.video.readyState < 2) {
      return null;
    }
    if (this.video.currentTime === this.lastVideoTime) {
      return this.latestResult;
    }
    this.lastVideoTime = this.video.currentTime;

    const detection = this.landmarker.detectForVideo(this.video, nowMs);
    if (!detection.landmarks || detection.landmarks.length === 0) {
      this.latestLandmarks = null;
      this.latestResult = null;
      return null;
    }

    // Mirror X coordinate so moving right moves right on screen.
    const mirrored = detection.landmarks[0].map((lm) => ({
      x: 1 - lm.x,
      y: lm.y,
      z: lm.z,
    }));
    this.latestLandmarks = mirrored;
    this.latestResult = classifyLandmarksLocal(mirrored);
    return this.latestResult;
  }
}
