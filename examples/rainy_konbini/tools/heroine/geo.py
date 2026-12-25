"""Mesh parts: small dict-of-arrays helpers shared by the clothing, shoe and hair builders."""
import numpy as np

# material ids used by the runtime shader (js/heroine_shade.js)
SKIN, KNIT, WOOL, SOCK, SHIRT, SHOE, SOLE, SILK, SHORTS, BUTTON = range(10)


def srgb(h):
	return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255


def part(P, T, mat, tint=(1, 1, 1), **k):
	n = len(P); P = np.asarray(P, float)
	p = dict(P=P, T=np.asarray(T, int), mat=np.full(n, mat), tint=np.tile(np.asarray(tint, float), (n, 1)), uv=np.zeros((n, 2)), duv=np.zeros((n, 2)),
		ao=np.ones(n), loose=np.zeros(n), line=np.ones(n), D=None)
	for a, v in k.items(): p[a] = np.asarray(v, float)
	if 'N' not in p: p['N'] = normals(p['P'], p['T'])
	return p


def normals(P, T, weld=True):
	N = np.zeros_like(P); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
	for k in range(3): np.add.at(N, T[:, k], f)
	if weld:
		_, inv = np.unique(np.round(P * 2e4).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel()
		S = np.zeros((inv.max() + 1, 3)); np.add.at(S, inv, N); N = S[inv]
	return N / np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True))


def quads(rows, cols, close=False, flip=False, base=0):
	"""triangles of a (rows x cols) vertex grid"""
	i = np.arange(rows - 1)[:, None]; j = np.arange(cols if close else cols - 1)[None]; j2 = (j + 1) % cols
	a, b, c, d = (base + x for x in (i * cols + j, i * cols + j2, (i + 1) * cols + j2, (i + 1) * cols + j))
	q = np.stack([a, b, c, a, c, d], -1).reshape(-1, 3)
	return q[:, ::-1] if flip else q


def tri(F):
	return np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])


def merge(parts):
	out = {}
	keys = [k for k in parts[0] if k != 'T']; off = 0; T = []
	for p in parts: T.append(p['T'] + off); off += len(p['P'])
	for k in keys: out[k] = None if parts[0][k] is None else np.concatenate([p[k] for p in parts])
	out['T'] = np.concatenate(T); return out


def take(p, keep):
	"""keep = boolean triangle mask; drops unused vertices"""
	T = p['T'][keep]; u, inv = np.unique(T.ravel(), return_inverse=True)
	return {**{k: v[u] for k, v in p.items() if k != 'T'}, 'T': inv.reshape(-1, 3)}


def cut(p, d):
	"""split triangles where the per-vertex scalar d changes sign; returns the part with new vertices on the cut and their d = 0"""
	T = p['T']; s = d > 0; mixed = s[T].any(1) & ~s[T].all(1)
	keys = [k for k in p if k != 'T']; new = {k: [] for k in keys}; cache = {}; out = [T[~mixed]]; base = len(p['P']); add = []

	def mid(a, b):
		a, b = (a, b) if a < b else (b, a)
		if (a, b) not in cache:
			t = d[a] / (d[a] - d[b]); cache[(a, b)] = base + len(cache)
			for k in keys: new[k].append(p[k][a] if k == 'mat' else p[k][a] * (1 - t) + p[k][b] * t)
		return cache[(a, b)]
	for a, b, c in T[mixed]:
		while not (s[a] != s[b] and s[a] != s[c]): a, b, c = b, c, a
		ab, ac = mid(a, b), mid(a, c); add += [[a, ab, ac], [ab, b, c], [ab, c, ac]]
	q = {k: np.concatenate([p[k], np.array(new[k]).reshape(-1, *p[k].shape[1:])]) if cache else p[k] for k in keys}
	q['T'] = np.concatenate(out + ([np.array(add)] if add else [])); q['N'] = q['N'] / np.maximum(1e-9, np.linalg.norm(q['N'], axis=1, keepdims=True))
	return q, np.concatenate([d, np.zeros(len(cache))])


def ao(P, N, occ, dist=.10, rays=48, seed=1, lift=.0025):
	"""ambient occlusion (1 = open) of points against occluder triangle soups [(P, T), ...]"""
	import bpy  # provides mathutils
	from mathutils.bvhtree import BVHTree
	from mathutils import Vector
	V, F, o = [], [], 0
	for p, t in occ: V += [tuple(x) for x in p]; F += [tuple(int(i) + o for i in x) for x in t]; o += len(p)
	tree = BVHTree.FromPolygons(V, F); r = np.random.default_rng(seed)
	u, v = (np.arange(rays) + .5) / rays, (np.arange(rays) * .61803398875) % 1
	z = np.sqrt(1 - u * .96); s = np.sqrt(1 - z * z); L = np.stack([s * np.cos(6.28318 * v), s * np.sin(6.28318 * v), z], -1)
	out = np.zeros(len(P))
	for i in range(len(P)):
		n = N[i]; a = np.array([0, 1., 0]) if abs(n[1]) < .9 else np.array([1., 0, 0]); t = np.cross(a, n); t /= np.linalg.norm(t); b = np.cross(n, t)
		W = L[:, :1] * t + L[:, 1:2] * b + L[:, 2:] * n; o = Vector(P[i] + n * lift); h = 0.
		for w in W:
			hit = tree.ray_cast(o, Vector(w), dist)
			if hit[0] is not None: h += 1 - (hit[3] / dist) ** 1.5
		out[i] = 1 - h / rays
	return out
