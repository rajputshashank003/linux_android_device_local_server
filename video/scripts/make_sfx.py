"""Original UI sound-effects kit for the film → public/sfx2/<name>.wav (48 kHz stereo).

Soft, glassy product-film sounds: taps, pops, airy whooshes, sparkles, a sub hit, typing, a drag hiss and chimes.
usage: python3 scripts/make_sfx.py
"""
import pathlib
import wave

import numpy as np

SR = 48000
OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "sfx2"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)


def t_(d):
    return np.arange(int(d * SR)) / SR


def onepole(x, fc, high=False):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.zeros_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc = (1 - a) * v + a * acc
        y[i] = acc
    return x - y if high else y


def sweep_noise(d, f0, f1, q=6.0):
    """Band-passed noise whose centre glides f0→f1 (a state-variable filter)."""
    n = rng.standard_normal(int(d * SR))
    fc = np.geomspace(f0, f1, len(n))
    low = band = 0.0
    out = np.zeros_like(n)
    for i, v in enumerate(n):
        f = 2 * np.sin(np.pi * fc[i] / SR)
        low += f * band
        high = v - low - band / q
        band += f * high
        out[i] = band
    return out / (np.abs(out).max() + 1e-9)


def env(d, a, r):
    t = t_(d)
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / r)


def sine(f, d, ph=0):
    return np.sin(2 * np.pi * np.cumsum(np.full(int(d * SR), f) if np.isscalar(f) else f) / SR + ph)


def stereo(x, width=0.0, delay_ms=0.0):
    k = int(delay_ms * SR / 1000)
    r = np.concatenate([np.zeros(k), x])[: len(x)] if k else x
    return np.stack([x * (1 - width / 2), r * (1 + width / 2) * (1 - width / 2)], 1)


def save(name, x):
    if x.ndim == 1:
        x = stereo(x)
    x = x / (np.abs(x).max() + 1e-9) * 0.89
    fade = np.ones(len(x))
    k = min(len(x), int(0.004 * SR))
    fade[-k:] = np.linspace(1, 0, k)
    x = x * fade[:, None]
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


# tap: a short, rounded click (a sine blip + a little noise transient)
d = 0.09
tap = sine(np.geomspace(1900, 900, int(d * SR)), d) * env(d, 0.0006, 0.012) + 0.25 * onepole(rng.standard_normal(int(d * SR)), 5000) * env(d, 0.0002, 0.003)
save("tap", tap)

# pop: bubbly, pitch rising
d = 0.16
pop = sine(np.geomspace(380, 980, int(d * SR)), d) * env(d, 0.002, 0.035)
pop += 0.3 * sine(np.geomspace(760, 1960, int(d * SR)), d) * env(d, 0.002, 0.02)
save("pop", pop)

# whoosh (short) and swoosh (long): airy filtered-noise sweeps, slightly wide
for name, d, f0, f1 in [("whoosh", 0.45, 500, 4200), ("swoosh", 0.9, 300, 6000), ("whoosh_down", 0.5, 5000, 600)]:
    x = sweep_noise(d, f0, f1, 3.0)
    t = t_(d)
    shape = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.6
    save(name, stereo(x * shape, 0.3, 9))

# sparkle: a quick glassy arpeggio of bell partials
d = 1.0
x = np.zeros(int(d * SR))
for k, f in enumerate([1568, 2093, 2637, 3136, 4186]):
    i = int(k * 0.045 * SR)
    seg = int((d - k * 0.045) * SR)
    tt = t_(seg / SR)
    x[i:i + seg] += (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * f * 2.76 * tt)) * np.exp(-tt * 7) * (0.8 ** k)
save("sparkle", stereo(x, 0.5, 14))

# glitch: digital stutter for the crash
d = 0.35
x = np.zeros(int(d * SR))
for k in range(7):
    i = int(k * 0.045 * SR)
    seg = int(0.03 * SR)
    f = rng.choice([180, 240, 360, 720, 1440])
    x[i:i + seg] += np.sign(np.sin(2 * np.pi * f * t_(seg / SR))) * 0.5 * (1 - k / 8)
save("glitch", onepole(x, 6000))

# sub hit: deep thump with a click
d = 1.2
x = sine(np.geomspace(110, 38, int(d * SR)), d) * env(d, 0.002, 0.35) + 0.2 * onepole(rng.standard_normal(int(d * SR)), 2500) * env(d, 0.0005, 0.01)
save("hit", x)

# riser: noise + rising tone, 2 s
d = 2.0
t = t_(d)
x = sweep_noise(d, 300, 7000, 2.0) * (t / d) ** 2.2 + 0.35 * sine(np.geomspace(200, 1200, len(t)), d) * (t / d) ** 3
save("riser", stereo(x, 0.4, 11))

# chime: two soft bell notes (success)
d = 1.6
x = np.zeros(int(d * SR))
for k, f in enumerate([1318.5, 1975.5]):
    i = int(k * 0.09 * SR)
    tt = t_(d - k * 0.09)
    x[i:] += (np.sin(2 * np.pi * f * tt) + 0.25 * np.sin(2 * np.pi * f * 3 * tt)) * np.exp(-tt * 3.5)
save("chime", stereo(x, 0.3, 7))

# notify: a friendly three-note ping
d = 0.8
x = np.zeros(int(d * SR))
for k, f in enumerate([987.8, 1318.5, 1760.0]):
    i = int(k * 0.07 * SR)
    tt = t_(d - k * 0.07)
    x[i:] += np.sin(2 * np.pi * f * tt) * np.exp(-tt * 9) * (1 - 0.15 * k)
save("notify", x)

# typing: 1.6 s of soft mechanical key ticks at human rhythm
d = 1.6
x = np.zeros(int(d * SR))
at = 0.02
while at < d - 0.05:
    seg = int(0.03 * SR)
    i = int(at * SR)
    tt = t_(seg / SR)
    f = rng.uniform(2200, 3400)
    x[i:i + seg] += (np.sin(2 * np.pi * f * tt) * 0.4 + onepole(rng.standard_normal(seg), 6000)) * np.exp(-tt * 260) * rng.uniform(0.5, 1)
    at += rng.uniform(0.055, 0.11)
save("typing", stereo(x, 0.2, 3))

# drag: a soft friction hiss for the divider and sheet pulls
d = 0.9
t = t_(d)
x = sweep_noise(d, 900, 1600, 1.5) * np.sin(np.pi * t / d) ** 2 * 0.6
save("drag", stereo(x, 0.2, 5))

# swap: a tiny two-part tick for tool switches
d = 0.14
x = sine(np.geomspace(2400, 1600, int(d * SR)), d) * env(d, 0.0005, 0.01)
i = int(0.05 * SR)
x[i:] += 0.7 * sine(np.geomspace(1600, 2600, len(x) - i), (len(x) - i) / SR) * env((len(x) - i) / SR, 0.0005, 0.012)
save("swap", x)

print("wrote", ", ".join(sorted(p.stem for p in OUT.glob("*.wav"))))
