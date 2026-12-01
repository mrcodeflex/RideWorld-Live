"""tts.py - Piper TTS wrapper (free, offline). Env: PIPER_BIN, PIPER_MODEL.
The voice is English and a bit robotic; Bangla words written in English letters may be mispronounced - known limit."""
import os
import re
import subprocess
import threading

_lock = threading.Lock()


def clean(text):
    t = re.sub(r"[^\x20-\x7E]", " ", text or "")          # drop emoji / non-ASCII
    t = re.sub(r"\s+", " ", t).strip()
    return t[:400]


def available():
    return bool(os.environ.get("PIPER_BIN") and os.environ.get("PIPER_MODEL") and os.path.exists(os.environ["PIPER_BIN"]))


def speak(text, out_wav, timeout=60):
    """Write speech for `text` to out_wav. Returns True on success."""
    text = clean(text)
    if not text or not available():
        return False
    with _lock:                                            # one Piper at a time (CPU is shared with Chrome + ffmpeg)
        try:
            p = subprocess.run([os.environ["PIPER_BIN"], "--model", os.environ["PIPER_MODEL"], "--output_file", out_wav],
                               input=text.encode(), capture_output=True, timeout=timeout)
            return p.returncode == 0 and os.path.exists(out_wav) and os.path.getsize(out_wav) > 1000
        except Exception:
            return False
