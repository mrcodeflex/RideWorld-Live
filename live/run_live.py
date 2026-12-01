#!/usr/bin/env python3
"""run_live.py - runs one whole live show on a GitHub runner (no GPU, no screen).

  1. picks duration + game + city (never same twice in a row) and builds the plan (breaks, trending talks, mini game)
  2. starts: local server -> Xvfb (virtual screen) -> PulseAudio (virtual sound card) -> ffmpeg (RTMP to YouTube) -> Chrome (the game)
  3. watchdog: if Chrome crashes it restarts in ~5 sec and the show continues on the same clock
  4. at the end saves state/last_live.json (events + video id) so Shorts/Long can be cut from the replay

Env: YOUTUBE_KEY (stream key)  + optional YT_CLIENT_ID / YT_CLIENT_SECRET / YT_REFRESH_TOKEN  + PIPER_BIN / PIPER_MODEL
Test run (no YouTube, writes /tmp/rw_dry.mp4 for the requested duration):  python live/run_live.py --dry --minutes 3
"""
import argparse
import datetime
import json
import os
import pathlib
import random
import shutil
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAME = ROOT / "game"
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "live"))
import notify  # noqa: E402
import scheduler  # noqa: E402
import server  # noqa: E402
from chat import ChatBot  # noqa: E402

GAMES = ["bike", "runner", "taxi", "cricket", "treasure"]
CITIES = ["sylhet", "dhaka", "dubai", "tokyo", "paris", "newyork"]
GAME_NAMES = {"bike": "Bike Ride", "runner": "City Runner", "taxi": "Car Taxi", "cricket": "Cricket Hit", "treasure": "Treasure Hunt"}
CITY_NAMES = {"sylhet": "Sylhet", "dhaka": "Dhaka", "dubai": "Dubai", "tokyo": "Tokyo", "paris": "Paris", "newyork": "New York"}
BASE_GLITCH = [2, 10, 16, 22, 28, 32, 35, 42, 48, 59]           # minutes (spec), scaled to the live length and shifted +/- 2 min
PORT = 8000
DISPLAY = ":99"


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


# ------------------------------------------------------------------ plan
def parse_duration(s):
    """'1.55' = 1 hour 55 min = 115 min   (H.MM)"""
    h, m = str(s).split(".") if "." in str(s) else (str(s), "0")
    return int(h) * 60 + int(m.ljust(2, "0")[:2])


def glitch_times(D):
    """8-10 breaks in 2 hr, fewer in a short live. Times in minutes."""
    n = max(4, min(10, round(10 * D / 120)))
    idx = [round(i * 9 / (n - 1)) for i in range(n)]
    f = (D - 8) / 60.0
    t = sorted(min(max(BASE_GLITCH[i] * f + random.uniform(-2, 2), 1.5), D - 6) for i in idx)
    for i in range(1, len(t)):
        if t[i] - t[i - 1] < 3.5:
            t[i] = t[i - 1] + 3.5
    return [x for x in t if x <= D - 6]


def trend_times(D, glitches):
    """1 trending talk in a 1 hr live, 2 in ~1.5 hr, 3 in 2 hr."""
    n = 1 if D <= 65 else 2 if D <= 110 else 3
    out = []
    for k in range(n):
        t = D * (k + 1) / (n + 1) + random.uniform(-1.5, 1.5)
        for _ in range(4):
            if any(abs(t - g) < 2 for g in glitches):
                t += 2.5
        out.append(min(t, D - 8))
    return out


def load_topics(cfg):
    if cfg.get("trending") == "off":
        return []
    try:
        d = json.loads((GAME / "trending.json").read_text())
        upd = datetime.datetime.fromisoformat(d.get("updated", "").replace("Z", "+00:00"))
        if (datetime.datetime.now(datetime.timezone.utc) - upd).total_seconds() > 48 * 3600:
            log("trending.json is older than 48h -> using city talk instead")
            return []
        return [t for t in d.get("topics", []) if t.get("lines")][:3]
    except Exception:
        return []


def pick_not_last(options, last, forced=None):
    if forced and forced in options:
        return forced
    pool = [o for o in options if o != last] or options
    return random.choice(pool)


