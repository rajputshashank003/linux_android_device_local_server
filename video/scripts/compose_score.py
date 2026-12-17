"""Original 82 s launch score in the style measured from Claude's launch films (not their audio):
120 BPM, bouncy plucked bass with pitch drops, marimba hook, claps/snaps/shaker, full stops before reveals,
a bass-only dip for the "restarts itself" beat, and a sustained bell chime on the end card.
→ public/music.wav (48 kHz stereo).  Section times match scripts/vo_lines.json and src/timeline.ts.
"""
import wave
import numpy as np

SR = 48000
BPM = 120
BEAT = 60 / BPM
BAR = 4 * BEAT
LEN = 82.0
N = int(LEN * SR)
rng = np.random.default_rng(7)
L = np.zeros(N); R = np.zeros(N)

GRID0 = 4.0  # first downbeat of the groove
STOPS = [(5.5, 6.0), (18.5, 19.0), (38.0, 38.5), (61.5, 62.0), (74.0, 74.5)]  # full silence before reveals
BASS_ONLY = (58.0, 61.5)  # "if something crashes…" dip
GROOVE_OFF = (6.0, 8.0)  # the name moment: no drums, just a shimmer
END = 74.5


def t_arr(sec): return np.arange(int(sec * SR)) / SR


def add(sig, at, pan=0.0, gain=1.0):
    i = int(at * SR)
    if i >= N: return
    sig = sig[: N - i] * gain
    L[i:i + len(sig)] += sig * np.cos((pan + 1) * np.pi / 4)
    R[i:i + len(sig)] += sig * np.sin((pan + 1) * np.pi / 4)


def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR); y = np.empty_like(x); s = 0.0
    for i, v in enumerate(x):
        s = (1 - a) * v + a * s; y[i] = s
    return y


def hp(x, cutoff): return x - lowpass(x, cutoff)


def midi(n): return 440 * 2 ** ((n - 69) / 12)


def blocked(at):
    if any(a <= at < b for a, b in STOPS): return True
    return at >= END


# ---- instruments ----
def kick():
    t = t_arr(0.32); f = 48 + 90 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) * 0.9


def clap():
    t = t_arr(0.22); n = rng.standard_normal(len(t))
    env = np.zeros_like(t)
    for d in (0, 0.011, 0.022): env += np.exp(-np.clip(t - d, 0, None) * 60) * (t >= d)
    env += 0.4 * np.exp(-t * 14)
    return hp(lowpass(n, 3800), 900) * env * 0.26


def snap():
    t = t_arr(0.07); return lowpass(hp(rng.standard_normal(len(t)), 2500), 7000) * np.exp(-t * 90) * 0.16


def shaker():
    t = t_arr(0.06); return hp(rng.standard_normal(len(t)), 5000) * np.sin(np.pi * t / 0.06) ** 2 * 0.03


def bass(note, dur):
    t = t_arr(dur); f = midi(note) * (1 + 0.06 * np.exp(-t * 30))  # pitch drop into the note
    ph = 2 * np.pi * np.cumsum(f) / SR
    saw = 2 * ((ph / (2 * np.pi)) % 1) - 1
    s = 0.6 * np.sin(ph) + 0.4 * lowpass(saw, 900)
    return s * np.exp(-t * 7) * (1 - np.exp(-t * 400)) * 0.55


def marimba(note, dur=0.5):
    t = t_arr(dur); f = midi(note)
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 30) + 0.12 * np.sin(2 * np.pi * f * 9.9 * t) * np.exp(-t * 60)
    return s * np.exp(-t * 9) * (1 - np.exp(-t * 900)) * 0.22


def pad(notes, dur):
    t = t_arr(dur); s = np.zeros_like(t)
    for n in notes:
        for det in (-0.004, 0.004):
            s += np.sin(2 * np.pi * midi(n) * (1 + det) * t)
    env = np.minimum(1, t / 0.3) * np.minimum(1, (dur - t) / 0.4)
    return lowpass(s, 1800) * env * 0.025


def bell(f0, dur):
    t = t_arr(dur); s = np.zeros_like(t)
    for ratio, a, d in ((1, 1, 1.2), (2.76, 0.5, 2.2), (5.4, 0.25, 3.5), (8.93, 0.12, 5)):
        s += a * np.sin(2 * np.pi * f0 * ratio * t) * np.exp(-t * d)
    return s * (1 - np.exp(-t * 800)) * 0.18


def riser(dur):
    t = t_arr(dur); n = rng.standard_normal(len(t))
    s = lowpass(hp(n, 1500), 6000) * (t / dur) ** 2
    return s * 0.04


