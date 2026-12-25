"""Hair: the sample's locks rebuilt as light ribbons, lengthened, and each given its own chain of joints."""
import numpy as np
from vrm import compact
from geo import *

GROW = 1.42      # stretch below the shoulders
SHOULDER = 1.300
BACK, INNER, SIDE, BANG, STRAY, WISP = range(6)


def kind(k):
	return BANG if k < 12 else SIDE if k < 19 else BACK if k < 30 else INNER if k < 43 else STRAY


SEGS = {BACK: 6, INNER: 5, SIDE: 4, BANG: 2, STRAY: 4, WISP: 6}


def lock_rings(m, k):
	p = compact(m, m['prim'] == k); v = np.round(p['UV'][:, 1], 4); R, U = [], []
	for x in np.unique(v):
		s = np.nonzero(v == x)[0]; q = p['P'][s]; u = p['UV'][s, 0]
		if len(s) >= 6: R.append(np.stack([q[0], q[1], q[2], q[4]])); U.append([u[0], u[1], u[2], u[4], u[5]])
		else: R.append(np.stack([q[0], q[1], q[2], q[1]])); U.append([u[0], u[1], u[2], u[1], u[0]])
	R = np.array(R); mid = (R[:, 0] + R[:, 2]) / 2; o = mid - np.stack([0 * mid[:, 0], np.clip(mid[:, 1], 1.30, 1.45), 0 * mid[:, 0]], -1); o /= np.linalg.norm(o, axis=1, keepdims=True)
	t = R[:, 2] - R[:, 0]; o -= t * ((o * t).sum(1) / np.maximum(1e-9, (t * t).sum(1)))[:, None]; b = ((R[:, 3] - mid) * o).sum(1)
	if np.median(b) < 0: R = R[:, [0, 3, 2, 1]]
	if np.linalg.norm(R[:, 3] - R[:, 1], axis=1).max() < .001: R[:, 3] = mid + o * np.maximum(np.abs(b), .10 * np.linalg.norm(t, axis=1))[:, None]; R[:, 1] = mid - o * .0008  # a single sheet gets a back
	return R, np.array(U), np.unique(v)  # rings x (edge, inner mid, edge, outer mid)


def step(a, b, x):
	t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def arclen(P): return np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]


def at(P, s, t):
	return np.stack([np.interp(t, s, P[..., i]) for i in range(3)], -1)


def rot_min(a, b):
	"""rotation taking unit a to unit b"""
	v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)


def ribbon(R, U, V, rows, outer):
	"""R rings (n,4,3) -> outer strip (outer points) + inner strip (3 points) with crisp edges"""
	A, B, C, D = (R[:, i] for i in range(4)); ctl = 2 * D - (A + C) / 2
	t = np.linspace(0, 1, outer)[None, :, None]; O = (1 - t) ** 2 * A[:, None] + 2 * t * (1 - t) * ctl[:, None] + t * t * C[:, None]
	I = np.stack([C, B, A], 1); n = len(R)
	uo = U[:, 4:5] + (U[:, 2:3] - U[:, 4:5]) * t[0, :, 0][None]; ui = np.stack([U[:, 2], U[:, 1], U[:, 0]], 1)
	P = np.concatenate([O.reshape(-1, 3), I.reshape(-1, 3)]); T = np.concatenate([quads(n, outer), quads(n, 3, base=n * outer)])
	uv = np.concatenate([np.stack([uo.ravel(), np.repeat(V, outer)], -1), np.stack([ui.ravel(), np.repeat(V, 3)], -1)])
	row = np.r_[np.repeat(np.arange(n), outer), np.repeat(np.arange(n), 3)]; inside = np.r_[np.zeros(n * outer), np.ones(n * 3)]
	f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]).reshape(-1, 3); out = (D - (A + C) / 2)
	if (f[:len(quads(n, outer))] * out[row[T[:len(quads(n, outer)), 0]]]).sum() < 0: T = T[:, ::-1]
	return P, T, uv, row, inside


