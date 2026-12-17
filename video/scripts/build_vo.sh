#!/bin/bash
# Places each voice line at its "at" time (scripts/vo_lines.json) on an 82 s track, masters it → public/voiceover-master.wav
set -euo pipefail
cd "$(dirname "$0")/.."
inputs=(); filters=""; i=0
while IFS=$'\t' read -r id at; do
  inputs+=(-i "public/vo/${id}.mp3")
  ms=$(python3 -c "print(int(float('${at}')*1000))")
  filters+="[${i}:a]aformat=sample_rates=48000:channel_layouts=mono,adelay=${ms}[a${i}];"
  i=$((i+1))
done < <(python3 -c "import json;[print(l['id'],l['at'],sep='\t') for l in json.load(open('scripts/vo_lines.json'))]")
mix=""; for ((j=0;j<i;j++)); do mix+="[a${j}]"; done
ffmpeg -loglevel error -y "${inputs[@]}" -filter_complex "${filters}${mix}amix=inputs=${i}:normalize=0,apad=whole_dur=82[out]" -map "[out]" -c:a pcm_s16le out/vo-raw.wav
python3 scripts/master_voice.py out/vo-raw.wav public/voiceover-master.wav
echo "wrote public/voiceover-master.wav"
