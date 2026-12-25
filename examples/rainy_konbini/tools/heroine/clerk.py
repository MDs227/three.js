"""Builds assets/clerk.bin: uniform and hair of the shop clerk. Skeleton, face, gait and skin textures are the heroine's
(heroine.bin); js/heroine_clerk.js puts both together.

    SP/bl/bin/python tools/heroine/clerk.py <Sendagaya_Shino.vrm> <Vita.vrm> [out.bin]

Both files are CC0 VRoid samples. The first gives the blouse (now a loose polo shirt), arms, legs and shoes, the second the short hair.
"""
import os, sys, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from vrm import VRM, compact
from rig import Rig
import garment as G, hair as HR, textures as X
from build import SCALE, mesh, body_uv, pad, torso
from geo import *
from pack import Pack

POLO, COLLAR, TROUSERS, TAG = 10, 11, 12, 13  # js/heroine_shade.js, CLERK
NAVY, TEAL, DARK, SHOES = srgb(0x2b3856), srgb(0x44777a), srgb(0x2a2c33), srgb(0x1b1c21)
HEAD, CUT = .95, .0755  # size of the head about its joint; the hands are the heroine's from this far before the wrist
#            y      half   back   front   of the blouse, then of the polo
FIT = np.array([
	[.86, .150, -.102, .134, .156, -.108, .114], [.915, .146, -.099, .133, .152, -.104, .113], [.945, .138, -.095, .131, .149, -.100, .112], [1.005, .127, -.085, .119, .142, -.091, .112],
	[1.065, .108, -.060, .117, .136, -.084, .115], [1.095, .106, -.056, .119, .134, -.081, .118], [1.155, .120, -.060, .126, .131, -.075, .125], [1.215, .112, -.066, .101, .115, -.070, .103], [1.26, .105, -.069, .075, .106, -.070, .077], [1.36, .05, -.06, .02, .05, -.06, .02]])


def loose(P):
	"""takes the waist out of the blouse"""
	y = P[:, 1]; f = [np.interp(y, FIT[:, 0], FIT[:, k]) for k in range(1, 7)]; zc = .015; w = 1 - step(.118, .150, np.abs(P[:, 0])) * step(1.12, 1.17, y); Q = P.copy()
	Q[:, 0] = P[:, 0] * f[3] / f[0]; z = P[:, 2] - zc; Q[:, 2] = zc + z * np.where(z > 0, (f[5] - zc) / (f[2] - zc), (f[4] - zc) / (f[1] - zc)); Q = P + (Q - P) * w[:, None]
	s = 1 - .15 * step(.150, .205, np.abs(P[:, 0])); Q[:, 1] = 1.247 + (Q[:, 1] - 1.247) * s; Q[:, 2] = .004 + (Q[:, 2] - .004) * s; return Q  # narrower sleeves


def step(a, b, x):
	t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def iron(p, y0, y1, n=30):
	"""smooths the old folds of the blouse out of the shirt below y1 (all of it below y0)"""
	K, inv = np.unique(np.round(p['P'] * 2e4).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); m = len(K); Q = np.zeros((m, 3)); np.add.at(Q, inv, p['P']); Q /= np.bincount(inv)[:, None]; C = {}
	for t in inv[p['T']]:
		for i in range(3): e = (t[i], t[(i + 1) % 3]); C[e] = C.get(e, 0) + 1
	rim = {v for e in C if (e[1], e[0]) not in C for v in e}; E = np.array([e for e in C if e[0] not in rim or (e[1], e[0]) not in C]); E = np.concatenate([E, np.array([e[::-1] for e in C if (e[1], e[0]) not in C])])
	k = np.maximum(1, np.bincount(E[:, 0], minlength=m))[:, None]; w = step(y1, y0, Q[:, 1])[:, None]; w[[v for v in rim if Q[v, 1] > .95]] = 0; q0 = Q.copy()
	for i in range(n):
		for f in (.55, -.57): S = np.zeros((m, 3)); np.add.at(S, E[:, 0], Q[E[:, 1]]); Q = Q + (S / k - Q) * f * w * [1, .3, 1]  # Taubin: no shrinking
	p['P'] = Q[inv]; return p


