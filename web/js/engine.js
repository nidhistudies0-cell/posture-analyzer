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

// ── exercise catalogue (from launcher.py) ───────────────────────────────────
// L = MediaPipe Pose landmark indices
const L = { nose: 0, rEar: 8, ear: 7, lSh: 11, rSh: 12, lEl: 13, lWr: 15, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28 };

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
  id: "SITTING", name: "Desk Posture", muscles: "Neck · Spine · Shoulders",
  tip: "Front or side view is detected automatically. Facing the camera, sit tall for 2 s to calibrate (Reset recalibrates).",
  view: "Front or side (auto)",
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
  SITTING(p, s, now, lm) {
    // ── which way is the user facing? ──
    // Facing the camera the shoulders are wide apart compared with the
    // nose-to-shoulder height; side-on they overlap. Smoothed + hysteresis.
    const lS = p(L.lSh), rS = p(L.rSh), nose = p(L.nose);
    const shW = Math.hypot(lS[0] - rS[0], lS[1] - rS[1]);
    const neckH = Math.max(1, (lS[1] + rS[1]) / 2 - nose[1]);
    const ratio = shW / neckH;
    s.viewRatio = s.viewRatio == null ? ratio : s.viewRatio * 0.85 + ratio * 0.15;
    const prevView = s.view;
    if (s.view !== "FRONT" && s.viewRatio > 1.1) s.view = "FRONT";
    else if (s.view !== "SIDE" && s.viewRatio < 0.7) s.view = "SIDE";
    else s.view ||= s.viewRatio >= 0.9 ? "FRONT" : "SIDE";
    // Keep a finished calibration when the user turns away and back, so a
    // slouch on return is not learned as the new "upright".
    if (s.view !== prevView && s.baseline == null) s.calib = [];

    return s.view === "FRONT" ? sittingFront(p, s, now) : sittingSide(p, s);
  },
};

// Side view: neck angle and how far the torso leans from vertical (degrees).
// If a desk hides the hips, the neck is judged against vertical instead.
// Thresholds here and in FRONT are kept in sync with sitting.py.
export const LEAN = {
  forward: { good: 12, adjust: 22 },
  back: { good: 25, adjust: 35 },          // a reclined chair back is fine
};
const MIN_VISIBILITY = 0.5;

function sittingSide(p, s) {
  // use whichever side of the body is closer to the camera
  const vis = (i) => s.lm?.[i]?.visibility ?? 1;
  const right = vis(L.rSh) > vis(L.lSh);
  const ear = right ? L.rEar : L.ear, sh = right ? L.rSh : L.lSh, hip = right ? L.rHip : L.lHip;
  const hipSeen = vis(hip) >= MIN_VISIBILITY;
  const pSh = p(sh), pHip = hipSeen ? p(hip) : [pSh[0], pSh[1] + 100];

  const neck = calculateAngle(p(ear), pSh, pHip);
  const ns = classify(neck, "neck");
  const sNeck = Math.max(0, 100 - Math.max(0, 165 - neck) * 2);
  const joints = [{ ...j("Neck", neck, 165, sh, "neck"), status: ns }];
  const segments = [[ear, sh]];
  let status = ns, score = Math.round(sNeck);

  if (hipSeen) {
    // positive = leaning the way the face points
    const facing = p(L.nose)[0] >= p(ear)[0] ? 1 : -1;
    const lean = (Math.atan2((pSh[0] - pHip[0]) * facing, Math.max(1, pHip[1] - pSh[1])) * 180) / Math.PI;
    const limits = lean >= 0 ? LEAN.forward : LEAN.back;
    const amount = Math.abs(lean);
    const ts = band(amount, limits);
    const sTorso = Math.max(0, 100 - Math.max(0, amount - limits.good) * 4);
    joints.push({ name: lean >= 0 ? "Lean forward" : "Lean back", angle: amount, unit: "°", max: 60, ideal: 0, good: [0, limits.good], at: hip, status: ts });
    segments.push([sh, hip]);
    status = [ns, ts].includes("bad") ? "bad" : [ns, ts].includes("adjust") ? "adjust" : "good";
    score = Math.round((sNeck + sTorso) / 2);
  }

  const label = { bad: "HUNCHING DETECTED", adjust: "ADJUST POSTURE", good: "SITTING WELL" }[status];
  s.stage = status === "good" ? "UPRIGHT" : "SLOUCHING";
  return { status, label, rep: false, view: "Side", score, joints, segments };
}

