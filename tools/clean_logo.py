"""Clean the supplied Al-Qafila logo: anti-aliased edges, no light fringe,
emblem-to-name gap rebalanced. Colours and shapes are kept from the original."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

src, out_dir, gap_ratio = sys.argv[1], sys.argv[2], float(sys.argv[3])
im = np.array(Image.open(src).convert("RGBA")).astype(np.float32)
mask = im[..., 3] > 0

# 1. Replace light edge pixels (white fringe from old threshold) with the
#    colour of the nearest interior pixel, and extend colour into the
#    transparent area so resampling never pulls in black or white.
interior = ndimage.binary_erosion(mask, iterations=1)
_, (iy, ix) = ndimage.distance_transform_edt(~interior, return_indices=True)
rgb = im[..., :3][iy, ix]

# 2. Supersample: smooth the binary mask into an anti-aliased alpha.
S = 4
h, w = mask.shape
big_rgb = np.stack([np.array(Image.fromarray(rgb[..., c]).resize((w * S, h * S), Image.BICUBIC)) for c in range(3)], -1)
big_m = np.array(Image.fromarray(mask.astype(np.float32)).resize((w * S, h * S), Image.BILINEAR))
big_m = ndimage.gaussian_filter(big_m, sigma=S * 0.55)
alpha = np.clip((big_m - 0.5) / 0.18 + 0.5, 0, 1)
alpha = alpha * alpha * (3 - 2 * alpha)  # smoothstep

rgba = np.dstack([np.clip(big_rgb, 0, 255), alpha * 255]).astype(np.uint8)
big = Image.fromarray(rgba, "RGBA")
OUT = 2  # final scale vs. original
big = big.resize((w * OUT, h * OUT), Image.LANCZOS)

def crop(x0, x1):
    return big.crop((x0 * OUT, 0, (x1 + 1) * OUT, h * OUT))

emblem = crop(30, 352)
word = crop(398, 773)
top, bottom = 28 * OUT, 363 * OUT
emblem = emblem.crop((0, top, emblem.width, bottom))
word = word.crop((0, top, word.width, bottom))
H = emblem.height
gap = round(H * gap_ratio)
pad = round(H * 0.02)
canvas = Image.new("RGBA", (pad * 2 + emblem.width + gap + word.width, H + pad * 2), (0, 0, 0, 0))
# Page is RTL, but the official lockup keeps the emblem on the left.
canvas.alpha_composite(emblem, (pad, pad))
canvas.alpha_composite(word, (pad + emblem.width + gap, pad))
canvas.save(f"{out_dir}/alqafila-logo.png", optimize=True)
emblem.save(f"{out_dir}/alqafila-emblem.png", optimize=True)
print("logo", canvas.size, "gap px", gap)
