"""Composes and renders the original soundtrack, scored to the edit (120 BPM, D minor to D major).
usage: python music.py <out dir>   writes music.wav and whoosh.wav (48 kHz stereo)"""
import sys
from functools import lru_cache
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile

SR, LEN = 48000, 33.0
N = int(SR * LEN); rng = np.random.default_rng(5)
NOTE = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}; NOTE["Bb"] = 10
hz = lambda n: 440 * 2 ** ((NOTE[n[:-1]] + 12 * (int(n[-1]) + 1) - 69) / 12)
filt = lambda x, f, kind, o=2: sosfilt(butter(o, f, kind, fs=SR, output="sos"), x, axis=0)
def env(n, a, d=0.0, s=1.0, r=0.05):
    t = np.arange(n) / SR; T = n / SR
    e = np.minimum(1, t / max(a, 1e-4))
    if d: e *= s + (1 - s) * np.exp(-np.maximum(0, t - a) / d)
    return e * np.clip((T - t) / r, 0, 1)
class Bus:
    def __init__(s): s.b = np.zeros((N, 2))
    def add(s, t, x, g=1.0, pan=0.0):
        i = int(t * SR); x = x[: max(0, N - i)]
        if x.ndim == 1: x = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * 1.2
        s.b[i:i + len(x)] += x * g
def harm(f, dur, bright, vib=0.0, det=0.0, top=28):
    """Additive tone; `bright` (array) opens and closes the spectrum like a real bow or lip"""
    n = int(dur * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * f * (1 + det) * (t + vib * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / 0.4) / (2 * np.pi * 5.2)) + rng.random() * 6
    out = np.zeros(n)
    for h in range(1, min(top, int(15000 / f)) + 1): out += np.sin(h * ph) / h * np.exp(-(h - 1) / bright)
    return out
def ens(f, dur, bright, voices=4, spread=0.0035, vib=0.004):
    out = np.zeros((int(dur * SR), 2))
    for i in range(voices):
        x = harm(f, dur, bright, vib, spread * (i / (voices - 1) * 2 - 1) if voices > 1 else 0); p = (i / max(1, voices - 1) * 2 - 1) * 0.7
        out += np.stack([x * np.cos((p + 1) * np.pi / 4), x * np.sin((p + 1) * np.pi / 4)], 1)
    return out / voices ** 0.6

# ---- instruments ----
@lru_cache(None)
def strings(f, dur=0.21):
    n = int(dur * SR); e = env(n, 0.006, 0.09, 0.18, 0.05); return ens(f, dur, 1.5 + 6 * np.exp(-np.arange(n) / SR / 0.06), 3) * e[:, None]
@lru_cache(None)
def brass(f, dur, vol=1.0):
    n = int(dur * SR); t = np.arange(n) / SR; b = 1.2 + 5.2 * vol * np.minimum(1, t / 0.07) * (0.6 + 0.4 * np.exp(-t / 0.35)); return ens(f, dur, b, 4, 0.0028) * env(n, 0.03, 0.4, 0.75, 0.09)[:, None]
@lru_cache(None)
def choir(f, dur):
    n = int(dur * SR); x = ens(f, dur, np.full(n, 7.0), 5, 0.006, 0.008)
    y = sum(filt(x, [c * 0.86, c * 1.16], "band") * g for c, g in [(620, 1.0), (1080, 0.7), (2700, 0.22)]); return y * env(n, 0.22, 0, 1, 0.4)[:, None]
@lru_cache(None)
def bass(f, dur): 
    n = int(dur * SR); t = np.arange(n) / SR; return (np.sin(2 * np.pi * f * t) * 0.9 + harm(f, dur, 1.2 + 3 * np.exp(-t / 0.08)) * 0.5) * env(n, 0.006, 0.2, 0.6, 0.04)
