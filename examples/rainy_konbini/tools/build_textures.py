"""Crops the generated picture sheets into the textures the game loads.

  python tools/build_textures.py <folder with facadeA/B/C, danchi, trees, vending, mags, asphalt, card, towel .png> <node_modules/@fontsource>  →  assets/*.webp

Needs pillow, numpy and scipy; the fonts are the ones listed in tools/signs/build_signs.mjs plus zen-antique and zen-maru-gothic.
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont
from scipy import ndimage as nd

SRC, FONTS = sys.argv[1:3]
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


def wipe(d, box, thr, grow=2, rows=False, sign=-1):
    """takes the lettering out of a box. Letters are what is darker ( sign -1 ) or lighter ( 1 ) than the surface around;
    rows: the surface is made of horizontal lines ( a shutter ), every row is filled from its own left and right"""
    x0, y0, x1, y1 = box
    s = d[y0:y1, x0:x1]
    l = s.mean(2)
    wide = np.median(l, 1, keepdims=True) if rows else nd.median_filter(l, 41)
    m = nd.binary_dilation((l - wide) * sign > thr, iterations=grow)
    m[:, 0] = m[:, -1] = False
    if not rows:
        m[0] = m[-1] = False
    grain = (l - (nd.gaussian_filter1d(l, 1.6, axis=1) if rows else nd.gaussian_filter(l, 1.2)))[~nd.binary_dilation(m, iterations=2)]
    grain = grain[np.abs(grain) < 2.5 * np.median(np.abs(grain)) + 1e-3]
    rng = np.random.default_rng(x0)
    for c in range(3):
        v = s[..., c]
        if rows:
            soft = nd.gaussian_filter1d(v, 6, axis=1)
            for y in range(v.shape[0]):
                k = ~m[y]
                v[y, m[y]] = np.interp(np.flatnonzero(m[y]), np.flatnonzero(k), np.where(k, soft[y], v[y])[k])
        else:
            i = nd.distance_transform_edt(m, return_distances=False, return_indices=True)
            f = v[i[0], i[1]]
            for _ in range(400):  # lets the surroundings flow in
                f = np.where(m, nd.uniform_filter(f, 5), v)
            v[...] = f
    s[m] += rng.choice(grain, int(m.sum()))[:, None]


def write(d, text, font, size, at, ink, a=1.0, step=None, squeeze=1.0, slant=0.0, soft=.5, bold=0.0, multiply=False):
    """sets a line of real type. at: left edge and middle of the line ( with step: middle of the first letter, letters go down );
    ink: colour, or what is left of the surface ( multiply )"""
    k = 6
    f = ImageFont.truetype(os.path.join(FONTS, font), size * k)
    H, W = d.shape[:2]
    pad = size * 2
    x, y = at
    if step:
        w, h = size * 2, round(step * len(text)) + size
        im = Image.new('L', (w * k, h * k))
        for i, c in enumerate(text):
            ImageDraw.Draw(im).text((w * k / 2, (size + i * step) * k), c, 255, f, 'mm', stroke_width=round(bold * k), stroke_fill=255)
        ox, oy = x - w / 2 * squeeze, y - size
    else:
        w, h = round(f.getlength(text) / k) + pad, size * 2
        im = Image.new('L', (w * k, h * k))
        ImageDraw.Draw(im).text((pad / 2 * k, h * k / 2), text, 255, f, 'lm', stroke_width=round(bold * k), stroke_fill=255)
        ox, oy = x - pad / 2 * squeeze, y - size
    # squeeze in x, slant: how far a line climbs per pixel to the right
    im = im.transform((round(w * squeeze) * k, h * k), Image.AFFINE, (1 / squeeze, 0, 0, slant, 1, -slant * w * k / 2), Image.BICUBIC)
    ix, iy = int(np.floor(ox)), int(np.floor(oy))
    im = im.transform(im.size, Image.AFFINE, (1, 0, -(ox - ix) * k, 0, 1, -(oy - iy) * k), Image.BICUBIC)
    im = im.resize((im.width // k, im.height // k), Image.BOX).filter(ImageFilter.GaussianBlur(soft))
    m = np.asarray(im).astype(np.float32)[..., None] / 255 * a
    s = d[iy:iy + im.height, ix:ix + im.width]
    c = np.asarray(ink, np.float32)
    s += ((s * c if multiply else c) - s) * m[:s.shape[0], :s.shape[1]]


GOTHIC, ANTIQUE, ROUND = (f'{n}/files/{n}-japanese-{w}-normal.woff' for n, w in (('zen-kaku-gothic-new', 900), ('zen-antique', 400), ('zen-maru-gothic', 900)))


SIGN = 700, 14, 76, 285


def letterA(d):
    """small lettering across the street that the picture model had made up: set again in real type"""
    wipe(d, (150, 906, 380, 938), 5, 3, rows=True)
    write(d, 'パンク修理・整備', GOTHIC, 24, (170, 922), (.34, .40, .50), .97, soft=.35, multiply=True)
    wipe(d, (2470, 840, 2570, 936), 9)
    for i, s in enumerate(('内科', '小児科', '生活習慣病')):
        write(d, s, ANTIQUE, 17, (2478, 858 + 26 * i), (34, 44, 62), .95, bold=.25)
    wipe(d, (2284, 884, 2424, 944), 4, 3)
    write(d, '受付 9:00〜18:00', GOTHIC, 11, (2316, 908), (46, 56, 74), .85)
    wipe(d, (780, 812, 818, 868), 9, sign=1)
    for i, c in enumerate('龍月'):
        write(d, c, ANTIQUE, 24, (787, 829 + 24 * i), (176, 138, 78), .95, bold=.2)
    wipe(d, (1246, 692, 1346, 726), 12)
    write(d, '居酒屋', ANTIQUE, 30, (1250, 709), (24, 20, 18), .97, bold=.55)
    # the clinic's projecting sign is a real box in the game ( js/world_street.js ): the wall goes on where it was painted,
    # and its face is drawn once, straight, into the sky that no house uses
    wall = d[101:360, 2612:2652].copy()
    e = np.clip((np.arange(2580, 2652) - 2580) / 3, 0, 1)[None, :, None]
    d[385:644, 2580:2652] += (np.concatenate([wall[:, 31::-1], wall], 1) - d[385:644, 2580:2652]) * e
    x0, y0, w, h = SIGN
    yy, xx = np.mgrid[0:h, 0:w]
    edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy))
    lit = 1 - .16 * ((xx - w / 2) / (w / 2)) ** 2 - .10 * np.abs(yy - h * .45) / h
    face = np.array([142, 154, 168], np.float32) * lit[..., None] + np.random.default_rng(1).normal(0, 1.6, (h, w, 1))
    face[edge < 3] = (58, 68, 80)
    face[edge == 3] *= .82
    d[y0:y0 + h, x0:x0 + w] = face
    write(d, '白月診療所', ANTIQUE, 50, (x0 + w / 2, y0 + 38), (26, 36, 56), .97, step=52.5, bold=.5)


def letterC(d):
    wipe(d, (2358, 518, 2532, 566), 7, 3)
    write(d, '酒・たばこ', ROUND, 36, (2362, 543), (68, 50, 52), .82)


# street fronts: cut at the kerb, the wet road in the picture is replaced by the real one
for n, h in (('A', 1056), ('B', 1074), ('C', 1002)):
    d = np.asarray(load('facade' + n).convert('RGB').crop((0, 0, 2688, h))).astype(np.float32)
    {'A': letterA, 'C': letterC}.get(n, lambda d: None)(d)
    save(Image.fromarray(d.clip(0, 255).astype(np.uint8)), 'facade' + n.lower(), (2048, round(2048 * h / 2688)))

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
