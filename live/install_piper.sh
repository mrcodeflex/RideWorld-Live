#!/usr/bin/env bash
# install_piper.sh - download Piper TTS (free, offline) + one English voice (~60 MB) on the GitHub runner.
# Sets PIPER_BIN / PIPER_MODEL for the next workflow steps. If the download fails the show still runs (subtitles only, no voice).
D="$HOME/piper"
mkdir -p "$D" && cd "$D" || exit 0
curl -fsSL --retry 3 -o piper.tar.gz "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz" && tar -xzf piper.tar.gz
V="https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium"
curl -fsSL --retry 3 -o voice.onnx "$V.onnx"
curl -fsSL --retry 3 -o voice.onnx.json "$V.onnx.json"
if [ -x "$D/piper/piper" ] && [ -s "$D/voice.onnx" ]; then
  if echo "test" | "$D/piper/piper" --model "$D/voice.onnx" --output_file /tmp/piper_test.wav >/dev/null 2>&1; then
    echo "Piper OK"
    [ -n "$GITHUB_ENV" ] && { echo "PIPER_BIN=$D/piper/piper" >> "$GITHUB_ENV"; echo "PIPER_MODEL=$D/voice.onnx" >> "$GITHUB_ENV"; }
    exit 0
  fi
fi
echo "WARNING: Piper install failed - the live will run with subtitles only (no voice)."
exit 0