def finer(p, keep):
	"""splits the chosen triangles (all of whose edges are shared consistently) into four and rounds them with the normals (Phong tessellation)"""
	T = p['T']; E = {}; keys = [k for k in p if k != 'T']; new = {k: [] for k in keys}; base = len(p['P']); mark = set()
	for t in T[keep]:
		for i in range(3): mark.add((min(t[i], t[(i + 1) % 3]), max(t[i], t[(i + 1) % 3])))

	def mid(a, b):
		e = (min(a, b), max(a, b))
		if e not in mark: return None
		if e not in E:
			E[e] = base + len(E); m = (p['P'][a] + p['P'][b]) / 2; na, nb = p['N'][a], p['N'][b]
			q = ((m - na * ((m - p['P'][a]) @ na)) + (m - nb * ((m - p['P'][b]) @ nb))) / 2
			for k in keys: new[k].append(p[k][a] if k == 'mat' else m * .3 + q * .7 if k == 'P' else (p[k][a] + p[k][b]) / 2)
		return E[e]
	out = []
	for a, b, c in T:
		m = [mid(a, b), mid(b, c), mid(c, a)]; n = sum(x is not None for x in m)
		if n == 0: out.append((a, b, c))
		elif n == 3: out += [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], c), (m[0], m[1], m[2])]
		else:  # border of the refined area
			poly = [x for x in (a, m[0], b, m[1], c, m[2]) if x is not None]
			s = next(i for i, x in enumerate(poly) if x >= base); poly = poly[s:] + poly[:s]; out += [(poly[0], poly[i], poly[i + 1]) for i in range(1, len(poly) - 1)]
	q = {k: np.concatenate([p[k], np.array(new[k]).reshape(-1, *p[k].shape[1:])]) for k in keys}; q['T'] = np.array(out); q['N'] /= np.maximum(1e-9, np.linalg.norm(q['N'], axis=1, keepdims=True)); return q


def polo(rig, m, D):
	P, T, uv = m['P'], m['tris'], m['UV']; col = (uv[:, 0] > .325) & (uv[:, 0] < .675) & (uv[:, 1] < .245)
	p = part(P, T, POLO, NAVY, N=m['N'], uv=uv); p['D'] = rig.split(D); p['mat'] = np.where(col, COLLAR, POLO).astype(float); p['tint'] = np.where(col[:, None], TEAL, NAVY)
	p['P'] = np.where(col[:, None], P, loose(P)); tr = ~col[p['T']].any(1); c = col.copy()
	body = iron(take(p, tr), 1.02, 1.14); body['N'] = normals(body['P'], body['T']); body = finer(body, np.ones(len(body['T']), bool)); body['N'] = normals(body['P'], body['T'])
	q = body['P']; body['line'][(q[:, 2] > .04) & (np.abs(q[:, 0]) < .095) & (q[:, 1] > 1.155)] = 0  # no pen line along the old neckline
	k = take(p, col[p['T']].all(1)); k['P'] = k['P'] * [1.05, 1, 1.05] + [0, -.004, .001]; k["P"][:, 1] -= .015 * step(.005, -.045, k['P'][:, 2]) * step(1.335, 1.295, k['P'][:, 1])  # down onto the shirt at the back
	return merge([body, flap(rig, body)]), k


def flap(rig, body):
	"""cloth behind the row of buttons"""
	P = body['P']; F = P[(np.abs(P[:, 0]) < .03) & (P[:, 2] > .03)]; y = np.linspace(1.285, 1.17, 8); x = np.array([-.022, 0, .022]); Q = []
	for yy in y:
		for xx in x: d = np.hypot(F[:, 0] - xx, F[:, 1] - yy); i = np.argsort(d)[:6]; Q.append([xx, yy, F[i, 2].min() - .0025])
	Q = np.array(Q); T = quads(8, 3, flip=True); p = part(Q, T, POLO, NAVY)
	if p['N'][:, 2].mean() < 0: p['T'] = p['T'][:, ::-1]; p['N'] = -p['N']
	p['line'][:] = 0; D = np.zeros((len(Q), len(rig.names))); D[:, rig.i('upperChest')] = 1; p['D'] = D; return p


