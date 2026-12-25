"""Oversized rib-knit cardigan: one connected quad mesh (body, yoke, sleeves), draped with Blender's cloth solver in a
natural arms-down pose around her body. The result is cached in cardigan.npz; run this file to simulate again."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import rot, pose_matrices, skin

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cardigan.npz')

SEAM, NECK, SIDE, ROWS = 6, 10, 8, 10     # edges: shoulder seam, neckline (front or back), under the arm, armhole height
FRONT = 2 * SEAM + NECK                   # columns of one panel
COLS = 2 * (FRONT + SIDE)                 # columns of the body tube
BODY = 26; BAND = 6                       # rows below the arm, of which rib band
SLV = 40; CUFF = 7; SC = 2 * ROWS + SIDE  # sleeve rows, of which cuff; sleeve columns


def design_pose(rig):
	loc = {}
	for s, k in (('L', 1), ('R', -1)):
		loc[f'shoulder{s}'] = rot([0, 0, 1], -4 * k)
		loc[f'upperArm{s}'] = rot([0, 1, 0], -16 * k) @ rot([0, 0, 1], -42 * k)
		loc[f'lowerArm{s}'] = rot([0, 1, 0], -28 * k)
	return pose_matrices(rig, loc)


def super_ring(th, hx, zb, zf, p=2.35):
	"""soft rectangle: th = 0 at her left side (+X), pi/2 = front"""
	c, s = np.cos(th), np.sin(th)
	r = (np.abs(c) ** p + np.abs(s) ** p) ** (-1 / p)
	cz, hz = (zf + zb) / 2, (zf - zb) / 2
	return np.stack([hx * c * r, cz + hz * s * r], -1)


# height -> half width, back, front of the draped body
PROFILE = np.array([
	[.782, .160, -.097, .092], [.850, .157, -.097, .094], [.885, .169, -.107, .109], [.950, .171, -.106, .119], [1.02, .167, -.101, .126],
	[1.09, .161, -.096, .133], [1.165, .160, -.091, .134], [1.21, .165, -.084, .119], [1.25, .170, -.074, .096], [1.28, .172, -.064, .070], [1.32, .172, -.055, .046]])
# dress form the cloth falls on: her torso without hollows
FORM = np.array([
	[.700, .150, -.080, .080], [.820, .151, -.080, .082], [.880, .143, -.088, .088], [.940, .124, -.080, .104], [1.00, .108, -.066, .110], [1.06, .100, -.062, .114],
	[1.15, .108, -.066, .124], [1.21, .100, -.068, .101], [1.27, .070, -.058, .064]])


def sheet(x, y, front, prof=PROFILE, p=2.35):
	hx, zb, zf = (np.interp(y, prof[:, 0], prof[:, k]) for k in (1, 2, 3))
	return (zf + zb) / 2 + (1 if front else -1) * (zf - zb) / 2 * np.maximum(1e-3, 1 - np.minimum(1, np.abs(x) / hx) ** p) ** (1 / p)


class Pattern:
	"""vertex numbering of the connected mesh"""

	def __init__(self):
		self.n = 0; self.F = []; self.kind = []
		# body rows 0 (hem) .. BODY (arm pit level)
		self.body = np.arange((BODY + 1) * COLS).reshape(BODY + 1, COLS); self.n = self.body.size
		# column order: left side 0..SIDE, front SIDE..SIDE+FRONT, right side, back
		self.cL = np.arange(0, SIDE + 1); self.cF = np.arange(SIDE, SIDE + FRONT + 1)
		self.cR = np.arange(SIDE + FRONT, 2 * SIDE + FRONT + 1); self.cB = np.arange(2 * SIDE + FRONT, COLS + 1) % COLS
		top = self.body[BODY]
		# front panel runs her left -> right, back panel right -> left; both have ROWS rows above the arm pit row
		self.front = np.zeros((ROWS + 1, FRONT + 1), int); self.front[0] = top[self.cF]
		self.front[1:] = self.new(ROWS * (FRONT + 1)).reshape(ROWS, -1)
		self.back = np.zeros((ROWS + 1, FRONT + 1), int); self.back[0] = top[self.cB]
		self.back[1:-1] = self.new((ROWS - 1) * (FRONT + 1)).reshape(ROWS - 1, -1)
		row = np.zeros(FRONT + 1, int)
		row[NECK + SEAM:] = self.front[ROWS, :SEAM + 1][::-1]    # left shoulder seam shared with the front panel
		row[:SEAM + 1] = self.front[ROWS, NECK + SEAM:][::-1]    # right shoulder seam
		row[SEAM + 1:SEAM + NECK] = self.new(NECK - 1)
		self.back[ROWS] = row
		# armhole loops, starting on top of the shoulder and running down the front
		self.loopL = np.concatenate([self.front[::-1, 0][:-1], top[self.cL][::-1][:-1], self.back[:, FRONT][:-1]])
		self.loopR = np.concatenate([self.front[::-1, FRONT][:-1], top[self.cR][:-1], self.back[:, 0][:-1]])
		self.sleeve = {}
		for s, l in (('L', self.loopL), ('R', self.loopR)):
			g = np.zeros((SLV + 1, SC), int); g[0] = l; g[1:] = self.new(SLV * SC).reshape(SLV, SC); self.sleeve[s] = g
		q = lambda a, b, c, d: self.F.append(np.stack([a.ravel(), b.ravel(), c.ravel(), d.ravel()], -1))
		b = self.body; b2 = np.concatenate([b, b[:, :1]], 1); q(b2[:-1, 1:], b2[:-1, :-1], b2[1:, :-1], b2[1:, 1:])
		for p in (self.front, self.back): q(p[:-1, 1:], p[:-1, :-1], p[1:, :-1], p[1:, 1:])
		g = self.sleeve['L']; g2 = np.concatenate([g, g[:, :1]], 1); q(g2[:-1, 1:], g2[1:, 1:], g2[1:, :-1], g2[:-1, :-1])
		g = self.sleeve['R']; g2 = np.concatenate([g, g[:, :1]], 1); q(g2[:-1, :-1], g2[1:, :-1], g2[1:, 1:], g2[:-1, 1:])
		self.F = np.concatenate(self.F)

	def new(self, k):
		r = np.arange(self.n, self.n + k); self.n += k; return r


def resample(P, n):
	d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
	t = np.linspace(0, d[-1], n + 1)
	return np.stack([np.interp(t, d, P[:, k]) for k in range(3)], -1)


def bezier(pts, n=60):
	t = np.linspace(0, 1, n)[:, None]; p = [np.asarray(x, float) for x in pts]
	while len(p) > 1: p = [a * (1 - t) + b * t for a, b in zip(p[:-1], p[1:])]
	return p[0]


def edges(F):
	E = np.concatenate([F[:, [i, (i + 1) % F.shape[1]]] for i in range(F.shape[1])]); return np.unique(np.sort(E, 1), axis=0)


def smooth(X, F, it, lam=.5, mu=None, weight=None):
	from scipy.sparse import coo_matrix
	E = edges(F); n = len(X); A = coo_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(n, n)).tocsr()
	deg = np.maximum(np.asarray(A.sum(1)), 1); w = 1 if weight is None else np.asarray(weight, float)[:, None]
	for _ in range(it):
		X = X + lam * w * (A @ X / deg - X)
		if mu: X = X + mu * w * (A @ X / deg - X)
	return X


class Shape:

	def __init__(self, rig, M):
		self.rig, self.M = rig, M
		self.J = {n: M[rig.i(n), :, :3] @ rig.p(n) + M[rig.i(n), :, 3] for n in rig.names}

	def arm(self, s, side):
		"""centre line of the arm by arc length from the shoulder joint, with a rounded elbow"""
		A, E, W = (self.J[f'{n}{side}'] for n in ('upperArm', 'lowerArm', 'hand'))
		L1, L2 = np.linalg.norm(E - A), np.linalg.norm(W - E); d1, d2 = (E - A) / L1, (W - E) / L2; w = .055
		s = np.asarray(s, float)[:, None]
		out = np.where(s < L1, A + d1 * s, E + d2 * (s - L1))
		t = np.clip((s - (L1 - w)) / (2 * w), 0, 1)
		bez = (1 - t) ** 2 * (E - d1 * w) + 2 * t * (1 - t) * E + t * t * (E + d2 * w)
		return np.where((s > L1 - w) & (s < L1 + w), bez, out), L1 + L2

	def build(self, pat, hem=0.0, slack=0.0, puff=1.0):
		"""hem: how far the band sits below its final place, slack: extra sleeve length"""
		V = np.zeros((pat.n, 3)); J = self.J
		# armhole loops first
		loops = {}
		for side, k in (('L', 1), ('R', -1)):
			A, E = J[f'upperArm{side}'], J[f'lowerArm{side}']; d = (E - A) / np.linalg.norm(E - A)
			up = np.array([0, 1., 0]) - d * d[1]; up /= np.linalg.norm(up); fw = np.array([0, 0, 1.]) - d * d[2]; fw -= up * fw @ up; fw /= np.linalg.norm(fw)
			th = np.arange(SC) / SC * 2 * np.pi
			c = A + d * .030 - up * .015 + fw * .005
			loops[side] = c + np.cos(th)[:, None] * up * .076 + np.sin(th)[:, None] * fw * .078 - d * (np.cos(th - np.pi) * .5 + .5)[:, None] * .02
			V[pat.loopL if side == 'L' else pat.loopR] = loops[side]
		# body rings; the top ring passes under the arms through the loops
		th_front = np.linspace(.42, np.pi - .42, FRONT + 1); th_right = np.linspace(np.pi - .42, np.pi + .42, SIDE + 1)
		th_back = np.linspace(np.pi + .42, 2 * np.pi - .42, FRONT + 1); th_left = np.linspace(-.42, .42, SIDE + 1)
		th = np.concatenate([th_left[:-1], th_front[:-1], th_right[:-1], th_back[:-1]])
		dip = np.where(np.sin(th) > 0, np.exp(-(np.cos(th) / .42) ** 2), 0)  # rows give way to the V-neck
		ytop = 1.165
		yy = np.concatenate([np.linspace(PROFILE[0, 0] - hem, PROFILE[1, 0] - hem, BAND + 1), np.linspace(PROFILE[1, 0] - hem, ytop, BODY - BAND + 1)[1:]])
		yf = np.concatenate([np.linspace(PROFILE[0, 0], PROFILE[1, 0], BAND + 1), np.linspace(PROFILE[1, 0], ytop, BODY - BAND + 1)[1:]])
		for r in range(BODY + 1):
			hx, zb, zf = (np.interp(yf[r], PROFILE[:, 0], PROFILE[:, k]) for k in (1, 2, 3))
			xz = super_ring(th, hx, zb, zf)
			V[pat.body[r]] = np.stack([xz[:, 0], np.full(COLS, yy[r]) - .052 * dip * np.clip((r - 12) / (BODY - 12), 0, 1) ** 1.5, xz[:, 1]], -1)
		ring0 = V[pat.body[BODY]].copy()
		for l, s in ((pat.loopL, 'L'), (pat.loopR, 'R')): V[l] = loops[s]
		ring = V[pat.body[BODY]].copy()  # the rows below follow the arm pits
		for r in range(BODY - 7, BODY):
			w = (r - (BODY - 8)) / 8
			V[pat.body[r]] += (ring - ring0) * w * w
		# neckline: a V in front, close to the shirt collar at the back
		nl, nr = np.array([.056, 1.300, -.012]), np.array([-.056, 1.300, -.012])
		self.vneck = np.array([0, 1.158, .132])
		half = bezier([nl, [.060, 1.268, .060], [.026, 1.196, .118], self.vneck])
		frontneck = resample(np.concatenate([half, (half * [-1, 1, 1])[::-1][1:]]), NECK)
		backneck = resample(bezier([nr, [-.044, 1.300, -.082], [.044, 1.300, -.082], nl]), NECK)
		for side, k in (('L', 1), ('R', -1)):
			a = loops[side][0]; n = nl if side == 'L' else nr
			seam = bezier([a, (a + n) / 2 + [0, .008, .002], n], SEAM + 1)
			if side == 'L': V[pat.front[ROWS, :SEAM + 1]] = seam
			else: V[pat.front[ROWS, NECK + SEAM:]] = seam[::-1]
		V[pat.front[ROWS, SEAM:SEAM + NECK + 1]] = frontneck
		V[pat.back[ROWS, SEAM:SEAM + NECK + 1]] = backneck
		# panels: a flat pattern between their borders, laid over the form; the borders keep their own depth
		for p, front in ((pat.front, True), (pat.back, False)):
			B = V[p]; u = np.linspace(0, 1, FRONT + 1)[None, :, None]; v = np.linspace(0, 1, ROWS + 1)[:, None, None]
			dz = B[..., 2] - sheet(B[..., 0], B[..., 1], front); B = B.copy(); B[..., 2] = 0
			C = (1 - v) * B[:1] + v * B[-1:] + (1 - u) * B[:, :1] + u * B[:, -1:] \
				- ((1 - u) * (1 - v) * B[0, 0] + u * (1 - v) * B[0, -1] + (1 - u) * v * B[-1, 0] + u * v * B[-1, -1])
			U = u[..., 0]; e = lambda q: np.clip(1 - q / .28, 0, 1) ** 2
			top = np.clip((v[..., 0] - .55) / .45, 0, 1) ** 2
			C[..., 2] = sheet(C[..., 0], C[..., 1], front) + (dz[:, :1] * e(U) + dz[:, -1:] * e(1 - U)) * (1 - top) + dz[-1:] * top
			V[p[1:-1, 1:-1]] = C[1:-1, 1:-1]
		# sleeves
		for side in 'LR':
			g = pat.sleeve[side]; k = 1 if side == 'L' else -1
			_, total = self.arm([0], side); total += .018; root = .030; cl = .052
			sl = np.concatenate([np.linspace(root, total - cl, SLV - CUFF + 1), np.linspace(total - cl, total, CUFF + 1)[1:]])
			sl = sl + slack * np.clip((sl - .20) / (total - cl - .20), 0, 1)  # the surplus gathers on the forearm
			C, _ = self.arm(sl, side); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
			u = np.clip((sl - root) / (total + slack - cl - root), 0, 1)
			R = np.interp(u, [0, .18, .5, .8, .93, 1], [.076, .073, .067, .063, .057, .038]); R[SLV - CUFF:] = np.linspace(.0365, .0350, CUFF + 1)
			a = np.arange(SC) / SC * 2 * np.pi
			off = loops[side] - (self.arm([root], side)[0][0])
			for i in range(1, SLV + 1):
				up = np.array([0, 1., 0]) - T[i] * T[i, 1]; up /= np.linalg.norm(up); fw = np.array([0, 0, 1.]) - T[i] * T[i, 2]; fw -= up * (fw @ up); fw /= np.linalg.norm(fw)
				ringp = C[i] + R[i] * (np.cos(a)[:, None] * up + np.sin(a)[:, None] * fw)
				w = np.clip(1 - i / 7, 0, 1) ** 1.5
				V[g[i]] = ringp * (1 - w) + (C[i] + off) * w
		return V


def simulate(rig, body, D, out=CACHE, bend=7.0, slack=.040, hem=.026, frames=110):
	import bpy, time
	M = design_pose(rig); P = skin(body['P'], D, M); pat = Pattern()
	head = D[:, [rig.i('head'), rig.i('neck')]].sum(1)
	arm = D[:, [i for i, n in enumerate(rig.names) if any(k in n for k in ('upperArm', 'lowerArm', 'hand', 'elbow', 'wrist'))]].sum(1)
	T = body['tris']; bt = T[(head[T] < .3).all(1) & ((arm[T] > .3).any(1) | (P[T][:, :, 1].min(1) > 1.20) | ((P[T][:, :, 1].max(1) < .86) & (P[T][:, :, 1].min(1) > .6)))]
	sh = Shape(rig, M)
	V0, V1 = sh.build(pat, hem, slack), sh.build(pat)
	bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene

	def mesh(name, V, F):
		me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in V], [], [tuple(int(i) for i in f) for f in F]); me.update()
		o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
	bo = mesh('body', P, bt); bo.modifiers.new('c', 'COLLISION')
	bo.collision.thickness_outer = .006; bo.collision.thickness_inner = .02; bo.collision.cloth_friction = 6
	th = np.arange(48) / 48 * 2 * np.pi; ys = np.linspace(.80, 1.255, 24)
	fv = np.concatenate([np.stack([(r := super_ring(th, *[np.interp(y, FORM[:, 0], FORM[:, k]) for k in (1, 2, 3)]))[:, 0], np.full(48, y), r[:, 1]], -1) for y in ys])
	ff = [(i * 48 + (j + 1) % 48, i * 48 + j, (i + 1) * 48 + j, (i + 1) * 48 + (j + 1) % 48) for i in range(23) for j in range(48)]
	fo = mesh('form', fv, ff); fo.modifiers.new('c', 'COLLISION'); fo.collision.thickness_outer = .004; fo.collision.thickness_inner = .03; fo.collision.cloth_friction = 6
	o = mesh('cardigan', V0, pat.F)
	o.shape_key_add(name='Basis'); k = o.shape_key_add(name='fin'); k.data.foreach_set('co', V1.ravel())
	k.value = 0; k.keyframe_insert('value', frame=1); k.value = 1; k.keyframe_insert('value', frame=36)
	pin = np.zeros(pat.n)
	pin[pat.body[:BAND + 1]] = 1; pin[pat.body[BAND + 1]] = .5
	pin[pat.front[ROWS, SEAM:SEAM + NECK + 1]] = 1; pin[pat.back[ROWS, SEAM:SEAM + NECK + 1]] = 1
	pin[pat.front[ROWS, :SEAM]] = .35; pin[pat.front[ROWS, SEAM + NECK + 1:]] = .35
	for s in 'LR': pin[pat.sleeve[s][SLV - CUFF:]] = 1
	vg = o.vertex_groups.new(name='pin')
	for w in np.unique(pin[pin > 0]): vg.add(np.nonzero(pin == w)[0].tolist(), float(w), 'REPLACE')
	c = o.modifiers.new('cloth', 'CLOTH'); cs = c.settings
	cs.quality = 12; cs.mass = .35; cs.tension_stiffness = 18; cs.compression_stiffness = 12; cs.shear_stiffness = 6; cs.bending_stiffness = bend
	cs.tension_damping = 8; cs.compression_damping = 8; cs.shear_damping = 8; cs.bending_damping = .6; cs.air_damping = 1.5
	cs.shrink_min = -.02; cs.vertex_group_mass = 'pin'; cs.pin_stiffness = 3
	cc = c.collision_settings; cc.use_collision = True; cc.distance_min = .006; cc.collision_quality = 4
	cc.use_self_collision = True; cc.self_distance_min = .004; cc.self_friction = 4
	c.point_cache.frame_start = 1; c.point_cache.frame_end = frames; sc.frame_end = frames
	t = time.time()
	for f in range(1, frames + 1): sc.frame_set(f)
	me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); X = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', X); X = X.reshape(-1, 3)
	if np.isnan(X).any(): raise SystemExit('cloth simulation diverged')
	np.savez_compressed(out, X=X.astype(np.float32), V1=V1.astype(np.float32))
	print(f'cardigan: {len(X)} verts, {len(pat.F)} quads, simulated in {time.time() - t:.0f} s')
	return X


if __name__ == '__main__':
	from vrm import VRM, compact
	from rig import Rig
	v = VRM(sys.argv[1], .965); r = Rig(v); b = compact(v.mesh(1, [0, 2])); D = r.dense(b['J'], b['W'])
	simulate(r, b, D, *sys.argv[2:3])
