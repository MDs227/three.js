"""Everything she wears, as skinned parts in the T-pose."""
import os
import numpy as np
import cardigan as C
from cardigan import SEAM, NECK, SIDE, ROWS, FRONT, COLS, BODY, BAND, SLV, CUFF, SC
from geo import *
from rig import skin, unskin
from scipy.spatial import cKDTree

CREAM, NAVY, SOCKC, WHITE = srgb(0xe6dccb), srgb(0x2b3347), srgb(0x1d2129), srgb(0xf1efec)
SKIRT_CHAINS, SKIRT_JOINTS = 16, 3
SKIRT_Y = np.array([.914, .815, .711, .605])


def gauss_weights(P, src, D, sigma=.03, k=24):
	d, i = cKDTree(src).query(P, k=k); d = d - d[:, :1] * .8
	w = np.exp(-d * d / (2 * sigma * sigma)); w /= w.sum(1, keepdims=True)
	return np.einsum('vk,vkb->vb', w, D[i])


def spread(a, P, T, n):
	"""smooth a vertex value over the surface, across seams"""
	from scipy.sparse import coo_matrix
	_, k = np.unique(np.round(P / 2e-4).astype(int), axis=0, return_inverse=True); k = k.ravel(); m = k.max() + 1
	e = k[T][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (m, m)).tocsr(); d = np.maximum(1, np.asarray(A.sum(1)).ravel())
	v = np.bincount(k, a, m) / np.bincount(k, minlength=m)
	for _ in range(n): v = .4 * v + .6 * (A @ v) / d
	return v[k]


def step(a, b, x):
	t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


# the simulated drape is roomy; this takes it in: height -> half width, back, front ( as simulated | as worn )
DRAPE = np.array([
	[.782, .160, -.097, .092, .1625, -.104, .102], [.850, .157, -.099, .094, .1585, -.101, .101], [.899, .167, -.125, .119, .1495, -.096, .105], [.946, .167, -.133, .123, .1390, -.086, .112],
	[.990, .166, -.132, .127, .1315, -.072, .116], [1.040, .166, -.122, .131, .1270, -.061, .1205], [1.080, .162, -.103, .143, .1285, -.056, .1240], [1.120, .163, -.080, .145, .1335, -.056, .1290],
	[1.160, .173, -.080, .135, .1395, -.064, .1300], [1.200, .176, -.081, .125, .1440, -.071, .1235], [1.240, .172, -.077, .105, .1430, -.071, .1045], [1.290, .166, -.066, .060, .1420, -.064, .0600]])
SLEEVE = np.array([[0, .063, .054], [6, .062, .0485], [13, .067, .0485], [20, .067, .0495], [27, .059, .0465], [31, .050, .0410], [33, .036, .0310], [40, .035, .0300]])  # row -> radius as simulated, as worn


def take_in(X, pat, sh, F):
	"""slimmer cardigan with the same folds: torso about her axis, sleeves about the arm"""
	def torso(p):
		y = p[:, 1]; hx, zb, zf, wx, wb, wf = (np.interp(y, DRAPE[:, 0], DRAPE[:, k]) for k in range(1, 7))
		x0 = .058 * step(1.04, 1.20, y); a = np.abs(p[:, 0]); x = np.where(a < x0, a, x0 + (a - x0) * (wx - x0) / (hx - x0)) * np.sign(p[:, 0])
		c = np.interp(y, [.80, .95, 1.10, 1.25], [0, .012, .030, .0]); z = p[:, 2] - c
		z = c + np.where(z > 0, z * (wf - c) / (zf - c), z * (wb - c) / (zb - c)); out = np.stack([x, y + .020 * (1 - step(.86, 1.06, y)), z], -1); return out
	Y = torso(X)
	for s in 'LR':
		A, E, H = (sh.J[f'{q}{s}'] for q in ('upperArm', 'lowerArm', 'hand')); L1 = np.linalg.norm(E - A); d1 = (E - A) / L1; d2 = (H - E) / np.linalg.norm(H - E)
		for r, row in enumerate(pat.sleeve[s]):
			P = X[row]; k = np.interp(r, SLEEVE[:, 0], SLEEVE[:, 2] / SLEEVE[:, 1]); a1 = (P - A) @ d1; a2 = (P - E) @ d2; f = step(-.05, .05, (a1 - L1 + a2) * .5)[:, None]
			C1 = A + d1 * a1[:, None]; C2 = E + d2 * a2[:, None]; c = C1 * (1 - f) + C2 * f; q = step(-1, 9, r); Y[row] = Y[row] * (1 - q) + (c + (P - c) * k) * q
	hole = np.concatenate([pat.sleeve[s][:5].ravel() for s in 'LR']); w = np.exp(-(cKDTree(Y[hole]).query(Y)[0] / .030) ** 2)
	return C.smooth(Y, F, 10, .5, -.505, w)