def arms(rig, m, D):
	"""bare forearms up into the sleeves, without the hands"""
	P, T = m['P'], m['tris']; x = np.abs(P[:, 0]); wr = abs(rig.p('handL')[0]); p = part(P, T, SKIN, N=m['N'], uv=m['UV']); p['D'] = rig.split(D, ('elbow', 'armpit'))
	p = take(p, (x > .195)[T].all(1) & ~(x > wr - .075)[T].all(1)); p['ao'] = np.interp(np.abs(p['P'][:, 0]), [.225, .275], [.45, 1.])
	p['line'][(np.abs(np.abs(p['P'][:, 0]) - .318) < .040) & (p['P'][:, 2] > -.004)] = 0; return p  # no pen line inside the bent elbow


def neck(rig, m, D):
	P = m['P']; p = part(P, m['tris'], SKIN, N=m['N'], uv=m['UV']); p['D'] = D
	p = take(p, (P[:, 1] > np.where(P[:, 2] > 0, 1.19, 1.272))[m['tris']].all(1) & (np.abs(P[:, 0]) < .062)[m['tris']].all(1)); p['ao'] = np.interp(p['P'][:, 1], [1.20, 1.25, 1.31, 1.36], [.6, .9, .9, .8]); return p


def trousers(rig, m, D):
	P = m['P']; hands = np.abs(P[:, 0]) > .19; p = part(P, m['tris'], TROUSERS, DARK, N=m['N'], uv=m['UV']); p['D'] = rig.split(D); p = take(p, (P[:, 1] < .95)[m['tris']].all(1) & ~hands[m['tris']].any(1))
	y = p['P'][:, 1]; n = p['N'] * [1, 0, 1]; n /= np.maximum(.35, np.linalg.norm(n, axis=1, keepdims=True)); s = np.sign(p['P'][:, 0]); inner = np.clip(-n[:, 0] * s, 0, 1) * step(.60, .78, y)
	p['P'] = p['P'] + n * (np.interp(y, [.12, .30, .51, .70, .86, .95], [.033, .030, .022, .013, .009, .002]) * (1 - .85 * inner))[:, None]
	low = y < .30; p['P'][low, 1] = .30 - (.30 - y[low]) * (.262 / .18); p['N'] = normals(p['P'], p['T']); p['uv'][:] = 0; return p


def shoe(rig, m, D):
	p = part(m['P'], m['tris'], SHOE, SHOES, N=m['N'], uv=m['UV'] * 0); p['D'] = D; return p


def tag(rig, body):
	"""name tag on her left breast, a few millimetres in front of the shirt"""
	w, h, n = .056, .024, 6; x = np.linspace(-.5, .5, n) * w + .072; y = np.array([.5, -.5]) * h + 1.176; Q = []
	S = body['P'][(body['P'][:, 2] > .03)]
	for yy in y:
		for xx in x: d = np.hypot(S[:, 0] - xx, S[:, 1] - yy); i = np.argsort(d)[:5]; k = 1 / (d[i] + .004); Q.append([xx, yy, (S[i, 2] * k).sum() / k.sum()])
	Q = np.array(Q); f = np.polyfit(Q[:, 0], Q[:, 2], 1); z = np.polyval(f, Q[:, 0]); z += (Q[:, 2] - z).max() + .0035; P = np.stack([Q[:, 0], Q[:, 1], z], -1)  # flat: it is a plate
	T = quads(2, n, flip=True); p = part(P, T, TAG); p['uv'] = np.stack([np.tile(np.linspace(0, 1, n), 2), np.repeat([0., 1.], n)], -1)
	if p['N'][:, 2].mean() < 0: p['T'] = p['T'][:, ::-1]; p['N'] = -p['N']
	D = np.zeros((len(P), len(rig.names))); D[:, rig.i('upperChest')] = 1; p['D'] = D; return p


def tag_image(font):
	from PIL import Image, ImageDraw, ImageFont
	W, H = 224, 96; im = Image.new('RGB', (W, H), (247, 246, 240)); d = ImageDraw.Draw(im); d.rectangle((0, 0, W, 25), fill=(33, 64, 111)); d.rectangle((0, 25, W, 30), fill=(233, 196, 106))
	d.ellipse((8, 4, 26, 22), fill=(247, 214, 120)); d.ellipse((13, 2, 30, 19), fill=(33, 64, 111)); d.rectangle((44, 11, 206, 14), fill=(246, 242, 231))
	f = ImageFont.truetype(font, 46); s = 'あき'; b = d.textbbox((0, 0), s, font=f); d.text(((W - b[2] + b[0]) / 2 - b[0], 62 - (b[1] + b[3]) / 2), s, font=f, fill=(38, 44, 60)); return im


