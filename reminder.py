"""
Background desk posture reminder for macOS.

Lives in the menu bar, watches posture through the webcam while you use other
apps, and shows a small popup in the corner of the screen when you have been
slouching for a while. Video is analysed on this Mac and never saved or sent.

Run:  python reminder.py
"""
import fcntl
import json
import os
import sys
import threading
import time

import cv2
import mediapipe as mp
import rumps
from AppKit import (
    NSApplication, NSApplicationActivationPolicyAccessory, NSBackingStoreBuffered,
    NSBox, NSBoxCustom, NSColor, NSFont, NSNoTitle, NSPanel, NSScreen, NSSound, NSStatusWindowLevel, NSTextField,
    NSWindowCollectionBehaviorCanJoinAllSpaces,
    NSWindowCollectionBehaviorFullScreenAuxiliary,
    NSWindowStyleMaskBorderless, NSWindowStyleMaskNonactivatingPanel,
)
from Foundation import NSMakeRect

from reminder_policy import ReminderPolicy
from sitting import L_EAR, L_SH, MIN_VISIBILITY, NOSE, R_EAR, R_SH, SittingAnalyzer

CHECKS_PER_SECOND = 4      # plenty for posture, and light on the battery
POPUP_SECONDS = 8
CAMERA_RETRY_SECONDS = 5

SUPPORT_DIR = os.path.expanduser("~/Library/Application Support/Posture Analyzer")
SETTINGS_FILE = os.path.join(SUPPORT_DIR, "settings.json")
DEFAULTS = {"delay": 15, "gap": 120, "sound": False}

DELAYS = [(5, "5 seconds"), (15, "15 seconds"), (30, "30 seconds"), (60, "1 minute")]
GAPS = [(30, "30 seconds"), (120, "2 minutes"), (300, "5 minutes"), (900, "15 minutes")]

ADVICE = {
    "SLOUCHING": "Lift your head and sit tall.",
    "UNEVEN SHOULDERS": "Level your shoulders.",
    "HEAD TILTED": "Straighten your head.",
    "HUNCHING DETECTED": "Sit back and bring your head over your shoulders.",
}


def advice_for(label):
    return ADVICE.get(label.split(" - ")[0], "Sit up straight.")


# ── settings ──────────────────────────────────────────────────────────────────
def load_settings():
    settings = dict(DEFAULTS)
    try:
        with open(SETTINGS_FILE) as f:
            saved = json.load(f)
        if saved.get("delay") in dict(DELAYS):
            settings["delay"] = saved["delay"]
        if saved.get("gap") in dict(GAPS):
            settings["gap"] = saved["gap"]
        settings["sound"] = saved.get("sound") is True
    except (OSError, ValueError, AttributeError, TypeError):
        pass
    return settings


def save_settings(settings):
    with open(SETTINGS_FILE, "w") as f:
        json.dump(settings, f)


# ── camera + pose, on a background thread ─────────────────────────────────────
def open_camera():
    for idx in range(3):
        cap = cv2.VideoCapture(idx)
        if cap.isOpened() and cap.read()[0]:
            return cap
        cap.release()
    return None


def body_visible(lm):
    """Nose plus at least one ear and shoulder must really be in the picture."""
    def seen(i):
        return lm[i].visibility >= MIN_VISIBILITY
    return seen(NOSE) and (seen(L_EAR) or seen(R_EAR)) and (seen(L_SH) or seen(R_SH))


