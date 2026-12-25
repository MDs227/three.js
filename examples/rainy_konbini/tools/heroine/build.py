"""Builds assets/heroine.bin (geometry, skeleton, gait tables, textures) from the CC0 VRoid sample "Sendagaya Shino".

    SP/bl/bin/python tools/heroine/build.py <path to Sendagaya_Shino.vrm> [out.bin]

Needs numpy, scipy, Pillow and bpy (Blender as a module; used for ambient occlusion and, when cardigan.npz has to be
simulated again, for the cloth solver: python tools/heroine/cardigan.py <vrm>). Takes about a minute.
"""
import os, sys, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from vrm import VRM, compact
from rig import Rig, top4
import garment as G, shoes, hair, face, gait, textures as X
from geo import *
from pack import Pack

SCALE = .965


def body_uv(p):
	"""source UVs -> atlas; plain coloured materials sample the white patch"""
	S = X.norm(X.BODY_SLOT, X.BODY); uv = p['uv']; m = p['mat']; w = S['white']; out = np.tile([w[0] + w[2] / 2, w[1] + w[3] / 2], (len(uv), 1))
	put = lambda sel, slot, src=(0, 0, 1, 1): out.__setitem__(sel, face.place(np.clip((uv[sel] - np.array(src[:2])) / np.array(src[2:]), 0, 1), S[slot]))
	put(m == SKIN, 'skin'); put(m == SHOE, 'shoe'); put(m == SILK, 'bow')
	col = (uv[:, 0] > .325) & (uv[:, 0] < .675) & (uv[:, 1] < .245); put((m == SHIRT) & col, 'collar', X.COLLAR_SRC); put((m == SHIRT) & ~col, 'blouse', X.BLOUSE_SRC); return out


def pad(p, nb):
	D = p['D']; p['D'] = np.concatenate([D, np.zeros((len(D), nb - D.shape[1]))], 1) if D.shape[1] < nb else D[:, :nb]; return p


def check(p, lo, hi, name):
	if (p['P'] < lo).any() or (p['P'] > hi).any(): raise SystemExit(f'{name}: outside the quantisation box {p["P"].min(0)} {p["P"].max(0)}')


def order(T, n):
	"""vertex order of first use: neighbours in the file compress better and hit the vertex cache"""
	u, first = np.unique(T.ravel(), return_index=True); o = u[np.argsort(first)]; inv = np.zeros(n, int); inv[o] = np.arange(len(o)); return o, inv[T]


def mesh(pk, name, p, lo, hi, extra):
	"""common streams: index, position, normal, uv, bones, weights"""
	check(p, lo, hi, name); o, T = order(p['T'], len(p['P'])); q = {k: (v[o] if isinstance(v, np.ndarray) and k != 'T' else v) for k, v in p.items()}
	pk.array(f'{name}.i', T.reshape(-1, 1), 'u16', True); pk.array(f'{name}.p', q['P'], 'q16', True, lo, hi)
	pk.array(f'{name}.n', np.round(np.clip(q['N'], -1, 1) * 127), 'i8', True); pk.array(f'{name}.t', q['uv'], 'q16', True, 0, 1)
	j, w = top4(q['D']); pk.array(f'{name}.j', j, 'u16', True); pk.array(f'{name}.w', w, 'u8', True)
	for k, (kind, f) in extra.items(): pk.array(f'{name}.{k}', f(q), kind, kind != 'f32')
	line = q['line'][T].max(1) > .02; pk.head.setdefault('outline', {})[name] = int(line.sum())
	print(f'{name:6s} {len(o):6d} verts {len(T):6d} tris, outline {line.sum()}'); return q, T


def torso(card):
	"""cross section of the knit at rest, for the hair to lie on: [height, half width, back, front]"""
	P = card['P']; out = []
	for y in np.arange(.80, 1.331, .035):
		q = P[(np.abs(P[:, 1] - y) < .020) & (np.abs(P[:, 0]) < np.interp(y, [1.10, 1.20, 1.30], [.30, .125, .10]))]
		if len(q) > 8: out.append([y, np.percentile(np.abs(q[:, 0]), 96), q[:, 2].min(), q[:, 2].max()])
	return np.round(out, 4).tolist()