// Front view: works with hips out of frame (typical at a desk webcam).
export const FRONT = {
  shoulderTilt: { good: 5, adjust: 10 },   // ° from level
  headTilt: { good: 8, adjust: 15 },       // ° ear line from level
  neckHeight: { good: 88, adjust: 78 },    // % of calibrated upright height
  calibMs: 2000,                           // sit tall this long to set the baseline
};
const tiltOf = (a, b) => { const t = Math.abs((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI); return Math.min(t, 180 - t); };
const band = (v, { good, adjust }) => (v <= good ? "good" : v <= adjust ? "adjust" : "bad");

function sittingFront(p, s, now) {
  const lS = p(L.lSh), rS = p(L.rSh), nose = p(L.nose);
  const shW = Math.max(1, Math.hypot(lS[0] - rS[0], lS[1] - rS[1]));
  const shoulderTilt = tiltOf(lS, rS);
  const headTilt = tiltOf(p(L.ear), p(L.rEar));
  // nose height above the shoulder line, relative to shoulder width — this
  // drops when the head sinks forward/down (slouching) and does not change
  // with distance from the camera
  const height = ((lS[1] + rS[1]) / 2 - nose[1]) / shW;

  s.calib ||= [];
  if (!s.calib.length) s.calibStart = now;
  const segments = [[L.lSh, L.rSh], [L.ear, L.rEar]];
  if (s.baseline == null && (now - s.calibStart < FRONT.calibMs || s.calib.length < 5)) {
    s.calib.push(height);
    s.stage = "CALIBRATING";
    const pctDone = Math.min(99, Math.round(((now - s.calibStart) / FRONT.calibMs) * 100));
    return {
      status: "moving", label: `CALIBRATING ${pctDone}% — SIT TALL`, rep: false, view: "Front", score: 100, calibrating: true,
      joints: [
        { name: "Shoulder tilt", angle: shoulderTilt, unit: "°", max: 30, ideal: 0, good: [0, FRONT.shoulderTilt.good], at: L.rSh, status: null },
        { name: "Head tilt", angle: headTilt, unit: "°", max: 30, ideal: 0, good: [0, FRONT.headTilt.good], at: L.rEar, status: null },
      ],
      segments,
    };
  }
  if (s.baseline == null) {
    const sorted = [...s.calib].sort((a, b) => a - b);
    s.baseline = sorted[Math.floor(sorted.length * 0.6)];   // a bit above median: your tallest normal posture
  }
  const neckPct = Math.round((height / s.baseline) * 100);

  const st = band(shoulderTilt, FRONT.shoulderTilt);
  const ht = band(headTilt, FRONT.headTilt);
  const nt = neckPct >= FRONT.neckHeight.good ? "good" : neckPct >= FRONT.neckHeight.adjust ? "adjust" : "bad";
  const all = [nt, st, ht];
  const status = all.includes("bad") ? "bad" : all.includes("adjust") ? "adjust" : "good";
  let label = "SITTING WELL";
  if (status !== "good") {
    const worst = status;
    label = nt === worst ? "SLOUCHING — LIFT YOUR HEAD" : st === worst ? "UNEVEN SHOULDERS" : "HEAD TILTED";
    if (status === "adjust") label = `ADJUST — ${label.split(" — ")[0]}`;
  }
  s.stage = status === "good" ? "UPRIGHT" : "SLOUCHING";

  const sNeck = Math.max(0, Math.min(100, 100 - Math.max(0, 100 - neckPct) * 3));
  const sSh = Math.max(0, 100 - shoulderTilt * 5);
  const sHead = Math.max(0, 100 - headTilt * 3);
  const score = Math.round(sNeck * 0.5 + sSh * 0.25 + sHead * 0.25);

  return {
    status, label, rep: false, view: "Front", score,
    joints: [
      { name: "Neck height", angle: neckPct, unit: "%", max: 120, ideal: 100, good: [FRONT.neckHeight.good, 120], at: L.nose, status: nt },
      { name: "Shoulder tilt", angle: shoulderTilt, unit: "°", max: 30, ideal: 0, good: [0, FRONT.shoulderTilt.good], at: L.rSh, status: st },
      { name: "Head tilt", angle: headTilt, unit: "°", max: 30, ideal: 0, good: [0, FRONT.headTilt.good], at: L.rEar, status: ht },
    ],
    segments,
  };
}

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
    this.state.lm = landmarks;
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
