"""Re-encode a lecture's clips where that is clearly worth it (needs ffmpeg).

    python3 scripts/compress-lecture-videos.py agentic_robotics_lecture [physics_animation_lecture ...]

Each assets/video/*.mp4 is encoded with x264 (CRF 26, preset slower, same frames, no audio, faststart) and
replaces the original only if it is at least 10% smaller and its SSIM against the original is >= 0.98.
A clip still above 4 MB gets one harder try (CRF 30, SSIM >= 0.95). A second run changes next to nothing.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BIG = 4_000_000


def encode(src, out, crf):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-an", "-c:v", "libx264", "-preset", "slower",
                    "-crf", str(crf), "-pix_fmt", "yuv420p", "-fps_mode", "passthrough", "-movflags", "+faststart",
                    "-threads", "2", str(out)], check=True)
    log = subprocess.run(["ffmpeg", "-v", "info", "-i", str(out), "-i", str(src), "-lavfi", "ssim", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    m = re.search(r"All:([\d.]+)", log)
    return out.stat().st_size, float(m.group(1)) if m else 0.0


def squeeze(src, tmp):
    old, out = src.stat().st_size, tmp / (src.parent.parent.parent.name + "-" + src.name)
    new, ssim = encode(src, out, 26)
    ok = new < 0.9 * old and ssim >= 0.98
    if (new if ok else old) > BIG:
        new, ssim = encode(src, out, 30)
        ok = new < 0.9 * old and ssim >= 0.95
    if not ok:
        return 0
    out.replace(src)
    return old - new


decks = sys.argv[1:] or ["agentic_robotics_lecture", "physics_animation_lecture"]
with tempfile.TemporaryDirectory() as t, ThreadPoolExecutor(6) as pool:
    for deck in decks:
        clips = sorted((ROOT / deck / "assets/video").glob("*.mp4"))
        before = sum(p.stat().st_size for p in clips)
        saved = list(pool.map(lambda p: squeeze(p, Path(t)), clips))
        print(f"{deck}: {sum(1 for s in saved if s)} of {len(clips)} clips replaced, "
              f"{before / 1e6:.1f} MB -> {(before - sum(saved)) / 1e6:.1f} MB")