class PostureWatcher(threading.Thread):
    """Publishes the latest reading in .latest = (state, result).

    state: "starting", "no camera", "paused", "away" or "ok"
    """

    def __init__(self, cap):
        super().__init__(daemon=True)
        self.cap = cap
        self.latest = ("starting", None)
        self.running = threading.Event()
        self.running.set()
        self.stopping = threading.Event()
        self.recalibrate = threading.Event()

    def run(self):
        analyzer = SittingAnalyzer()
        with mp.solutions.pose.Pose(min_detection_confidence=0.6,
                                    min_tracking_confidence=0.6) as pose:
            next_check = 0
            while not self.stopping.is_set():
                if not self.running.is_set():
                    self._release()              # camera light goes off
                    self.latest = ("paused", None)
                    self.running.wait(0.5)
                    continue

                if self.cap is None:
                    self.cap = open_camera()
                if self.cap is None or not self.cap.grab():
                    self._release()
                    self.latest = ("no camera", None)
                    self.stopping.wait(CAMERA_RETRY_SECONDS)
                    continue

                # grab() every frame so the picture is never stale, but only
                # decode and analyse a few times per second
                now = time.monotonic()
                if now < next_check:
                    continue
                next_check = now + 1 / CHECKS_PER_SECOND
                ok, frame = self.cap.retrieve()
                if not ok:
                    continue

                if self.recalibrate.is_set():
                    self.recalibrate.clear()
                    analyzer.reset()
                h, w = frame.shape[:2]
                found = pose.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)).pose_landmarks
                if found and body_visible(found.landmark):
                    self.latest = ("ok", analyzer.update(found.landmark, w, h, now))
                else:
                    self.latest = ("away", None)
        self._release()

    def _release(self):
        if self.cap is not None:
            self.cap.release()
            self.cap = None


# ── corner popup ──────────────────────────────────────────────────────────────
class CornerPopup:
    """Small panel at the top right. Never takes focus or blocks clicks."""
    WIDTH, HEIGHT, MARGIN = 320, 76, 16

    def __init__(self):
        panel = NSPanel.alloc().initWithContentRect_styleMask_backing_defer_(
            NSMakeRect(0, 0, self.WIDTH, self.HEIGHT),
            NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel,
            NSBackingStoreBuffered, False)
        panel.setLevel_(NSStatusWindowLevel)
        panel.setCollectionBehavior_(NSWindowCollectionBehaviorCanJoinAllSpaces
                                     | NSWindowCollectionBehaviorFullScreenAuxiliary)
        panel.setHidesOnDeactivate_(False)
        panel.setReleasedWhenClosed_(False)
        panel.setIgnoresMouseEvents_(True)
        panel.setOpaque_(False)
        panel.setBackgroundColor_(NSColor.clearColor())
        panel.setHasShadow_(True)

        card = NSBox.alloc().initWithFrame_(NSMakeRect(0, 0, self.WIDTH, self.HEIGHT))
        card.setBoxType_(NSBoxCustom)
        card.setTitlePosition_(NSNoTitle)
        card.setBorderWidth_(0)
        card.setContentViewMargins_((0, 0))
        card.setCornerRadius_(14)
        card.setFillColor_(
            NSColor.colorWithSRGBRed_green_blue_alpha_(0.09, 0.09, 0.11, 0.97))
        panel.setContentView_(card)
        view = card.contentView()

        self._label(view, "🪑", NSFont.systemFontOfSize_(28), NSColor.whiteColor(),
                    NSMakeRect(16, 19, 40, 38))
        self._label(view, "Fix your posture", NSFont.boldSystemFontOfSize_(14),
                    NSColor.whiteColor(), NSMakeRect(64, 40, 240, 20))
        self.message = self._label(view, "", NSFont.systemFontOfSize_(12),
                                   NSColor.colorWithWhite_alpha_(0.78, 1),
                                   NSMakeRect(64, 8, 244, 32))
        self.panel = panel
        self.hide_at = None

    @staticmethod
    def _label(view, text, font, color, rect):
        label = NSTextField.wrappingLabelWithString_(text)
        label.setFont_(font)
        label.setTextColor_(color)
        label.setSelectable_(False)
        label.setFrame_(rect)
        view.addSubview_(label)
        return label

    def show(self, message):
        self.message.setStringValue_(message)
        screen = NSScreen.mainScreen()           # the one being worked on
        if screen is not None:
            area = screen.visibleFrame()
            self.panel.setFrameOrigin_((
                area.origin.x + area.size.width - self.WIDTH - self.MARGIN,
                area.origin.y + area.size.height - self.HEIGHT - self.MARGIN))
        self.panel.orderFrontRegardless()
        self.hide_at = time.monotonic() + POPUP_SECONDS

    def hide(self):
        self.panel.orderOut_(None)
        self.hide_at = None

    def tick(self):
        if self.hide_at is not None and time.monotonic() >= self.hide_at:
            self.hide()


