#!/usr/bin/env python3
"""fetch.py - fetch today's trending topics at 6 PM (free sources only; NO X/Twitter - it has no free API).
Sources: YouTube Trending (needs the OAuth secrets), Google Trends RSS (Bangladesh + World), Google News RSS (Sports, Movies, Tech).
Filter: no politics / sensitive / adult. Keep only Sports, Movies, Music, Games, Tech, Funny. Picks the top 3 safe topics.
Output: trending/raw.json  (script.py turns it into game/trending.json). If everything fails -> empty list = the live just talks about the city."""
import html
import json
import pathlib
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

BAD = re.compile(r"\b(election|elections|vote|voting|minister|government|govt|parliament|politic\w*|protest\w*|rally|bnp|awami|congress|bjp|trump|biden|putin|"
                 r"war|attack\w*|kill\w*|dead|death|died|dies|murder\w*|rape\w*|sex\w*|porn\w*|nude|terror\w*|bomb\w*|shooting|shot dead|suicide|"
                 r"accident|arrest\w*|scandal|court|lawsuit|abuse|assault|hostage|gaza|israel|hamas|ukraine|russia|sanction\w*|army|military|riot\w*|"
                 r"flood|earthquake|explosion|covid|cancer|drug\w*|gambl\w*|betting|casino|religio\w*|blasphem\w*)\b", re.I)
KEYS = {
    "Sports": r"cricket|match|football|league|\bcup\b|\bipl\b|\bbpl\b|fifa|\bnba\b|\bt20\b|\bodi\b|tennis|olympic|\bgoal\b|tournament|\bvs\b|champions|\bf1\b|formula",
    "Movies": r"movie|film|trailer|box office|netflix|series|season|release date|\bcast\b|episode|disney|marvel",
    "Music": r"\bsong\b|album|music|concert|lyrics|singer|\btour\b|\bmv\b|spotify",
    "Games": r"\bgame\b|gaming|\bgta\b|pubg|free fire|minecraft|fortnite|playstation|\bps5\b|xbox|steam|esports|valorant|roblox|nintendo",
    "Tech": r"iphone|android|samsung|google|apple|\bai\b|chatgpt|openai|software|laptop|gadget|smartphone|nvidia|windows|pixel|robot|\bapp\b|\bchip\b",
    "Funny": r"\bmeme\b|funny|viral|prank|comedy|hilarious",
}
NEWS = [("SPORTS", "Sports"), ("ENTERTAINMENT", "Movies"), ("TECHNOLOGY", "Tech")]
YT_CATS = {"10": "Music", "17": "Sports", "20": "Games", "24": "Movies", "28": "Tech", "23": "Funny", "1": "Movies"}


def http(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (RideWorldLive trending bot)"})
    return urllib.request.urlopen(req, timeout=25).read()


def clean_title(t):
    t = html.unescape(t or "").strip()
    if " - " in t:                                        # Google News adds " - Source Name"
        head, tail = t.rsplit(" - ", 1)
        if len(tail) < 40:
            t = head
    return re.sub(r"\s+", " ", t.replace('"', "").replace("'", "'")).strip()[:100]


def safe(t):
    ascii_ratio = sum(1 for c in t if ord(c) < 128) / max(1, len(t))
    return 12 <= len(t) <= 110 and ascii_ratio > .9 and not BAD.search(t)


def categorize(t):
    for cat, rx in KEYS.items():
        if re.search(rx, t, re.I):
            return cat
    return None


def news():
    out = []
    for topic, cat in NEWS:
        for hl, gl, ceid in (("en-BD", "BD", "BD:en"), ("en-US", "US", "US:en")):
            try:
                root = ET.fromstring(http("https://news.google.com/rss/headlines/section/topic/%s?hl=%s&gl=%s&ceid=%s" % (topic, hl, gl, ceid)))
                for it in root.iter("item"):
                    out.append({"title": clean_title(it.findtext("title")), "category": cat, "source": "news", "score": 1.0 if gl == "BD" else .8})
            except Exception as e:
                print("news %s %s failed: %s" % (topic, gl, type(e).__name__))
    return out


def trends():
    out = []
    for geo in ("BD", "US"):
        for url in ("https://trends.google.com/trending/rss?geo=" + geo, "https://trends.google.com/trends/trendingsearches/daily/rss?geo=" + geo):
            try:
                root = ET.fromstring(http(url))
                for it in root.iter("item"):
                    t = clean_title(it.findtext("title"))
                    cat = categorize(t)
                    if cat:
                        out.append({"title": t, "category": cat, "source": "trends", "score": 2.0 if geo == "BD" else 1.5})
                break
            except Exception as e:
                print("trends %s failed: %s" % (geo, type(e).__name__))
    return out


def youtube():
    out = []
    try:
        from yt_api import YT
        yt = YT()
        if not yt.ok:
            return out
        for cid, cat in YT_CATS.items():
            try:
                for v in yt.trending("BD", cid)[:5]:
                    out.append({"title": clean_title(v["snippet"]["title"]), "category": cat, "source": "youtube", "score": 3.0})
            except Exception as e:
                print("youtube category %s failed: %s" % (cid, str(e)[:80]))
    except Exception as e:
        print("youtube failed:", type(e).__name__)
    return out


def tokens(t):
    return set(re.findall(r"[a-z0-9]+", t.lower())) - {"the", "a", "of", "to", "in", "and", "vs"}


def pick(items, n=3):
    items = [i for i in items if i["title"] and safe(i["title"])]
    items.sort(key=lambda i: -i["score"])
    chosen, cats = [], set()
    for pass_ in (0, 1):                                  # pass 0: different categories first, pass 1: fill up
        for i in items:
            if len(chosen) >= n:
                break
            if i in chosen or (pass_ == 0 and i["category"] in cats):
                continue
            tk = tokens(i["title"])
            if any(len(tk & tokens(c["title"])) / max(1, len(tk | tokens(c["title"]))) > .5 for c in chosen):
                continue
            chosen.append(i)
            cats.add(i["category"])
    return chosen


if __name__ == "__main__":
    items = youtube() + trends() + news()
    top = pick(items)
    out = {"fetched": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "found": len(items), "topics": top}
    (ROOT / "trending" / "raw.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print("found %d items, picked %d safe topics:" % (len(items), len(top)))
    for t in top:
        print(" -", t["category"], "|", t["title"])
