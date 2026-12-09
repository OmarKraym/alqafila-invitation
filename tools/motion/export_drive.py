"""Export the drive renders to web images.

  python3 tools/motion/export_drive.py [--src tools/motion/out] [--dst src/motion/assets]

  pulley-fNN.png  → pulley-fNN.webp, pulley-fNN-half.webp  (frames, square, axis at centre)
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


SHADOW = 0.0  # no shadow behind the pulley (asked: the pulley stands on its own on white)


def soften_shadow(im):
    """Shadow-catcher pixels are black with partial alpha; scale their alpha, never the metal's."""
    import numpy as np
    a = np.asarray(im).astype(np.float32)
    n = im.width
    yy, xx = np.mgrid[0:n, 0:n]
    r_mm = np.hypot(xx - n / 2, yy - n / 2) * D['render']['frameMm'] / n
    shadow = (a[..., :3].max(axis=2) < 22) & (r_mm > 18)  # outside the black bore and seal
    # the catcher darkens the whole plane a little: remove that base so the square never shows,
    # then fade the shadow out before the edge of the image
    base = np.median(np.concatenate([a[:8, :, 3].ravel(), a[-8:, :, 3].ravel(), a[:, :8, 3].ravel(), a[:, -8:, 3].ravel()]))
    half = D['render']['frameMm'] / 2
    edge = np.clip((half - 1.0 - r_mm) / 5.0, 0, 1)  # 1 inside, 0 within 1 mm of the frame's inscribed circle
    sa = np.clip((a[..., 3] - base) / (255 - base) * 255, 0, 255) * SHADOW * edge
    a[..., 3] = np.where(shadow, sa, a[..., 3])
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')


BELT_LEVEL = 0.55  # studio light lifts the rubber to mid grey; a timing belt reads near black


def darken(im, f):
    import numpy as np
    a = np.asarray(im).astype(np.float32)
    a[..., :3] *= f
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')


def square(stem_in, stem_out, q=86):
    im = Image.open(src / f'{stem_in}.png').convert('RGBA')
    if stem_in.startswith('pulley'):
        im = soften_shadow(im)
    if stem_in.startswith('belt'):
        im = darken(im, BELT_LEVEL)
    full = im.width
    save(im, f'{stem_out}.webp', q)
    save(im.resize((full // 2, full // 2), Image.LANCZOS), f'{stem_out}-half.webp', q)
    return full


frames = sorted(src.glob('pulley-f*.png'))
for old in dst.glob('pulley*.webp'):
    old.unlink()
for f in frames:
    full = square(f.stem, f.stem, q=84)
square('belt-ring', 'belt-ring')

raw = darken(Image.open(src / 'belt-strip-raw.png').convert('RGBA'), BELT_LEVEL)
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
meta = {'squarePx': full, 'frames': len(frames), 'strip': {'widthPx': strip.width, 'heightPx': strip.height, 'pxPerMm': scale}}
(dst / 'drive-assets.json').write_text(json.dumps(meta, indent=2) + '\n')
