# Posture Analyzer

Real-time exercise form and posture tracking with MediaPipe Pose.

**Live site:** https://nidhistudies0-cell.github.io/posture-analyzer/ · [Try the demo](https://nidhistudies0-cell.github.io/posture-analyzer/?demo) (no camera needed)

## Features

- 10 exercises: Squats, Push Ups, Pull Ups, Jumping Jacks, Russian Twists, Lunges, Plank, Bicep Curls, Shoulder Press, Deadlift
- Desk posture mode for neck and spine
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
├── angle_utils.py   # Joint angle calculation
└── classifier.py    # Angle thresholds and form scoring
```

## Run locally

```bash
python3 -m http.server 8765 --directory web   # dashboard → http://localhost:8765
python launcher.py                            # desktop app (needs opencv-python, mediapipe, numpy)
```