def bob(rig, vita, first, occ):
	"""short hair: Vita's locks on the heroine's head, two joints each"""
	m = vita.mesh(2); rv = Rig(vita); dh = rig.p('head') - rv.p('head'); parts, chains = [], []; nb = first; rng = np.random.default_rng(5)
	for k in np.unique(m['prim']):
		if k in (52, 64, 51, 56): continue  # ornaments, two loops at the crown
		R, U, V = HR.lock_rings(m, k); R = R + dh; c = R.mean(1)
		if len(R) < 4 or R[:, :, 1].max() < 1.30: continue
		y = R[..., 1:2]; ax = np.array([0, 0, .004])
		# less of a mushroom: side locks down to the jaw, fuller at the back, ends turned in
		q = R - ax; side = abs(c[-1, 0]) > .062 and c[-1, 2] > -.045; y1 = c[-1, 1]
		if side and y1 > 1.343: q[..., 1:2] = np.where(y < 1.475, 1.475 + (y - 1.475) * min(1.32, (1.475 - 1.343) / (1.475 - y1)), y)
		y = q[..., 1:2]; q[..., :1] *= .955; q[..., 2:] *= .97; q[..., [0, 2]] *= 1 + (.06 if side else .15) * np.sin(np.pi * np.clip((1.43 - y) / .115, 0, 1)) - .10 * step(1.375, 1.335, y); R = q + ax
		c = R.mean(1); s = HR.arclen(c); L = s[-1]; front = c[-1, 2] > .045 and abs(c[-1, 0]) < .062; y0 = 1.500 if front else 1.455
		below = np.nonzero(c[:, 1] < y0)[0]; s0 = min(s[below[0]] if len(below) else L * .5, L * .62); n = 2; sj = np.linspace(s0, L, n + 1); J = HR.at(c, s, sj)
		ts = np.unique(np.r_[np.linspace(0, s0, max(3, int(np.ceil(s0 / .034)) + 1)), np.linspace(s0, L, 7)])
		R2 = np.stack([HR.at(R[:, i], s, ts) for i in range(4)], 1); U2 = np.stack([np.interp(ts, s, U[:, i]) for i in range(5)], 1); V2 = np.interp(ts, s, V)
		P, T, uv, row, ins = HR.ribbon(R2, U2, V2, len(ts), 4); p = part(P, T, 0, uv=uv); p['N'] = normals(P, T, weld=False); N = len(P); x = ts[row]
		D = np.zeros((N, first + 200)); mid = (sj[:-1] + sj[1:]) / 2; tt = np.interp(x, mid, np.arange(n)); a = np.minimum(np.floor(tt).astype(int), n - 1); b = np.minimum(a + 1, n - 1); f = tt - a
		root = np.clip((x - (s0 - .012)) / .024, 0, 1); i = np.arange(N); np.add.at(D, (i, nb + a), (1 - f) * root); np.add.at(D, (i, nb + b), f * root); D[:, rig.i('head')] += 1 - root
		p['D'] = D; p['v'] = V2[row]; p['kind'] = np.full(N, 3 if front else 2); p['inside'] = ins; p['tone'] = np.full(N, rng.uniform()); tg = np.gradient(HR.at(c, s, ts), axis=0); p['tan'] = (tg / np.maximum(1e-9, np.linalg.norm(tg, axis=1, keepdims=True)))[row]
		p['line'] = np.interp(V2[row], [0, .06, .93, 1], [.2, 1, 1, .35]) * .9; p['free'] = np.clip((x - s0) / max(1e-6, L - s0), 0, 1); parts.append(p)
		chains.append(dict(k=9 if front else 8, first=nb, n=n, J=J)); nb += n
	cap = compact(rig.vrm.mesh(1), rig.vrm.mesh(1)['prim'] == 8); p = part(cap['P'], cap['tris'], 0, N=cap['N']); N = len(cap['P'])
	p['uv'][:] = [.30, .42]; p['D'] = np.zeros((N, first + 200)); p['D'][:, rig.i('head')] = 1
	p.update(v=np.full(N, .3), kind=np.full(N, 6.), inside=np.zeros(N), tone=np.full(N, .5), tan=np.tile([0, -1., 0], (N, 1)), line=np.zeros(N), free=np.zeros(N)); parts.append(p)
	H = merge(parts); H['D'] = H['D'][:, :nb]; H['ao'] = .10 + .90 * ao(H['P'], H['N'], [(H['P'], H['T'])] + occ, .05, 32, lift=.004); H['ao'] = np.maximum(H['ao'], .62 * step(1.40, 1.45, H['P'][:, 1]))
	P = H['P']; c = np.stack([0 * P[:, 0], np.clip(P[:, 1], 1.39, 1.465), 0 * P[:, 0] + .004], -1); vol = P - c; vol[:, 1] *= np.where(P[:, 1] < 1.42, .35, 1); vol /= np.maximum(1e-6, np.linalg.norm(vol, axis=1, keepdims=True))
	w = np.where(H['kind'] < 6, .60 * (1 - H['inside']), 0)[:, None]; N = H['N'] * (1 - w) + vol * w; H['N'] = N / np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True)); return H, chains, nb