def build(path, out):
	t0 = time.time(); v = VRM(path, SCALE); rig = Rig(v); nb = len(rig.names); pk = Pack()
	grab = lambda pr: (lambda m: (m, rig.dense(m['J'], m['W'])))(compact(v.mesh(1, pr)))
	b, D = grab([0, 2]); sk, Ds = grab([0]); ft, Df = grab([0, 1]); tp, Dt = grab([4]); bw, Db = grab([5])
	first_skirt = nb; first_hair = nb + G.SKIRT_CHAINS * G.SKIRT_JOINTS
	# --- clothes and body
	card = G.hem_follows(G.cardigan(rig, b, D), first_hair, first_skirt); bow = part(bw['P'], bw['tris'], SILK, N=bw['N'], uv=bw['UV']); bow['D'] = Db
	parts = [card, G.skirt(first_hair, first_skirt), G.shorts(rig, sk, Ds), *G.legs(rig, ft, Df), G.hands(rig, b, D), G.neck(rig, sk, Ds), G.shirt(rig, tp, Dt), bow, *(shoes.sneaker(rig, s) for s in 'LR')]
	for p in parts: p['uv'] = body_uv(p); pad(p, first_hair)
	B = merge(parts); lo, hi = np.array([-.72, -.02, -.34]), np.array([.72, 1.64, .34]); u8 = lambda a: np.round(np.clip(a, 0, 1) * 255)
	mesh(pk, 'body', B, lo, hi, {
		'm': ('u8', lambda q: q['mat']), 'c': ('u8', lambda q: u8(q['tint'])), 'f': ('u8', lambda q: u8(np.stack([q['ao'], q['loose'], q['line']], -1))), 'd': ('q16', lambda q: q['duv'])})
	# --- hair
	occ = [(b['P'], b['tris'])]; H, chains, nh = hair.build(rig, v, first_hair, occ); H['uv'] = np.clip(H['uv'], 0, 1)
	mesh(pk, 'hair', H, lo, hi, {
		'f': ('u8', lambda q: u8(np.stack([q['ao'], q['v'], q['free'], q['line']], -1))), 'k': ('u8', lambda q: np.stack([q['kind'], np.round(q['tone'] * 255)], -1)), 'g': ('i8', lambda q: np.round(np.clip(q['tan'], -1, 1) * 127))})
	# --- face
	op, ov, names = face.build(rig, v, X.norm(X.FACE_SLOT, X.FACE)); m = max(np.abs(op['mo']).max(), np.abs(ov['mo']).max())
	for n, p in (('face', op), ('over', ov)): mesh(pk, n, p, lo, hi, {'m': ('u8', lambda q: q['mat']), 'f': ('u8', lambda q: u8(np.stack([q['ao'], q['line']], -1))), 'mo': ('i16', lambda q: np.round(q['mo'].reshape(len(q['P']), -1) / m * 32767))})
	# --- images
	size = {}
	for n, im, q in (('body', X.body_atlas(v), 86), ('face', X.face_atlas(v), 90), ('hair', X.hair_map(v), 82), ('detail', X.detail_tile(), 90)):
		d = X.webp(im, q); size[n] = len(d); pk.image(n, d, *im.size)
	# --- skeleton, simulation chains, gait
	r5 = lambda a: np.round(np.asarray(a, float), 5).tolist(); gait.LEG.update({k: float(x) for k, x in gait.measure(rig).items()})
	pk.head.update(bones=dict(names=rig.names, parents=[int(i) for i in rig.parents], pos=r5(rig.pos), helpers=[[rig.i(h), rig.i(a), rig.i(c), t] for h, a, c, t in rig.helpers]),
		skirt=dict(first=first_skirt, chains=G.SKIRT_CHAINS, joints=G.SKIRT_JOINTS, J=r5(G.skirt_chains())),
		hair=dict(first=first_hair, chains=[dict(k=int(c['kind']), first=int(c['first']), n=int(c['n']), J=r5(c['J'])) for c in chains], links=[[int(a), int(c)] for a, c in hair.links(chains)]),
		torso=torso(card), morphs=names, morphScale=round(float(m), 6), leg=gait.LEG, gait=gait.tables(), count=nh)
	total, packed, imgs = pk.write(out)
	print(f'bones {nh} (skirt {G.SKIRT_CHAINS * G.SKIRT_JOINTS}, hair {nh - first_hair} in {len(chains)} chains), morphs {len(names)}')
	print(f'{out}: {total / 1024:.0f} KB = data {packed / 1024:.0f} + images {imgs / 1024:.0f} ({", ".join(f"{k} {n // 1024}" for k, n in size.items())}), {time.time() - t0:.0f} s')


if __name__ == '__main__':
	if len(sys.argv) < 2: raise SystemExit(__doc__)
	build(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '../../assets/heroine.bin'))
