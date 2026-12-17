"""Original 5.6 s score for the draft (NumPy synthesis, no samples or third-party audio).

Calm and curious like a modern product film: felt piano + marimba-like plucks over an airy pad,
then a lift into a bright resolve when the logo lands (LIFT), with a short reverb tail.
usage: python3 -I scripts/compose_draft_music.py  → public/music.wav
"""
import pathlib
import wave

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
SR = 44100
LEN = 5.6
LIFT = 3.75  # the logo lands here (frame 112 at 30 fps)
BEAT = 60 / 100
N = int(SR * LEN)
L = np.zeros(N)
R = np.zeros(N)
rng = np.random.default_rng(11)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def add(sig, t0, pan=0.0, gain=1.0):
    i = int(t0 * SR)
    if i >= N:
        return
    sig = sig[: N - i] * gain
    L[i : i + len(sig)] += sig * np.sqrt(0.5 * (1 - pan))
    R[i : i + len(sig)] += sig * np.sqrt(0.5 * (1 + pan))


def felt_piano(m, dur=2.2, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = hz(m)
    tone = sum(a * np.sin(2 * np.pi * f * k * (1 + 0.0004 * k) * t) * np.exp(-t * (1.6 + 1.4 * k)) for k, a in ((1, 1), (2, 0.42), (3, 0.16), (4, 0.07)))
    attack = np.minimum(1, t / 0.012)
    hammer = np.convolve(rng.normal(0, 1, n), np.ones(40) / 40, mode="same") * np.exp(-t / 0.006) * 0.12  # soft, low thump
    return (tone * attack + hammer) * vel * 0.22


def marimba(m, vel=1.0):
    n = int(0.9 * SR)
    t = np.arange(n) / SR
    f = hz(m)
    tone = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.32) + 0.25 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t / 0.05)
    return tone * np.minimum(1, t / 0.006) * vel * 0.16


def pad(notes, t0, dur, gain=0.05, attack=0.9, release=0.8):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for m in notes:
        for det in (-0.07, 0.0, 0.07):
            f = hz(m) * 2 ** (det / 12)
            sig += np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) + 0.3 * np.sin(4 * np.pi * f * t)
    e = np.minimum(1, t / attack) * np.minimum(1, (dur - t) / release).clip(0)
    add(sig * e * gain / len(notes), t0, pan=-0.2)
    add(sig * e * gain / len(notes), t0 + 0.011, pan=0.2)


def bell(m, t0, gain=0.12):
    n = int(2.4 * SR)
    t = np.arange(n) / SR
    f = hz(m)
    sig = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / d) for r, a, d in ((1, 1, 1.4), (2.76, 0.35, 0.5), (5.4, 0.15, 0.2)))
    add(sig * np.minimum(1, t / 0.004) * gain, t0, pan=0.15)


# chords: Fmaj9 → Am7(add11) before the lift, Cadd9 (bright, open) after
pad([53, 57, 60, 64, 67], 0.0, LIFT + 0.25, gain=0.055)
pad([48, 55, 62, 64, 67, 72], LIFT - 0.05, LEN - LIFT + 0.05, gain=0.07, attack=0.25, release=1.4)
for t0, notes in ((0.05, (53, 60, 64, 69)), (BEAT * 4, (57, 64, 67, 72))):
    for k, m in enumerate(notes):
        add(felt_piano(m, vel=0.85), t0 + k * 0.018, pan=-0.1 + 0.07 * k)

# marimba eighth-note figure, gently building
figure = [72, 76, 79, 76, 74, 77, 81, 77]
for k in range(int(LIFT / (BEAT / 2))):
    t0 = k * BEAT / 2
    if t0 > LIFT - 0.15:
        break
    add(marimba(figure[k % len(figure)], vel=0.55 + 0.45 * t0 / LIFT), t0 + 0.02, pan=0.35 if k % 2 else -0.35)

# lift: soft riser of filtered noise, then the resolve
n = int(0.9 * SR)
t = np.arange(n) / SR
noise = np.convolve(rng.normal(0, 1, n), np.ones(24) / 24, mode="same")
add(noise * (t / t[-1]) ** 2.5 * 0.05, LIFT - 0.9)
for k, m in enumerate((48, 60, 64, 67, 74, 79)):
    add(felt_piano(m, dur=2.6, vel=1.0), LIFT + k * 0.022, pan=-0.2 + 0.08 * k)
bell(84, LIFT + 0.02)
bell(91, LIFT + 0.36, gain=0.06)
sub = np.sin(2 * np.pi * hz(36) * np.arange(int(1.8 * SR)) / SR) * np.exp(-np.arange(int(1.8 * SR)) / SR / 0.7)
add(sub * 0.12, LIFT)
for k, m in enumerate((84, 88, 91, 88)):
    add(marimba(m, vel=0.5), LIFT + 0.6 + k * BEAT / 2, pan=0.3 if k % 2 else -0.3)

# reverb: exponentially decaying noise impulse, separate per channel
ir_n = int(1.3 * SR)
ir_t = np.arange(ir_n) / SR
irs = [np.convolve(rng.normal(0, 1, ir_n), np.ones(10) / 10, mode="same") * np.exp(-ir_t / 0.38) for _ in range(2)]  # darker tail
for ir in irs:
    ir[: int(0.012 * SR)] = 0
out = []
for ch, ir in zip((L, R), irs):
    size = 1 << int(np.ceil(np.log2(N + ir_n)))
    wet = np.fft.irfft(np.fft.rfft(ch, size) * np.fft.rfft(ir / np.abs(ir).sum() * 18, size), size)[:N]
    out.append(ch * 0.8 + wet * 0.35)
mix = np.stack(out, axis=1)
fade = np.minimum(1, (LEN - np.arange(N) / SR) / 0.6).clip(0)
mix *= fade[:, None]
mix = np.tanh(mix / np.abs(mix).max() * 1.2) * 0.85
with wave.open(str(ROOT / "public/music.wav"), "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())
print("wrote public/music.wav", LEN, "s")