def build(shino, vita, out):
	t0 = time.time(); v = VRM(shino, SCALE); rig = Rig(v); nb = len(rig.names); pk = Pack(); grab = lambda pr: (lambda m: (m, rig.dense(m['J'], m['W'])))(compact(v.mesh(1, pr)))
	b, Db = grab([0, 2]); sk, Ds = grab([0]); tp, Dt = grab([4]); sh, Dsh = grab([7]); shirt, col = polo(rig, tp, Dt); tr = trousers(rig, sk, Ds)
	parts = [shirt, col, arms(rig, b, Db), neck(rig, sk, Ds), tr, shoe(rig, sh, Dsh), tag(rig, shirt)]
	for p in parts:
		keep = p['uv'].copy() if (p['mat'] == TAG).all() else None; p['uv'] = body_uv(p); pad(p, nb)
		if keep is not None: p['uv'] = keep
	B = merge(parts); soup = [(B['P'], B['T'])]; cloth = (B['mat'] == POLO) | (B['mat'] == TROUSERS) | (B['mat'] == COLLAR); B['ao'][cloth] = .25 + .75 * ao(B['P'][cloth], B['N'][cloth], soup, .07, 32, lift=.003)
	lo, hi = np.array([-.72, -.02, -.34]), np.array([.72, 1.64, .34]); u8 = lambda a: np.round(np.clip(a, 0, 1) * 255); q = lambda a, n: np.round(np.clip(a, 0, 1) * n) / n
	mesh(pk, 'body', B, lo, hi, {'m': ('u8', lambda q: q['mat']), 'c': ('u8', lambda q: u8(q['tint'])), 'f': ('u8', lambda q: u8(np.stack([q['ao'], q['loose'], q['line']], -1)))})
	H, chains, nh = bob(rig, VRM(vita, SCALE), nb, [(b['P'], b['tris'])]); H['uv'] = np.clip(H['uv'], 0, 1); j = rig.p('head'); H['P'] = j + (H['P'] - j) * HEAD
	for c in chains: c['J'] = j + (c['J'] - j) * HEAD
	mesh(pk, 'hair', H, lo, hi, {'f': ('u8', lambda q: u8(np.stack([q['ao'], q['v'], q['free'], q['line']], -1))), 'k': ('u8', lambda q: np.stack([q['kind'], np.round(q['tone'] * 255)], -1)), 'g': ('i8', lambda q: np.round(np.clip(q['tan'], -1, 1) * 127))})
	im = tag_image(os.path.join(HERE, '../fonts', next(f for f in sorted(os.listdir(os.path.join(HERE, '../fonts'))) if f.lower().endswith(('.ttf', '.otf'))))); pk.image('tag', X.webp(im, 84), *im.size)
	r4 = lambda a: np.round(np.asarray(a, float), 4).tolist()
	pk.head.update(clerk=dict(head=HEAD, cut=CUT), hair=dict(first=nb, chains=[dict(k=c['k'], first=int(c['first']), n=c['n'], J=r4(c['J'])) for c in chains], links=[]), torso=torso(shirt), count=nh)
	total, packed, imgs = pk.write(out); print(f'{out}: {total / 1024:.0f} KB = data {packed / 1024:.0f} + images {imgs / 1024:.0f}, {nh} bones, {len(chains)} locks, {time.time() - t0:.0f} s')


if __name__ == '__main__':
	if len(sys.argv) < 3: raise SystemExit(__doc__)
	build(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.path.join(HERE, '../../assets/clerk.bin'))
