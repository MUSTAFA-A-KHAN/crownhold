"""Turns the recorded takes into the edit: where each line sits, and the caption words.
usage: python plan.py <voice dir>   writes edit.json next to this file"""
import json, sys
from pathlib import Path
V = json.loads((Path(sys.argv[1]) / "voice.json").read_text())
AT = {"king": (0.55, 2.0), "road": (2.35, 4.0), "raiders": (4.3, 7.0), "gold": (7.08, 10.0), "coins": (10.08, 13.0), "giants": (13.3, 16.0),
      "build": (16.27, 20.5), "night": (22.85, 25.5), "name": (26.08, 0), "ask": (27.15, 0), "free": (28.6, 0)}
caps = []
for k, (t, out) in AT.items():
    if not out: continue
    spoken, times = V[k]["text"].split(), [w for w in V[k]["words"]]
    flat = []
    for w, o, d in times:                      # the service sometimes reports two words as one
        p = w.split(); flat += [o + d * i / len(p) for i in range(len(p))]
    assert len(flat) == len(spoken), (k, spoken, times)
    words = [[w, round(o, 3)] for w, o in zip(spoken, flat)]
    # long lines are shown a phrase at a time
    cut = {"gold": 2, "coins": 4, "giants": 3, "build": 3, "raiders": 5}.get(k)
    parts = [words] if not cut else [words[:cut], words[cut:]]
    if k == "build": parts = [words[:3], words[3:6], words[6:]]
    for i, p in enumerate(parts):
        nxt = t + parts[i + 1][0][1] if i + 1 < len(parts) else out
        caps.append({"t": round(t + p[0][1], 3), "out": round(nxt, 3), "words": [[w, round(o - p[0][1], 3)] for w, o in p]})
edit = {"voice": {k: t for k, (t, _) in AT.items()}, "marks": {"ask": 27.15, "cta": 28.6}, "captions": caps, "length": 31.5,
        "shots": ["king", "road", "raiders", "shoot", "gold", "pay", "volley", "giant", "giants", "fortress", "warlord", "havoc", "nightfall", "finale"]}
(Path(__file__).parent / "edit.json").write_text(json.dumps(edit, indent=1))
for c in caps: print(c["t"], c["out"], " ".join(w for w, _ in c["words"]))
