"""Turns each recorded clip in out/motion/<clip>/ (screencast JPEGs + timeline.json) into a constant 60 fps video.

Chrome only sends a frame when the page changes, so each frame is held until the next one arrives.
usage: python3 video/capture/frames_to_video.py [clip ...]  → video/public/motion/<clip>.mp4 and <clip>.json (pointer log)
"""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "out" / "motion"
DST = ROOT / "public" / "motion"
DST.mkdir(parents=True, exist_ok=True)

clips = sys.argv[1:] or sorted(p.name for p in SRC.iterdir() if (p / "timeline.json").exists())
for name in clips:
    folder = SRC / name
    tl = json.loads((folder / "timeline.json").read_text())
    ts = tl["frames"]
    end = max(ts[-1], tl["pointer"][-1]["t"]) + 0.3
    # Sample-and-hold on an exact 120 fps clock (so 1.5x and 2.5x play as whole frames per 60 fps film frame): each
    # frame is the newest capture at or before it, untouched. (ffconcat
    # durations got rounded to a coarse time base and dropped 8 ms drag steps unevenly; a blended "shutter" left
    # visible ghost copies of text mid-drag.) Captures are ~170/s and drag steps an even 8 ms, so this stays smooth.
    out = DST / f"{name}.mp4"
    enc = subprocess.Popen(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", "120", "-c:v", "mjpeg", "-i", "-",
         "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-crf", "12", "-preset", "slow",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)],
        stdin=subprocess.PIPE,
    )
    j, last, cache = 0, -1, b""
    for tick in range(int(end * 120) + 1):
        while j + 1 < len(ts) and ts[j + 1] <= tick / 120:
            j += 1
        if j != last:
            cache, last = (folder / f"{j:05d}.jpg").read_bytes(), j
        enc.stdin.write(cache)
    enc.stdin.close()
    if enc.wait():
        raise SystemExit(f"ffmpeg failed on {name}")
    # big picture changes (content arriving, not a blinking caret): 60 fps frames whose mean change is large
    small = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(out), "-vf", "scale=96:96,format=gray", "-f", "rawvideo", "-"],
                           capture_output=True, check=True).stdout
    px = [small[i:i + 96 * 96] for i in range(0, len(small), 96 * 96)]
    diff = [sum(abs(x - y) for x, y in zip(px[i], px[i - 1])) / (96 * 96) for i in range(1, len(px))]
    changes = [round(i / 120, 4) for i, d in enumerate(diff, 1) if d > 0.1]
    (DST / f"{name}.json").write_text(json.dumps({"duration": round(end, 3), "pointer": tl["pointer"], "keys": tl.get("keys", []), "clicks": tl.get("clicks", []), "marks": tl.get("marks", {}),
                                                  **({"frames": ts} if len(ts) < 50 else {}), **({"changes": changes} if len(changes) < 400 else {})}))
    print(f"{name}: {len(ts)} frames over {end:.1f}s → {out.relative_to(ROOT)}")
