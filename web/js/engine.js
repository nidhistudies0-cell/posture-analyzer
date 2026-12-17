// engine.js — browser port of angle_utils.py + classifier.py + the exercise
// router in main.py. Keep thresholds in sync with classifier.py.

// ── angle_utils.py ──────────────────────────────────────────────────────────
export function calculateAngle(A, B, C) {
  const ab = [A[0] - B[0], A[1] - B[1]];
  const cb = [C[0] - B[0], C[1] - B[1]];
  const dot = ab[0] * cb[0] + ab[1] * cb[1];
  const mag = Math.hypot(...ab) * Math.hypot(...cb);
  if (mag === 0) return 0;
  const cos = Math.min(1, Math.max(-1, dot / mag));
  return Math.round((Math.acos(cos) * 180) / Math.PI * 100) / 100;
}

// ── classifier.py ───────────────────────────────────────────────────────────
export const THRESHOLDS = {
  neck: { good: [140, 180], adjust: [120, 140] },
  spine: { good: [150, 180], adjust: [130, 150] },
  knee: { good: [70, 110], adjust: [60, 70] },
  squat_knee_down: { good: [70, 100], adjust: [100, 120] },
  squat_knee_up: { good: [160, 180], adjust: [140, 160] },
  squat_hip: { good: [45, 100], adjust: [100, 130] },
  pushup_elbow_down: { good: [60, 100], adjust: [100, 120] },
  pushup_elbow_up: { good: [155, 180], adjust: [130, 155] },
  pushup_hip: { good: [155, 180], adjust: [130, 155] },
  pullup_elbow_up: { good: [20, 90], adjust: [90, 120] },
  pullup_elbow_down: { good: [150, 180], adjust: [120, 150] },
  pullup_shoulder: { good: [130, 180], adjust: [90, 130] },
  jack_shoulder_down: { good: [0, 25], adjust: [25, 50] },
  jack_shoulder_up: { good: [130, 180], adjust: [90, 130] },
  jack_elbow: { good: [148, 180], adjust: [120, 148] },
  twist_hip: { good: [30, 90], adjust: [90, 140] },
  twist_knee: { good: [60, 120], adjust: [40, 60] },
  twist_shoulder: { good: [5, 30], adjust: [30, 50] },
  lunge_knee_down: { good: [80, 105], adjust: [65, 80] },
  lunge_knee_up: { good: [160, 180], adjust: [140, 160] },
  lunge_hip: { good: [85, 120], adjust: [120, 145] },
  plank_hip: { good: [160, 180], adjust: [140, 160] },
  plank_elbow: { good: [155, 180], adjust: [130, 155] },
  plank_knee: { good: [155, 180], adjust: [135, 155] },
  curl_elbow_up: { good: [30, 65], adjust: [65, 85] },
  curl_elbow_down: { good: [155, 180], adjust: [130, 155] },
  curl_shoulder: { good: [0, 30], adjust: [30, 50] },
  press_elbow_up: { good: [155, 180], adjust: [130, 155] },
  press_elbow_down: { good: [80, 110], adjust: [60, 80] },
  press_shoulder_up: { good: [145, 180], adjust: [120, 145] },
  deadlift_hip_down: { good: [45, 100], adjust: [100, 130] },
  deadlift_hip_up: { good: [160, 180], adjust: [140, 160] },
  deadlift_knee: { good: [100, 150], adjust: [80, 100] },
};

/** Returns "good" | "adjust" | "bad" — same rules as classify_posture(). */
export function classify(angle, key) {
  const t = THRESHOLDS[key] || THRESHOLDS.knee;
  if (t.good[0] <= angle && angle <= t.good[1]) return "good";
  if (t.adjust[0] <= angle && angle < t.adjust[1]) return "adjust";
  return "bad";
}

// Rep-based lifts have a "down" and an "up" target range. While the joint is
// travelling between them it is mid-rep, not bad form, so it reads "moving".
const PHASE_PAIRS = [
  ["squat_knee_down", "squat_knee_up"],
  ["pushup_elbow_down", "pushup_elbow_up"],
  ["pullup_elbow_up", "pullup_elbow_down"],
  ["jack_shoulder_down", "jack_shoulder_up"],
  ["lunge_knee_down", "lunge_knee_up"],
  ["curl_elbow_up", "curl_elbow_down"],
  ["press_elbow_down", "press_elbow_up"],
  ["deadlift_hip_down", "deadlift_hip_up"],
];
const PARTNER = Object.fromEntries(PHASE_PAIRS.flatMap(([a, b]) => [[a, b], [b, a]]));

