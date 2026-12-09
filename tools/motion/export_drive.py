"""Export the drive renders to web images.

  python3 tools/motion/export_drive.py [--src tools/motion/out] [--dst src/motion/assets]

  pulley.png      → pulley.webp, pulley-half.webp        (square, axis at centre)
  belt-ring.png   → belt-ring.webp, belt-ring-half.webp  (square, axis at centre)
  belt-strip-raw  → belt-strip.webp             (exactly N pitches, tooth centred at pitch/2, tiles)

The strip crop is computed from the same frame the render used (drive.json):
the raw frame is a square of (N+2)·pitch mm centred at (N·pitch/2, (y0+y1)/2),
we keep x ∈ [0, N·pitch] and y ∈ [y0, y1] (back to tooth tip, 0.6 mm margin).
"""
import argparse
import json
from pathlib import Path

from PIL import Image

HERE = Path(__file__).parent
D = json.loads((HERE / 'drive.json').read_text())
P, N = D['pitch'], D['render']['stripPitches']
BACK = D['belt']['totalHeight'] - D['belt']['toothHeight']
Y0, Y1 = -BACK - 0.6, D['belt']['toothHeight'] + 0.6

ap = argparse.ArgumentParser()
ap.add_argument('--src', default=str(HERE / 'out'))
ap.add_argument('--dst', default=str(HERE.parent.parent / 'src/motion/assets'))
a = ap.parse_args()
src, dst = Path(a.src), Path(a.dst)
dst.mkdir(parents=True, exist_ok=True)


def save(img, name, q=86):
    img.save(dst / name, 'WEBP', quality=q, method=6, alpha_quality=95)
    print(name, img.size, (dst / name).stat().st_size // 1024, 'KB')


for stem in ('pulley', 'belt-ring'):
    im = Image.open(src / f'{stem}.png').convert('RGBA')
    full = im.width
    save(im, f'{stem}.webp')
    save(im.resize((full // 2, full // 2), Image.LANCZOS), f'{stem}-half.webp')

raw = Image.open(src / 'belt-strip-raw.png').convert('RGBA')
side_mm = (N + 2) * P
scale = raw.width / side_mm
cx, cy = N * P / 2, (Y0 + Y1) / 2
left_mm, top_mm = cx - side_mm / 2, cy + side_mm / 2


def px(x_mm, y_mm):
    return (x_mm - left_mm) * scale, (top_mm - y_mm) * scale


x0, y0 = px(0, Y1)
x1, y1 = px(N * P, Y0)
strip = raw.crop((round(x0), round(y0), round(x1), round(y1)))
save(strip, 'belt-strip.webp', q=90)
meta = {'squarePx': Image.open(src / 'pulley.png').width, 'strip': {'widthPx': strip.width, 'heightPx': strip.height, 'pxPerMm': scale}}
(dst / 'drive-assets.json').write_text(json.dumps(meta, indent=2) + '\n')
