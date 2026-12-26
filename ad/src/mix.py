"""Mixes voice, music and game sounds, joins the shots, and writes the finished advert.
usage: python mix.py <voice dir> <audio dir> <film dir> <wide|tall> <sfx.wav> <out.mp4>"""
import json, re, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
vo, au, film, fmt, sfxp, out = sys.argv[1:]; vo, au, film = Path(vo), Path(au), Path(film)
E = json.loads((Path(__file__).parent / "edit.json").read_text()); SR = 48000; N = int(E["length"] * SR)
def load(p):
    r, x = wavfile.read(p); assert r == SR, p
    x = x / 32768 if x.dtype == np.int16 else x.astype(float); return x if x.ndim == 2 else np.stack([x, x], 1)
fit = lambda x: np.pad(x, ((0, max(0, N - len(x))), (0, 0)))[:N]
flt = lambda x, f, k, o=2: sosfilt(butter(o, f, k, fs=SR, output="sos"), x, axis=0)
def follow(x, att, rel):                                  # level envelope at 1 kHz, back at full rate
    h = SR // 1000; m = np.sqrt((x[: len(x) // h * h] ** 2).mean(1).reshape(-1, h).mean(1)); e = np.zeros_like(m); v = 0
    for i, s in enumerate(m): v += (s - v) * (1 - np.exp(-1 / (att if s > v else rel))); e[i] = v
    return np.interp(np.arange(len(x)) / h, np.arange(len(e)), e)
db = lambda v: 10 ** (v / 20)

V = np.zeros((N, 2))
for k, t in E["voice"].items():
    x = load(vo / f"{k}.wav"); x = flt(x, 85, "high"); x = x + flt(x, [2800, 6500], "band") * 0.35 + flt(x, [140, 260], "band") * 0.2   # body and presence
    x *= db(-19) / np.sqrt((x ** 2).mean()); i = int(t * SR); x = x[: N - i]; V[i:i + len(x)] += x
e = follow(V, 4, 90); V *= np.minimum(1, (np.maximum(e, 1e-5) / db(-20)) ** (1 / 3 - 1))[:, None] * db(5)                 # 3:1 compression
speak = np.clip(follow(V, 25, 260) / db(-26), 0, 1)
M = fit(load(au / "music.wav")); M *= db(-5.5) * (1 - speak * (1 - db(-8)))[:, None]; M -= flt(M, [1200, 4500], "band") * (0.3 * speak)[:, None]
F = fit(load(sfxp)) * db(4.5) * (1 - speak * (1 - db(-4)))[:, None]; W = fit(load(au / "whoosh.wav")) * db(-3)
mix = V + M + F + W; mix *= np.clip((N - np.arange(N)) / (0.35 * SR), 0, 1)[:, None]
rms = lambda x, m: 20 * np.log10(np.sqrt((x[m] ** 2).mean()) + 1e-9); on = speak > 0.6
off = (speak < 0.1) & (np.arange(N) > 4 * SR)
print(fmt, "between lines: music %.1f, effects %.1f dB" % (rms(M, off), rms(F, off)))
print(fmt, "while speaking: voice %.1f, music %.1f, effects %.1f dB; peak before limiting %.2f" % (rms(V, on), rms(M, on), rms(F, on), np.abs(mix).max()))
raw = film / f"{fmt}-mix.wav"; wavfile.write(raw, SR, (mix * 0.5).astype(np.float32))
run = lambda a: subprocess.run(["ffmpeg", "-hide_banner", "-y", *a], capture_output=True, text=True, check=True).stderr
lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", run(["-i", str(raw), "-af", "ebur128", "-f", "null", "-"]))[-1])
lst = film / f"{fmt}.txt"; lst.write_text("".join(f"file '{fmt}-{s}.mp4'\n" for s in E["shots"]))
run(["-f", "concat", "-safe", "0", "-i", str(lst), "-i", str(raw), "-af", f"volume={-13.6 - lufs}dB,aresample=192000,alimiter=limit=0.86:attack=3:release=60:level=0,aresample=48000",
     "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-t", str(E["length"]), "-movflags", "+faststart", out])
print(re.findall(r"(I:\s+-?[\d.]+ LUFS|LRA:\s+[\d.]+ LU|Peak:\s+-?[\d.]+ dBFS)", run(["-i", out, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]))[-3:])