/** classify() for phase keys: "moving" between the two target ranges. */
export function classifyPhase(angle, key) {
  const other = PARTNER[key];
  if (other) {
    const [lo, hi] = [THRESHOLDS[key].good, THRESHOLDS[other].good].sort((x, y) => x[0] - y[0]);
    if (angle > lo[1] && angle < hi[0]) return "moving";
    // already inside the other phase's target (e.g. depth reached before the
    // stage flips) — that's good form, not bad
    const g = THRESHOLDS[other].good;
    if (g[0] <= angle && angle <= g[1]) return "good";
  }
  return classify(angle, key);
}

const STATUS_LABEL = { good: "GOOD POSTURE", adjust: "ADJUST SLIGHTLY", bad: "BAD POSTURE", moving: "IN MOTION" };

export const formScore = (angle, ideal = 90) => Math.max(0, 100 - Math.trunc(Math.abs(angle - ideal)));
export const multiScore = (...pairs) =>
  Math.trunc(pairs.reduce((s, [a, i]) => s + formScore(a, i), 0) / pairs.length);
export const sittingScore = (neck, spine) =>
  Math.trunc((Math.max(0, 100 - Math.abs(neck - 165)) + Math.max(0, 100 - Math.abs(spine - 165))) / 2);

// ── exercise catalogue (from launcher.py) ───────────────────────────────────
// L = MediaPipe Pose landmark indices
const L = { ear: 7, lSh: 11, rSh: 12, lEl: 13, lWr: 15, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28 };

export const EXERCISES = [
  { id: "SQUATS", name: "Squats", muscles: "Quads · Glutes · Hamstrings", tip: "Keep knees over toes, hips back.", view: "Side or front" },
  { id: "PUSH UPS", name: "Push Ups", muscles: "Chest · Triceps · Shoulders", tip: "Straight body — don't sag or pike.", view: "Side, left side to camera" },
  { id: "PULL UPS", name: "Pull Ups", muscles: "Lats · Biceps · Rear delts", tip: "Full dead hang between every rep.", view: "Front" },
  { id: "JUMPING JACKS", name: "Jumping Jacks", muscles: "Full-body cardio", tip: "Fully extend arms overhead.", view: "Front" },
  { id: "RUSSIAN TWISTS", name: "Russian Twists", muscles: "Obliques · Core", tip: "Lean back ~45°, keep feet raised.", view: "Side" },
  { id: "LUNGES", name: "Lunges", muscles: "Quads · Glutes · Hip flexors", tip: "Front knee must not pass toes.", view: "Side, right side to camera" },
  { id: "PLANK", name: "Plank", muscles: "Core · Shoulders · Glutes", tip: "Hold flat — the timer runs only while form is good.", view: "Side", timed: true },
  { id: "BICEP CURLS", name: "Bicep Curls", muscles: "Biceps brachii", tip: "Keep the upper arm still — no swinging.", view: "Side or front" },
  { id: "SHOULDER PRESS", name: "Shoulder Press", muscles: "Deltoids · Triceps", tip: "Brace your core, avoid arching your back.", view: "Front" },
  { id: "DEADLIFT", name: "Deadlift", muscles: "Hamstrings · Glutes · Lower back", tip: "Hinge at the hips, keep a neutral spine.", view: "Side, right side to camera" },
];

export const SITTING = {
  id: "SITTING", name: "Desk Posture", muscles: "Neck · Spine", tip: "Face sideways to the camera, ears over shoulders.", view: "Side",
};

// A joint reading: { name, angle, ideal, key?, at (landmark idx) }
const j = (name, angle, ideal, at, key) => ({ name, angle, ideal, at, key, status: key ? classifyPhase(angle, key) : null });

// Simple "down then up" rep state machine used by most lifts.
function upDown(s, angle, { downBelow, upAbove, invert = false }) {
  const isDown = invert ? angle > downBelow : angle < downBelow;
  const isUp = invert ? angle < upAbove : angle > upAbove;
  if (isDown) s.stage = "DOWN";
  if (isUp && s.stage === "DOWN") { s.stage = "UP"; return true; }
  return false;
}

