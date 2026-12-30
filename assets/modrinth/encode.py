"""Encode a PNG sequence as animated WebP with no periodic keyframes (ffmpeg cannot turn them off).

usage: encode.py <frame-dir> <out.webp> <source-fps> <output-fps> <quality|lossless>
"""
import sys
from pathlib import Path

from PIL import Image

frame_dir, target, source_fps, fps, quality = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
files = sorted(Path(frame_dir).glob("f*.png"))
count = round(len(files) * fps / source_fps)
frames = [Image.open(files[int(i * source_fps / fps)]).convert("RGBA") for i in range(count)]
# Cumulative rounding keeps the loop length exact even when 1000/fps is not an integer.
durations = [round((i + 1) * 1000 / fps) - round(i * 1000 / fps) for i in range(count)]
lossless = quality == "lossless"
frames[0].save(
    target, save_all=True, append_images=frames[1:], duration=durations, loop=0,
    lossless=lossless, quality=100 if lossless else int(quality), method=4,
    # Either way: no periodic keyframes. minimize_size also searches harder, which only pays off when lossless.
    **({"minimize_size": True} if lossless else {"allow_mixed": True, "kmin": 9998, "kmax": 9999}),
)
