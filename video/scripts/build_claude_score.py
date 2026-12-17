"""Builds the film score from the owner's Claude Design launch recording (ref/claude1.wav, private cut only).

The track runs at 172 BPM (beat 0.34885 s, first downbeat 0.064 s). The film is 82 s, so 8 bars (11.163 s) are
skipped at a downbeat where the two sides sound most alike. The track's logo hit (~85.5 s) then lands on the end card.
usage: python3 video/scripts/build_claude_score.py → video/public/music-claude.wav (82 s, 48 kHz stereo)
"""
import pathlib
import subprocess

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "ref" / "claude1.wav"
OUT = ROOT / "public" / "music-claude.wav"
SR = 48000
BEAT = 0.34885
PHASE = 0.064
CUT = 44.717            # film/track second of the splice (a downbeat)
SKIP = 32 * BEAT        # 8 bars
LENGTH = 82.0
XFADE = 0.03
PAD = 0.163           # lead-in so the logo hit (track ~85.5 s) lands on the end card at film 74.5 s

raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(SRC), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                     check=True, capture_output=True).stdout
x = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)
c = int(CUT * SR)
j = int((CUT + SKIP) * SR)
n = int(XFADE * SR)
fade = np.linspace(0, 1, n)[:, None]
head = x[:c]
tail = x[j:]
mid = head[-n:] * np.cos(fade * np.pi / 2) + tail[:n] * np.sin(fade * np.pi / 2)
y = np.concatenate([np.zeros((int(PAD * SR), 2), np.float32), head[:-n], mid, tail[n:]])[: int(LENGTH * SR)]
if len(y) < LENGTH * SR:
    y = np.concatenate([y, np.zeros((int(LENGTH * SR) - len(y), 2), np.float32)])
end = int(0.6 * SR)
y[-end:] *= np.linspace(1, 0, end)[:, None]
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(SR), "-i", "-",
                "-c:a", "pcm_s24le", str(OUT)], input=y.astype(np.float32).tobytes(), check=True)
print(f"music-claude.wav: {len(y) / SR:.2f}s, cut {CUT}s → track {CUT + SKIP:.3f}s, logo at film ~{85.5 - SKIP + PAD:.2f}s")
