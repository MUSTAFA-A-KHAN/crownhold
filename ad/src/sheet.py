"""Tiles images into one contact sheet. usage: python sheet.py out.png columns width img..."""
import subprocess, sys
out, cols, w, imgs = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4:]
a = sum([["-i", i] for i in imgs], []); n = len(imgs)
f = "".join(f"[{k}]scale={w}:-1,setsar=1[v{k}];" for k in range(n)) + "".join(f"[v{k}]" for k in range(n))
pos = "|".join(("0" if k % cols == 0 else "+".join(["w0"] * (k % cols))) + "_" + ("0" if k < cols else "+".join(["h0"] * (k // cols))) for k in range(n))
subprocess.run(["ffmpeg", "-v", "error", "-y", *a, "-filter_complex", f + f"xstack=inputs={n}:layout={pos}:fill=black", "-frames:v", "1", out], check=True)
