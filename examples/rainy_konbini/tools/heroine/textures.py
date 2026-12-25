"""Texture atlases. Painted folds of the CC0 sample are kept, colours and patterns are ours."""
import io
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

BODY = (2048, 1024); FACE = (2048, 1024)
BODY_SLOT = dict(skin=(0, 0, 1024, 1024), collar=(1032, 8, 640, 448), blouse=(1688, 8, 256, 400), bow=(1032, 472, 256, 256), shoe=(1300, 472, 640, 320), white=(1990, 960, 48, 48))
COLLAR_SRC, BLOUSE_SRC = (.325, 0, .35, .245), (.40, .19, .20, .31)
FACE_SLOT = dict(skin=(0, 0, 1024, 1024), iris=(1032, 8, 768, 384), white=(1032, 400, 512, 256), glint=(1552, 400, 384, 192), line=(1032, 664, 768, 176), lash=(1032, 848, 768, 168), brow=(1552, 600, 448, 56), mouth=(1808, 664, 232, 232))


def norm(slots, size): return {k: (x / size[0], y / size[1], w / size[0], h / size[1]) for k, (x, y, w, h) in slots.items()}


def arr(im): return np.asarray(im.convert('RGBA')).astype(np.float32) / 255


def img(a): return Image.fromarray(np.clip(a * 255 + .5, 0, 255).astype(np.uint8))


def crop(im, r):
	w, h = im.size; return im.crop((round(r[0] * w), round(r[1] * h), round((r[0] + r[2]) * w), round((r[1] + r[3]) * h)))


def bleed(im, it=6):
	"""fill transparent texels from their neighbours so filtering does not pull in black"""
	a = arr(im); rgb, al = a[..., :3], a[..., 3:]; c = rgb * (al > .02); w = (al > .02).astype(np.float32)
	for r in (2, 4, 8, 16, 32)[:it]:
		b = np.asarray(img(np.concatenate([c, w], -1)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
		f = b[..., :3] / np.maximum(b[..., 3:], 1e-3); m = (w < .5) & (b[..., 3:] > .02); c = np.where(m, f, c); w = np.where(m, 1, w)
	return np.concatenate([np.where(al > .02, rgb, c), al], -1)


def paste(atlas, a, slot, pad=6):
	x, y, w, h = slot; a = np.asarray(img(a).resize((w, h), Image.LANCZOS)).astype(np.float32) / 255
	e = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), 'edge'); H, W = atlas.shape[:2]
	y0, x0 = max(0, y - pad), max(0, x - pad); y1, x1 = min(H, y + h + pad), min(W, x + w + pad)
	atlas[y0:y1, x0:x1] = e[y0 - y + pad:y1 - y + pad, x0 - x + pad:x1 - x + pad]


def lum(a): return a[..., :3] @ np.array([.3, .5, .2], np.float32)


def duotone(t, stops):
	"""grey 0..1 -> colour ramp [(t, hex), ...]"""
	xs = [s[0] for s in stops]; cs = np.array([[(s[1] >> k) & 255 for k in (16, 8, 0)] for s in stops]) / 255
	return np.stack([np.interp(t, xs, cs[:, i]) for i in range(3)], -1).astype(np.float32)


