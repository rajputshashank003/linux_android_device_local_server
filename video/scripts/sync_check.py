"""Measures audio/visual typing sync in a rendered film: key-sound onsets (high-passed audio) vs the frames where
characters appear in a screen region. usage: python3 sync_check.py film.mp4 start end x y w h"""
import subprocess
import sys

import numpy as np

path, a, b = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
x, y, w, h = map(int, sys.argv[4:8])
SR = 48000
raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(a), "-t", str(b - a), "-i", path, "-vn", "-ac", "1", "-ar", str(SR),
                      "-af", "highpass=f=3500,highpass=f=3500", "-f", "f32le", "-"], capture_output=True, check=True).stdout
s = np.frombuffer(raw, np.float32)
hop = 240  # 5 ms
env = np.array([np.sqrt(np.mean(s[i:i + hop] ** 2)) for i in range(0, len(s) - hop, hop)])
flux = np.maximum(0, np.diff(env, prepend=env[0]))
thr = flux.mean() + 2.5 * flux.std()
onsets = []
for i in range(1, len(flux) - 1):
    if flux[i] > thr and flux[i] >= flux[i - 1] and flux[i] >= flux[i + 1]:
        t = a + i * hop / SR
        if not onsets or t - onsets[-1] > 0.03:
            onsets.append(t)

W, H = w // 4, h // 4
vid = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(a), "-t", str(b - a), "-i", path, "-an",
                      "-vf", f"crop={w}:{h}:{x}:{y},scale={W}:{H},format=gray", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
fr = np.frombuffer(vid, np.uint8).reshape(-1, H, W).astype(np.float32)
d = (np.abs(np.diff(fr, axis=0)) > 40).sum(axis=(1, 2))
changes = [a + (i + 1) / 60 for i, v in enumerate(d) if v >= 6]
# merge consecutive frames into events
ev = []
for t in changes:
    if not ev or t - ev[-1] > 1.5 / 60:
        ev.append(t)
print(f"key-sound onsets: {len(onsets)}   on-screen character changes: {len(ev)}")
errs = []
for o in onsets:  # every key sound should have a character change on screen at the same moment
    if ev:
        j = int(np.argmin([abs(o - t) for t in ev]))
        errs.append((o - ev[j]) * 1000)
if errs:
    e = np.array(errs)
    print(f"sound minus picture (ms): median {np.median(e):.1f}, within ±25 ms: {np.mean(np.abs(e) <= 25) * 100:.0f}%, worst {e[np.argmax(np.abs(e))]:.0f}")