def cardigan(rig, body, D, scale=1.0):
	M = C.design_pose(rig); Bp = skin(body['P'], D, M); pat = C.Pattern(); F = pat.F
	raw = np.load(C.CACHE); X = raw['X'].astype(float)
	# folds: keep the soft ones, drop the crumple
	free = np.ones(pat.n); free[pat.body[:BAND + 1]] = 0; free[pat.front[ROWS, SEAM:SEAM + NECK + 1]] = 0; free[pat.back[ROWS, SEAM:SEAM + NECK + 1]] = 0
	for s in 'LR': free[pat.sleeve[s][SLV - CUFF:]] = 0
	X = C.smooth(X, F, 18, .5, -.515, free)
	arm = np.zeros(pat.n)
	for s in 'LR':
		for r in range(7): arm[pat.sleeve[s][r]] = 1 - r / 8
	near = C.smooth(arm[:, None], F, 6)[:, 0]
	X = C.smooth(X, F, 14, .5, -.505, free * np.clip(near * 1.5, 0, 1))
	rim = np.concatenate([pat.front[ROWS, SEAM:SEAM + NECK + 1], pat.back[ROWS, SEAM:SEAM + NECK + 1]]); lock = np.ones(pat.n); lock[rim] = 0
	v = np.exp(-(cKDTree(X[rim]).query(X)[0] / .040) ** 2); X = C.smooth(X, F, 24, .5, None, v * lock)  # the edge must lie flat for the rib band
	bk = step(1.17, 1.28, X[:, 1]) * step(.0, .05, -X[:, 2]) * np.exp(-(X[:, 0] / .085) ** 4); X = X + bk[:, None] * np.array([0, -.010, -.017])
	for r in range(BAND + 7):  # room for the skirt under the band
		k = 1 + .062 * (1 - step(BAND, BAND + 7, r)); q = X[pat.body[r]]; c = np.array([0, 0, q[:, 2].mean()]); X[pat.body[r]] = (q - c) * [k, 1, k * 1.02] + c
	X = take_in(X, pat, C.Shape(rig, M), F)
	# light sees the large folds only, small ones would break the cel shade into patches
	N = normals(X, tri(F)) * .35 + normals(C.smooth(X, F, 40, .5), tri(F)) * .65; N /= np.linalg.norm(N, axis=1, keepdims=True)
	n = pat.n
	# --- weights
	n2i = {k: rig.i(k) for k in rig.names}
	armb = [i for i, k in enumerate(rig.names) if any(q in k for q in ('Arm', 'hand', 'elbow', 'wrist', 'thumb', 'index', 'middle', 'ring', 'little', 'armpit'))]
	isarm = D[:, armb].sum(1); head = D[:, [n2i['head'], n2i['neck']]].sum(1)
	ok = (head < .3) & (Bp[:, 1] > .74)
	src = np.nonzero(ok & (isarm < .6))[0]; W = gauss_weights(X, Bp[src], D[src])
	leg = [n2i['upperLegL'], n2i['upperLegR']]
	W[:, n2i['hips']] += W[:, leg].sum(1) * .68; W[:, leg] *= .32
	sl = {}
	for s, k in (('L', 1), ('R', -1)):
		g = pat.sleeve[s]; sh = C.Shape(rig, M); A, E, H = (sh.J[f'{q}{s}'] for q in ('upperArm', 'lowerArm', 'hand'))
		L1 = np.linalg.norm(E - A); L2 = np.linalg.norm(H - E)
		P = X[g]; c = P.mean(1); arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))] + .02
		a1 = (P - A) @ ((E - A) / L1); a2 = (P - E) @ ((H - E) / L2)
		# position along the bent arm, measured per vertex near the elbow so folds stay put
		pos = np.where(a1 + 0 * a2 < L1 - .06, a1, np.where(a2 > .06, L1 + a2, L1 + (a1 - L1 + a2) * .5))
		f = step(L1 - .075, L1 + .075, pos)
		w = np.zeros((*g.shape, D.shape[1]))
		w[..., n2i[f'upperArm{s}']] = 1 - f; w[..., n2i[f'lowerArm{s}']] = f
		# shoulder: follow the skin under it, fading to the pure arm
		sa = np.nonzero(ok & (Bp[:, 0] * k > .03))[0]; ws = gauss_weights(P[:14].reshape(-1, 3), Bp[sa], D[sa], .035).reshape(14, SC, -1)
		q = (1 - step(1, 12, np.arange(14)))[:, None, None]
		w[:14] = w[:14] * (1 - q) + ws * q
		W[g] = w; sl[s] = (arc, L1 + L2)
	# armhole loops belong to both: average, then relax over the mesh
	W = C.smooth(W, F, 5, .5); W = np.maximum(W, 0); W /= W.sum(1, keepdims=True)
	Ds = rig.split(W)
	# --- detail coordinates in metres: ribs run along v
	U = np.zeros(n); V = np.zeros(n); du = 1.008 / COLS
	yrest = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X[pat.body].mean(1), axis=0), axis=1))]
	parts = []

	def lies(p, a, b, s):
		"""what is sewn on moves with the point of the knit below it, share s of the way from vertex a to vertex b"""
		p['on'] = np.stack([a, b], -1); p['share'] = s; s = s[:, None]; p['D'] = Ds[a] * (1 - s) + Ds[b] * s; p['loose'] = LS[a] * (1 - s[:, 0]) + LS[b] * s[:, 0]; parts.append(p)
	# --- how far the knit swings after her: one field over all panels, or they part at the seams. Nothing at the band, the
	# shoulders, the neck and the cuffs, most at the waist and round the elbows
	LS = np.zeros(n); LS[pat.body] = (np.sin(np.pi * np.clip((np.arange(BODY + 1) - BAND) / (BODY - BAND + 6), 0, 1)) * .6)[:, None]; top = LS[pat.body[BODY, 0]]
	for p in (pat.front, pat.back): LS[p] = (top * (1 - step(0, 1, np.arange(ROWS + 1) / ROWS)))[:, None]
	for s in 'LR':
		k = np.arange(SLV + 1) / SLV; own = np.clip(np.sin(np.pi * np.clip((k - .10) / (.86 - .10), 0, 1)), 0, 1) ** .8; f = 1 - step(0, .34, k); g = pat.sleeve[s]
		LS[g] = np.maximum(own[:, None], LS[g[0]][None] * f[:, None])

	def grid(idx, u, v, close, flip, dark=1.0):
		r, c = idx.shape; p = part(X[idx.ravel()], quads(r, c, flip=flip), KNIT, CREAM, N=N[idx.ravel()], duv=np.stack([u.ravel(), v.ravel()], -1), loose=LS[idx.ravel()])
		p['D'] = Ds[idx.ravel()]; p['src'] = idx.ravel(); p['ao'] *= dark; p['tag'] = np.stack([np.repeat(np.arange(r), c), np.tile(np.arange(c), r)], -1); parts.append(p); return p
	b = np.concatenate([pat.body, pat.body[:, :1]], 1); uu = np.tile(np.arange(COLS + 1) * du, (BODY + 1, 1)); vv = np.tile(yrest[:, None], (1, COLS + 1))
	grid(b, uu, vv, True, True)
	for p, c0 in ((pat.front, SIDE), (pat.back, 2 * SIDE + FRONT)):
		h = np.linalg.norm(np.diff(X[p], axis=0), axis=2).mean(1); hv = yrest[-1] + np.r_[0, np.cumsum(h)]
		grid(p, np.tile((c0 + np.arange(FRONT + 1)) * du, (ROWS + 1, 1)), np.tile(hv[:, None], (1, FRONT + 1)), False, True)
	for s in 'LR':
		g = pat.sleeve[s]; g = np.concatenate([g, g[:, :1]], 1); arc, tot = sl[s]
		grid(g, np.tile(np.arange(SC + 1) / SC * .448, (SLV + 1, 1)), np.tile(arc[:, None], (1, SC + 1)), True, s == 'R')
	# --- finished edges: the band and the cuffs turn inwards
	def lip(ring, inward, drop, depth, u, dw, flip, k=3):
		"""ring (c,3) closed; adds rows rolling under"""
		c = len(ring); rows = [ring, ring + drop * .35 + inward * .0022, ring + inward * .0055, ring + inward * .0075 + depth]
		P = np.concatenate(rows); T = quads(4, c, flip=flip); p = part(P, T, KNIT, CREAM)
		p['duv'] = np.stack([np.tile(u, 4), np.repeat([0, .002, .004, .03], c)], -1); p['D'] = np.tile(dw, (4, 1)); p['ao'] = np.repeat([1., .8, .55, .25], c); p['line'][c:] = 0; p['tag'] = np.zeros((len(P), 2), int)
		parts.append(p)
	ring = b[0]; inw = -N[ring] * [1, 0, 1]; lip(X[ring], inw, np.array([0, -.0035, 0]), np.array([0, .035, 0]), np.arange(COLS + 1) * du, Ds[ring], False)
	for s in 'LR':
		g = pat.sleeve[s]; r = np.concatenate([g[-1], g[-1][:1]]); ax = X[g[-1]].mean(0) - X[g[-4]].mean(0); ax /= np.linalg.norm(ax)
		lip(X[r], -N[r], ax * .0035, -ax * .045, np.arange(SC + 1) / SC * .448, Ds[r], s == 'R')
	# --- neckline band and button placket
	fn = pat.front[ROWS, SEAM:SEAM + NECK + 1]; bn = pat.back[ROWS, SEAM:SEAM + NECK + 1]   # left->right in front, right->left behind
	loop = np.concatenate([fn, bn[1:-1]]); m = len(loop); L = X[loop]; mid = NECK // 2
	dense = 4  # subdivide the loop for a smooth curve
	t = np.arange(m * dense) / dense; from scipy.interpolate import CubicSpline
	def close(a): return np.concatenate([a, a[:1]])
	def spline(a):  # keep the V corner sharp
		o = np.roll(np.arange(m), -mid); z = np.concatenate([a[o], a[o][:1]]); cs = CubicSpline(np.arange(m + 1), z); return cs(np.arange(m * dense + 1) / dense)
	Lc = spline(L); fr, bk = step(-.01, .05, Lc[:, 2:]), step(0, .045, -Lc[:, 2:]); sx = np.clip(Lc[:, :1] / .05, -1, 1)
	Nc = fr * np.concatenate([sx * .30, .50 + 0 * sx, .83 + 0 * sx], 1) + bk * np.concatenate([sx * .25, .35 + 0 * sx, -.93 + 0 * sx], 1) + (1 - fr - bk) * np.concatenate([sx * .35, .93 + 0 * sx, 0 * sx], 1)
	Nc /= np.linalg.norm(Nc, axis=1, keepdims=True); Wc = np.maximum(spline(Ds[loop]), 0); Wc /= Wc.sum(1, keepdims=True)
	Tn = np.gradient(Lc, axis=0); Tn[0] = Lc[1] - Lc[0]; Tn[-1] = Lc[-1] - Lc[-2]; Tn /= np.linalg.norm(Tn, axis=1, keepdims=True)
	inn = np.cross(Nc, Tn); inn /= np.linalg.norm(inn, axis=1, keepdims=True)
	if inn[len(inn) // 2] @ (np.array([0, 1.4, 0]) - Lc[len(inn) // 2]) < 0: inn = -inn
	back = np.clip(-Lc[:, 2:] / .05, 0, 1); inn = inn * (1 - back * .8) + np.array([0, 1., 0]) * back * .8; inn /= np.linalg.norm(inn, axis=1, keepdims=True)
	# mitre at the V: both strips end on the centre plane
	wid = np.array([-.010, -.009, .0, .010, .019, .0205, .019]); hgt = np.array([-.001, .0028, .0050, .0050, .0036, .0, -.004])
	rows = []; up0 = X[pat.front[ROWS, FRONT // 2]] - X[pat.body[BODY - 3, SIDE + FRONT // 2]]; up0[0] = 0; up0 /= np.linalg.norm(up0)
	side = np.where(np.arange(len(Lc)) < len(Lc) // 2, np.sign(Lc[4, 0]), -np.sign(Lc[4, 0]))
	for w, h in zip(wid, hgt):
		b = back[:, 0]; r = Lc + inn * (w * np.where(w > 0, 1 - .5 * b, 1))[:, None] + Nc * (h * (1 - .7 * b))[:, None]
		for e in (0, -1): r[e] = Lc[e] + up0 * w * (1 / max(.35, inn[e] @ up0) if w > 0 else .6) + Nc[e] * h; r[e, 0] = 0
		r[:, 0] = np.where(np.abs(Lc[:, 0]) < .03, side * np.maximum(0, r[:, 0] * side), r[:, 0]); rows.append(r)
	R = np.array(rows); k, c = R.shape[:2]; arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Lc, axis=0), axis=1))]
	q = quads(k, c); p = part(R.reshape(-1, 3), q, KNIT, CREAM * .985)
	if (p['N'].reshape(k, c, 3)[2] * Nc).sum() < 0: p['T'] = p['T'][:, ::-1]; p['N'] = normals(p['P'], p['T'])
	# ribs of the band run across it
	p['duv'] = np.stack([np.tile(arc, k), np.repeat(wid, c)], -1); p['D'] = np.tile(Wc, (k, 1)); p['ao'] = np.repeat([.72, .9, 1, 1, .95, .7, .4], c); p['tag'] = np.zeros((len(p['P']), 2), int); p['line'] = np.repeat([0, .4, 1, 1, 1, 1, 0.], c); parts.append(p)
	# placket down the centre front
	cc = SIDE + FRONT // 2; col = np.concatenate([pat.body[:, cc], pat.front[1:, FRONT // 2]]); cs = X[col]; keep = cs[:, 1] < Lc[0, 1] + .004
	left = np.concatenate([pat.body[:, cc - 1], pat.front[1:, FRONT // 2 - 1]]); right = np.concatenate([pat.body[:, cc + 1], pat.front[1:, FRONT // 2 + 1]])
	cs, ls, rs = cs[keep], X[left][keep], X[right][keep]; nn = N[col][keep]
	up = up0; more = lambda a: np.concatenate([a, a[-1:], a[-1:]])  # the top end hides under the neck band
	ext = np.array([[0, 0, 0], up * .007, up * .013])[1:]; cs, ls, rs = (np.concatenate([a, a[-1:] + ext]) for a in (cs, ls, rs)); nn = more(nn)
	off = np.array([-.0150, -.0140, 0, .0140, .0150]); hh = np.array([-.001, .0034, .0042, .0034, -.001]); rows, lie = [], []; mid = more(col[keep])
	for o, h in zip(off, hh):
		side, by = (rs, right) if o < 0 else (ls, left); d = side - cs; wide = np.linalg.norm(d, axis=1, keepdims=True); d /= wide; rows.append(cs + d * abs(o) + nn * h)
		lie.append((mid, more(by[keep]), np.minimum(1, abs(o) / wide[:, 0])))
	R = np.array(rows); k, c = R.shape[:2]; p = part(R.reshape(-1, 3), quads(k, c), KNIT, CREAM * .985)
	if (p['N'].reshape(k, c, 3)[2] * nn).sum() < 0: p['T'] = p['T'][:, ::-1]; p['N'] = normals(p['P'], p['T'])
	arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(cs, axis=0), axis=1))]
	p['duv'] = np.stack([np.repeat(off, c), np.tile(arc, k)], -1); p['ao'] = np.repeat([.7, 1, 1, 1, .7], c); p['tag'] = np.zeros((len(p['P']), 2), int); p['line'] = np.repeat([0, 1, 1, 1, 0.], c); lies(p, *(np.concatenate(q) for q in zip(*lie)))
	# buttons
	from scipy.interpolate import interp1d
	for y in np.linspace(cs[0, 1] + .034, cs[-1, 1] - .036, 5):
		t = np.interp(y, cs[:, 1], np.arange(len(cs))); ctr = interp1d(np.arange(len(cs)), cs, axis=0)(t); nr = interp1d(np.arange(len(cs)), nn, axis=0)(t); j = int(t)
		nr /= np.linalg.norm(nr); up = np.array([0, 1., 0]) - nr * nr[1]; up /= np.linalg.norm(up); sd = np.cross(up, nr); a = np.arange(12) / 12 * 6.28318
		disc = lambda r, h: ctr + nr * (.0042 + h) + r * (np.cos(a)[:, None] * sd + np.sin(a)[:, None] * up)
		P = np.concatenate([disc(.0088, -.002), disc(.0088, .0014), disc(.0076, .0024), disc(.0055, .0017), [ctr + nr * .0060]])
		T = np.concatenate([quads(4, 12, close=True), [[36 + j, 36 + (j + 1) % 12, 48] for j in range(12)]]); p = part(P, T, BUTTON, srgb(0x6b4f3c))
		p['tag'] = np.zeros((len(P), 2), int); one = np.ones(len(P), int); lies(p, one * mid[j], one * mid[j + 1], one * (t - j))
	for p in parts: m = len(p['P']); p.setdefault('src', np.full(m, -1)); p.setdefault('on', np.full((m, 2), -1)); p.setdefault('share', np.zeros(m))
	card = merge(parts); k = np.nonzero(card['src'] >= 0)[0]; home = np.zeros(n, int); home[card.pop('src')[k]] = k; card['on'] = np.where(card['on'] < 0, -1, home[card['on']])
	# occlusion in the design pose (arms down), against herself and the clothes below
	card['ao'] *= .58 + .42 * spread(ao(card['P'], card['N'], [(X, tri(F)), (Bp, body['tris'])], .10, 40), card['P'], card['T'], 6)
	card['P'] = unskin(card['P'], card['D'], M); card['N'] = turn_normals(card['N'], card['D'], M, True)
	card.pop('tag'); return card


