"""Plain white low-top sneakers built from outlines: sole, upper lofted from the sole edge to the collar, laces, padded collar."""
import numpy as np
from geo import *

K = 36
# z along the foot, half width, centre line offset (outer side +)
OUT = np.array([[-.086, .0, .0], [-.0835, .013, .0], [-.076, .0225, .0], [-.060, .0295, .0], [-.040, .0315, .0], [-.010, .0295, .0005], [.020, .0295, .002], [.050, .0350, .003],
	[.080, .0400, .0025], [.105, .0400, .0005], [.128, .0355, -.003], [.146, .0275, -.006], [.157, .0170, -.008], [.1625, .0, -.009]])


def outline(k=K):
	"""closed loop: 0 = toe tip, going round the outer side to the heel and back along the inner side"""
	from scipy.interpolate import PchipInterpolator
	z = OUT[:, 0]; a = np.linspace(0, np.pi, k // 2 + 1); zz = (z[0] + z[-1]) / 2 + (z[-1] - z[0]) / 2 * np.cos(a)
	w = PchipInterpolator(z, OUT[:, 1])(zz); w[0] = w[-1] = 0; c = PchipInterpolator(z, OUT[:, 2])(zz)
	o = np.stack([c + w, zz], -1); i = np.stack([c - w, zz], -1)[1:-1][::-1]
	L = np.concatenate([o, i]); return L


def lift(z):  # toe spring and a little heel bevel
	return .010 * np.clip((z - .095) / .07, 0, 1) ** 2 + .004 * np.clip((-.066 - z) / .02, 0, 1) ** 2


def sneaker(rig, side):
	sgn = 1 if side == 'L' else -1; ax, _, az = rig.p(f'foot{side}'); n = len(rig.names)
	L = outline(); k = len(L); nrm = np.stack([np.roll(L[:, 1], -1) - np.roll(L[:, 1], 1), -(np.roll(L[:, 0], -1) - np.roll(L[:, 0], 1))], -1); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
	if (nrm * (L - L.mean(0))).sum() < 0: nrm = -nrm
	th = np.interp(L[:, 1], [-.08, .02, .10, .16], [.027, .026, .022, .021]); parts = []

	def ring(off, y): q = L + nrm * off; return np.stack([q[:, 0], y, q[:, 1]], -1)
	ly = lift(L[:, 1])
	# --- sole wall
	rows = [ring(-.0035, ly), ring(-.0005, ly + .0030), ring(.0012, ly + th * .45), ring(.0008, ly + th * .86), ring(-.0008, ly + th), ring(-.0055, ly + th + .0006)]
	P = np.concatenate(rows); p = part(P, quads(6, k, close=True), SHOE, srgb(0xe9e7e2)); p['ao'] = np.repeat([.55, .7, .95, 1, .8, .55], k); p['line'] = np.repeat([.5, 1, 1, .6, .2, 0], k)
	p['uv'] = np.stack([np.tile(np.arange(k) / k, 6), np.repeat([0, .02, .06, .10, .12, .125], k)], -1); parts.append(p)
	# --- outsole
	B = ring(-.0035, ly); m = k // 2; rowsb = []
	for f in np.linspace(0, 1, 7): rowsb.append(np.stack([B[j] * (1 - f) + B[(k - j) % k] * f for j in range(m + 1)]))
	P = np.concatenate(rowsb); T = quads(7, m + 1); p = part(P, T, SOLE, srgb(0x4a423c))
	if p['N'][:, 1].mean() > 0: p['T'] = p['T'][:, ::-1]; p['N'] = normals(p['P'], p['T'])
	p['duv'] = P[:, [0, 2]] * 1.0; p['line'][:] = 0; parts.append(p)
	# --- upper
	a = np.arctan2(L[:, 0] - 0, L[:, 1] + .02)  # 0 = toe direction
	ca, sa = np.cos(a), np.sin(a); Cz = -.0315 + np.where(ca > 0, .050, .0425) * ca; Cx = .0325 * np.sign(sa) * np.abs(sa) ** .9
	fr = np.clip(ca, 0, 1); bk = np.clip(-ca, 0, 1); Cy = .0790 + .021 * fr ** 2 + .0125 * bk ** 3 - .004 * (1 - np.abs(ca))
	top = np.stack([Cx, Cy, Cz], -1); base = ring(-.0040, ly + th - .001)
	hb = np.interp(L[:, 1], [-.08, -.02, .05, .10, .16], [.030, .030, .030, .030, .026]); out = np.stack([nrm[:, 0], 0 * ca, nrm[:, 1]], -1)
	P1 = base + out * .0040 + np.stack([0 * ca, hb, 0 * ca], -1)
	d2 = np.stack([sa * .016 * (1 - bk), -.016 - .022 * (1 - fr), .062 * fr ** 1.5 - .004 * bk], -1); P2 = top + d2
	t = np.array([0, .10, .22, .35, .48, .61, .74, .87, 1.0]); R = [(1 - q) ** 3 * base + 3 * q * (1 - q) ** 2 * P1 + 3 * q * q * (1 - q) * P2 + q ** 3 * top for q in t]
	cn = top - np.array([0, 0, -.030]); cn = cn * [1, 0, 1]; cn /= np.linalg.norm(cn, axis=1, keepdims=True)
	R += [top + cn * .0008 + [0, .0032, 0], top - cn * .0032 + [0, .0040, 0], top - cn * .0062 + [0, .0006, 0], top - cn * .0060 - [0, .020, 0]]
	r = len(R); idx = np.arange(k + 1) % k; P = np.concatenate([q[idx] for q in R]); p = part(P, quads(r, k + 1), SHOE, (1, 1, 1))
	vt = np.r_[t, 1.04, 1.07, 1.10, 1.2]; p['uv'] = np.stack([np.tile(np.arange(k + 1) / k, r), np.repeat(.15 + vt / 1.2 * .85, k + 1)], -1)
	ao_ = np.repeat(np.interp(vt, [0, .1, .3, 1, 1.05, 1.1, 1.2], [.55, .85, 1, 1, .95, .5, .2]), k + 1); p['ao'] = ao_; p['line'] = np.repeat(np.interp(vt, [0, .15, 1.04, 1.1], [.2, 1, 1, 0]), k + 1); parts.append(p)
	# --- laces: bars over the vamp
	from scipy.interpolate import interp1d
	surf = interp1d(np.arange(len(t)), np.array(R[:len(t)]), axis=0)
	for i, tt in enumerate(np.linspace(4.15, 7.35, 5)):
		S = surf(tt); w = np.interp(i, [0, 4], [.0165, .0190]); o = np.argsort(S[:, 0]); o = o[S[o, 2] > S[:, 2].max() - .05]; xs = np.linspace(-w, w, 9)
		c = np.stack([xs + S[o, 0].mean() * 0, np.interp(xs, S[o, 0], S[o, 1]) + .0030, np.interp(xs, S[o, 0], S[o, 2]) + .0016], -1); c[0, 1] -= .0035; c[-1, 1] -= .0035
		tn = np.gradient(c, axis=0); tn /= np.linalg.norm(tn, axis=1, keepdims=True); f = np.array([0, -.35, .94]); up = np.cross(f, tn); up /= np.linalg.norm(up, axis=1, keepdims=True); up *= np.sign(up[:, 1:2]); fw = np.cross(tn, up)
		sec = [(-1, 0), (-.5, .9), (.5, .9), (1, 0), (0, -.8)]; Q = np.stack([c + fw * x * .0032 + up * y * .0017 for x, y in sec], 1); q = part(Q.reshape(-1, 3), quads(9, 5, close=True), SHOE, srgb(0xf4f2ee))
		if (q['N'] * np.repeat(up, 5, 0)).reshape(9, 5, 3)[:, 1:3].sum() < 0: q['T'] = q['T'][:, ::-1]; q['N'] = normals(q['P'], q['T'])
		q['uv'][:] = [.5, .135]; q['line'][:] = .35; parts.append(q)
	p = merge(parts)
	# outward winding check for the lofted parts
	P = p['P'].copy(); f = np.clip((P[:, 2] - .062) / .040, 0, 1); f = f * f * (3 - 2 * f); D = np.zeros((len(P), n)); shin = np.clip((P[:, 1] - .060) / .04, 0, 1) * .18 * (P[:, 2] < .03)
	P[:, 2] += 0; D[:, rig.i(f'toe{side}')] = f * (1 - np.clip((P[:, 1] - .05) / .03, 0, 1)); D[:, rig.i(f'foot{side}')] = 1 - D[:, rig.i(f'toe{side}')] - shin; D[:, rig.i(f'lowerLeg{side}')] = shin
	P[:, 0] = P[:, 0] * sgn + ax; p['P'] = P; p['D'] = D; p['N'][:, 0] *= sgn
	if sgn < 0: p['T'] = p['T'][:, ::-1]
	return p
