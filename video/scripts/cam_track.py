"""Measures the camera's real zoom and pan in every frame of a video and counts sudden jumps (judder).
usage: python3 cam_track.py film.mp4 start_s end_s
Each frame is matched to the previous one in a 6x4 grid of patches (FFT phase correlation); a robust fit of
shift_i = t + z * (p_i - centre) gives pan t and zoom rate z. A smooth camera has pan and zoom that change gradually;
a jump is a frame whose motion differs from the average of its neighbours by more than the thresholds below."""
import subprocess
import sys

import numpy as np

path, a, b = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
W, H = 960, 540
raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(a), "-t", str(b - a), "-i", path, "-an",
                      "-vf", f"scale={W}:{H},format=gray", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, H, W).astype(np.float32)
P = 96
win = np.outer(np.hanning(P), np.hanning(P))
cent = []
for gy in range(4):
    for gx in range(6):
        cent.append((int((gx + 0.5) * W / 6), int((gy + 0.5) * H / 4)))


def shift(p, q):
    A = np.fft.fft2((p - p.mean()) * win)
    B = np.fft.fft2((q - q.mean()) * win)
    R = A * np.conj(B)
    r = np.fft.ifft2(R / (np.abs(R) + 1e-3)).real
    iy, ix = np.unravel_index(np.argmax(r), r.shape)
    peak = r[iy, ix]
    # sub-pixel by parabola
    def sub(m, i, n):
        l, c, rr = m[(i - 1) % n], m[i], m[(i + 1) % n]
        den = l - 2 * c + rr
        return i + (0.5 * (l - rr) / den if abs(den) > 1e-9 else 0)
    sx = sub(r[iy, :], ix, P)
    sy = sub(r[:, ix], iy, P)
    sx = sx - P if sx > P / 2 else sx
    sy = sy - P if sy > P / 2 else sy
    texture = p.std()
    return sx, sy, peak, texture


motion = []  # per frame: tx, ty, zoom-rate, valid
for i in range(1, len(fr)):
    rows = []
    for cx, cy in cent:
        p = fr[i][cy - P // 2: cy + P // 2, cx - P // 2: cx + P // 2]
        q = fr[i - 1][cy - P // 2: cy + P // 2, cx - P // 2: cx + P // 2]
        sx, sy, pk, tex = shift(p, q)
        if pk > 0.15 and tex > 6:
            rows.append((cx - W / 2, cy - H / 2, sx, sy))
    if len(rows) < 6:
        motion.append((0, 0, 0, False))
        continue
    r = np.array(rows)
    for _ in range(3):  # least squares, dropping outliers (UI content moving on its own)
        X = np.concatenate([np.c_[np.ones(len(r)), np.zeros(len(r)), r[:, 0]], np.c_[np.zeros(len(r)), np.ones(len(r)), r[:, 1]]])
        y = np.concatenate([r[:, 2], r[:, 3]])
        sol, *_ = np.linalg.lstsq(X, y, rcond=None)
        res = np.abs(X @ sol - y).reshape(2, -1).max(axis=0)
        keep = res < max(0.75, np.median(res) * 2.5)
        if keep.all() or keep.sum() < 6:
            break
        r = r[keep]
    motion.append((sol[0], sol[1], sol[2] * 100, True))  # zoom as % per frame

m = np.array(motion)
jumps = []
for i in range(1, len(m) - 1):
    if not (m[i - 1, 3] and m[i, 3] and m[i + 1, 3]):
        continue
    avg = (m[i - 1, :3] + m[i + 1, :3]) / 2
    dev = np.abs(m[i, :3] - avg)
    if dev[0] > 1.2 or dev[1] > 1.2 or dev[2] > 0.25:
        jumps.append(i)
t = lambda i: a + (i + 1) / 60
moving = sum(1 for x in m if x[3] and (abs(x[0]) > 0.3 or abs(x[1]) > 0.3 or abs(x[2]) > 0.03))
print(f"frames {len(m)}, camera moving in {moving}, camera jumps {len(jumps)}")
per = {}
for i in jumps:
    per[int(t(i))] = per.get(int(t(i)), 0) + 1
print("jumps per second:", per)
if len(sys.argv) > 4:
    for i in jumps: print(round(t(i), 3), np.round(m[i - 1:i + 2, :3], 2).tolist())
