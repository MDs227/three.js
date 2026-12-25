"""Face: opaque skin / eyes / mouth, alpha overlays (iris, lashes, brows) and the morph targets the game uses."""
import numpy as np
from vrm import compact
from geo import *

MORPHS = ['EYE_Close', 'EYE_Joy', 'EYE_Sorrow', 'EYE_Surprised', 'BRW_Joy', 'BRW_Fun', 'BRW_Sorrow', 'BRW_Surprised', 'BRW_Angry',
	'MTH_A', 'MTH_I', 'MTH_U', 'MTH_E', 'MTH_O', 'MTH_Up', 'MTH_Fun', 'MTH_Joy', 'MTH_Sorrow', 'MTH_Surprised']
# prim -> (atlas slot, layer); overlays are drawn in this order
OPAQUE = {7: 'skin', 8: 'skin', 0: 'mouth', 1: 'white'}
OVER = [(5, 'iris'), (6, 'glint'), (2, 'line'), (3, 'lash'), (4, 'brow')]


def build(rig, vrm, slots):
	m = vrm.mesh(0); mo = {k.replace('Fcl_', ''): x for k, x in vrm.morphs(0).items()}; names = [n for n in MORPHS if n in mo]

	def grab(k, slot, tint, layer):
		c = compact(m, m['prim'] == k); p = part(c['P'], c['tris'], layer, tint, N=c['N'], uv=place(c['UV'], slots[slot]))
		p['D'] = rig.dense(c['J'], c['W']); p['mo'] = np.stack([mo[n][c['src']] for n in names], 1); return p
	op = merge([grab(k, s, (1, 1, 1), {7: 0, 8: 0, 0: 1, 1: 2}[k]) for k, s in OPAQUE.items()])
	ov = merge([grab(k, s, (1, 1, 1), i) for i, (k, s) in enumerate(OVER)])
	return op, ov, names


def place(uv, r):
	"""map 0..1 (v down, as in the file) into an atlas rectangle (x, y, w, h) in 0..1, v down"""
	return np.stack([r[0] + uv[:, 0] * r[2], r[1] + uv[:, 1] * r[3]], -1)