def sneaker(w, h):
	"""u: 0 toe tip, .5 heel; v: 0-.125 sole wall, .15-1 upper from the sole to the collar lining"""
	S = 3; W, H = w * S, h * S; im = Image.new('RGB', (W, H), (243, 242, 238)); d = ImageDraw.Draw(im)
	X = lambda u: (u % 1) * W; Y = lambda t: (.15 + t / 1.2 * .85) * H
	def poly(pts, fill, line=None, wd=3):
		for sg in (1, -1):
			for off in (0, 1, -1):
				q = [((sg * u + off) * W, Y(t)) for u, t in pts]
				if fill: d.polygon(q, fill=fill)
				if line: d.line(q + [q[0]], fill=line, width=wd * S // 2, joint='curve')
	grey, line, tint = (226, 225, 222), (176, 176, 178), (92, 104, 122)
	poly([(-.02, .0), (.105, .0), (.092, .20), (.060, .40), (-.02, .47)], (236, 235, 231), line)      # toe cap
	poly([(.20, 0), (.335, 0), (.30, .42), (.235, .70), (.17, .72), (.165, .40)], grey, line)          # quarter panel
	poly([(.245, .10), (.262, .10), (.215, .62), (.198, .62)], (205, 208, 212))                       # plain slanted seam lines, no logo
	poly([(.275, .10), (.288, .10), (.246, .60), (.232, .60)], (205, 208, 212))
	poly([(.405, 0), (.60, 0), (.60, .38), (.405, .38)], grey, line)                                    # heel counter
	poly([(.455, .52), (.545, .52), (.54, 1.04), (.46, 1.04)], tint, line)                             # pull tab
	poly([(-.02, .50), (.030, .47), (.052, 1.04), (-.02, 1.04)], (214, 214, 214), line)              # tongue
	for t in np.linspace(.52, .92, 5):
		for sg in (1, -1):
			u = .056 + (t - .52) * .040; x = X(sg * u); d.ellipse((x - 9 * S / 2, Y(t) - 5 * S / 2, x + 9 * S / 2, Y(t) + 5 * S / 2), fill=(120, 122, 128))
	d.rectangle((0, Y(1.055), W, H), fill=(120, 126, 138))  # lining
	d.rectangle((0, 0, W, .135 * H), fill=(238, 236, 231)); d.rectangle((0, .055 * H, W, .070 * H), fill=(196, 198, 202))
	im = im.resize((w, h), Image.LANCZOS); return np.concatenate([arr(im)[..., :3], np.ones((h, w, 1), np.float32)], -1)


def body_atlas(vrm):
	A = np.ones((BODY[1], BODY[0], 4), np.float32)
	s = arr(vrm.image(15).resize((1024, 1024), Image.LANCZOS)); base = np.array([.957, .835, .765], np.float32)
	# only bare hands, neck and legs are ever seen: everything else becomes plain skin
	yy, xx = np.mgrid[0:1024, 0:1024] / 1024; hide = (xx > .238) & (xx < .762) & (yy > .22) & (yy < .70); s[hide, :3] = base
	sock = ((xx < .24) | (xx > .76)) & ((yy > .735) | (yy < .125)); s[sock, :3] = base
	s[..., 3] = 1
	# less orange, a little cooler and more even than the sample
	g = s[..., :3]; s[..., :3] = np.clip(base + (g - g[..., :1] * 0 - base) * .62, 0, 1)
	paste(A, s, BODY_SLOT['skin'], 0)
	for src, slot in ((COLLAR_SRC, 'collar'), (BLOUSE_SRC, 'blouse')):
		c = arr(crop(vrm.image(17), src)); v = c[..., :3].max(-1); sat = v - c[..., :3].min(-1)
		if slot == 'blouse': v = np.where((v < .62) & (sat < .3), .93, v)  # the vest becomes part of the blouse
		else: v = np.where((v < .55), .80, v)
		v = np.clip((v - sat * .16), .55, 1); paste(A, np.concatenate([duotone(v, [(.55, 0xaeb2bf), (.8, 0xd9dbe1), (1, 0xf8f6f3)]), np.ones((*v.shape, 1), np.float32)], -1), BODY_SLOT[slot])
	b = arr(vrm.image(19)); v = b[..., :3].max(-1); v = np.clip((v - .30) / .66, 0, 1)
	paste(A, np.concatenate([duotone(v, [(0, 0x331a22), (.55, 0x5d2c37), (.85, 0x7b3f49), (1, 0x8f525a)]), np.ones((*v.shape, 1), np.float32)], -1), BODY_SLOT['bow'])
	x, y, w, h = BODY_SLOT['shoe']; paste(A, sneaker(w, h), BODY_SLOT['shoe'])
	return img(A).convert('RGB')


def face_atlas(vrm):
	A = np.zeros((FACE[1], FACE[0], 4), np.float32); A[..., :3] = 1
	s = arr(vrm.image(11)); base = np.array([.973, .875, .815], np.float32); g = s[..., :3]; s[..., :3] = np.clip(base + (g - base) * .92, 0, 1); paste(A, s, FACE_SLOT['skin'], 0)
	A[:1024, 1024:1028] = A[:1024, 1023:1024]
	i = bleed(vrm.image(9)); l = lum(i)[..., None]; warm = duotone(np.clip(l[..., 0] * 1.05, 0, 1), [(0, 0x15131a), (.25, 0x2e2a35), (.5, 0x5e4a46), (.75, 0xa97c58), (1, 0xf3e2c4)])
	i[..., :3] = i[..., :3] * .35 + warm * .65; paste(A, i, FACE_SLOT['iris'])
	paste(A, arr(vrm.image(4)), FACE_SLOT['white']); paste(A, bleed(vrm.image(10)), FACE_SLOT['glint']); mo = arr(vrm.image(0)); g = lum(mo)[..., None]; mo[..., :3] = np.clip((mo[..., :3] * .55 + g * .45) * [1.0, .90, .88], 0, 1); paste(A, mo, FACE_SLOT['mouth'])
	for k, slot, col in ((5, 'line', (.30, .15, .17)), (7, 'lash', (.24, .13, .16)), (8, 'brow', (.17, .18, .25))):
		a = bleed(vrm.image(k)); a[..., :3] = np.clip(a[..., :3] * np.array(col, np.float32), 0, 1); paste(A, a, FACE_SLOT[slot])
	return img(A)


def hair_map(vrm):
	"""R strands (long grain), G coarse clumps, B fine strands for the highlight break-up"""
	a = lum(arr(vrm.image(25))); h, w = 512, 512; s = np.asarray(img(a[..., None].repeat(3, -1)).resize((w, h), Image.LANCZOS)).astype(np.float32)[..., 0] / 255
	rng = np.random.default_rng(5); x = np.arange(w)
	def noise(n, blur):
		q = rng.random(n); f = np.interp(x / w * n, np.arange(-1, n + 1), np.r_[q[-1], q, q[0]]); k = np.exp(-np.linspace(-2, 2, blur) ** 2); k /= k.sum()
		return np.convolve(np.r_[f[-blur:], f, f[:blur]], k, 'same')[blur:-blur]
	fine = noise(170, 3); mid = noise(48, 7); drift = np.linspace(0, 1, h)[:, None]
	F = fine[None] * (1 - drift * .5) + np.roll(fine, 37)[None] * drift * .5; F = (F - F.min()) / (F.max() - F.min())
	return img(np.stack([s, np.tile(mid, (h, 1)), F], -1))


def detail_tile(n=256):
	"""height maps, each periodic: R rib knit, G wool twill, B sock rib, A outsole tread"""
	y, x = (np.mgrid[0:n, 0:n] + .5) / n
	# knit: 4 ribs, each two columns of slanted stitches and a purl groove
	u = (x * 4) % 1; col = np.where(u < .39, u / .39, np.where(u < .78, (u - .39) / .39, 0)); inrib = u < .78; sgn = np.where(u < .39, 1, -1)
	ph = (y * 9 + sgn * (col - .5) * .55) % 1; st = np.sin(np.pi * ph) ** .55 * np.sin(np.pi * np.clip(col, 0, 1)) ** .5; rib = np.sin(np.pi * np.clip(u / .78, 0, 1)) ** .6
	groove = .16 + .06 * np.sin(2 * np.pi * (y * 9)); K = np.where(inrib, .30 + .30 * rib + .40 * st, groove)
	# twill
	t = ((x + y) * 24) % 1; T = .5 + .28 * np.cos(2 * np.pi * t) + .10 * np.cos(2 * np.pi * ((x - y) * 48))
	s = (x * 8) % 1; B = .42 + .5 * np.sin(np.pi * np.clip(s / .72, 0, 1)) * (s < .72) + .05 * np.sin(2 * np.pi * y * 24)
	# tread: staggered blocks
	r = np.floor(y * 6); bx = (x * 4 + .5 * (r % 2)) % 1; by = (y * 6) % 1; sm = lambda q, w: np.clip(np.minimum(q, 1 - q) / w, 0, 1); A = .15 + .85 * np.minimum(sm((bx + (by - .5) * .35) % 1, .16), sm(by, .22))
	D = np.stack([K, T, B, A], -1).astype(np.float32); im = Image.fromarray((np.clip(D, 0, 1) * 255).astype(np.uint8), 'RGBA')
	return im


def webp(im, q=88, **k):
	b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, exact=True, **k); return b.getvalue()
