"""Rendered PNG → square transparent WebPs for the page.
Keeps the floor shadow only in a soft ellipse under the bearing (the shadow
catcher also darkens the far floor, which would show as a box on the page),
then crops to a square with a margin."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

src, out = Path(sys.argv[1]), Path(sys.argv[2])
name = sys.argv[3] if len(sys.argv) > 3 else 'bearing'  # file prefix, e.g. bearing-en
im = Image.open(src).convert('RGBA')
solid = im.split()[3].point(lambda a: 255 if a > 200 else 0).getbbox()
arr = np.asarray(im).astype(np.float32)
H, W = arr.shape[:2]
yy, xx = np.mgrid[0:H, 0:W]
sx0, sy0, sx1, sy1 = solid
cx, cy = (sx0 + sx1) / 2, sy1 - 0.02 * (sy1 - sy0)
rx, ry = 0.62 * (sx1 - sx0), 0.075 * (sy1 - sy0)
d2 = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
ellipse = np.exp(-1.6 * d2)
soft = arr[..., 3] < 250
arr[..., 3] = np.where(soft, arr[..., 3] * ellipse, arr[..., 3])
im = Image.fromarray(arr.clip(0, 255).astype(np.uint8), 'RGBA')
x0, y0, x1, y1 = solid
m = round(0.05 * max(x1 - x0, y1 - y0))
im = im.crop((x0 - m, y0 - m, x1 + m, y1 + round(m * 1.4)))
side = max(im.size)
sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2))

a = np.asarray(sq).astype(np.float32)
yy, xx = np.mgrid[0:side, 0:side] / (side - 1)
edge = np.minimum.reduce([xx, 1 - xx, yy, 1 - yy])           # 0 at the border
fade = np.clip(edge / 0.06, 0, 1) ** 1.5
shadow_only = a[..., 3] < 250
a[..., 3] = np.where(shadow_only, a[..., 3] * fade, a[..., 3])
sq = Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')
for size in (600, 1200, 1800):
    sq.resize((size, size), Image.LANCZOS).save(out / f'{name}-{size}.webp', 'WEBP', quality=88, method=6)
print('solid bbox', solid, '-> square', side)
