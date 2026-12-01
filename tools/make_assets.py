#!/usr/bin/env python3
"""make_assets.py - makes the small PLACEHOLDER files (logo, 5 thumbnails, 5 sound effects, music.mp3, outro.mp3).
Replace any of them with your own files (same name) whenever you like. Needs: pip install pillow numpy  + ffmpeg."""
import math
import pathlib
import subprocess
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[1]
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
SR = 22050


def font(n):
    try:
        return ImageFont.truetype(FONT, n)
    except Exception:
        return ImageFont.load_default()


def logo():
    im = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for r in range(250, 0, -2):                                   # radial gold gradient
        k = r / 250
        d.ellipse((256 - r, 256 - r, 256 + r, 256 + r), fill=(int(255 - 60 * k), int(193 - 90 * k), int(7 * k), 255))
    d.text((256, 270), "RW", font=font(210), fill=(17, 17, 17, 255), anchor="mm")
    im.save(ROOT / "game" / "logo.png")


def thumbs():
    items = {"bike": ("BIKE RIDE", (200, 60, 40)), "runner": ("CITY RUNNER", (40, 120, 200)), "taxi": ("CAR TAXI", (220, 170, 20)),
             "cricket": ("CRICKET HIT", (40, 150, 70)), "treasure": ("TREASURE HUNT", (140, 80, 30))}
    for k, (t, c) in items.items():
        im = Image.new("RGB", (1280, 720))
        px = im.load()
        for y in range(720):
            for x in range(0, 1280):
                f = y / 720
                px[x, y] = (int(c[0] * (1 - f) + 10 * f), int(c[1] * (1 - f) + 12 * f), int(c[2] * (1 - f) + 30 * f))
        d = ImageDraw.Draw(im)
        d.text((640, 300), t, font=font(130), fill=(255, 255, 255), anchor="mm", stroke_width=8, stroke_fill=(0, 0, 0))
        d.text((640, 470), "RIDEWORLD LIVE", font=font(70), fill=(255, 193, 7), anchor="mm", stroke_width=5, stroke_fill=(0, 0, 0))
        im.save(ROOT / "assets" / "thumbnails" / (k + ".png"))


def save_wav(path, x):
    x = np.clip(x, -1, 1)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def tone(f, dur, wave_type="sine", slide=None, vol=.5):
    t = np.arange(int(SR * dur)) / SR
    fr = np.linspace(f, slide or f, len(t))
    ph = 2 * np.pi * np.cumsum(fr) / SR
    s = np.sign(np.sin(ph)) if wave_type == "square" else np.sin(ph)
    return s * np.exp(-3 * t / dur) * vol


def noise(dur, vol=.4):
    return (np.random.rand(int(SR * dur)) * 2 - 1) * np.exp(-3 * np.arange(int(SR * dur)) / (SR * dur)) * vol


def sounds():
    d = ROOT / "assets" / "sounds"
    save_wav(d / "horn.wav", tone(400, .35, "square", vol=.3) + tone(500, .35, "square", vol=.3))
    save_wav(d / "coin.wav", np.concatenate([tone(988, .08), tone(1319, .2)]))
    cheer = noise(1.5)
    horn = tone(400, .35, "square", vol=.3)
    cheer[:len(horn)] += horn
    save_wav(d / "six.wav", cheer)
    save_wav(d / "jump.wav", tone(300, .18, slide=650))
    save_wav(d / "open_box.wav", np.concatenate([tone(f, .25, "sine", vol=.4) for f in (523, 659, 784, 1046)]))


def music(path, bpm, seconds):
    """Soft lo-fi loop: pad chords (Am7 F C G) + kick + hat. Placeholder only - the live uses its own procedural music."""
    n = int(SR * seconds)
    y = np.zeros(n)
    beat = 60 / bpm
    chords = [(57, 60, 64, 67), (53, 57, 60, 64), (48, 52, 55, 59), (55, 59, 62, 65)]
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)  # noqa: E731
    for i in range(int(seconds / (beat * 4)) + 1):
        c = chords[i % 4]
        s0 = int(i * beat * 4 * SR)
        L = min(int(beat * 4 * SR), n - s0)
        if L <= 0:
            break
        t = np.arange(L) / SR
        env = np.minimum(1, t * 6) * np.exp(-t * .5)
        for m in c:
            y[s0:s0 + L] += np.sin(2 * np.pi * hz(m) * t) * env * .07
    for b in range(int(seconds / beat)):
        s0 = int(b * beat * SR)
        k = int(.15 * SR)
        t = np.arange(min(k, n - s0)) / SR
        if b % 2 == 0:
            y[s0:s0 + len(t)] += np.sin(2 * np.pi * (120 * np.exp(-t * 20) + 40) * t) * np.exp(-t * 18) * .5
        h = int(.03 * SR)
        y[s0:s0 + min(h, n - s0)] += (np.random.rand(min(h, n - s0)) - .5) * .05
    y *= np.minimum(1, np.minimum(np.arange(n) / (SR * .5), (n - np.arange(n)) / (SR * 1.5)))        # fade in/out
    wav = pathlib.Path("/tmp/_m.wav")
    save_wav(wav, y)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "2", "-ar", "44100", "-b:a", "96k", str(path)], check=True)


if __name__ == "__main__":
    logo()
    thumbs()
    sounds()
    music(ROOT / "game" / "music.mp3", 80, 15)
    music(ROOT / "game" / "outro.mp3", 64, 20)
    print("assets done")
