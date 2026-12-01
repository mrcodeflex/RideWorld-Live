"""chat.py - reads YouTube live chat (free Data API) and forwards !commands to the game through server.py.
Chat delay of 15-30 sec is normal. Polling is slow (default 15 sec) to save the free API quota."""
import sys
import threading
import time
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "live"))
import server  # noqa: E402
from yt_api import YT  # noqa: E402


class ChatBot(threading.Thread):
    def __init__(self, cfg, title, description, log=print):
        super().__init__(daemon=True)
        self.yt, self.cfg, self.title, self.desc, self.log = YT(), cfg, title, description, log
        self.video_id = None
        self.stop_flag = False

    def find_broadcast(self, wait_s=900):
        """After the RTMP stream starts, YouTube creates/starts the broadcast. Retry for up to 15 min."""
        t0 = time.time()
        while not self.stop_flag and time.time() - t0 < wait_s:
            try:
                b = self.yt.active_broadcast()
                if b:
                    return b
            except Exception as e:
                self.log("[chat] find broadcast:", e)
            time.sleep(20)
        return None

    def run(self):
        if not self.yt.ok:
            self.log("[chat] no OAuth secrets -> chat commands + replay link disabled (see README)")
            return
        b = self.find_broadcast()
        if not b:
            self.log("[chat] no active broadcast found")
            return
        self.video_id = b["id"]
        self.log("[chat] broadcast found:", self.video_id)
        try:
            self.yt.set_broadcast_title(b, self.title, self.desc)
        except Exception as e:
            self.log("[chat] title not set:", e)
        try:
            server.STATE["stats"] = self.yt.my_stats()
        except Exception:
            pass
        if self.cfg.get("chat_commands") == "off" or not b.get("chat_id"):
            return
        page, errors = None, 0
        base = max(5, int(self.cfg.get("chat_poll_seconds", 15)))
        while not self.stop_flag:
            wait = base
            try:
                j = self.yt.chat_messages(b["chat_id"], page)
                page = j.get("nextPageToken")
                wait = max(base, int(j.get("pollingIntervalMillis", 0)) / 1000.0)
                for it in j.get("items", []):
                    text = it.get("snippet", {}).get("displayMessage", "") or ""
                    user = it.get("authorDetails", {}).get("displayName", "viewer")
                    if text.startswith("!"):
                        server.push_cmd(user, text)
                    elif text.strip():
                        server.push_chat(user, text)
                errors = 0
            except Exception as e:
                errors += 1
                wait = min(120, base * (2 ** min(errors, 3)))     # back off if the API complains (quota etc.)
                self.log("[chat] error (%d): %s" % (errors, str(e)[:120]))
            time.sleep(wait)
