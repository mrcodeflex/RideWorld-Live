"""yt_api.py - tiny YouTube Data API helper (OAuth refresh-token flow). Only needs `requests`.

Secrets (GitHub Secrets -> env): YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN
Note: the stream KEY (YOUTUBE_KEY) can only START a live stream. Uploading Shorts/Long videos,
reading live chat and finding the live replay need these OAuth secrets (free, see README).
"""
import json
import os
import time

import requests

TOKEN_URL = "https://oauth2.googleapis.com/token"
API = "https://www.googleapis.com/youtube/v3"
UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos"


class YT:
    def __init__(self):
        self.cid = os.environ.get("YT_CLIENT_ID", "").strip()
        self.sec = os.environ.get("YT_CLIENT_SECRET", "").strip()
        self.rt = os.environ.get("YT_REFRESH_TOKEN", "").strip()
        self._tok, self._exp = None, 0

    @property
    def ok(self):
        return bool(self.cid and self.sec and self.rt)

    def token(self):
        if self._tok and time.time() < self._exp - 60:
            return self._tok
        r = requests.post(TOKEN_URL, data={"client_id": self.cid, "client_secret": self.sec,
                                           "refresh_token": self.rt, "grant_type": "refresh_token"}, timeout=30)
        if r.status_code != 200:
            raise RuntimeError("OAuth refresh failed (%s): %s" % (r.status_code, r.text[:200]))
        j = r.json()
        self._tok, self._exp = j["access_token"], time.time() + int(j.get("expires_in", 3000))
        return self._tok

    def _h(self):
        return {"Authorization": "Bearer " + self.token()}

    def get(self, path, **params):
        r = requests.get(API + path, params=params, headers=self._h(), timeout=30)
        if r.status_code >= 400:
            raise RuntimeError("API %s -> %s %s" % (path, r.status_code, r.text[:200]))
        return r.json()

    # ---------- live ----------
    def active_broadcast(self):
        """The live broadcast that is running right now (id + liveChatId), or None."""
        j = self.get("/liveBroadcasts", part="id,snippet,status", broadcastStatus="active", mine="true", maxResults=5)
        items = j.get("items", [])
        if not items:
            return None
        b = items[0]
        return {"id": b["id"], "chat_id": b["snippet"].get("liveChatId"), "snippet": b["snippet"]}

    def last_completed_broadcast(self):
        j = self.get("/liveBroadcasts", part="id,snippet,status", broadcastStatus="completed", mine="true", maxResults=5)
        items = sorted(j.get("items", []), key=lambda b: b["snippet"].get("actualStartTime", ""), reverse=True)
        return {"id": items[0]["id"], "snippet": items[0]["snippet"]} if items else None

    def set_broadcast_title(self, b, title, description):
        """Best effort: give the auto-created broadcast a nice title."""
        sn = b["snippet"]
        body = {"id": b["id"], "snippet": {"title": title[:100], "description": description[:4900],
                                            "scheduledStartTime": sn.get("scheduledStartTime") or sn.get("actualStartTime")}}
        r = requests.put(API + "/liveBroadcasts", params={"part": "snippet"},
                         headers=dict(self._h(), **{"Content-Type": "application/json"}), data=json.dumps(body), timeout=30)
        return r.status_code == 200

    def chat_messages(self, chat_id, page=None):
        p = {"liveChatId": chat_id, "part": "snippet,authorDetails", "maxResults": 200}
        if page:
            p["pageToken"] = page
        return self.get("/liveChat/messages", **p)

    def my_stats(self):
        """Real numbers only: subscriber count (if public) and the most recent subscriber's name."""
        out = {}
        try:
            c = self.get("/channels", part="statistics", mine="true")["items"][0]["statistics"]
            if not c.get("hiddenSubscriberCount"):
                out["subs"] = int(c.get("subscriberCount", 0))
        except Exception:
            pass
        try:
            s = self.get("/subscriptions", part="subscriberSnippet", mySubscribers="true", order="recent", maxResults=1)
            if s.get("items"):
                out["recent"] = s["items"][0]["subscriberSnippet"]["title"]
        except Exception:
            pass
        return out

    def trending(self, region="BD", category=None):
        p = {"part": "snippet", "chart": "mostPopular", "regionCode": region, "maxResults": 25}
        if category:
            p["videoCategoryId"] = category
        return self.get("/videos", **p).get("items", [])

    # ---------- upload (resumable) ----------
    def upload(self, path, title, description, tags, publish_at=None, category="20"):
        """Upload a video. publish_at = ISO UTC string -> uploaded private and YouTube publishes it at that time."""
        body = {"snippet": {"title": title[:100], "description": description[:4900], "tags": tags[:30], "categoryId": category},
                "status": {"privacyStatus": "private" if publish_at else "public", "selfDeclaredMadeForKids": False}}
        if publish_at:
            body["status"]["publishAt"] = publish_at
        size = os.path.getsize(path)
        h = dict(self._h(), **{"Content-Type": "application/json; charset=UTF-8",
                               "X-Upload-Content-Length": str(size), "X-Upload-Content-Type": "video/mp4"})
        r = requests.post(UPLOAD, params={"uploadType": "resumable", "part": "snippet,status"}, headers=h,
                          data=json.dumps(body), timeout=60)
        if r.status_code >= 400:
            raise RuntimeError("upload init failed %s %s" % (r.status_code, r.text[:300]))
        loc = r.headers["Location"]
        r2 = None
        for attempt in range(3):
            with open(path, "rb") as f:
                r2 = requests.put(loc, data=f, headers={"Content-Length": str(size), "Content-Type": "video/mp4"}, timeout=3600)
            if r2.status_code in (200, 201):
                return r2.json()["id"]
            time.sleep(5 * (attempt + 1))
        raise RuntimeError("upload failed %s %s" % (r2.status_code, r2.text[:300]))