def build_plan(cfg, minutes_override=None):
    dur = pick_not_last(cfg["duration_list"], cfg.get("last_duration"))
    minutes = minutes_override or parse_duration(dur)
    game = pick_not_last(GAMES, cfg.get("last_game"), cfg.get("today_game"))
    city = pick_not_last(CITIES, cfg.get("last_city"), cfg.get("today_city"))
    T = minutes * 60
    g = glitch_times(minutes)
    plan = {"game": game, "city": city, "duration": dur, "minutes": minutes,
            "glitchTimes": [round(x * 60) for x in g],
            "trendTimes": [round(x * 60) for x in trend_times(minutes, g)],
            "mini": {"game": random.choice([x for x in GAMES if x != game]), "start": round(.35 * T), "end": round(.65 * T)},   # main 70% / mini 30% in the middle
            "topics": load_topics(cfg), "startEpoch": 0}
    return plan


# ------------------------------------------------------------------ show
def find_chrome():
    for n in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        p = shutil.which(n)
        if p:
            return p
    raise SystemExit("Chrome not found on this runner")


class Show:
    def __init__(self, cfg, plan, dry):
        self.cfg, self.plan, self.dry = cfg, plan, dry
        self.xvfb = self.chrome = self.ff = None
        self.restarts = 0
        self.ff_starts = 0
        self.t_ff = 0
        self.bot = None
        self.key = os.environ.get("YOUTUBE_KEY", "").strip()

    # ---- processes
    def start_xvfb(self):
        self.xvfb = subprocess.Popen(["Xvfb", DISPLAY, "-screen", "0", "1280x720x24", "-nolisten", "tcp"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(2)
        os.environ["DISPLAY"] = DISPLAY

    def start_audio(self):
        subprocess.run(["pulseaudio", "--start", "--exit-idle-time=-1"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(2)
        subprocess.run(["pactl", "load-module", "module-null-sink", "sink_name=rw", "sink_properties=device.description=rw"], stdout=subprocess.DEVNULL)
        subprocess.run(["pactl", "set-default-sink", "rw"], stdout=subprocess.DEVNULL)

    def start_chrome(self):
        cmd = [find_chrome(), "--no-sandbox", "--disable-dev-shm-usage", "--user-data-dir=/tmp/rw_chrome", "--no-first-run",
               "--no-default-browser-check", "--disable-infobars", "--disable-session-crashed-bubble", "--hide-scrollbars",
               "--force-device-scale-factor=1", "--window-position=0,0", "--window-size=1280,720",
               "--autoplay-policy=no-user-gesture-required", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
               "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
               "--disable-backgrounding-occluded-windows", "--app=http://127.0.0.1:%d/index.html" % PORT]
        self.chrome = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=dict(os.environ, DISPLAY=DISPLAY))
        log("chrome started")

    def ffmpeg_cmd(self):
        fps = str(int(self.cfg.get("fps", 30)))
        cmd = ["ffmpeg", "-loglevel", "warning", "-y", "-thread_queue_size", "1024", "-f", "x11grab", "-draw_mouse", "0", "-framerate", fps,
               "-video_size", "1280x720", "-i", DISPLAY + ".0", "-thread_queue_size", "1024", "-f", "pulse", "-i", "rw.monitor",
               "-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-b:v", "2800k", "-maxrate", "2800k", "-bufsize", "5600k",
               "-pix_fmt", "yuv420p", "-g", str(int(fps) * 2), "-keyint_min", str(int(fps) * 2),
               "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2"]
        if self.dry:
            return cmd + ["-t", str(max(1, int(self.plan["minutes"])) * 60), "-f", "mp4", "/tmp/rw_dry.mp4"]
        return cmd + ["-f", "flv", "rtmp://a.rtmp.youtube.com/live2/" + self.key]

    def start_ffmpeg(self):
        self.ff = subprocess.Popen(self.ffmpeg_cmd(), stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=open("/tmp/rw_ffmpeg.log", "ab"))
        self.ff_starts += 1
        if self.ff_starts == 1:
            self.t_ff = time.time()
        log("ffmpeg started (stream is %s)" % ("DRY test file" if self.dry else "going to YouTube"))

    def stop_all(self):
        if self.bot:
            self.bot.stop_flag = True
        if self.ff and self.ff.poll() is None:
            try:
                self.ff.stdin.write(b"q")
                self.ff.stdin.flush()
                self.ff.wait(timeout=15)
            except Exception:
                self.ff.kill()
        for p in (self.chrome, self.xvfb):
            if p and p.poll() is None:
                p.terminate()
        subprocess.run(["pulseaudio", "--kill"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def screenshot(self):
        try:
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "x11grab", "-video_size", "1280x720", "-i", DISPLAY + ".0", "-frames:v", "1", "/tmp/rw_shot.jpg"], timeout=20)
            notify.photo("/tmp/rw_shot.jpg", "RideWorld check: %s in %s (%d min)" % (GAME_NAMES[self.plan["game"]], CITY_NAMES[self.plan["city"]], self.plan["minutes"]))
        except Exception as e:
            log("screenshot failed", e)

    # ---- main
    def run(self):
        p = self.plan
        server.STATE["plan"] = p
        server.start(PORT)
        log("plan:", json.dumps({k: p[k] for k in ("game", "city", "duration", "minutes")}), "| breaks:", len(p["glitchTimes"]), "| trending talks:", len(p["trendTimes"]), "| mini:", p["mini"]["game"])
        self.start_xvfb()
        self.start_audio()
        self.start_ffmpeg()
        time.sleep(6)                                         # let the RTMP connection settle (black screen for a few sec)
        p["startEpoch"] = int(time.time() * 1000)             # the show clock starts NOW (game reads it from /run.json)
        t_start = time.time()
        self.start_chrome()
        title = "%s in %s | RideWorld Live" % (GAME_NAMES[p["game"]], CITY_NAMES[p["city"]])
        desc = "RideWorld Live - automated 3D live. Type commands in chat!\nBike: !rain !night !music !horn | Runner: !jump !left !right !coin | Taxi: !left !right !horn !speed | Cricket: !hit !six !four | Treasure: !left !right !open !clue\n#RideWorldLive #Gaming #Live"
        if not self.dry:
            self.bot = ChatBot(self.cfg, title, desc, log)
            self.bot.start()
        shot_done, end_at = False, None
        while True:
            time.sleep(2)
            now = time.time()
            if server.STATE["ended"] and end_at is None:
                end_at = now + 6
                log("show finished - stopping in 6 sec")
            if end_at and now >= end_at:
                break
            if now > t_start + p["minutes"] * 60 + 180:
                log("hard time limit reached - stopping")
                break
            if self.chrome.poll() is not None:                # Chrome crashed -> restart in ~5 sec, same clock
                self.restarts += 1
                log("CHROME CRASHED (restart #%d)" % self.restarts)
                if self.restarts > 25:
                    break
                time.sleep(5)
                self.start_chrome()
            if self.ff.poll() is not None:
                if self.dry:
                    break
                log("ffmpeg exited -> restarting")
                time.sleep(3)
                self.start_ffmpeg()
            if not shot_done and now > t_start + 50:
                shot_done = True
                self.screenshot()
        return t_start

    def save_state(self):
        p, ev = self.plan, server.STATE["events"]
        vid = self.bot.video_id if self.bot else None
        st = {"date": datetime.datetime.utcnow().isoformat() + "Z", "video_id": vid, "game": p["game"], "city": p["city"], "minutes": p["minutes"],
              "video_offset": round(p["startEpoch"] / 1000 - self.t_ff, 1), "restarts": self.restarts,
              "topics": [t.get("title") for t in p["topics"]], "events": ev[-1500:]}
        (ROOT / "state").mkdir(exist_ok=True)
        (ROOT / "state" / "last_live.json").write_text(json.dumps(st, indent=1) + "\n")
        c = json.loads((GAME / "config.json").read_text())
        c["last_duration"], c["last_game"], c["last_city"] = p["duration"], p["game"], p["city"]
        (GAME / "config.json").write_text(json.dumps(c, indent=2, ensure_ascii=False) + "\n")
        scheduler.mark_done()
        return st


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="no YouTube: write /tmp/rw_dry.mp4 for the requested duration and do not save state")
    ap.add_argument("--minutes", type=int, help="override duration (test)")
    a = ap.parse_args()
    cfg = json.loads((GAME / "config.json").read_text())
    key = os.environ.get("YOUTUBE_KEY", "").strip()
    if not key and not a.dry:
        raise SystemExit("YOUTUBE_KEY secret is missing. Add it in GitHub: Settings > Secrets and variables > Actions.")
    plan = build_plan(cfg, a.minutes)
    show = Show(cfg, plan, a.dry)
    notify.send("LIVE START%s: %s in %s, %d min" % (" (dry test)" if a.dry else "", GAME_NAMES[plan["game"]], CITY_NAMES[plan["city"]], plan["minutes"]))
    try:
        show.run()
    finally:
        show.stop_all()
    ev = server.STATE["events"]
    count = lambda t: sum(1 for e in ev if e.get("type") == t)  # noqa: E731
    summary = "LIVE END: crashes %d | sixes %d | mission finishes %d | glitch breaks %d | chrome restarts %d | js errors %d | quality drops %d | video id %s" % (
        count("crash"), count("six"), count("mission_finish"), count("glitch"), show.restarts, count("js_error"), count("quality"), (show.bot.video_id if show.bot else None))
    if not a.dry:
        show.save_state()
    notify.send(summary)


if __name__ == "__main__":
    main()
