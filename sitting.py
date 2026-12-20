"""
Desk posture analysis with automatic front/side view detection.

Side view   — neck angle (ear-shoulder-hip) and how far the torso leans from
              vertical, measured on whichever side faces the camera. If a desk
              hides the hips, the neck is judged against vertical instead.
Front view  — works with hips out of frame (typical desk webcam):
              * neck height: nose height above the shoulder line relative to
                shoulder width, compared with a 2 s "sit tall" calibration
              * shoulder tilt: shoulder line vs. level
              * head tilt: ear line vs. level

Pure Python (no OpenCV / MediaPipe imports) so it can be tested on its own.
"""
import math

from angle_utils import calculate_angle
from classifier import classify_posture

# MediaPipe pose landmark indices
NOSE, L_EAR, R_EAR = 0, 7, 8
L_SH, R_SH = 11, 12
L_HIP, R_HIP = 23, 24

# Side-view thresholds: torso lean from vertical, in degrees
LEAN_FORWARD = {"good": 12, "adjust": 22}
LEAN_BACK    = {"good": 25, "adjust": 35}   # a reclined chair back is fine
MIN_VISIBILITY = 0.5

# Front-view thresholds (kept in sync with web/js/engine.js)
SHOULDER_TILT = {"good": 5, "adjust": 10}   # degrees from level
HEAD_TILT     = {"good": 8, "adjust": 15}   # degrees, ear line from level
NECK_HEIGHT   = {"good": 88, "adjust": 78}  # % of calibrated upright height
CALIB_SECONDS = 2.0
CALIB_MIN_SAMPLES = 5

# View detection: shoulder width / nose-to-shoulder height (smoothed)
FRONT_ABOVE = 1.1
SIDE_BELOW  = 0.7
INITIAL_SPLIT = 0.9


def _tilt(a, b):
    """Angle of the line a→b from horizontal, 0-90 degrees."""
    t = abs(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])))
    return min(t, 180 - t)


def _band(value, t):
    if value <= t["good"]:
        return "good"
    if value <= t["adjust"]:
        return "adjust"
    return "bad"


def _status_of(label):
    if "BAD" in label:
        return "bad"
    if "ADJUST" in label:
        return "adjust"
    return "good"


def _worst(*statuses):
    if "bad" in statuses:
        return "bad"
    if "adjust" in statuses:
        return "adjust"
    return "good"