@lru_cache(None)
def taiko(size=1.0, dur=0.9):
    n = int(dur * SR); t = np.arange(n) / SR; f = 52 / size + 75 * np.exp(-t / 0.028)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (0.24 * size)); skin = filt(rng.normal(size=n), [180, 1500], "band") * np.exp(-t / 0.035) * 0.8
    return np.tanh((body + skin) * 1.5)
def snare():
    n = int(0.3 * SR); t = np.arange(n) / SR; return filt(rng.normal(size=n), [900, 7500], "band") * (np.exp(-t / 0.055) + 0.35 * np.exp(-t / 0.13)) + np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.045) * 0.5
def shaker(): n = int(0.07 * SR); return filt(rng.normal(size=n), 6500, "high") * env(n, 0.008, 0.02, 0.0, 0.01)
def crash(dur=2.6): n = int(dur * SR); t = np.arange(n) / SR; return np.stack([filt(rng.normal(size=n), 3200, "high") * np.exp(-t / 0.7) for _ in "LR"], 1)
def boom(dur=2.2): n = int(dur * SR); t = np.arange(n) / SR; return np.tanh(np.sin(2 * np.pi * np.cumsum(30 + 60 * np.exp(-t / 0.12)) / SR) * np.exp(-t / 0.6) * 1.7)
def riser(dur):
    n = int(dur * SR); k = np.arange(n) / n; x = rng.normal(size=(n, 2)); out = np.zeros((n, 2)); B = 24
    for i in range(B):
        a, b = i * n // B, (i + 1) * n // B; c = 300 * 24 ** ((i + 0.5) / B); w = np.zeros(n); m = slice(max(0, a - n // B), min(n, b + n // B)); seg = np.arange(m.start, m.stop)
        w[m] = np.clip(1 - np.abs((seg - (a + b) / 2) / (n / B)), 0, 1); out += filt(x, [c * 0.7, min(c * 1.5, 20000)], "band") * w[:, None]
    return out * (k ** 2.2)[:, None]
def bell(f, dur=1.8): n = int(dur * SR); t = np.arange(n) / SR; return sum(np.sin(2 * np.pi * f * r * t) * g * np.exp(-t / d) for r, g, d in [(1, 1, 0.7), (2.0, 0.45, 0.4), (3.01, 0.22, 0.2), (5.4, 0.1, 0.08)]) * env(n, 0.002)

CH = {"Dm": ["D", "F", "A"], "Bb": ["Bb", "D", "F"], "F": ["F", "A", "C"], "C": ["C", "E", "G"], "Gm": ["G", "Bb", "D"], "A": ["A", "C#", "E"], "D": ["D", "F#", "A"]}
SONG = [(0, 2, "Dm"), (2, 4, "Bb"), (4, 6, "Dm"), (6, 8, "Bb"), (8, 10, "F"), (10, 12, "C"), (12, 13, "Dm"), (13, 14.5, "Dm"), (14.5, 16, "A"), (16, 17, "Bb"), (17, 18.5, "C"),
        (18.5, 19.5, "F"), (19.5, 20.5, "C"), (20.5, 21.5, "Dm"), (21.5, 22.5, "Bb"), (22.5, 24, "Gm"), (24, 26, "A"), (26, 28, "D"), (28, 29, "Bb"), (29, 30, "C"), (30, 32.4, "D")]
chord = lambda t: next((c for a, b, c in SONG if a <= t < b), "D")
dry, wet, low = Bus(), Bus(), Bus()

for a, b, c in SONG:                                   # held harmony
    loud = 0.16 if a < 4 or 22.5 <= a < 26 else 0.12
    for i, n in enumerate(CH[c]): wet.add(a, choir(hz(f"{n}{3 if NOTE[n] > 6 else 4}"), b - a + 0.35), loud)
    root = f"{CH[c][0]}{1 if NOTE[CH[c][0]] > 6 else 2}"
    if a < 4 or 22.5 <= a < 26: low.add(a, bass(hz(root), b - a), 0.26)

