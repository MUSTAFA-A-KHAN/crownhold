"""Records the voiceover with Microsoft neural voices (edge-tts), one take per line.
usage: python voice.py <out dir>"""
import asyncio, json, subprocess, sys
from pathlib import Path
import edge_tts

VOICE = "en-US-AndrewMultilingualNeural"
# id, text, rate, pitch
LINES = [
    ("king",    "One king.", "-6%", "-4Hz"),
    ("road",    "One road.", "-6%", "-4Hz"),
    ("raiders", "And a whole lot of very angry raiders!", "+4%", "+0Hz"),
    ("gold",    "Shoot fast! Grab the gold!", "+8%", "+3Hz"),
    ("coins",   "And turn every coin into firepower!", "+6%", "+2Hz"),
    ("giants",  "But the giants? They just keep coming.", "+0%", "-3Hz"),
    ("build",   "So build bigger! From wooden shack, to stone fortress!", "+7%", "+2Hz"),
    ("night",   "And hold the road, till nightfall.", "-2%", "-2Hz"),
    ("name",    "Crownhold.", "-8%", "-4Hz"),
    ("ask",     "Can you keep the crown?", "+0%", "+0Hz"),
    ("free",    "Play free, right in your browser!", "+3%", "+1Hz"),
]

GATE = asyncio.Semaphore(3)   # the service drops callers that open many connections at once

async def speak(text, rate, pitch):
    words, audio = [], bytearray()
    async for c in edge_tts.Communicate(text, VOICE, rate=rate, pitch=pitch, boundary="WordBoundary").stream():
        if c["type"] == "audio": audio += c["data"]
        elif c["type"] == "WordBoundary": words.append([c["text"], c["offset"] / 1e7, c["duration"] / 1e7])
    return words, audio

async def take(out, key, text, rate, pitch):
    for attempt in range(4):
        try:
            async with GATE: words, audio = await speak(text, rate, pitch)
            break
        except Exception as e:
            if attempt == 3: raise
            print(f"{key}: {type(e).__name__}, retrying"); await asyncio.sleep(3 * (attempt + 1))
    mp3, wav = out / f"{key}.mp3", out / f"{key}.wav"
    mp3.write_bytes(audio)
    # trim leading and trailing silence, keep the offset so word times stay true
    lead = max(0, words[0][1] - 0.04); end = words[-1][1] + words[-1][2] + 0.16
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-af", f"atrim={lead}:{end},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st={end-lead-0.06}:d=0.06",
                    "-ar", "48000", "-ac", "1", str(wav)], check=True)
    return key, {"text": text, "dur": round(end - lead, 3), "words": [[w, round(o - lead, 3), round(d, 3)] for w, o, d in words]}

async def main():
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    res = dict(await asyncio.gather(*[take(out, *l) for l in LINES]))
    (out / "voice.json").write_text(json.dumps(res, indent=1))
    for k, v in res.items(): print(f"{k:8} {v['dur']:.2f}s  " + " ".join(f"{w}@{o:.2f}" for w, o, _ in v["words"]))
    print("total", round(sum(v["dur"] for v in res.values()), 2))
asyncio.run(main())