def turn_normals(N, D, M, inverse=False):
	A = np.einsum('vb,bij->vij', D, M)[:, :, :3]
	B = A if not inverse else np.linalg.inv(A)
	r = np.einsum('vij,vj->vi', B, N); return r / np.linalg.norm(r, axis=1, keepdims=True)


def hem_follows(card, nb, first):
	"""below the waist the knit lies on the skirt, so it moves with the skirt's joints and never lets it through"""
	D = card['D']; n = D.shape[1]; D = np.concatenate([D, np.zeros((len(D), nb - n))], 1); P = card['P']
	th = np.arctan2(P[:, 2] / .10, P[:, 0] / .155) % (2 * np.pi); w = (1 - step(.880, .945, P[:, 1])) * (np.abs(P[:, 0]) < .24)
	D = D * (1 - w)[:, None] + skirt_weights(th, np.maximum(P[:, 1], SKIRT_Y[2]), nb, first) * w[:, None]
	on, s = card.pop('on'), card.pop('share')[:, None]; k = on[:, 0] >= 0; D[k] = D[on[k, 0]] * (1 - s[k]) + D[on[k, 1]] * s[k]; card['D'] = D; return card


# ---------------------------------------------------------------- skirt

SK = np.array([  # height -> half width, back, front
	[.914, .134, -.086, .091], [.870, .146, -.088, .089], [.840, .150, -.090, .089], [.800, .1535, -.096, .093], [.770, .159, -.104, .099], [.740, .170, -.117, .110], [.680, .190, -.138, .128], [.600, .208, -.157, .146]])


