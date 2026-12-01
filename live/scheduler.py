#!/usr/bin/env python3
"""scheduler.py - decides if a LIVE should start now.
Rule: one live every 2 days. The start time cycles through 6 slots (state/schedule.json -> slots_utc_hours),
plus a random 0-30 min shift. The workflow wakes up at every slot hour (cheap check, ~1 min) and this script says go / no-go.
Output (GitHub Actions): go=true|false, shift=<seconds to sleep>.   Force a live: set env FORCE=true (Run workflow -> force)."""
import datetime
import json
import os
import pathlib
import random

ROOT = pathlib.Path(__file__).resolve().parents[1]
FILE = ROOT / "state" / "schedule.json"
DEFAULT = {"live_count": 0, "last_live_date": "", "every_days": 2, "slots_utc_hours": [2, 6, 10, 14, 18, 22]}


def load():
    try:
        d = json.loads(FILE.read_text())
    except Exception:
        d = {}
    out = dict(DEFAULT)
    out.update(d)
    return out


def save(st):
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps(st, indent=2) + "\n")


def decide(now, st, force=False):
    """Returns (go, shift_seconds, reason)."""
    if force:
        return True, 0, "forced"
    if st.get("last_live_date"):
        last = datetime.date.fromisoformat(st["last_live_date"])
        if (now.date() - last).days < st["every_days"]:
            return False, 0, "last live was less than %d days ago" % st["every_days"]
    slots = st["slots_utc_hours"]
    slot = slots[st["live_count"] % len(slots)]
    if (now.hour - slot) % 24 in (0, 1):               # cron can be a little late -> allow the next hour too
        return True, random.randint(0, 30 * 60), "slot %02d:00 UTC matches" % slot
    return False, 0, "not the slot hour (%02d:00 UTC)" % slot


def mark_done(now=None):
    """Called when a live really started: next time uses the next slot, and waits 2 days."""
    now = now or datetime.datetime.utcnow()
    st = load()
    st["live_count"] += 1
    st["last_live_date"] = now.date().isoformat()
    save(st)


def gh_out(k, v):
    f = os.environ.get("GITHUB_OUTPUT")
    if f:
        with open(f, "a") as fh:
            fh.write("%s=%s\n" % (k, v))
    print("%s=%s" % (k, v))


if __name__ == "__main__":
    st = load()
    go, shift, why = decide(datetime.datetime.utcnow(), st, os.environ.get("FORCE", "false").lower() == "true")
    print("decision:", go, "-", why)
    gh_out("go", "true" if go else "false")
    gh_out("shift", shift)
