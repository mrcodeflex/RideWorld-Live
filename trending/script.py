#!/usr/bin/env python3
"""script.py - turns trending/raw.json into game/trending.json: 3-4 short lines per topic, Bangla (English letters) + English mix.
If raw.json has no topics, writes backup=true and an empty list -> the live talks about the city and never stops."""
import json
import pathlib
import re
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]

LINES = {
    "Sports": ["Guys, ajke trending e dekhlam: {t}!", "Sports fans der jonno eta ekta boro khobor.",
               "Apnader ki mone hoy, ki hobe? Chat e likhen!", "Amra kintu ride korte korte shob khobor rakhi."],
    "Movies": ["Guys, movie lover der jonno ajker trending: {t}!", "Apni ki eta dekhsen? Dekhle comment e janan.",
               "Amar to khub dekhte icche korse!", "Ar ha, spoiler dibenna kintu!"],
    "Music": ["Guys, music trending e dekhlam: {t}!", "Eta apnara shunsen?",
              "Favourite gaan ta comment e likhen, shobai miley shunbo!", "Bike chalate chalate gaan shunte moja!"],
    "Games": ["Guys, gaming world e trending: {t}!", "Gamer bondhura niche comment e janan, khelsen kina.",
              "Amra to ekhon city te ride korchi, tobe eta try korbo!", "Apnar favourite game ta ki?"],
    "Tech": ["Guys, tech world e trending: {t}!", "Notun technology dekhle amar to moja lage.",
             "Apnara ki eta use koren? Chat e janan!", "Future ta ekdom exciting!"],
    "Funny": ["Guys, ajke ekta moja r trending: {t}!", "Eta dekhe to hashi theke jachhilam!",
              "Apnara ki dekhsen? Comment e janan.", "Hashi ta share korun, sobar mon bhalo hobe!"],
}


def short(t):
    t = re.sub(r"[^\x20-\x7E]", "", t)
    return t[:90].strip()


def main():
    raw = {}
    try:
        raw = json.loads((ROOT / "trending" / "raw.json").read_text())
    except Exception:
        pass
    topics = []
    for it in raw.get("topics", [])[:3]:
        lines = [l.format(t=short(it["title"])) for l in LINES.get(it["category"], LINES["Tech"])][:4]
        topics.append({"title": short(it["title"]), "category": it["category"], "lines": lines})
    out = {"updated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "backup": not topics, "topics": topics}
    (ROOT / "game" / "trending.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    print("trending.json written: %d topics%s" % (len(topics), " (BACKUP: city talk)" if not topics else ""))


if __name__ == "__main__":
    main()
