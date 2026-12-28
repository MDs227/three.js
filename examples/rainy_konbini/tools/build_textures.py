"""Crops the generated picture sheets into the textures the game loads.

  python tools/build_textures.py <folder with facadeA/B/C, danchi, trees, vending, mags, asphalt, card, towel .png>  →  assets/*.webp

Needs pillow, numpy and scipy.
"""
import os, sys
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
from scipy import ndimage as nd

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
load = lambda n: Image.open(os.path.join(SRC, n + '.png'))


def save(im, name, size=None, q=82, **kw):
    if size:
        im = im.resize(size, Image.LANCZOS)
    p = os.path.join(OUT, name + '.webp')
    im.save(p, quality=q, method=6, **kw)
    print(f'{name:10s} {im.size} {im.mode} {os.path.getsize(p) // 1024} KB')


def bleed(rgb, a, thr=.5):
    """colours under transparent texels come from the nearest opaque one"""
    i = nd.distance_transform_edt(a < thr, return_distances=False, return_indices=True)
    return rgb[i[0], i[1]]


# street fronts: cut at the kerb, the wet road in the picture is replaced by the real one
for n, h in (('A', 1056), ('B', 1074), ('C', 1002)):
    save(load('facade' + n).convert('RGB').crop((0, 0, 2688, h)), 'facade' + n.lower(), (2048, round(2048 * h / 2688)))

# long housing block: sky to alpha; tanks and aerials stay
d = np.asarray(load('danchi').convert('RGB')).astype(np.float32)
sky = d[0:176].mean(0, keepdims=True) * 0 + np.median(d[2:170].reshape(-1, 3), 0)
diff = np.abs(d - sky).sum(2)
a = np.ones(d.shape[:2], np.float32)
a[:186] = np.clip((nd.gaussian_filter(diff, .6)[:186] - 26) / 26, 0, 1)
for x0, x1 in ((282, 420), (1344 + 818, 1344 + 958)):       # solid tanks
    a[97:186, x0:x1] = 1
    a[84:97, x0 + 55:x1 - 55] = 1
a[:20] = 0
rgb = bleed(d, a)
save(Image.fromarray(np.dstack([rgb, a * 255]).clip(0, 255).astype(np.uint8), 'RGBA').crop((0, 16, 2688, 1152)), 'danchi', (2048, round(2048 * 1136 / 2688)), 80)

# plants
t = np.asarray(load('trees')).astype(np.float32)
c, a = t[..., :3], t[..., 3] / 255
r, g, b = c[..., 0], c[..., 1], c[..., 2]
yy, xx = np.mgrid[0:t.shape[0], 0:t.shape[1]]
hedge = (yy > 1010) & (xx < 1000)
pink = nd.gaussian_filter(nd.grey_dilation(np.clip((np.minimum(r, b) - g * 1.02) / 14, 0, 1), 5) * hedge, 1.2)[..., None]
l = c.mean(2)
c = c * (1 - pink) + np.stack([l * .5, l * .78, l * .66], -1) * pink * .8
a = np.clip((a - .2) / .6, 0, 1)
save(Image.fromarray(np.dstack([bleed(c, a), a * 255]).clip(0, 255).astype(np.uint8), 'RGBA'), 'trees', (1024, 1024), 82)

# vending machines side by side
v = load('vending').convert('RGB')
o = Image.new('RGB', (1024, 1136))
for i, x in enumerate((34, 842)):
    o.paste(v.crop((x, 13, x + 671, 1502)).resize((512, 1136), Image.LANCZOS), (i * 512, 0))
save(ImageEnhance.Sharpness(o).enhance(1.3), 'vending', None, 86)

save(load('mags').convert('RGB'), 'mags', (900, 1208), 80)
# asphalt: only patches, stains and cracks; the stones are drawn at their real size when the game starts (js/world_textures.js)
g = np.asarray(load('asphalt').convert('L').resize((1024, 1024), Image.LANCZOS)).astype(np.float32)
wide = np.tile(g, (3, 3))[768:2304, 768:2304]
flat = nd.gaussian_filter(nd.median_filter(nd.minimum_filter(wide, 5), 15), 5)
crack = np.clip((flat - nd.gaussian_filter(nd.minimum_filter(nd.gaussian_filter(wide, 1.2), 3), .8) - 6) / 16, 0, 1)
label, n = nd.label(crack > .3)
size = nd.sum(crack > .3, label, np.arange(n + 1))
crack *= nd.gaussian_filter((size[label] > 260).astype(np.float32), 1.5)
flat = nd.gaussian_filter(nd.median_filter(nd.minimum_filter(wide[::2, ::2], 9), 25), 6).repeat(2, 0).repeat(2, 1)
g = ((flat - flat.mean()) * 1.7 + 128) * (1 - .72 * crack)
save(Image.fromarray(g[256:1280, 256:1280].clip(0, 255).astype(np.uint8)), 'asphalt', (512, 512), 74)

# where the cat sleeps. Left half: a mandarin carton cut so that the word stands near the front edge, the towel hides the rest.
# Right half: the towel
c = np.asarray(load('card').convert('RGB')).astype(np.float32)
rows = list(range(0, 198)) + list(range(198, 80, -1)) + list(range(80, 365))
top, low = c[rows], c[690:768].copy()
k = np.linspace(0, 1, 40)[:, None, None]
low[:40] = c[139:99:-1] * (1 - k) + low[:40] * k        # plain board fades into the damp edge
c = np.concatenate([top, low]).clip(0, 255).astype(np.uint8)
bed = Image.new('RGB', (1024, 512))
bed.paste(Image.fromarray(c).crop((3, 3, 765, c.shape[0] - 3)).resize((512, 512), Image.LANCZOS), (0, 0))
bed.paste(load('towel').convert('RGB').crop((8, 8, 632, 752)).resize((512, 512), Image.LANCZOS), (512, 0))
save(bed, 'bed', None, 80)
