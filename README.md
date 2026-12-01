# RideWorld Live

Automated YouTube Live gaming channel that runs on **GitHub Actions** (no PC, no card, 0 cost tools only).
A 3D low-poly city game (Three.js) is opened in Chrome on a GitHub runner, recorded with FFmpeg and streamed to YouTube.
Shorts and a Long video are cut from the live replay every day. You control everything by editing **one file: `game/config.json`**.

Repo size: about 1.2 MB. Videos are never stored in GitHub.

---

## 0. Read this first (honest limits)

- **Not real PUBG.** It is a *PUBG Lite look*: low-poly + CanvasTexture buildings, helmet/backpack/gun avatar, headlight, fog, shadows, particles. Real PUBG needs a GPU + Unreal Engine + 20 GB textures. Expect about 60-70% of the Lite look.
- **No GPU.** Chrome renders WebGL in software (SwiftShader). 720p/30fps with shadows may be too heavy. The game measures its FPS and **steps the graphics down automatically** (shadows, particles, resolution, headlight). Set `"graphics": "low"` in `config.json` if the stream stutters.
- **Not tested in a real browser or on a real runner by me.** I tested the game logic headlessly (all 5 games x 6 cities, director timeline, plan rules, scheduler, FFmpeg Shorts/Long pipeline). The Chrome + Xvfb + FFmpeg-to-YouTube part has **never run on a real runner**. Do the **dry run** (section 6) first and check the Telegram screenshot.
- **Voice:** Piper TTS is robotic. Bangla words in English letters will sometimes be mispronounced.
- **Chat delay is 15-30 sec**, so viewers cannot really time `!hit`. The cricket game plays an automatic shot when nobody types, so the show never stops.
- **Max 720p / 30 fps.** No live control from your phone, only watch.
- YouTube may still reduce reach for AI-only content. This helps, it does not guarantee.
- **GitHub terms:** Actions is meant for building/testing software. Streaming a game 24/7 from it may be treated as misuse. Risk exists; keep an eye on your account.

---

## 0.1 Reliability and security fixes in this revision