# ---- harmony: C – Am – F – G (bright pop), one chord per bar ----
CHORDS = [(48, [60, 64, 67, 71]), (45, [57, 60, 64, 67]), (41, [57, 60, 65, 69]), (43, [55, 59, 62, 67])]
HOOK = [0, 2, 4, 2, 7, 4, 2, 4]  # index into chord tones + octave, 8ths
BASS_RHYTHM = [0, 0.75, 1.5, 2.0, 2.5, 3.25]  # in beats: bouncy syncopation

bar = 0
t0 = GRID0
while t0 < END:
    root, tones = CHORDS[bar % 4]
    section_groove = not (GROOVE_OFF[0] <= t0 < GROOVE_OFF[1])
    for b in BASS_RHYTHM:
        at = t0 + b * BEAT
        if blocked(at): continue
        if not section_groove and at >= GROOVE_OFF[0]: continue
        add(bass(root + (12 if b == 2.5 else 0), BEAT * 0.9), at, 0, 1.0)
    bass_only = BASS_ONLY[0] <= t0 < BASS_ONLY[1]
    if section_groove and not bass_only:
        for beat in range(4):
            at = t0 + beat * BEAT
            if not blocked(at):
                if beat in (0, 2): add(kick(), at)
                if beat in (1, 3): add(clap(), at, 0.1)
            if not blocked(at + BEAT / 2): add(snap(), at + BEAT / 2, -0.4, 0.8 if bar % 2 else 0.5)
            for s16 in range(4):
                a16 = at + s16 * BEAT / 4 + (0.018 if s16 % 2 else 0)
                if not blocked(a16): add(shaker(), a16, 0.5, 1.2 if s16 == 2 else 0.8)
        for k, idx in enumerate(HOOK):
            at = t0 + k * BEAT / 2
            if blocked(at): continue
            if (bar % 2 == 1) and k in (5, 7): continue
            note = (tones + [x + 12 for x in tones])[idx % 8]
            add(marimba(note + 12), at, -0.25 + 0.5 * (k % 2), 1.0)
        if not blocked(t0): add(pad(tones, BAR), t0)
    bar += 1
    t0 += BAR

# intro: dark hum then one plucked bass note "on Enter" (~3.0 s) and a riser into the groove
t = t_arr(3.6); add(lowpass(np.sin(2 * np.pi * 55 * t) + 0.5 * np.sin(2 * np.pi * 82.5 * t), 300) * np.minimum(1, t / 1.5) * 0.05, 0.4)
add(bass(48, 0.8), 3.0, 0, 1.1)
add(riser(1.0), 3.0)
# risers into reveals
for a, _ in STOPS[1:4]: add(riser(1.5), a - 1.5)
add(riser(4.0), 70.0)
# name shimmer and final chime
for k, n in enumerate([72, 76, 79, 84]): add(marimba(n + 12, 1.2), 6.0 + k * 0.12, -0.3 + 0.2 * k, 0.9)
add(bell(midi(84), 6.0), 6.0, 0, 0.6)
add(bell(midi(72), 7.0), END, -0.15, 1.0)
add(bell(midi(79), 7.0), END + 0.02, 0.15, 0.7)
t = t_arr(6.5); add(pad([48, 60, 64, 67, 72], 6.5) * 2.5, END)

# room: short stereo reverb
ir_t = t_arr(1.4); ir = rng.standard_normal(len(ir_t)) * np.exp(-ir_t * 4.5); ir = lowpass(ir, 6000); ir /= np.abs(ir).sum() / 6
L += 0.18 * np.convolve(L, ir)[:N]; R += 0.18 * np.convolve(R, ir[::-1])[:N]
mix = np.stack([L, R], 1)
mix = np.tanh(mix * 0.8) / np.tanh(0.8)
mix[:, 0] = lowpass(mix[:, 0], 13000); mix[:, 1] = lowpass(mix[:, 1], 13000)
# hard stops: everything (reverb tails too) ducks to silence within 40 ms, back in 10 ms
gate = np.ones(N)
for a, b in STOPS:
    i, j = int(a * SR), int(b * SR); k = int(0.04 * SR)
    gate[i:j] = 0; gate[i:i + k] = np.linspace(1, 0, k); gate[j - int(0.01 * SR):j] = np.linspace(0, 1, int(0.01 * SR))
mix *= gate[:, None]
fade = np.ones(N); fe = int(1.5 * SR); fade[-fe:] = np.linspace(1, 0, fe)
mix *= fade[:, None]
mix /= np.abs(mix).max() / 0.89
with wave.open('public/music.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())
print('wrote public/music.wav', LEN, 's')
