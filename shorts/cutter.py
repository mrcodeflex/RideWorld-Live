#!/usr/bin/env python3
"""cutter.py - cuts the YouTube Live REPLAY into 5 Shorts (9:16) and 1 Long video (20-25 min, 16:9) and uploads them as SCHEDULED.

  python shorts/cutter.py shorts     -> 5 Shorts, 30-45 sec each, published at 5 random times 08:00-22:30 (Dhaka)
  python shorts/cutter.py long       -> 1 Long video, published at a random time 09:00-21:00 (Dhaka)
  options: --plan-only (print the plan, no download)   --local-video file.mp4 --no-upload (test the FFmpeg part on any video)

Storage rule: videos are NEVER stored in GitHub. Only small sections are downloaded from YouTube (yt-dlp --download-sections),
processed in temp/, uploaded, and temp/ is deleted at the end.
The cut points come from state/last_live.json (the game logged crash / six / trending / glitch / mission_finish times).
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

ROOT = pathlib.Path(__file__).resolve().parents[1]
TEMP = ROOT / "temp"
sys.path.insert(0, str(ROOT / "tools"))
import notify  # noqa: E402
import tts  # noqa: E402

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FMT = "bv*[height<=720]+ba/b[height<=720]/b"
DHAKA = datetime.timezone(datetime.timedelta(hours=6))
GAME_NAMES = {"bike": "Bike Ride", "runner": "City Runner", "taxi": "Car Taxi", "cricket": "Cricket Hit", "treasure": "Treasure Hunt"}
CITY_NAMES = {"sylhet": "Sylhet", "dhaka": "Dhaka", "dubai": "Dubai", "tokyo": "Tokyo", "paris": "Paris", "newyork": "New York"}
HOOKS = {"crash": "CRASH!", "six": "SIX!", "wicket": "OUT!", "four": "FOUR!"}


def log(*a):
    print(*a, flush=True)


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, **kw)


def hms(s):
    s = max(0, int(s))
    return "%02d:%02d:%02d" % (s // 3600, s % 3600 // 60, s % 60)


# ------------------------------------------------------------------ plan
def load_state():
    p = ROOT / "state" / "last_live.json"
    d = json.loads(p.read_text()) if p.exists() else {}
    if not d.get("minutes"):
        raise SystemExit("No live has been recorded yet (state/last_live.json is empty) - run a live first.")
    return d


def plan_shorts(st, count=5):
    D, off, ev = st["minutes"] * 60, st.get("video_offset", 6), st.get("events", [])

    def times(*types):
        return sorted(e["t"] for e in ev if e.get("type") in types and 20 < e["t"] < D - 30)

    used = []

    def free(t):
        return all(abs(t - u) > 60 for u in used)

    def rnd(lo, hi):
        for _ in range(50):
            t = random.uniform(D * lo, D * hi)
            if free(t):
                return t
        return random.uniform(D * lo, D * hi)

    out = []
    c = times("crash", "six", "wicket", "four")                                   # 1 best moment
    if c:
        t = random.choice(c)
        etype = next((e["type"] for e in ev if e.get("t") == t), "crash")
        out.append(("best_moment", t - 1.0, HOOKS.get(etype, "WAIT FOR IT")))      # hook in the first second
    else:
        out.append(("best_moment", rnd(.1, .8), "WAIT FOR IT"))
    used.append(out[-1][1])
    c = times("trending")                                                         # 2 trending talk (30 sec)
    out.append(("trending_talk", (c[0] + 2) if c else rnd(.3, .7), "TRENDING NOW"))
    used.append(out[-1][1])
    c = times("glitch")                                                           # 3 glitch moment
    out.append(("glitch_moment", (random.choice(c) + 1) if c else rnd(.2, .8), "WAIT... WHAT?"))
    used.append(out[-1][1])
    bad = times("glitch", "trending")                                             # 4 city beauty (calm main-game view)
    t = None
    for _ in range(50):
        x = random.uniform(D * .08, D * .3)
        if free(x) and all(abs(x - b) > 90 for b in bad):
            t = x
            break
    out.append(("city_beauty", t if t is not None else D * .15, "WHAT A VIEW"))
    used.append(out[-1][1])
    c = times("mission_finish")                                                   # 5 mission finish
    out.append(("mission_finish", (c[-1] - 12) if c else D * .85, "MISSION COMPLETE"))
    plans = []
    for key, start, hook in out[:count]:
        dur = random.randint(27, 42)          # + 3 sec outro card = 30-45 sec total
        start = max(0, min(start, D - dur - 5))
        plans.append({"key": key, "start": start + off, "dur": dur, "hook": hook})
    return plans


def plan_long(st):
    """Best Mission + 1 Trending Talk + 1 Glitch moment + Mission Finish = about 20-25 min."""
    D, off, ev = st["minutes"] * 60, st.get("video_offset", 6), st.get("events", [])
    first = lambda *t: next((e["t"] for e in ev if e.get("type") in t), None)  # noqa: E731
    last = lambda *t: next((e["t"] for e in reversed(ev) if e.get("type") in t), None)  # noqa: E731
    fin = last("mission_finish") or D * .75
    tr = first("trending") or D * .5
    gl = first("glitch") or D * .3
    target = random.randint(20, 25) * 60
    fixed = {"Trending talk": (tr - 5, 180), "Funny break": (gl - 3, 75), "Mission finish": (fin - 20, 120)}
    mission_len = target - sum(v[1] for v in fixed.values())
    m_end = max(120, fin - 30)
    m_start = max(60, m_end - mission_len)
    pieces = [("Best mission", m_start, m_end - m_start)]
    for k in ("Trending talk", "Funny break", "Mission finish"):
        s, d = fixed[k]
        pieces.append((k, max(0, s), d))
    return [(n, s + off, d) for n, s, d in pieces]


# ------------------------------------------------------------------ schedule (Dhaka time -> UTC)
def utc_iso(dt):
    return dt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def window(day_start_h, day_end_h, now):
    d = now.date()
    lo = datetime.datetime.combine(d, datetime.time(int(day_start_h), int(day_start_h % 1 * 60)), DHAKA)
    hi = datetime.datetime.combine(d, datetime.time(int(day_end_h), int(day_end_h % 1 * 60)), DHAKA)
    start = max(lo, now + datetime.timedelta(minutes=20))
    if start > hi - datetime.timedelta(minutes=30):                 # too late today -> tomorrow
        lo, hi = lo + datetime.timedelta(days=1), hi + datetime.timedelta(days=1)
        start = lo
    return start, hi


def shorts_times(n, now=None):
    now = now or datetime.datetime.now(DHAKA)
    a, b = window(8, 22.5, now)
    span = int((b - a).total_seconds() // 60)
    for gap in (40, 25, 10, 1):
        for _ in range(300):
            ms = sorted(random.sample(range(span), n))
            if all(y - x >= gap for x, y in zip(ms, ms[1:])):
                return [a + datetime.timedelta(minutes=m) for m in ms]
    return [a + datetime.timedelta(minutes=i * (span // n)) for i in range(n)]


def long_time(now=None):
    now = now or datetime.datetime.now(DHAKA)
    a, b = window(9, 21, now)
    return a + datetime.timedelta(minutes=random.randint(0, max(1, int((b - a).total_seconds() // 60))))


# ------------------------------------------------------------------ download / ffmpeg
def cookies_args():
    c = os.environ.get("YT_COOKIES", "").strip()
    if not c:
        return []
    TEMP.mkdir(exist_ok=True)
    f = TEMP / "cookies.txt"
    f.write_text(c + "\n")
    return ["--cookies", str(f)]


def download(url, start, dur, base, precise, local=None):
    """Download ONLY [start, start+dur] seconds (never the full 3 GB live)."""
    out = TEMP / (base + ".mp4")
    if local:
        codec = ["-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac"] if precise else ["-c", "copy"]   # long video = no re-encode
        run(["ffmpeg", "-loglevel", "error", "-y", "-ss", str(start), "-i", local, "-t", str(dur)] + codec + [str(out)])
        return out
    base_cmd = ["yt-dlp", "--no-playlist", "--quiet", "--no-warnings", "--download-sections", "*%s-%s" % (hms(start), hms(start + dur)),
                "-f", FMT, "--merge-output-format", "mp4", "-o", str(TEMP / (base + ".%(ext)s"))] + cookies_args()
    if precise:
        base_cmd.append("--force-keyframes-at-cuts")
    extra = os.environ.get("YTDLP_ARGS", "").split()                    # e.g. --js-runtimes node  (edit in shorts.yml if yt-dlp complains)
    try:
        run(base_cmd + extra + [url])
    except subprocess.CalledProcessError:
        if not extra:
            raise
        log("yt-dlp failed with extra args, retrying without them")
        run(base_cmd + [url])
    if not out.exists():
        found = list(TEMP.glob(base + ".*"))
        if not found:
            raise RuntimeError("download produced no file")
        return found[0]
    return out


def vertical(clip, hook, out, dur):
    """16:9 -> 9:16: blurred background + the game in the middle + hook text (first 2.5 s) + logo sting (first 1 s)."""
    h = hook.replace("'", "").replace(":", "")
    fc = ("[0:v]split[a][b];[a]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,boxblur=25:5[bg];"
          "[b]scale=720:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[m];"
          "[m]drawtext=fontfile=%s:text='%s':fontsize=84:fontcolor=white:borderw=6:bordercolor=black:x=(w-text_w)/2:y=170:enable='lt(t,2.5)',"
          "drawtext=fontfile=%s:text='RIDEWORLD LIVE':fontsize=50:fontcolor=#ffc107:borderw=4:bordercolor=black:x=(w-text_w)/2:y=h-230:enable='lt(t,1)'[v]" % (FONT, h, FONT))
    run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(clip), "-filter_complex", fc, "-map", "[v]", "-map", "0:a:0?", "-r", "30", "-t", str(dur),
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", str(out)])


def outro_card(out):
    """3-second end card: template.html screenshot (headless Chrome) + same music + short outro line. No date/time/city."""
    png = TEMP / "card.png"
    ok = False
    for exe in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        if shutil.which(exe):
            try:
                subprocess.run([exe, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--window-size=720,1280",
                                "--screenshot=%s" % png, "file://%s?l1=SUBSCRIBE&l2=NEXT%%20LIVE%%20COMING%%20SOON" % (ROOT / "shorts" / "template.html")],
                               check=True, capture_output=True, timeout=60)
                ok = png.exists()
            except Exception:
                ok = False
            break
    if ok:
        inputs = ["-loop", "1", "-framerate", "30", "-t", "3", "-i", str(png)]
    else:                                                       # no Chrome -> plain dark card (still has the music)
        inputs = ["-f", "lavfi", "-i", "color=c=0x0a0d1c:s=720x1280:r=30:d=3"]
    music = ROOT / "game" / "outro.mp3"
    voice = TEMP / "outro_voice.wav"
    has_voice = tts.speak("Like, comment, share, and subscribe korte bhulben na!", str(voice))
    args = ["ffmpeg", "-loglevel", "error", "-y"] + inputs + ["-i", str(music)]
    if has_voice:
        args += ["-i", str(voice), "-filter_complex", "[1:a]atrim=0:3,volume=.5[m];[2:a]apad,atrim=0:3[v];[m][v]amix=inputs=2:duration=first[a]"]
    else:
        args += ["-filter_complex", "[1:a]atrim=0:3,volume=.7[a]"]
    vf = "scale=720:1280,setsar=1"
    if not ok:                                                  # plain card still says SUBSCRIBE
        vf += (",drawtext=fontfile=%s:text='SUBSCRIBE':fontsize=96:fontcolor=white:x=(w-text_w)/2:y=480"
               ",drawtext=fontfile=%s:text='NEXT LIVE COMING SOON':fontsize=44:fontcolor=#ffc107:x=(w-text_w)/2:y=640" % (FONT, FONT))
    args += ["-map", "0:v", "-map", "[a]", "-vf", vf, "-t", "3", "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-ar", "44100", "-ac", "2", str(out)]
    run(args)


def join(main, outro, final):
    run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(main), "-i", str(outro), "-filter_complex",
         "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]", "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
         "-c:a", "aac", "-movflags", "+faststart", str(final)])


# ------------------------------------------------------------------ commands
def meta(st):
    return {"game": GAME_NAMES.get(st["game"], st["game"]), "city": CITY_NAMES.get(st["city"], st["city"]),
            "topic": (st.get("topics") or ["today's trend"])[0] or "today's trend"}


def get_url(st, args):
    if args.local_video:
        return None
    vid = st.get("video_id")
    if not vid:
        try:
            from yt_api import YT
            yt = YT()
            b = yt.last_completed_broadcast() if yt.ok else None
            vid = b["id"] if b else None
        except Exception as e:
            log("could not look up replay:", e)
    if not vid:
        raise SystemExit("No live replay found (state has no video_id and no OAuth secrets). Nothing to cut.")
    return "https://www.youtube.com/watch?v=" + vid


def cmd_shorts(st, args):
    titles = json.loads((ROOT / "shorts" / "titles.json").read_text())
    cfg = json.loads((ROOT / "game" / "config.json").read_text())
    plans = plan_shorts(st, int(cfg.get("shorts_count", 5)))
    when = shorts_times(len(plans))
    m = meta(st)
    if args.plan_only:
        for p, w in zip(plans, when):
            log("%-15s start %s  %ds  hook=%-18s publish %s (Dhaka)" % (p["key"], hms(p["start"]), p["dur"], p["hook"], w.strftime("%H:%M")))
        return
    url = get_url(st, args)
    yt = None
    if not args.no_upload:
        from yt_api import YT
        yt = YT()
        if not yt.ok:
            raise SystemExit("YT_CLIENT_ID / YT_CLIENT_SECRET / YT_REFRESH_TOKEN secrets are needed for uploading (see README).")
    TEMP.mkdir(exist_ok=True)
    outro = TEMP / "outro.mp4"
    outro_card(outro)
    done = 0
    failures = []
    for i, (p, w) in enumerate(zip(plans, when), 1):
        try:
            clip = download(url, p["start"], p["dur"], "clip%d" % i, True, args.local_video)
            main = TEMP / ("main%d.mp4" % i)
            vertical(clip, p["hook"], main, p["dur"])
            final = TEMP / ("short%d.mp4" % i)
            join(main, outro, final)
            t = titles["shorts"][p["key"]]
            title = random.choice(t["titles"]).format(**m)
            desc = t["description"].format(**m) + "\n\n" + titles["hashtags"]
            if yt:
                vid = yt.upload(str(final), title, desc, titles["common_tags"], utc_iso(w), "20")
                log("uploaded short %d: %s (publishes %s Dhaka) https://youtu.be/%s" % (i, p["key"], w.strftime("%H:%M"), vid))
            else:
                log("made short %d: %s -> %s" % (i, title, final))
            done += 1
        except Exception as e:
            failures.append((i, p["key"], str(e)[:300]))
            log("short %d (%s) FAILED: %s" % (i, p["key"], str(e)[:300]))
        for f in TEMP.glob("clip%d.*" % i):
            f.unlink(missing_ok=True)
    notify.send("SHORTS: %d/%d ready (%s)" % (done, len(plans), "scheduled" if yt else "local test"))
    if failures:
        raise SystemExit("%d of %d Shorts failed; see log above." % (len(failures), len(plans)))


def cmd_long(st, args):
    titles = json.loads((ROOT / "shorts" / "titles.json").read_text())
    pieces = plan_long(st)
    total = sum(d for _, _, d in pieces)
    when = long_time()
    if args.plan_only:
        for n, s, d in pieces:
            log("%-15s start %s  %d min %02d s" % (n, hms(s), d // 60, d % 60))
        log("total %d min, publish %s (Dhaka)" % (total // 60, when.strftime("%Y-%m-%d %H:%M")))
        return
    url = get_url(st, args)
    yt = None
    if not args.no_upload:
        from yt_api import YT
        yt = YT()
        if not yt.ok:
            raise SystemExit("OAuth secrets missing (see README).")
    TEMP.mkdir(exist_ok=True)
    files, chapters, at = [], [], 0
    for i, (name, start, dur) in enumerate(pieces, 1):
        f = download(url, start, dur, "part%d" % i, False, args.local_video)          # small sections only, no full live
        files.append(f)
        chapters.append("%s %s" % (("%02d:%02d" % (at // 60, at % 60)), name))
        at += dur
    lst = TEMP / "list.txt"
    lst.write_text("".join("file '%s'\n" % f for f in files))
    final = TEMP / "long.mp4"
    run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(final)])   # no re-encode
    m = meta(st)
    topic = m["topic"][:45]
    title = "%s in %s - %s - Full Gameplay | RideWorld Live" % (m["game"], m["city"], topic)
    desc = titles["long_description"].format(chapters="\n".join(chapters), **m)
    if yt:
        vid = yt.upload(str(final), title, desc, titles["common_tags"], utc_iso(when), "20")
        notify.send("LONG VIDEO scheduled for %s Dhaka: https://youtu.be/%s" % (when.strftime("%H:%M"), vid))
    else:
        log("made long video:", title, final)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["shorts", "long"])
    ap.add_argument("--plan-only", action="store_true")
    ap.add_argument("--local-video")
    ap.add_argument("--no-upload", action="store_true")
    a = ap.parse_args()
    st = load_state()
    try:
        (cmd_shorts if a.what == "shorts" else cmd_long)(st, a)
    finally:
        if not (a.no_upload or a.plan_only):
            shutil.rmtree(TEMP, ignore_errors=True)                  # always delete temp files


if __name__ == "__main__":
    main()