- State commits in the Live and Trending workflows now fail the job if all three push attempts fail; the previous retry loop could silently leave state unsaved.
- Trending titles and YouTube subscriber/chat names are inserted into the simulated browser with DOM `textContent`, not interpolated into HTML.
- Shorts automation now fails the GitHub Actions job when one or more clips fail, instead of reporting a green job after a partial batch.
- The dry-run MP4 duration now follows `--minutes` (the workflow's 3-minute test produces a 3-minute recording rather than stopping after 60 seconds).
- Added automated tests for scheduler decisions and Shorts/Long edit-plan generation. Run them with `python -m unittest discover -s tests -v`.

These changes address code-level issues and add regression checks. They do **not** prove that a real YouTube stream, OAuth upload, GitHub-hosted Chrome session, or YouTube replay download will work; those still require the configured secrets and a real runner test.

## 1. Daily plan

| What | When (Dhaka) | Details |
|---|---|---|
| Live | every 2 days, cycle of 6 start slots + random 0-30 min shift | random length 1.00 / 1.30 / 1.33 / 1.40 / 1.55 / 2.00 hr (H.MM), never same twice in a row; never same game or city twice in a row |
| Trending | 18:00 daily | safe topics only (Sports, Movies, Music, Games, Tech, Funny) -> `game/trending.json` |
| Long video | 07:00 check | 20-25 min from the last live (best mission + trending talk + funny break + mission finish), published at a random time 09:00-21:00 |
| 5 Shorts | 08:00 check | 30-45 sec, 9:16, published at 5 random times 08:00-22:30 |

Live start slots are in `state/schedule.json` (`slots_utc_hours`, UTC; Dhaka = UTC+6). Default `2,6,10,14,18,22` UTC = 08:00, 12:00, 16:00, 20:00, 00:00, 04:00 Dhaka.

Inside a live: Intro 15 sec -> Main game (70%) with a **mini game** from another game in the middle (30%) -> 1-3 trending talks -> 5-10 "human glitch" breaks (fake browser, channel, comments, map, desktop, trending page, phone notification, settings, Telegram-style viewer messages, screen glitch + "Reconnecting...") -> Outro 20 sec with the exact outro line, SUBSCRIBE and "Next Live Coming Soon" (no time, no city, no date).

---

## 2. Upload the project (phone)

1. Make a GitHub account (use a fresh email). Create a repo named `RideWorld-Live`. **Public is recommended** (see section 8). Secrets stay private even in a public repo.
2. Unzip `RideWorld-Live.zip` on your phone. GitHub's phone web page cannot upload folders, so use **Termux** (Android) or **Working Copy** (iPhone):
```
pkg install git unzip
unzip RideWorld-Live.zip
cd RideWorld-Live
git init -b main
git add .
git commit -m "first upload"
git remote add origin https://github.com/YOURNAME/RideWorld-Live.git
git push -u origin main
```
   When asked for a password, paste a **Personal Access Token** (GitHub > Settings > Developer settings > Tokens, scopes `repo` + `workflow`).
3. Repo > **Settings > Actions > General > Workflow permissions** > select **Read and write permissions** > Save.

---

## 3. YouTube setup

1. Enable live streaming on your channel (YouTube Studio > Create > Go live). First time can take up to 24 hours.
2. In Studio > Go live > **Stream** tab: copy the **Stream key** -> this is the secret `YOUTUBE_KEY`. Turn on auto-start / auto-stop for the stream (names can change). The stream key can only *start* a live; it cannot upload videos or read chat.
3. For **chat commands, auto title, Shorts/Long upload and the replay link** you also need free OAuth credentials (steps below). Without them the live still runs, but without chat commands and without Shorts/Long.

### OAuth credentials (free, from a phone browser)
1. https://console.cloud.google.com > new project > **APIs & Services > Library** > enable **YouTube Data API v3**.
2. **OAuth consent screen** > External > fill name/email > add your own Google account as a test user > then **Publish app** (status "In production"). If you leave it in "Testing", the refresh token **expires after 7 days**.
3. **Credentials > Create credentials > OAuth client ID** > type *Web application* > Authorized redirect URI: `https://developers.google.com/oauthplayground` > copy **Client ID** and **Client secret**.
4. Open https://developers.google.com/oauthplayground > gear icon > tick **Use your own OAuth credentials** > paste them.
5. Step 1: paste these scopes (one per line) and press **Authorize APIs**; choose the account that owns the channel (ignore the "unverified app" warning: Advanced > continue):
```
https://www.googleapis.com/auth/youtube
https://www.googleapis.com/auth/youtube.upload
https://www.googleapis.com/auth/youtube.force-ssl
```
6. Step 2: **Exchange authorization code for tokens** > copy the **Refresh token**.

**Upload warning:** Google has said that videos uploaded through the API by new, unaudited projects can be locked as *private*, and their documentation has been inconsistent about it. If your scheduled uploads stay private, set them public in Studio by hand, or apply for the YouTube API compliance audit.

### Telegram (optional, recommended: it sends you a screenshot and status)
Talk to **@BotFather** > `/newbot` > copy the token. Send any message to your bot, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat` > `id`.

---

## 4. GitHub Secrets

Repo > Settings > Secrets and variables > Actions > **New repository secret**:

| Secret | What |
|---|---|
| `YOUTUBE_KEY` | stream key (required for live) |
| `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN` | OAuth (chat, title, Shorts, Long, trending from YouTube) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | status messages + screenshot |
| `YT_COOKIES` | optional: if yt-dlp says "Sign in to confirm you're not a bot", paste a Netscape-format `cookies.txt` of a YouTube login here |

Keys are never written in code. Never paste a key into any file.

---

## 5. Edit only `game/config.json`

| Key | Meaning |
|---|---|
| `today_game` | `auto` or `bike`, `runner`, `taxi`, `cricket`, `treasure` |
| `today_city` | `auto` or `sylhet`, `dhaka`, `dubai`, `tokyo`, `paris`, `newyork` |
| `duration_list` | allowed lengths, written H.MM (1.55 = 1 h 55 min) |
| `last_*` | written by the system (to avoid repeats) - leave empty |
| `intro_music`, `music_file` | `on/off`; `music_file: on` plays `game/music.mp3` instead of built-in music |
| `trending`, `glitch`, `chat_commands` | `on/off` |
| `chat_poll_seconds` | how often to read chat (15 saves API quota) |
| `shorts_count` | number of Shorts |
| `graphics` | `pubg_lite` or `low` (low = shadows + particles + headlight OFF) |
| `auto_quality` | `on`: drop quality automatically if FPS is low |
| `shadows`, `particles`, `headlight`, `canvas_textures` | `on/off` |
| `outro_line` | the outro words |

---

## 6. First test (dry run) then go live

1. GitHub > **Actions > Live > Run workflow** > tick **dry** > Run. No YouTube is used; it runs about 3 minutes and Telegram sends a **screenshot** of the game. Check that the picture looks right.
2. If it looks right: **Actions > Live > Run workflow** > tick **force** > Run. You are live.
3. After that it runs by itself (live every 2 days, Trending daily, Shorts/Long daily).

Chat commands: Bike `!rain !night !music !horn` | Runner `!jump !left !right !coin` | Taxi `!left !right !horn !speed` | Cricket `!hit !six !four` | Treasure `!left !right !open !clue`.

---

## 7. Storage (GitHub 500 MB / repo 1 GB)

- The repo stays under 5 MB. Videos live only on YouTube.
- Nothing uses `upload-artifact` for videos. `.gitignore` blocks `*.mp4 *.mov *.mkv *.webm output/ temp/ live-video.mp4`.
- Shorts/Long download **only the needed sections** of the replay (`yt-dlp --download-sections`), then delete them. The Long video is joined with `ffmpeg -c copy` (no re-encode).
- Every workflow ends with: `rm -rf /tmp/*.mp4 /tmp/*.mkv output/ temp/ live-video.mp4 && df -h`.
- State is a few KB of JSON in `state/` and `game/config.json`.

---

## 8. Minutes and the "2 accounts" idea

Monthly estimate: Live 15 x ~100 min = 1500, Long ~210, Shorts ~300, Trending + gate checks ~210 = **about 2220 min**. A private repo on the free plan has about 2000 min/month, a public repo's standard runners are free (check GitHub's billing page, rules can change).

**Best fix: make the repo public.** Then you do not need 2 accounts.

If you still want two accounts: a *collaborator does not help*, because Actions minutes are billed to the **repo owner**, not to the person who clicks Run. Splitting minutes only works if Account 2 **owns its own copy of the repo** (with `shorts.yml` + `trending.yml` enabled there, and `live.yml` disabled) and both repos use the same YouTube secrets. Using two accounts to double free minutes is against GitHub's fair use rules and the risk is yours: use different emails and browsers.

---

## 9. Troubleshooting

| Problem | Try |
|---|---|
| Stream stutters | `"graphics": "low"`; check Telegram "quality drops" count |
| No voice | Piper download failed; the live still runs with subtitles. Re-run |
| No chat commands | OAuth secrets missing/expired (7-day token if app is in Testing) |
| Shorts fail with bot / sign-in error | add `YT_COOKIES` secret; update `YTDLP_ARGS` in `shorts.yml` (default `--js-runtimes node`, remove it if yt-dlp complains) |
| Uploads are private | see "Upload warning" in section 3 |
| Live never starts | `state/schedule.json` last live < 2 days ago, or use Run workflow > force |
| Chrome crashes | automatic restart in ~5 sec, the show continues on the same clock |

## 10. Files

```
game/        index.html (director + HUD), style.css, textures.js, engine.js, physics.js, avatar.js, voice.js,
             config.json, trending.json, cities/*.json, games/{bike,runner,taxi,cricket,treasure}.js, glitch/*
live/        run_live.py (the whole show), server.py (local web + Piper TTS), chat.py, scheduler.py, install_piper.sh
shorts/      cutter.py, template.html, titles.json
trending/    fetch.py, script.py
tools/       yt_api.py, notify.py, tts.py, make_assets.py (placeholder logo/music/sounds)
state/       schedule.json, last_live.json (tiny JSON)
.github/workflows/  live.yml, shorts.yml, trending.yml
```
Preview on your own PC: `python live/server.py` then open `http://localhost:8000/index.html?game=bike&city=dubai&minutes=10`.
