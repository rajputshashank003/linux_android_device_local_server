#!/usr/bin/env bash
# Render the film, then two-pass loudnorm to -14 LUFS plus a 4x-oversampled limiter at -3 dBFS (AAC overshoots ~2 dB) (video stream copied).
set -euo pipefail
cd "$(dirname "$0")/.."
npx tsc --noEmit -p .
npx remotion render ${COMP:-YouNodeFilm} out/raw.mp4 --scale=${SCALE:-1} --crf=${CRF:-16} --audio-bitrate=256k --log=error
m=$(ffmpeg -nostats -i out/raw.mp4 -af loudnorm=I=-14:TP=-1.5:LRA=7:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
p=$(echo "$m" | python3 -c "import json,sys;d=json.load(sys.stdin);print(f\"measured_I={d['input_i']}:measured_TP={d['input_tp']}:measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']}\")")
ffmpeg -loglevel error -y -i out/raw.mp4 -c:v copy -af "loudnorm=I=-14:TP=-1.5:LRA=7:${p}:linear=true,aresample=192000,alimiter=limit=0.7:attack=1:release=60:level=false,aresample=48000" -ar 48000 -c:a aac -b:a 256k out/${OUT_NAME:-younode-film-16x9}.mp4
rm out/raw.mp4
ffmpeg -loglevel error -y -ss 7.2 -i out/${OUT_NAME:-younode-film-16x9}.mp4 -frames:v 1 out/poster.jpg
echo "wrote out/${OUT_NAME:-younode-film-16x9}.mp4"
