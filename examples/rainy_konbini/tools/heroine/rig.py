"""Skeleton of the heroine: the VRM humanoid (all rest rotations identity, T-pose) plus half-angle helper joints."""
import numpy as np

SIDES = ('L', 'R')


def humanoid(vrm):
	"""list of (name, parent name, node name)"""
	b = [('hips', None, 'J_Bip_C_Hips'), ('spine', 'hips', 'J_Bip_C_Spine'), ('chest', 'spine', 'J_Bip_C_Chest'),
		('upperChest', 'chest', 'J_Bip_C_UpperChest'), ('neck', 'upperChest', 'J_Bip_C_Neck'), ('head', 'neck', 'J_Bip_C_Head')]
	for s in SIDES:
		b.append((f'eye{s}', 'head', f'J_Adj_{s}_FaceEye'))
	for s in SIDES:
		b += [(f'shoulder{s}', 'upperChest', f'J_Bip_{s}_Shoulder'), (f'upperArm{s}', f'shoulder{s}', f'J_Bip_{s}_UpperArm'),
			(f'lowerArm{s}', f'upperArm{s}', f'J_Bip_{s}_LowerArm'), (f'hand{s}', f'lowerArm{s}', f'J_Bip_{s}_Hand')]
		for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Little'):
			for k in (1, 2, 3):
				b.append((f'{f.lower()}{k}{s}', f'hand{s}' if k == 1 else f'{f.lower()}{k - 1}{s}', f'J_Bip_{s}_{f}{k}'))
	for s in SIDES:
		b += [(f'upperLeg{s}', 'hips', f'J_Bip_{s}_UpperLeg'), (f'lowerLeg{s}', f'upperLeg{s}', f'J_Bip_{s}_LowerLeg'),
			(f'foot{s}', f'lowerLeg{s}', f'J_Bip_{s}_Foot'), (f'toe{s}', f'foot{s}', f'J_Bip_{s}_ToeBase')]
	return b


class Rig:

	def __init__(self, vrm):
		self.names, self.parents, self.pos, self.nodes = [], [], [], {}
		for name, parent, node in humanoid(vrm):
			self.add(name, parent, vrm.node_pos(node)); self.nodes[vrm.index[node]] = name
		# helper joints: world rotation = slerp(a, b, t) at the position of joint `at`
		self.helpers = []
		for s in SIDES:
			for h, a, bb, at, t in ((f'elbow{s}', f'upperArm{s}', f'lowerArm{s}', f'lowerArm{s}', .5),
				(f'knee{s}', f'upperLeg{s}', f'lowerLeg{s}', f'lowerLeg{s}', .5),
				(f'armpit{s}', f'shoulder{s}', f'upperArm{s}', f'upperArm{s}', .5),
				(f'groin{s}', 'hips', f'upperLeg{s}', f'upperLeg{s}', .5),
				(f'wrist{s}', f'lowerArm{s}', f'hand{s}', f'hand{s}', .5)):
				self.add(h, a, self.p(at)); self.helpers.append((h, a, bb, t))
		self.vrm = vrm

	def add(self, name, parent, pos):
		self.names.append(name); self.parents.append(-1 if parent is None else self.names.index(parent)); self.pos.append(np.asarray(pos, float))
		return len(self.names) - 1

	def i(self, name): return self.names.index(name)
	def p(self, name): return self.pos[self.i(name)]

	def map_node(self, n):
		"""VRM node -> nearest kept bone index"""
		while n not in self.nodes:
			if n not in self.vrm.parent: return 0
			n = self.vrm.parent[n]
		return self.i(self.nodes[n])

	def dense(self, J, W):
		"""(n,4) node indices + weights -> dense (n, bones)"""
		out = np.zeros((len(J), len(self.names)))
		cache = {n: self.map_node(n) for n in np.unique(J)}
		for k in range(4):
			np.add.at(out, (np.arange(len(J)), [cache[n] for n in J[:, k]]), W[:, k])
		s = out.sum(1, keepdims=True)
		return out / np.where(s == 0, 1, s)

	def split(self, D, which=None):
		"""route the blend across bent joints through the half-angle helpers (keeps volume at elbows, knees, ...)"""
		D = D.copy()
		for h, a, b, t in self.helpers:
			if which and not any(h.startswith(w) for w in which): continue
			ia, ib, ih = self.i(a), self.i(b), self.i(h)
			tot = D[:, ia] + D[:, ib]
			f = np.where(tot > 1e-6, D[:, ib] / np.where(tot > 1e-6, tot, 1), 0)
			D[:, ia] = tot * np.maximum(0, 1 - 2 * f); D[:, ih] += tot * (1 - np.abs(2 * f - 1)); D[:, ib] = tot * np.maximum(0, 2 * f - 1)
		return D


def top4(D):
	idx = np.argsort(-D, axis=1)[:, :4]
	w = np.take_along_axis(D, idx, 1)
	w = w / w.sum(1, keepdims=True)
	q = np.floor(w * 255 + 1e-6).astype(int)
	rest = 255 - q.sum(1)
	q[:, 0] += rest  # exact sum
	idx = np.where(q > 0, idx, 0)
	return idx.astype(np.uint16), q.astype(np.uint8)


# ---- posing (row vectors, 3x4 matrices), used to design garments around a natural stance

def rot(axis, deg):
	a = np.radians(deg); c, s = np.cos(a), np.sin(a); x, y, z = np.asarray(axis, float) / np.linalg.norm(axis); C = 1 - c
	return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def slerp_rot(A, B, t):
	from scipy.spatial.transform import Rotation as R, Slerp
	return Slerp([0, 1], R.from_matrix([A, B]))([t]).as_matrix()[0]


def pose_matrices(rig, local):
	"""local: {bone: 3x3} -> (n,3,4) skinning matrices"""
	n = len(rig.names); Rw = [None] * n; Pw = [None] * n; hs = {h: (a, b, t) for h, a, b, t in rig.helpers}
	for i, name in enumerate(rig.names):
		if name in hs: continue
		pa = rig.parents[i]; L = local.get(name, np.eye(3))
		if pa < 0: Rw[i] = L; Pw[i] = rig.pos[i]
		else: Rw[i] = Rw[pa] @ L; Pw[i] = Pw[pa] + Rw[pa] @ (rig.pos[i] - rig.pos[pa])
	for h, (a, b, t) in hs.items():
		i = rig.i(h); Rw[i] = slerp_rot(Rw[rig.i(a)], Rw[rig.i(b)], t); Pw[i] = Pw[rig.i(b)]
	M = np.zeros((n, 3, 4))
	for i in range(n): M[i, :, :3] = Rw[i]; M[i, :, 3] = Pw[i] - Rw[i] @ rig.pos[i]
	return M


def skin(P, D, M):
	A = np.einsum('vb,bij->vij', D, M)
	return np.einsum('vij,vj->vi', A[:, :, :3], P) + A[:, :, 3]


def unskin(P, D, M):
	A = np.einsum('vb,bij->vij', D, M)
	return np.linalg.solve(A[:, :, :3], (P - A[:, :, 3])[..., None])[..., 0]