def on(t): return 4 <= t < 13 or 16 <= t < 22.5 or 26 <= t < 30
for k in range(int(4 / 0.125), int(30 / 0.125)):        # driving sixteenths
    t = k * 0.125
    if not on(t): continue
    c = CH[chord(t)]; st = k % 8; seq = [0, 2, 0, 1, 0, 2, 1, 2]
    n = c[seq[st]]; o = 4 if NOTE[n] < 7 else 3
    big = t >= 18.5
    dry.add(t, strings(hz(f"{n}{o}")), (0.21 if st % 4 == 0 else 0.135)); wet.add(t, strings(hz(f"{n}{o}")), 0.035)
    if big and k % 2 == 0: dry.add(t, strings(hz(f"{n}{o + 1}")), 0.09)
    if k % 2 == 0: low.add(t, bass(hz(f"{c[0]}{1 if NOTE[c[0]] > 6 else 2}"), 0.23), 0.36 if k % 4 == 0 else 0.27)
    dry.add(t, shaker(), 0.075 if k % 2 else 0.12, 0.35 if k % 4 < 2 else -0.35)
    b = k % 16
    if b in (0, 6, 8, 11) or (big and b in (3, 14)): low.add(t, taiko(1.0 if b in (0, 8) else 0.8), 0.62 if b in (0, 8) else 0.4)
    if b in (4, 12): dry.add(t, snare(), 0.32); wet.add(t, snare(), 0.1)

for t, s in [(0.0, 1.35), (0.25, 0.9), (2.0, 1.35), (2.25, 0.9), (3.5, 0.8), (3.625, 0.8), (3.75, 0.8), (3.875, 0.8), (13, 1.5), (13.5, 1.2), (14, 1.2), (14.5, 1.5), (14.75, 1.1), (15, 1.3), (15.5, 0.8), (15.625, 0.8), (15.75, 0.8), (15.875, 0.8),
             (17.5, 0.8), (17.75, 0.8), (18, 0.8), (18.125, 0.8), (18.25, 0.8), (18.375, 0.8), (22.5, 1.4), (24, 1.2), (25.5, 0.8), (25.625, 0.8), (25.75, 0.8), (25.875, 0.8), (30, 1.5), (30.25, 1.2)]:
    low.add(t, taiko(s, 1.3), 0.62); wet.add(t, taiko(s, 1.3), 0.12)
for t in (13, 13.75, 14.5, 15.25):                       # the giants' low brass
    for n in (("D2", "D3", "G#3") if t < 14.5 else ("A1", "A2", "C#3")): wet.add(t, brass(hz(n), 0.6, 1.2), 0.1); dry.add(t, brass(hz(n), 0.6, 1.2), 0.17)

THEME = [(0.3, "A3", 0.5), (0.8, "D4", 1.1), (2.3, "A3", 0.4), (2.7, "F4", 1.1),
         (4, "D4", 0.75), (4.75, "E4", 0.25), (5, "F4", 1), (6, "F4", 0.5), (6.5, "D4", 0.5), (7, "Bb4", 1),
         (8, "A4", 0.75), (8.75, "C5", 0.25), (9, "F5", 1), (10, "E5", 0.75), (10.75, "D5", 0.25), (11, "C5", 0.5), (11.5, "G4", 0.5), (12, "A4", 0.5), (12.5, "D5", 0.5),
         (16, "D5", 0.5), (16.5, "F5", 0.5), (17, "E5", 0.5), (17.5, "G5", 1.0),
         (18.5, "A5", 0.5), (19, "F5", 0.25), (19.25, "A5", 0.25), (19.5, "G5", 0.75), (20.25, "E5", 0.25), (20.5, "F5", 0.5), (21, "D5", 0.25), (21.25, "F5", 0.25), (21.5, "D5", 0.5), (22, "F5", 0.5),
         (26, "D5", 0.75), (26.75, "A4", 0.25), (27, "D5", 0.5), (27.5, "F#5", 0.5), (28, "F5", 0.75), (28.75, "D5", 0.25), (29, "E5", 0.5), (29.5, "G5", 0.5), (30, "F#5", 2.2)]