/**
 * Each handler receives (p, s, now) where p(idx) -> [x,y] in pixels and s is
 * the mutable exercise state; returns { status, label, joints, segments, score, rep }.
 */
const HANDLERS = {
  SQUATS(p, s) {
    const knee = calculateAngle(p(L.rHip), p(L.rKnee), p(L.rAnk));
    const hip = calculateAngle(p(L.rSh), p(L.rHip), p(L.rKnee));
    const rep = upDown(s, knee, { downBelow: 90, upAbove: 160 });
    const key = s.stage === "DOWN" ? "squat_knee_down" : "squat_knee_up";
    const status = classifyPhase(knee, key);
    return {
      status, rep, score: multiScore([knee, 90], [hip, 170]),
      joints: [j("Knee", knee, 90, L.rKnee, key), j("Hip", hip, 170, L.rHip)],
      segments: [[L.rHip, L.rKnee], [L.rKnee, L.rAnk]],
    };
  },
  "PUSH UPS"(p, s) {
    const elbow = calculateAngle(p(L.lSh), p(L.lEl), p(L.lWr));
    const hip = calculateAngle(p(L.lSh), p(L.lHip), p(L.lKnee));
    const rep = upDown(s, elbow, { downBelow: 90, upAbove: 155 });
    const key = s.stage === "DOWN" ? "pushup_elbow_down" : "pushup_elbow_up";
    let status = classifyPhase(elbow, key), label;
    if (classify(hip, "pushup_hip") === "bad") { status = "bad"; label = "BODY SAG — TIGHTEN CORE"; }
    return {
      status, label, rep, score: multiScore([elbow, 90], [hip, 170]),
      joints: [j("Elbow", elbow, 90, L.lEl, key), j("Hip", hip, 170, L.lHip, "pushup_hip")],
      segments: [[L.lSh, L.lEl], [L.lEl, L.lWr]],
    };
  },
  "PULL UPS"(p, s) {
    const elbow = calculateAngle(p(L.lSh), p(L.lEl), p(L.lWr));
    const sh = calculateAngle(p(L.lEl), p(L.lSh), p(L.lHip));
    let rep = false;
    if (elbow > 150) s.stage = "HANG";
    if (elbow < 90 && s.stage === "HANG") { s.stage = "UP"; rep = true; }
    const key = s.stage === "UP" ? "pullup_elbow_up" : "pullup_elbow_down";
    return {
      status: classifyPhase(elbow, key), rep, score: multiScore([elbow, 60], [sh, 155]),
      joints: [j("Elbow", elbow, 60, L.lEl, key), j("Shoulder", sh, 155, L.lSh, "pullup_shoulder")],
      segments: [[L.lSh, L.lEl], [L.lEl, L.lWr]],
    };
  },
  "JUMPING JACKS"(p, s) {
    const sh = calculateAngle(p(L.lEl), p(L.lSh), p(L.lHip));
    const elbow = calculateAngle(p(L.lSh), p(L.lEl), p(L.lWr));
    let rep = false;
    if (sh < 25) s.stage = "DOWN";
    if (sh > 130 && s.stage === "DOWN") { s.stage = "UP"; rep = true; }
    const key = s.stage === "DOWN" ? "jack_shoulder_down" : "jack_shoulder_up";
    return {
      status: classifyPhase(sh, key), rep, score: multiScore([sh, 160], [elbow, 165]),
      joints: [j("Shoulder", sh, 160, L.lSh, key), j("Elbow", elbow, 165, L.lEl, "jack_elbow")],
      segments: [[L.lEl, L.lSh], [L.lSh, L.lHip]],
    };
  },
  "RUSSIAN TWISTS"(p, s) {
    const hip = calculateAngle(p(L.lSh), p(L.lHip), p(L.lKnee));
    const knee = calculateAngle(p(L.lHip), p(L.lKnee), p(L.lAnk));
    const sh = calculateAngle(p(L.lEl), p(L.lSh), p(L.lHip));
    // Count on the edge into the "arm tucked" zone (main.py toggled every
    // frame while the angle stayed < 10°, which over-counted).
    let rep = false;
    const tucked = sh < 10;
    if (tucked && !s.tucked) {
      if (s.stage === "LEFT" || s.stage == null) s.stage = "RIGHT";
      else { s.stage = "LEFT"; rep = true; }
    }
    s.tucked = tucked;
    let status = classify(hip, "twist_hip"), label;
    if (classify(knee, "twist_knee") === "bad" && status !== "bad") { status = "adjust"; label = "KEEP KNEES BENT"; }
    return {
      status, label, rep, score: multiScore([hip, 52], [knee, 90]),
      joints: [j("Hip", hip, 52, L.lHip, "twist_hip"), j("Knee", knee, 90, L.lKnee, "twist_knee")],
      segments: [[L.lSh, L.lHip], [L.lHip, L.lKnee]],
    };
  },
  LUNGES(p, s) {
    const knee = calculateAngle(p(L.rHip), p(L.rKnee), p(L.rAnk));
    const hip = calculateAngle(p(L.rSh), p(L.rHip), p(L.rKnee));
    const rep = upDown(s, knee, { downBelow: 105, upAbove: 160 });
    const key = s.stage === "DOWN" ? "lunge_knee_down" : "lunge_knee_up";
    return {
      status: classifyPhase(knee, key), rep, score: multiScore([knee, 90], [hip, 100]),
      joints: [j("Knee", knee, 90, L.rKnee, key), j("Hip", hip, 100, L.rHip, "lunge_hip")],
      segments: [[L.rHip, L.rKnee], [L.rKnee, L.rAnk]],
    };
  },
  PLANK(p, s, now) {
    const elbow = calculateAngle(p(L.lSh), p(L.lEl), p(L.lWr));
    const hip = calculateAngle(p(L.lSh), p(L.lHip), p(L.lKnee));
    const knee = calculateAngle(p(L.lHip), p(L.lKnee), p(L.lAnk));
    const hs = classify(hip, "plank_hip");
    const status = hs;
    const label = hs === "bad" ? "BAD POSTURE — HIPS" : hs === "adjust" ? "ADJUST — CHECK HIPS" : "GOOD POSTURE";
    if (status === "good") {
      if (s.plankStart == null) s.plankStart = now;
      s.hold = (now - s.plankStart) / 1000;
      s.bestHold = Math.max(s.bestHold || 0, s.hold);
      s.stage = "HOLDING";
    } else {
      s.plankStart = null;
      s.hold = 0;
      s.stage = "GET IN POSITION";
    }
    return {
      status, label, rep: false, score: multiScore([hip, 170], [elbow, 170], [knee, 170]),
      joints: [j("Hip", hip, 170, L.lHip, "plank_hip"), j("Elbow", elbow, 170, L.lEl, "plank_elbow"), j("Knee", knee, 170, L.lKnee, "plank_knee")],
      segments: [[L.lSh, L.lHip], [L.lHip, L.lKnee]],
    };
  },
  "BICEP CURLS"(p, s) {
    const elbow = calculateAngle(p(L.lSh), p(L.lEl), p(L.lWr));
    const sh = calculateAngle(p(L.lEl), p(L.lSh), p(L.lHip));
    let rep = false;
    if (elbow > 155) s.stage = "DOWN";
    if (elbow < 65 && s.stage === "DOWN") { s.stage = "UP"; rep = true; }
    const key = s.stage === "UP" ? "curl_elbow_up" : "curl_elbow_down";
    let status = classifyPhase(elbow, key), label;
    if (classify(sh, "curl_shoulder") === "bad") { status = "bad"; label = "DON'T SWING"; }
    return {
      status, label, rep, score: multiScore([elbow, 45], [sh, 10]),
      joints: [j("Elbow", elbow, 45, L.lEl, key), j("Shoulder", sh, 10, L.lSh, "curl_shoulder")],
      segments: [[L.lSh, L.lEl], [L.lEl, L.lWr]],
    };
  },
  "SHOULDER PRESS"(p, s) {
    const elbow = calculateAngle(p(L.lSh), p(L.lEl), p(L.lWr));
    const sh = calculateAngle(p(L.lEl), p(L.lSh), p(L.lHip));
    const rep = upDown(s, elbow, { downBelow: 110, upAbove: 155 });
    const key = s.stage === "UP" ? "press_elbow_up" : "press_elbow_down";
    return {
      status: classifyPhase(elbow, key), rep, score: multiScore([elbow, 95], [sh, 160]),
      joints: [j("Elbow", elbow, 95, L.lEl, key), j("Shoulder", sh, 160, L.lSh)],
      segments: [[L.lSh, L.lEl], [L.lEl, L.lWr]],
    };
  },
  DEADLIFT(p, s) {
    const hip = calculateAngle(p(L.rSh), p(L.rHip), p(L.rKnee));
    const knee = calculateAngle(p(L.rHip), p(L.rKnee), p(L.rAnk));
    const rep = upDown(s, hip, { downBelow: 100, upAbove: 160 });
    const key = s.stage === "DOWN" ? "deadlift_hip_down" : "deadlift_hip_up";
    return {
      status: classifyPhase(hip, key), rep, score: multiScore([hip, 170], [knee, 120]),
      joints: [j("Hip", hip, 170, L.rHip, key), j("Knee", knee, 120, L.rKnee, "deadlift_knee")],
      segments: [[L.rSh, L.rHip], [L.rHip, L.rKnee], [L.rKnee, L.rAnk]],
    };
  },
  SITTING(p, s) {
    const neck = calculateAngle(p(L.ear), p(L.lSh), p(L.lHip));
    const spine = calculateAngle(p(L.lSh), p(L.lHip), p(L.lKnee));
    const ns = classify(neck, "neck"), ss = classify(spine, "spine");
    const status = ns === "bad" || ss === "bad" ? "bad" : ns === "adjust" || ss === "adjust" ? "adjust" : "good";
    const label = { bad: "HUNCHING DETECTED", adjust: "ADJUST POSTURE", good: "SITTING WELL" }[status];
    s.stage = status === "good" ? "UPRIGHT" : "SLOUCHING";
    return {
      status, label, rep: false, score: sittingScore(neck, spine),
      joints: [j("Neck", neck, 165, L.lSh, "neck"), j("Spine", spine, 165, L.lHip, "spine")],
      segments: [[L.ear, L.lSh], [L.lSh, L.lHip], [L.lHip, L.lKnee]],
    };
  },
};