def build(rig, vrm, first, occ):
	"""returns (part, chains); hair bones start at index `first`"""
	m = vrm.mesh(2); parts, chains = [], []; nb = first

	def stretch(P):
		q = P.copy(); y = P[..., 1]; q[..., 1] = np.where(y < SHOULDER, SHOULDER - (SHOULDER - y) * GROW, y); return q
	rng = np.random.default_rng(11); locks = {}

	def add(R, U, V, kd, outer, rows, src=None, line=1.0):
		nonlocal nb
		c = R.mean(1); s = arclen(c); n = SEGS[kd]
		# where the lock leaves the skull
		y0 = {BACK: 1.432, INNER: 1.405, SIDE: 1.412, BANG: 1.535, STRAY: 1.47, WISP: 1.425}[kd]
		below = np.nonzero(c[:, 1] < y0)[0]; s0 = s[below[0]] if len(below) else s[-1] * .5; s0 = min(s0, s[-1] * .7)
		g = np.linspace(0, 1, n + 1); sj = s0 + (s[-1] - s0) * (g if kd == BANG else g ** 1.06)
		J = at(c, s, sj)
		ts = np.unique(np.r_[np.linspace(0, s0, max(3, int(np.ceil(s0 / .021)) + 1)), np.linspace(s0, s[-1], rows)])
		R2 = np.stack([at(R[:, i], s, ts) for i in range(4)], 1); U2 = np.stack([np.interp(ts, s, U[:, i]) for i in range(5)], 1); V2 = np.interp(ts, s, V)
		P, T, uv, row, ins = ribbon(R2, U2, V2, len(ts), outer); p = part(P, T, 0, uv=uv)
		p['N'] = normals(P, T, weld=False); k = len(P); x = ts[row]; D = np.zeros((k, first + 700)); mid = (sj[:-1] + sj[1:]) / 2
		tt = np.interp(x, mid, np.arange(n)); a = np.minimum(np.floor(tt).astype(int), n - 1); b = np.minimum(a + 1, n - 1); f = tt - a
		root = np.clip((x - (s0 - .012)) / .024, 0, 1); i = np.arange(k); np.add.at(D, (i, nb + a), (1 - f) * root); np.add.at(D, (i, nb + b), f * root); D[:, rig.i('head')] += 1 - root
		p['D'] = D; p['v'] = V2[row]; p['kind'] = np.full(k, kd); p['inside'] = ins; p['tone'] = np.full(k, rng.uniform()); tg = np.gradient(at(c, s, ts), axis=0); p['tan'] = (tg / np.maximum(1e-9, np.linalg.norm(tg, axis=1, keepdims=True)))[row]
		p['line'] = np.full(k, line) * np.interp(V2[row], [0, .06, .93, 1], [.2, 1, 1, .35]); p['free'] = np.clip((x - s0) / max(1e-6, s[-1] - s0), 0, 1)
		parts.append(p); chains.append(dict(kind=kd, first=nb, n=n, J=J, src=src)); nb += n
	for k in range(46):
		R, U, V = lock_rings(m, k); kd = kind(k); R = stretch(R)
		if kd in (BACK, INNER):  # let the lengthened tips fan out a little instead of falling into one point
			y = R.mean(1)[:, 1]; w = np.clip((1.18 - y) / .28, 0, 1); R = R + np.stack([R.mean(1)[:, 0] * .10 * w, 0 * w, -.012 * w], -1)[:, None]
		locks[k] = (R, U, V)
		add(R, U, V, kd, {BACK: 5, INNER: 3, SIDE: 5, BANG: 4, STRAY: 3}[kd], {BACK: 19, INNER: 14, SIDE: 13, BANG: 8, STRAY: 11}[kd], k, {INNER: .5, STRAY: .3}.get(kd, 1.0))
	# a few loose strands
	for j, k in enumerate([19, 20, 22, 23, 25, 26, 28, 29]):
		R, U, V = locks[k]; c = R.mean(1); e = R[:, 2] - R[:, 0]; w = np.linalg.norm(e, axis=1, keepdims=True); e = e / np.maximum(w, 1e-5); o = R[:, 3] - R[:, 1]; o /= np.maximum(1e-6, np.linalg.norm(o, axis=1, keepdims=True))
		f = rng.uniform(-.42, .42); y = c[:, 1]; free = np.clip((1.46 - y) / .3, 0, 1)[:, None]
		q = c + e * w * f + o * (.0035 + .010 * free) + e * free * rng.uniform(-.012, .012); q[:, 1] -= free[:, 0] ** 2 * rng.uniform(-.05, .055)
		h = (.0030 * (1 - np.linspace(0, 1, len(c)) ** 3) + .0004)[:, None]; R3 = np.stack([q - e * h, q - o * h * .35, q + e * h, q + o * h * .35], 1)
		s = y < 1.50; uu = np.tile(rng.uniform(.1, .8) + np.array([0, .01, .02, .03, .04]), (s.sum(), 1)); add(R3[s], uu, V[s], WISP, 3, 13, None, .15)
	# scalp cap
	cap = compact(vrm.mesh(1), vrm.mesh(1)['prim'] == 8); p = part(cap['P'], cap['tris'], 0, N=cap['N'])
	p['uv'][:] = [.30, .42]; p['D'] = np.zeros((len(cap['P']), first + 700)); p['D'][:, rig.i('head')] = 1; n = len(cap['P'])
	p.update(v=np.full(n, .3), kind=np.full(n, 6.), inside=np.zeros(n), tone=np.full(n, .5), tan=np.tile([0, -1., 0], (n, 1)), line=np.zeros(n), free=np.zeros(n)); parts.append(p)
	# clip
	cl = compact(m, m['prim'] >= 46); p = part(cl['P'], cl['tris'], 1, N=cl['N']); n = len(cl['P']); p['uv'][:] = 0; p['D'] = np.zeros((n, first + 700)); p['D'][:, rig.i('head')] = 1
	p.update(v=np.zeros(n), kind=np.full(n, 7.), inside=np.zeros(n), tone=np.full(n, .5), tan=np.tile([0, -1., 0], (n, 1)), line=np.full(n, .6), free=np.zeros(n)); parts.append(p)
	H = merge(parts); H['D'] = H['D'][:, :nb]
	H['ao'] = .10 + .90 * ao(H['P'], H['N'], [(H['P'], H['T'])] + occ, .055, 32, lift=.004)
	H['ao'] = np.maximum(H['ao'], .62 * step(1.36, 1.42, H['P'][:, 1]))  # partings on the head stay hair-coloured
	# one coherent volume for the light: blend the ribbon normals with a smooth head-and-back shape
	P = H['P']; c = np.stack([0 * P[:, 0], np.clip(P[:, 1], 1.34, 1.465), np.where(P[:, 1] < 1.34, .03, .005)], -1); vol = P - c; vol[:, 1] *= np.where(P[:, 1] < 1.40, .25, 1); vol /= np.maximum(1e-6, np.linalg.norm(vol, axis=1, keepdims=True))
	w = np.where(H['kind'] < 6, .55 * (1 - H['inside']), 0)[:, None]; N = H['N'] * (1 - w) + vol * w; H['Ng'] = H['N']; H['N'] = N / np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
	return H, chains, nb


def links(chains):
	"""neighbouring back locks that hold together: (chain a, chain b)"""
	out = []; idx = {c['src']: i for i, c in enumerate(chains) if c['src'] is not None}
	for a, b in [(k, k + 1) for k in range(19, 29)] + [(k, k + 1) for k in range(30, 42)]: out.append((idx[a], idx[b]))
	for i, c in enumerate(chains):
		if c['kind'] == INNER:  # and to the nearest outer lock
			o = min((j for j, d in enumerate(chains) if d['kind'] == BACK), key=lambda j: np.linalg.norm(chains[j]['J'][3] - c['J'][2])); out.append((i, o))
		if c['kind'] == WISP: out.append((i, min((j for j, d in enumerate(chains) if d['kind'] == BACK), key=lambda j: np.linalg.norm(chains[j]['J'][4] - c['J'][4]))))
	return out