class SittingAnalyzer:
    """Feed it pose landmarks every frame with update()."""

    def __init__(self):
        self.reset()

    def reset(self):
        """Forget the view and recalibrate."""
        self.view = None
        self.view_ratio = None
        self._recalibrate()

    def _recalibrate(self):
        self.calib = []
        self.calib_start = None
        self.baseline = None

    def update(self, lm, w, h, now):
        """
        lm: sequence of landmarks with .x, .y (normalised) and .visibility.
        Returns a dict:
          view        "FRONT" | "SIDE"
          status      "good" | "adjust" | "bad" | "calibrating"
          label       headline text
          score       0-100 (None while calibrating)
          metrics     list of (name, value, unit, status, target)
          segments    list of (idx_a, idx_b, status) to draw
          anchors     list of (idx, text) value labels to draw at landmarks
        """
        def p(i):
            return (lm[i].x * w, lm[i].y * h)

        self._detect_view(p)
        if self.view == "FRONT":
            return self._front(p, now)
        return self._side(lm, p)

    # ── which way is the user facing? ─────────────────────────────────────────
    def _detect_view(self, p):
        # Facing the camera the shoulders are wide apart compared with the
        # nose-to-shoulder height; side-on they overlap.
        ls, rs, nose = p(L_SH), p(R_SH), p(NOSE)
        sh_w = math.hypot(ls[0] - rs[0], ls[1] - rs[1])
        neck_h = max(1.0, (ls[1] + rs[1]) / 2 - nose[1])
        ratio = sh_w / neck_h
        self.view_ratio = ratio if self.view_ratio is None \
            else self.view_ratio * 0.85 + ratio * 0.15

        prev = self.view
        if self.view != "FRONT" and self.view_ratio > FRONT_ABOVE:
            self.view = "FRONT"
        elif self.view != "SIDE" and self.view_ratio < SIDE_BELOW:
            self.view = "SIDE"
        elif self.view is None:
            self.view = "FRONT" if self.view_ratio >= INITIAL_SPLIT else "SIDE"
        # Keep a finished calibration when the user turns away and back, so a
        # slouch on return is not learned as the new "upright".
        if self.view != prev and self.baseline is None:
            self._recalibrate()

    # ── side view: neck angle and torso lean ─────────────────────────────────
    def _side(self, lm, p):
        right = lm[R_SH].visibility > lm[L_SH].visibility
        ear, sh, hip = (R_EAR, R_SH, R_HIP) if right else (L_EAR, L_SH, L_HIP)
        hip_seen = lm[hip].visibility >= MIN_VISIBILITY
        p_sh = p(sh)
        p_hip = p(hip) if hip_seen else (p_sh[0], p_sh[1] + 100)

        neck = round(float(calculate_angle(p(ear), p_sh, p_hip)), 1)
        ns = _status_of(classify_posture(neck, "neck")[0])
        s_neck = max(0, 100 - max(0, 165 - neck) * 2)
        metrics = [("NECK", neck, "", ns, "140-180")]
        segments = [(ear, sh, ns)]
        anchors = [(sh, f"{neck:.0f}")]
        status, score = ns, round(s_neck)

        if hip_seen:
            # positive = leaning the way the face points
            facing = 1 if p(NOSE)[0] >= p(ear)[0] else -1
            lean = math.degrees(math.atan2((p_sh[0] - p_hip[0]) * facing,
                                           max(1.0, p_hip[1] - p_sh[1])))
            limits = LEAN_FORWARD if lean >= 0 else LEAN_BACK
            amount = round(abs(lean), 1)
            ts = _band(amount, limits)
            s_torso = max(0, 100 - max(0, amount - limits["good"]) * 4)
            name = "LEAN FORWARD" if lean >= 0 else "LEAN BACK"
            metrics.append((name, amount, " deg", ts, f"<= {limits['good']}"))
            segments.append((sh, hip, ts))
            anchors.append((hip, f"{amount:.0f}"))
            status = _worst(ns, ts)
            score = round((s_neck + s_torso) / 2)

        label = {"bad": "HUNCHING DETECTED", "adjust": "ADJUST POSTURE",
                 "good": "SITTING WELL"}[status]
        return {"view": "SIDE", "status": status, "label": label, "score": score,
                "metrics": metrics, "segments": segments, "anchors": anchors}

    # ── front view: neck height, shoulder tilt, head tilt ────────────────────
    def _front(self, p, now):
        ls, rs, nose = p(L_SH), p(R_SH), p(NOSE)
        sh_w = max(1.0, math.hypot(ls[0] - rs[0], ls[1] - rs[1]))
        shoulder_tilt = round(_tilt(ls, rs), 1)
        head_tilt = round(_tilt(p(L_EAR), p(R_EAR)), 1)
        # nose height above the shoulder line relative to shoulder width:
        # drops when the head sinks forward/down, independent of distance
        height = ((ls[1] + rs[1]) / 2 - nose[1]) / sh_w

        if self.baseline is None:
            if not self.calib:
                self.calib_start = now
            elapsed = now - self.calib_start
            if elapsed < CALIB_SECONDS or len(self.calib) < CALIB_MIN_SAMPLES:
                self.calib.append(height)
                pct = min(99, int(elapsed / CALIB_SECONDS * 100))
                return {
                    "view": "FRONT", "status": "calibrating",
                    "label": f"CALIBRATING {pct}% - SIT TALL", "score": None,
                    "metrics": [("SHOULDER TILT", shoulder_tilt, " deg", None, "<= 5"),
                                ("HEAD TILT", head_tilt, " deg", None, "<= 8")],
                    "segments": [(L_SH, R_SH, None), (L_EAR, R_EAR, None)],
                    "anchors": [],
                }
            ordered = sorted(self.calib)
            # a bit above the median: your tallest normal posture
            self.baseline = ordered[int(len(ordered) * 0.6)]

        neck_pct = round(height / self.baseline * 100) if self.baseline > 0 else 0
        st = _band(shoulder_tilt, SHOULDER_TILT)
        ht = _band(head_tilt, HEAD_TILT)
        nt = "good" if neck_pct >= NECK_HEIGHT["good"] else \
             "adjust" if neck_pct >= NECK_HEIGHT["adjust"] else "bad"
        status = _worst(nt, st, ht)

        label = "SITTING WELL"
        if status != "good":
            if nt == status:
                label = "SLOUCHING - LIFT YOUR HEAD"
            elif st == status:
                label = "UNEVEN SHOULDERS"
            else:
                label = "HEAD TILTED"
            if status == "adjust":
                label = "ADJUST - " + label.split(" - ")[0]

        s_neck = max(0, min(100, 100 - max(0, 100 - neck_pct) * 3))
        s_sh = max(0, 100 - shoulder_tilt * 5)
        s_head = max(0, 100 - head_tilt * 3)
        score = round(s_neck * 0.5 + s_sh * 0.25 + s_head * 0.25)

        return {
            "view": "FRONT", "status": status, "label": label, "score": score,
            "metrics": [("NECK HEIGHT", neck_pct, "%", nt, ">= 88"),
                        ("SHOULDER TILT", shoulder_tilt, " deg", st, "<= 5"),
                        ("HEAD TILT", head_tilt, " deg", ht, "<= 8")],
            "segments": [(L_SH, R_SH, st), (L_EAR, R_EAR, ht)],
            "anchors": [(NOSE, f"{neck_pct}%"), (R_SH, f"{shoulder_tilt:.0f}")],
        }
