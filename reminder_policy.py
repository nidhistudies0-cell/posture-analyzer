"""Decides when a posture reminder should appear. Pure logic, no UI or camera."""


class ReminderPolicy:
    """
    Feed it the posture status regularly with update(); it returns True when a
    reminder should be shown.

    delay   seconds of bad posture before the first reminder
    gap     minimum seconds between two reminders
    """
    RECOVER_SECONDS = 3   # shorter "good" blips don't restart the delay
    AWAY_SECONDS    = 5   # not seen for this long: the user has left

    def __init__(self, delay=15, gap=120):
        self.delay = delay
        self.gap = gap
        self.last_reminder = None
        self.reset()

    def reset(self):
        """Forget the current slouch (the gap since the last reminder stays)."""
        self.bad_since = None
        self.not_bad_since = None

    @property
    def slouching(self):
        return self.bad_since is not None

    def update(self, status, now):
        """status: 'good', 'adjust', 'bad', 'calibrating' or None (nobody seen)."""
        if status == "adjust":
            # borderline: not bad enough to start a slouch, not a recovery either
            self.not_bad_since = None
            return False

        if status != "bad":
            if self.bad_since is not None:
                if self.not_bad_since is None:
                    self.not_bad_since = now
                limit = self.AWAY_SECONDS if status is None else self.RECOVER_SECONDS
                if now - self.not_bad_since >= limit:
                    self.reset()
            return False

        self.not_bad_since = None
        if self.bad_since is None:
            self.bad_since = now
        if now - self.bad_since < self.delay:
            return False
        if self.last_reminder is not None and now - self.last_reminder < self.gap:
            return False
        self.last_reminder = now
        return True