/** Stateful analyzer: feed it landmarks every frame. */
export class PostureEngine {
  constructor() { this.exerciseId = "SQUATS"; this.reset(); }

  setExercise(id) { this.exerciseId = id; this.reset(); }

  get isSitting() { return this.exerciseId === "SITTING"; }

  reset() {
    this.state = { stage: null };
    this.reps = 0;
    this.repScores = [];   // average form score of each completed rep
    this._repAcc = [];
    this.badStart = null;
    this.startedAt = null;
  }

  /**
   * landmarks: NormalizedLandmark[] (33) · w,h: frame size in px · now: ms
   * Returns a frame reading for the UI.
   */
  process(landmarks, w, h, now = performance.now()) {
    const p = (i) => [landmarks[i].x * w, landmarks[i].y * h];
    const r = HANDLERS[this.exerciseId](p, this.state, now);
    if (this.startedAt == null) this.startedAt = now;

    this._repAcc.push(r.score);
    if (r.rep) {
      this.reps += 1;
      const avg = this._repAcc.reduce((a, b) => a + b, 0) / this._repAcc.length;
      this.repScores.push(Math.round(avg));
      this._repAcc = [];
    }

    // sustained bad posture alert: 3 s in gym mode, 5 s sitting (as in main.py)
    if (r.status === "bad") { if (this.badStart == null) this.badStart = now; }
    else this.badStart = null;
    const limit = this.isSitting ? 5000 : 3000;
    const alert = this.badStart != null && now - this.badStart > limit
      ? (this.isSitting ? "Sit up straight!" : "Fix your posture") : null;

    const used = new Set(r.segments.flat());
    const visibility = Math.min(...[...used].map((i) => landmarks[i].visibility ?? 1));

    return {
      ...r,
      label: r.label || STATUS_LABEL[r.status],
      stage: this.state.stage,
      reps: this.reps,
      hold: this.state.hold || 0,
      bestHold: this.state.bestHold || 0,
      alert,
      lowVisibility: visibility < 0.5,
    };
  }
}
