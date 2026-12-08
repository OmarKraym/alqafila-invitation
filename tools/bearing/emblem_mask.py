"""Inner-ring face mask: the company emblem, small, laser-etched near the top.
Planar UV over a square that spans the inner ring's shoulder diameter."""
import json, sys
from pathlib import Path
from PIL import Image
here = Path(__file__).parent
P = json.loads((here / 'params.json').read_text())
N = P['emblemTexture']
span = 2 * P['innerShoulderR']
# argv[1]: emblem PNG with transparency (made by tools/clean_logo.py)
em = Image.open(sys.argv[1])
alpha = em.split()[3]
size_px = round(P['emblemSize'] / span * N)
w = round(size_px * em.width / em.height)
alpha = alpha.resize((w, size_px), Image.LANCZOS)
mask = Image.new('L', (N, N), 0)
cy = (0.5 - P['emblemCenterR'] / span) * N  # canvas y (top origin) of the emblem centre
mask.paste(alpha, (round(N / 2 - w / 2), round(cy - size_px / 2)))
(here / 'out').mkdir(exist_ok=True)
mask.save(here / 'out' / 'engraving-inner.png')
print('emblem px', w, size_px)
