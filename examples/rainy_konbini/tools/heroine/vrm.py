"""Minimal VRM 0.x reader (numpy only). Everything is returned in game space: metres, faces +Z, her left is +X."""
import json
import struct
import io
import numpy as np

CT = {5126: np.float32, 5123: np.uint16, 5121: np.uint8, 5125: np.uint32, 5120: np.int8, 5122: np.int16}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class VRM:

	def __init__(self, path, scale=1.0):
		b = open(path, 'rb').read()
		n = struct.unpack('<I', b[12:16])[0]
		self.j = json.loads(b[20:20 + n])
		self.b = b[20 + n + 8:]
		self.scale = scale
		lic = self.j['extensions']['VRM']['meta']['licenseName']
		if lic != 'CC0': raise SystemExit(f'unexpected licence {lic}')
		self.nodes = self.j['nodes']
		self.parent = {}
		for i, nd in enumerate(self.nodes):
			for c in nd.get('children', []): self.parent[c] = i
		self.index = {nd['name']: i for i, nd in enumerate(self.nodes)}

	def acc(self, i):
		a = self.j['accessors'][i]
		ct, nc = CT[a['componentType']], NC[a['type']]
		if 'bufferView' in a:
			bv = self.j['bufferViews'][a['bufferView']]
			o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
			arr = np.frombuffer(self.b, ct, count=a['count'] * nc, offset=o).reshape(a['count'], nc).copy()
		else:
			arr = np.zeros((a['count'], nc), ct)
		if 'sparse' in a:
			sp = a['sparse']
			ib = self.j['bufferViews'][sp['indices']['bufferView']]
			vb = self.j['bufferViews'][sp['values']['bufferView']]
			idx = np.frombuffer(self.b, CT[sp['indices']['componentType']], count=sp['count'],
				offset=ib.get('byteOffset', 0) + sp['indices'].get('byteOffset', 0))
			arr[idx] = np.frombuffer(self.b, ct, count=sp['count'] * nc,
				offset=vb.get('byteOffset', 0) + sp['values'].get('byteOffset', 0)).reshape(-1, nc)
		return arr

	def turn(self, v):
		"""file space (faces -Z) -> game space (faces +Z)"""
		return v * np.array([-1, 1, -1], v.dtype)

	def node_pos(self, i):
		if isinstance(i, str): i = self.index[i]
		p = np.zeros(3)
		while True:
			p = p + np.array(self.nodes[i].get('translation', [0, 0, 0]), float)
			if i not in self.parent: break
			i = self.parent[i]
		return self.turn(p) * self.scale

	def mesh(self, mi, prims=None):
		"""merged primitives of one mesh -> dict(P, N, UV, J, W, tris, prim)"""
		m = self.j['meshes'][mi]
		a = m['primitives'][0]['attributes']
		tris, pid = [], []
		for k, p in enumerate(m['primitives']):
			if prims is not None and k not in prims: continue
			t = self.acc(p['indices']).reshape(-1, 3).astype(np.int64)
			tris.append(t); pid.append(np.full(len(t), k))
		joints = [n for n in self.j['skins'][mi]['joints']]
		out = dict(
			P=self.turn(self.acc(a['POSITION']).astype(np.float64)) * self.scale,
			N=self.turn(self.acc(a['NORMAL']).astype(np.float64)),
			UV=self.acc(a['TEXCOORD_0']).astype(np.float64),
			J=np.array(joints)[self.acc(a['JOINTS_0']).astype(np.int64)],  # node indices
			W=self.acc(a['WEIGHTS_0']).astype(np.float64),
			tris=np.concatenate(tris), prim=np.concatenate(pid))
		return out

	def morphs(self, mi):
		m = self.j['meshes'][mi]
		p = m['primitives'][0]
		names = (m.get('extras') or p.get('extras'))['targetNames']
		return {n.split('.')[-1].replace('M_F00_000_00_', ''): self.turn(self.acc(t['POSITION']).astype(np.float64)) * self.scale
			for n, t in zip(names, p['targets'])}

	def image(self, i):
		from PIL import Image
		bv = self.j['bufferViews'][self.j['images'][i]['bufferView']]
		o = bv.get('byteOffset', 0)
		return Image.open(io.BytesIO(self.b[o:o + bv['byteLength']])).convert('RGBA')


def compact(m, keep=None):
	"""drop unused vertices; keep = boolean mask over triangles"""
	t = m['tris'] if keep is None else m['tris'][keep]
	u, inv = np.unique(t.ravel(), return_inverse=True)
	out = {k: m[k][u] for k in m if k not in ('tris', 'prim')}
	out['tris'] = inv.reshape(-1, 3)
	if 'prim' in m: out['prim'] = m['prim'] if keep is None else m['prim'][keep]
	out['src'] = u
	return out
