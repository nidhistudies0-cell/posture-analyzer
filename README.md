# Posture Analyzer

Real-time exercise form and posture tracking with MediaPipe Pose.

**Live site:** https://nidhistudies0-cell.github.io/posture-analyzer/ · [Try the demo](https://nidhistudies0-cell.github.io/posture-analyzer/?demo) (no camera needed)

## Features

- 10 exercises: Squats, Push Ups, Pull Ups, Jumping Jacks, Russian Twists, Lunges, Plank, Bicep Curls, Shoulder Press, Deadlift
- Desk posture mode, facing the camera or side-on
- Background posture reminder for macOS: sits in the menu bar and shows a corner popup when you slouch
- Automatic rep counting and plank hold timer
- Live form score (0–100) and joint-angle feedback
- Session history with charts
- Runs in the browser, and video never leaves your device

## Structure

```
posture-analyzer/
├── web/             # Browser dashboard (deployed to GitHub Pages)
├── main.py          # Desktop app: webcam loop and exercise logic
├── launcher.py      # Desktop app: exercise picker
├── reminder.py      # Background desk posture reminder (macOS menu bar)
├── reminder_policy.py  # When to show a reminder
├── sitting.py       # Desk posture: front/side view detection and scoring
├── angle_utils.py   # Joint angle calculation
└── classifier.py    # Angle thresholds and form scoring
```

## Run locally

Dashboard, at http://localhost:8765:

```bash
python3 -m http.server 8765 --directory web
```

Desktop apps need Python 3.9–3.12 (needed by the pinned MediaPipe version). With [uv](https://docs.astral.sh/uv/):

```bash
uv venv --python 3.12 .venv
uv pip install -r requirements.txt
.venv/bin/python reminder.py    # background posture reminder
.venv/bin/python launcher.py    # workout tracker
```