for t, n, d in THEME:
    v = 0.55 if t < 4 else 1.0; g = 0.11 if t < 4 else 0.19
    lower = f"{n[:-1]}{int(n[-1]) - 1}"
    dry.add(t, brass(hz(n), d * 0.96, v), g); wet.add(t, brass(hz(n), d * 0.96, v), g * 0.7)
    if t >= 8: dry.add(t, brass(hz(lower), d * 0.96, v), g * 0.8)
for n in ("D3", "A3", "D4", "A4", "D5", "A5"): wet.add(30, brass(hz(n), 2.3, 0.9), 0.12)
for i, n in enumerate("D5 G5 Bb5 D6 Bb5 G5 E5 A5 C#6 E6 C#6 A5".split()): wet.add(22.5 + i * 0.25, bell(hz(n)), 0.16, 0.5 * (-1) ** i)
for i, n in enumerate("D6 F#6 A6 D7".split()): wet.add(30.25 + i * 0.125, bell(hz(n)), 0.1, 0.4 * (-1) ** i)

for t, g in [(4, 1), (8, 0.5), (13, 0.8), (16, 0.6), (18.5, 1.15), (20.5, 0.6), (26, 1.2), (30, 1)]: dry.add(t, crash(), 0.13 * g); wet.add(t, crash(), 0.05 * g); low.add(t, boom(), 0.55 * g)
for a, b, g in [(2.4, 4, 0.8), (16.9, 18.5, 1), (24.6, 26, 1)]: wet.add(a, riser(b - a), 0.6 * g); dry.add(a, riser(b - a), 0.4 * g)

n = int(2.6 * SR); t = np.arange(n) / SR; ir = rng.normal(size=(n, 2)) * np.exp(-t / 0.55)[:, None]; ir = filt(filt(ir, 260, "high"), 6500, "low"); ir /= np.sqrt((ir ** 2).sum(0))
rev = np.stack([fftconvolve(wet.b[:, c], ir[:, c])[:N] for c in (0, 1)], 1)
mixd = filt(dry.b, 110, "high") * 0.95 + wet.b * 0.35 + rev * 0.62 + filt(low.b, 28, "high")
ride = np.interp(np.arange(N) / SR, [0, 3.95, 4, 12.95, 13, 15.95, 16, 18.45, 18.5, 22.4, 22.6, 25.4, 25.95, 26, 33], [0.42, 0.6, 1, 1, 0.8, 0.85, 0.8, 1, 1.12, 1.12, 0.5, 0.55, 0.85, 1.12, 1.12])
mixd *= ride[:, None]                                     # hold back, then let go on the hits
mixd = np.tanh(mixd / np.percentile(np.abs(mixd), 99.7) * 0.72); fade = np.clip((32.6 - np.arange(N) / SR) / 0.9, 0, 1); mixd *= fade[:, None]
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
wavfile.write(out / "music.wav", SR, (mixd / np.abs(mixd).max() * 0.89).astype(np.float32))

# whooshes that carry one cut into the next
W = Bus()
for t, g in [(2, .7), (7, 1), (8, .7), (10, .8), (12, .8), (14.5, .7), (20.5, 1), (21.5, .8), (22.5, .7)]:
    d = 0.42; m = int(d * SR); k = np.arange(m) / m; x = filt(filt(rng.normal(size=(m, 2)), 350, "high"), 5200, "low") * (np.sin(np.pi * k ** 1.8) ** 2)[:, None]; pan = np.stack([1 - k, k], 1) * 0.7 + 0.3
    W.add(t - d * 0.68, x * pan, 0.32 * g)
wavfile.write(out / "whoosh.wav", SR, W.b.astype(np.float32))
r = lambda a, b: 20 * np.log10(np.sqrt((mixd[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
print("section loudness dB:", {f"{a}-{b}": round(float(r(a, b)), 1) for a, b in [(0, 4), (4, 8), (8, 13), (13, 16), (16, 18.5), (18.5, 22.5), (22.5, 26), (26, 30), (30, 32)]})