def skirt_point(th, y, r=0.0):
	hx, zb, zf = (np.interp(-np.asarray(y), -SK[:, 0], SK[:, k]) for k in (1, 2, 3))
	c, s = np.cos(th), np.sin(th); p = 2.15; q = (np.abs(c) ** p + np.abs(s) ** p) ** (-1 / p)
	return np.stack([(hx + r) * c * q, np.broadcast_to(y, np.shape(c)), (zf + zb) / 2 + ((zf - zb) / 2 + r) * s * q], -1)


def skirt_chains():
	"""rest positions (chains, joints + 1, 3)"""
	th = np.arange(SKIRT_CHAINS) / SKIRT_CHAINS * 2 * np.pi
	return np.stack([skirt_point(th, np.full(SKIRT_CHAINS, y), .001) for y in SKIRT_Y], 1)


def skirt_weights(th, y, nb, first):
	"""first = index of bone 0 of chain 0; bones ordered chain by chain"""
	n = len(th); D = np.zeros((n, nb)); a = (th / (2 * np.pi) * SKIRT_CHAINS) % SKIRT_CHAINS; i0 = np.floor(a).astype(int); fa = a - i0
	mid = (SKIRT_Y[:-1] + SKIRT_Y[1:]) / 2; t = np.interp(-y, -mid, np.arange(SKIRT_JOINTS)); j0 = np.minimum(np.floor(t).astype(int), SKIRT_JOINTS - 2); fj = t - j0
	top = step(SKIRT_Y[0] - .012, SKIRT_Y[0] + .004, y)
	for ci, cw in ((i0, 1 - fa), ((i0 + 1) % SKIRT_CHAINS, fa)):
		for jj, jw in ((j0, 1 - fj), (j0 + 1, fj)): D[np.arange(n), first + ci * SKIRT_JOINTS + jj] += cw * jw * (1 - top)
	D[:, 0] += top; return D