# ── menu bar app ──────────────────────────────────────────────────────────────
class ReminderApp(rumps.App):
    ICONS = {"good": "🪑", "adjust": "🪑", "bad": "🪑⚠️", "calibrating": "🪑…"}

    def __init__(self, watcher):
        super().__init__("Posture Reminder", title="🪑…", quit_button=None)
        self.watcher = watcher
        self.settings = load_settings()
        self.policy = ReminderPolicy(self.settings["delay"], self.settings["gap"])
        self.popup = CornerPopup()

        self.status_item = rumps.MenuItem("Starting…")
        self.pause_item = rumps.MenuItem("Pause", callback=self.toggle_pause)
        self.sound_item = rumps.MenuItem("Play sound", callback=self.toggle_sound)
        self.sound_item.state = self.settings["sound"]
        self.menu = [
            self.status_item, None,
            self.pause_item,
            rumps.MenuItem("Recalibrate (sit tall)", callback=self.recalibrate),
            None,
            self._choices("Remind me after", "delay", DELAYS),
            self._choices("Time between reminders", "gap", GAPS),
            self.sound_item,
            rumps.MenuItem("Test popup", callback=lambda _: self.remind("Lift your head and sit tall.")),
            None,
            rumps.MenuItem("Quit", callback=self.quit),
        ]
        self.timer = rumps.Timer(self.tick, 0.5)
        self.timer.start()

    def _choices(self, title, key, options):
        parent = rumps.MenuItem(title)

        def choose(item):
            for other in parent.values():
                other.state = other is item
            self.settings[key] = item.seconds
            setattr(self.policy, key, item.seconds)
            save_settings(self.settings)

        for seconds, text in options:
            item = rumps.MenuItem(text, callback=choose)
            item.seconds = seconds
            item.state = seconds == self.settings[key]
            parent.add(item)
        return parent

    def tick(self, _):
        self.popup.tick()
        state, result = self.watcher.latest
        if not self.watcher.is_alive():
            state, result = "stopped", None
        status = result["status"] if result else None

        if state == "ok":
            self.title = self.ICONS[status]
            score = "" if result["score"] is None else f" · {result['score']}/100"
            view = result["view"].capitalize()
            self.status_item.title = f"{result['label'].capitalize()}{score} · {view} view"
        else:
            self.title = {"paused": "🪑 ⏸", "no camera": "🪑 ✕",
                          "stopped": "🪑 ✕"}.get(state, "🪑…")
            self.status_item.title = {
                "starting": "Starting…", "paused": "Paused",
                "away": "Can't see you",
                "no camera": "No camera – check Privacy & Security → Camera",
                "stopped": "Stopped unexpectedly – quit and reopen",
            }[state]

        was_slouching = self.policy.slouching
        if self.policy.update(status, time.monotonic()):
            self.remind(advice_for(result["label"]))
        elif was_slouching and not self.policy.slouching:
            self.popup.hide()                    # fixed it: no need to keep nagging

    def remind(self, message):
        self.popup.show(message)
        if self.settings["sound"]:
            sound = NSSound.soundNamed_("Glass")
            if sound is not None:
                sound.play()

    def toggle_pause(self, item):
        if self.watcher.running.is_set():
            self.watcher.running.clear()
            item.title = "Resume"
            self.policy.reset()
            self.popup.hide()
        else:
            self.watcher.latest = ("starting", None)
            self.watcher.running.set()
            item.title = "Pause"

    def recalibrate(self, _):
        self.watcher.recalibrate.set()
        self.policy.reset()
        self.popup.hide()

    def toggle_sound(self, item):
        item.state = not item.state
        self.settings["sound"] = bool(item.state)
        save_settings(self.settings)

    def quit(self, _):
        self.watcher.stopping.set()
        self.watcher.join(timeout=2)             # lets the camera switch off cleanly
        rumps.quit_application()


def main():
    os.makedirs(SUPPORT_DIR, exist_ok=True)
    lock = open(os.path.join(SUPPORT_DIR, "reminder.lock"), "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        sys.exit("The posture reminder is already running (look for 🪑 in the menu bar).")

    NSApplication.sharedApplication().setActivationPolicy_(
        NSApplicationActivationPolicyAccessory)  # menu bar only, no Dock icon
    # The first open must happen on the main thread: that is the only place
    # OpenCV can show the macOS camera permission prompt.
    watcher = PostureWatcher(open_camera())
    watcher.start()
    ReminderApp(watcher).run()


if __name__ == "__main__":
    main()