def skirt(nb, first, pleats=26, rows=9):
	ys = np.linspace(.852, SKIRT_Y[-1], rows); v = (ys[0] - ys) / (ys[0] - ys[-1]); parts = []
	# knife pleats: a wide face rising to a crisp edge, then a hidden return
	pts = [(0.0, 1.0), (.34, .45), (.70, -.25), (.93, -1.0)]
	TH, Y, R, SH = [], [], [], []
	for k in range(pleats):
		for f, d in pts: TH.append((k + f) / pleats); R.append(d)
		TH.append((k + 1) / pleats); R.append(1.0)
	TH = np.array(TH) * 2 * np.pi; R = np.array(R)
	dep = np.interp(v, [0, .25, 1], [.0010, .0030, .0085])
	P = np.stack([skirt_point(TH, np.full(len(TH), y), R * d) for y, d in zip(ys, dep)]); r, c = P.shape[:2]
	idx = np.arange(r * c).reshape(r, c); T = []
	for k in range(pleats):
		b = k * 5
		T += [quads(r, 4) // 4 * c + quads(r, 4) % 4 + b, quads(r, 2) // 2 * c + quads(r, 2) % 2 + b + 3]
	T = np.concatenate(T); p = part(P.reshape(-1, 3), T, WOOL, NAVY)
	if (p['N'] * (p['P'] - [0, 0, 0]) * [1, 0, 1]).sum() < 0: T = T[:, ::-1]
	Nw = normals(p['P'], T, weld=False); p['T'] = T; p['N'] = Nw  # crisp edges
	circ = 1.12; p['duv'] = np.stack([np.tile(TH / (2 * np.pi) * circ, r), np.repeat(ys[0] - ys, c)], -1)
	th = np.tile(TH, r); y = np.repeat(ys, c); p['D'] = skirt_weights(th, y, nb, first)
	shade = np.tile(np.interp(R, [-1, -.25, .45, 1], [.52, .84, .98, 1.0]), r); p['ao'] = 1 - (1 - shade) * np.repeat(np.clip(v * 3, 0, 1), c)
	p['ao'] *= np.repeat(np.interp(ys, [.68, .795, .85], [1, .80, .55]), c)
	p['line'] = np.tile(np.where(R > .9, 1., .25), r)
	# hem: a narrow turned edge
	h = P[-1]; inn = -h * [1, 0, 1] / np.linalg.norm(h * [1, 0, 1], axis=1, keepdims=True)
	H = np.concatenate([h, h + inn * .004 + [0, .0005, 0], h + inn * .005 + [0, .022, 0]]); tt = []
	for k in range(pleats):
		b = k * 5
		for a, w in ((0, 4), (3, 2)): qd = quads(3, w); tt.append(qd // w * c + qd % w + b + a)
	q = part(H, np.concatenate(tt)[:, ::-1], WOOL, NAVY * .8); q['D'] = skirt_weights(np.tile(TH, 3), H[:, 1], nb, first); q['ao'] = np.repeat([.8, .5, .3], c); q['line'][:] = 0
	if q['N'][:c][:, 1].mean() > 0: q['T'] = q['T'][:, ::-1]; q['N'] = normals(q['P'], q['T'])
	return merge([p, q])


def body_part(rig, m, D, mat, tint, keep, uv_scale=None):
	p = part(m['P'], m['tris'], mat, tint, N=m['N'], uv=m['UV']); p['D'] = D; return take(p, keep)


def hidden(y):
	"""thighs get slimmer where the skirt always covers them: room for the cloth"""
	return .013 * step(.612, .76, y)


def shorts(rig, m, D):
	"""opaque shorts under the skirt, from her own hip surface"""
	P = m['P']; hands = np.abs(P[:, 0]) > .17
	p = part(P, m['tris'], SHORTS, srgb(0x15181f), N=m['N'], uv=m['UV']); p['D'] = D; p = take(p, ((P[:, 1] < .92) & (P[:, 1] > .62))[m['tris']].any(1) & ~hands[m['tris']].any(1))
	lo = .700 + .006 * np.sin(p['P'][:, 0] * 40)
	p, d = cut(p, p['P'][:, 1] - .700); p = take(p, (d[p['T']] >= -1e-9).all(1)); p, d = cut(p, .90 - p['P'][:, 1]); p = take(p, (d[p['T']] >= -1e-9).all(1))
	h = np.clip((p['P'][:, 1] - .700) / .16, 0, 1); p['P'] = p['P'] + p['N'] * (.0050 - .0015 * h - .012 * step(.80, .87, p['P'][:, 1]) - hidden(p['P'][:, 1]))[:, None]  # out of sight under the waistband
	p['uv'][:] = 0; p['ao'] = np.interp(p['P'][:, 1], [.70, .80], [.8, .45]); p['line'][:] = .6; p['tint'] = np.where(p['P'][:, 1:2] > .785, NAVY, p['tint']); D = rig.split(p['D'])
	q = (.9 * step(.765, .860, p['P'][:, 1]))[:, None]; D = D * (1 - q); D[:, rig.i('hips')] += q[:, 0]; p['D'] = D; return p


def legs(rig, m, D, sock_top=.452):
	P = m['P']; hands = np.abs(P[:, 0]) > .17; T = m['tris']
	p = part(P, T, SKIN, (1, 1, 1), N=m['N'], uv=m['UV']); p['D'] = D; p = take(p, (P[:, 1] < .72)[T].any(1) & ~hands[T].any(1) & (P[:, 1] > .060)[T].any(1)); p['P'] = p['P'] - p['N'] * hidden(p['P'][:, 1])[:, None]
	low = np.clip((.082 - p['P'][:, 1]) / .03, 0, 1); p['P'][:, 0] += (np.sign(p['P'][:, 0]) * .044 - p['P'][:, 0]) * low * .35
	p, d = cut(p, p['P'][:, 1] - sock_top); d = p['P'][:, 1] - sock_top; up = take(p, (d[p['T']] >= -1e-6).all(1)); lo = take(p, (d[p['T']] <= 1e-6).all(1))
	up['ao'] = np.interp(up['P'][:, 1], [.60, .70], [1, .55])
	s = lo; s['mat'][:] = SOCK; s['tint'][:] = SOCKC; t = np.clip((sock_top - s['P'][:, 1]) / .012, 0, 1); s['P'] = s['P'] + s['N'] * (.0030 - .0007 * t)[:, None]
	a = np.arctan2(s['P'][:, 2] - np.interp(s['P'][:, 1], [.1, .5], [-.03, -.005]), s['P'][:, 0] - np.sign(s['P'][:, 0]) * .049)
	s['duv'] = np.stack([a / (2 * np.pi) * .32, s['P'][:, 1]], -1); s['uv'][:] = 0
	s = fix_seam(s, .32)
	# top edge of the sock
	E = {}
	for tr in s['T']:
		for i in range(3): e = (tr[i], tr[(i + 1) % 3]); E[e] = E.get(e, 0) + 1
	rim = [e for e in E if (e[1], e[0]) not in E and s['P'][e[0], 1] > sock_top - .006 and s['P'][e[1], 1] > sock_top - .006]
	ids = sorted({i for e in rim for i in e}); mp = {v: i for i, v in enumerate(ids)}; q = {k: v[ids] for k, v in s.items() if k != 'T'}
	r2 = {k: v.copy() for k, v in q.items()}; r2['P'] = q['P'] - q['N'] * .0045 + [0, .0006, 0]; r2['ao'] = r2['ao'] * .5; r2['line'] = r2['line'] * 0
	k = len(ids); r2['T'] = np.zeros((0, 3), int); q['T'] = np.zeros((0, 3), int); lip = merge([q, r2]); lip['T'] = np.array([t for a, b in rim for t in ((mp[b], mp[a], mp[a] + k), (mp[b], mp[a] + k, mp[b] + k))])
	for x in (up, s, lip): x['D'] = rig.split(x['D'])
	return [up, s, lip]


def fix_seam(p, period):
	"""triangles that straddle the wrap of duv.x get their own vertices"""
	u = p['duv'][:, 0][p['T']]; bad = (u.max(1) - u.min(1)) > period * .5; T = p['T'].copy(); extra = {}; add = []
	for i in np.nonzero(bad)[0]:
		for j in range(3):
			v = T[i, j]
			if p['duv'][v, 0] < 0:
				if v not in extra: extra[v] = len(p['P']) + len(add); add.append(v)
				T[i, j] = extra[v]
	if add:
		p = {k: (np.concatenate([v, v[add]]) if k != 'T' else T) for k, v in p.items()}; p['duv'][-len(add):, 0] += period
	return p


def hands(rig, m, D):
	"""hands with enough wrist to disappear into the cuffs"""
	P = m['P']; wr = abs(rig.p('handL')[0]); p = part(P, m['tris'], SKIN, (1, 1, 1), N=m['N'], uv=m['UV']); p['D'] = D
	p = take(p, (np.abs(P[:, 0]) > wr - .075)[m['tris']].all(1)); p['ao'] = np.interp(np.abs(p['P'][:, 0]), [wr - .035, wr + .03], [.35, 1.]); return p


def neck(rig, m, D):
	P = m['P']; T = m['tris']; p = part(P, T, SKIN, (1, 1, 1), N=m['N'], uv=m['UV']); p['D'] = D
	p = take(p, (P[:, 1] > np.where(P[:, 2] > 0, 1.244, 1.272))[T].all(1) & (np.abs(P[:, 0]) < .056)[T].all(1)); p['ao'] = np.interp(p['P'][:, 1], [1.25, 1.30, 1.36], [.5, .85, .8]); return p


def shirt(rig, m, D):
	"""white blouse: collar and the front panel seen inside the V"""
	P = m['P']; T = m['tris']; p = part(P, T, SHIRT, (1, 1, 1), N=m['N'], uv=m['UV']); p['D'] = D
	col = (m['UV'][:, 0] > .325) & (m['UV'][:, 0] < .675) & (m['UV'][:, 1] < .245)  # the collar has its own island
	v = np.where(P[:, 2] > .02, np.interp(P[:, 1], [1.10, 1.17, 1.22, 1.25, 1.275], [.020, .046, .072, .090, .098]), .085)
	keep = (col | ((P[:, 1] > np.where(P[:, 2] > 0, 1.12, 1.235)) & (np.abs(P[:, 0]) < v)))[T].all(1)
	p['P'] = P - np.where(col, 0, .012)[:, None] * m['N']; p['tag'] = np.where(col, 1., 0.); p = take(p, keep)
	y, z, c = p['P'][:, 1], p['P'][:, 2], p['tag']; p, d = cut(p, np.where((c < .5) & (z > .01), 1.262 - y, 1.)); p = take(p, (d[p['T']] >= -1e-9).all(1)); p.pop('tag'); return p  # nothing of the panel above the knot of the bow
