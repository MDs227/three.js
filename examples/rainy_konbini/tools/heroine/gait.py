"""Gait design for the heroine: three key speeds, one leg, one cycle (phase 0 = that foot's initial contact).

The curves are authored from textbook sagittal joint angles (walking / running) and then made physically
consistent with her proportions: while a foot is planted it travels backwards at exactly the ground speed and
rolls heel -> flat -> ball -> toe tip, in flight the pelvis follows a ballistic arc, and the swing foot joins both
ends with matching position and velocity. The runtime only sees the resulting periodic tables.
"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator

N = 48  # samples per cycle

# leg geometry (metres, already scaled); filled in by build_heroine from the rig
LEG = dict(thigh=0.3534, shank=0.4108, ankle_h=0.1013, heel=0.050, ball=0.1066, toe=0.075, toe_h=0.0390, hip_h=0.8640)


def periodic(keys, phase, kind='cubic'):
	k = np.array(sorted(keys.items()), float)
	x, y = k[:, 0] / 100, k[:, 1]
	if x[-1] < 1: x, y = np.append(x, 1.0), np.append(y, y[0])
	if kind == 'pchip':
		xx = np.concatenate([x[:-1] - 1, x[:-1], x + 1]); yy = np.concatenate([y[:-1], y[:-1], y])
		return PchipInterpolator(xx, yy)(phase % 1)
	return CubicSpline(x, y, bc_type='periodic')(phase % 1)


# reference joint angles in degrees vs % cycle: thigh from vertical (forward +), knee flexion +, ankle dorsiflexion +
REF = dict(
	walk=dict(
		hip={0: 25, 10: 20, 20: 11, 30: 1, 40: -8, 50: -15, 55: -15.5, 62: -8, 70: 8, 80: 22, 88: 27, 95: 27},
		knee={0: 5, 7: 13, 14: 17, 22: 14, 32: 8, 40: 7, 48: 13, 56: 28, 62: 42, 70: 60, 75: 62, 82: 47, 90: 20, 96: 6},
		ankle={0: 0, 4: -4, 8: -5, 15: 1, 30: 7, 44: 11, 50: 8, 56: -5, 62: -17, 66: -17, 73: -6, 82: 2, 92: 2}),
	jog=dict(
		hip={0: 27, 10: 19, 20: 3, 28: -13, 34: -21, 40: -23, 50: -10, 60: 13, 70: 33, 80: 45, 87: 46, 94: 37},
		knee={0: 17, 5: 27, 12: 40, 17: 42, 25: 30, 32: 14, 40: 30, 50: 72, 60: 111, 67: 118, 75: 103, 85: 60, 93: 25, 97: 16},
		ankle={0: 3, 8: 15, 16: 21, 25: 10, 32: -16, 38: -23, 46: -15, 55: -5, 70: 3, 85: 5}),
	sprint=dict(
		hip={0: 32, 5: 27, 12: 14, 20: -10, 27: -26, 33: -30, 40: -23, 50: 2, 60: 32, 70: 56, 78: 66, 88: 57, 95: 42},
		knee={0: 24, 6: 36, 12: 43, 18: 36, 27: 14, 33: 26, 40: 58, 50: 106, 58: 127, 64: 129, 72: 111, 82: 69, 92: 33, 97: 24},
		ankle={0: -6, 7: 12, 12: 18, 20: 0, 27: -22, 33: -28, 41: -18, 52: -7, 70: 2, 90: 1, 96: -4}),
)

GAITS = dict(
	# speed, cycles per second, duty factor, foot pitch during stance (deg, + = toe up) vs % of stance,
	# drop: hip height below standing at contact, bob: walk amplitude / run compression below that, z0: contact ahead of the hip
	walk=dict(v=1.5, f=1.17, vz=(1, 0.6), duty=0.62, pitch={0: 20, 6: 13, 14: 1, 20: 0, 50: 0, 60: -4, 72: -14, 85: -35, 100: -61},
		drop=0.026, bob=0.022, z0=0.325, low=0.045),
	jog=dict(v=3.4, f=1.50, vz=(0.55, 0.45), duty=0.32, pitch={0: 10, 10: 2, 17: 0, 44: 0, 56: -5, 72: -22, 86: -42, 100: -62},
		drop=0.036, bob=0.034, z0=0.232, low=0.44),
	sprint=dict(v=5.6, f=1.95, vz=(0.5, 0.45), duty=0.272, pitch={0: 1, 10: 0, 34: 0, 48: -7, 66: -26, 82: -46, 100: -66},
		drop=0.054, bob=0.022, z0=0.245, low=0.44),
)


REF['slow'] = dict(hip={k: v * .62 + 1.5 for k, v in REF['walk']['hip'].items()}, knee={k: 5 + (v - 5) * .78 for k, v in REF['walk']['knee'].items()}, ankle={k: v * .7 for k, v in REF['walk']['ankle'].items()})
GAITS['slow'] = dict(v=0.7, f=0.86, vz=(1, 0.6), duty=0.66, pitch={0: 11, 6: 7, 14: 0, 20: 0, 56: 0, 66: -3, 76: -10, 87: -24, 100: -44}, drop=0.016, bob=0.012, z0=0.205, low=0.045)
KEYS = ('slow', 'walk', 'jog', 'sprint')


def measure(rig):
	d = lambda a, b: np.linalg.norm(rig.p(a) - rig.p(b)); return dict(thigh=d('upperLegL', 'lowerLegL'), shank=d('lowerLegL', 'footL'), ankle_h=rig.p('footL')[1], hip_h=rig.p('upperLegL')[1])


def tables(n=64):
	"""per key gait: speed, duty, stance travel, contact offset and three curves over a warped phase (stance = 0 .. .5,
	swing = .5 .. 1): ankle z ahead of the hip joint, ankle height, foot pitch; hip height over the plain phase"""
	out = []
	for k in KEYS:
		D = design(k); M = len(D['ph']); d = D['g']['duty']; w = np.arange(n) / n; ph = np.where(w < .5, w * 2 * d, d + (w * 2 - 1) * (1 - d))
		at = lambda a: np.interp(ph * M, np.arange(M + 1), np.append(a, a[0]))
		out.append(dict(v=D['g']['v'], duty=d, travel=round(float(D['travel']), 5), z0=D['g']['z0'], z=np.round(at(D['az']), 4).tolist(), y=np.round(at(D['ay']), 4).tolist(),
			p=np.round(at(D['pitch']), 2).tolist(), h=np.round(D['hy'][::M // 48], 4).tolist()))
	return out


def stance_ankle(F, pitch, L=LEG):
	"""ankle position (z, y) for a foot whose flat reference point is F (ankle projected to the ground)."""
	a = np.radians(pitch)
	z = np.empty_like(a); y = np.empty_like(a)
	for i, p in enumerate(a):
		if p >= 0:  # pivot on the heel
			pz, vz, vy = -L['heel'], L['heel'], L['ankle_h']
			b = -p
			z[i] = F[i] + pz + vz * np.cos(b) + vy * np.sin(b); y[i] = vy * np.cos(b) - vz * np.sin(b)
		else:  # the toes stay flat and bend at their joint; past 48 deg the whole foot turns over the tip
			o = max(0.0, -p - np.radians(48)); b = -p; vy = L['ankle_h'] - L['toe_h']
			jz = L['ball'] + L['toe'] * (1 - np.cos(o)) + L['toe_h'] * np.sin(o); jy = L['toe_h'] * np.cos(o) + L['toe'] * np.sin(o)
			z[i] = F[i] + jz - L['ball'] * np.cos(b) + vy * np.sin(b); y[i] = jy + vy * np.cos(b) + L['ball'] * np.sin(b)
	return z, y


def ik(hz, hy, az, ay, L=LEG):
	dz, dy = az - hz, ay - hy
	d = np.sqrt(dz * dz + dy * dy); l1, l2 = L['thigh'], L['shank']
	dc = np.minimum(d, (l1 + l2) * 0.9995)
	k = np.arccos(np.clip((l1 * l1 + l2 * l2 - dc * dc) / (2 * l1 * l2), -1, 1))
	a = np.arccos(np.clip((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1, 1))
	return np.degrees(np.arctan2(dz, -dy) + a), 180 - np.degrees(k), d / (l1 + l2)


def fk(hz, hy, hip, knee, L=LEG):
	h = np.radians(hip); s = np.radians(hip - knee)
	kz, ky = hz + L['thigh'] * np.sin(h), hy - L['thigh'] * np.cos(h)
	return kz, ky, kz + L['shank'] * np.sin(s), ky - L['shank'] * np.cos(s)


def pelvis_y(g, ph, L=LEG):
	"""height of the hip joints over the ground, period 0.5"""
	base = L['hip_h'] - g['drop']; T = 1 / g['f']; d = g['duty']; q = ph % 0.5
	if d > 0.5:  # walk: inverted pendulum, lowest shortly after contact
		return base + g['bob'] * -np.cos(4 * np.pi * (q - g['low']))
	# run: ballistic flight between toe-off and next contact, smooth compression in stance
	tf = (0.5 - d) * T; vto = 9.81 * tf / 2
	ts = d * T
	# stance: quartic-ish spring compression that matches +-vto at its ends
	low = g['low'] * d
	x = np.array([0, low, d]); depth = g['bob']
	y = np.array([0, -depth, 0]);
	cs = CubicSpline(x * T, y, bc_type=((1, -vto), (1, vto)))
	t = (q - d) * T
	out = np.where(q < d, cs(np.minimum(q, d) * T), vto * t - 0.5 * 9.81 * t * t)
	return base + out


def design(name, L=LEG):
	g = GAITS[name]; ref = REF[name]
	M = 480  # dense
	ph = np.arange(M) / M; d = g['duty']; T = 1 / g['f']
	travel = g['v'] * d * T
	z0 = g['z0']  # flat reference point under the ankle at contact, relative to the hip
	hy = pelvis_y(g, ph, L); hz = np.zeros(M)
	st = ph < d
	s = ph / d
	pitch = np.where(st, PchipInterpolator(*np.array(sorted(g['pitch'].items()), float).T * np.array([[.01], [1]]))(np.clip(s, 0, 1)), 0)
	F = z0 - g['v'] * ph * T
	az, ay = stance_ankle(F, pitch, L)
	hip, knee, ext = ik(hz, hy, az, ay, L)
	# swing: the reference leg pose gives a natural ankle path; cubic offsets make position and velocity meet the stance
	rh, rk, ra = (periodic(ref[k], ph) for k in ('hip', 'knee', 'ankle'))
	_, _, rz, ry = fk(hz, hy, rh, rk, L)
	i1 = int(np.floor(d * M))  # last stance sample
	sw = np.arange(i1, M + 1); u = (sw - i1) / (M - i1); n = M - i1
	h00 = 2 * u**3 - 3 * u**2 + 1; h01 = 1 - h00
	h10 = u * (1 - u)**3; h11 = -(1 - u) * u**3
	def join(a, r, gain=(1, 1)):
		r2 = np.append(r[i1:], r[0]); a0, a1 = a[i1], a[0]
		va0 = (a[i1] - a[i1 - 1]) * n; va1 = (a[1] - a[0]) * n
		vr0 = (r2[1] - r2[0]) * n; vr1 = (r2[-1] - r2[-2]) * n
		return r2 + (a0 - r2[0]) * h00 + (a1 - r2[-1]) * h01 + (va0 - vr0) * h10 * gain[0] + (va1 - vr1) * h11 * gain[1]
	az2, ay2, p_all = az.copy(), ay.copy(), pitch.copy()
	az2[i1:] = join(az, rz, g['vz'])[:-1]; ay2[i1:] = join(ay, ry, (1, 0.6))[:-1]
	p_all[i1:] = join(pitch, rh - rk + ra, (0.6, 1))[:-1]
	# never quite lock the knee: pull over-reaching ankles softly back towards the hip
	dz, dy = az2 - hz, ay2 - hy; dist = np.hypot(dz, dy); lim = (L['thigh'] + L['shank']) * 0.990; k = 0.012
	soft = lim - k * np.log1p(np.exp((lim - dist) / k)); soft = np.minimum(dist, soft + 0 * dist) if False else np.where(dist > lim - 6 * k, lim - k * np.log1p(np.exp(np.clip((lim - dist) / k, -50, 50))), dist)
	r = np.where(st, 1.0, soft / dist); az2 = hz + dz * r; ay2 = hy + dy * r
	out_h, out_k, ext = ik(hz, hy, az2, ay2, L)
	kz, ky, az2, ay2 = fk(hz, hy, out_h, out_k, L)
	return dict(g=g, ph=ph, hip=out_h, knee=out_k, pitch=p_all, ankle=p_all - out_h + out_k, hy=hy, kz=kz, ky=ky, az=az2, ay=ay2,
		ref=(rh, rk, ra), ext=ext, st=st, F=F, travel=travel)


def sole_points(az, ay, pitch, L=LEG):
	b = np.radians(pitch)
	def pt(z, y): return az + z * np.cos(b) - y * np.sin(b), ay + z * np.sin(b) + y * np.cos(b)
	return pt(-L['heel'], -L['ankle_h']), pt(L['ball'], -L['ankle_h'])


if __name__ == '__main__':
	import sys
	import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
	fig, ax = plt.subplots(3, 6, figsize=(22, 10))
	for r, n in enumerate(GAITS):
		D = design(n); ph = D['ph'] * 100
		for c, (k, rr) in enumerate(zip(('hip', 'knee', 'ankle'), D['ref'])):
			ax[r, c].plot(ph, D[k], 'b', ph, rr, 'r--'); ax[r, c].axvline(D['g']['duty'] * 100, color='gray'); ax[r, c].set_title(f'{n} {k}'); ax[r, c].grid(alpha=.3)
		ax[r, 3].plot(ph, D['pitch']); ax[r, 3].set_title('foot pitch'); ax[r, 3].grid(alpha=.3)
		ax[r, 4].plot(ph, D['hy']); ax[r, 4].set_title(f"hip height  travel {D['travel']:.2f}"); ax[r, 4].grid(alpha=.3)
		(hz, hy), (bz, by) = sole_points(D['az'], D['ay'], D['pitch'])
		ax[r, 5].plot(D['az'], D['ay'], 'b', hz, hy, 'g', bz, by, 'm'); ax[r, 5].axhline(0, color='k'); ax[r, 5].set_aspect('equal'); ax[r, 5].set_title('ankle/heel/ball path')
		print(n, 'max ext', D['ext'][D['st']].max().round(4), 'min sole', min(hy.min(), by.min()).round(4), 'knee', D['knee'].min().round(1), D['knee'].max().round(1))
	plt.tight_layout(); plt.savefig(sys.argv[1] if len(sys.argv) > 1 else 'gait.png', dpi=60)
	from PIL import Image, ImageDraw
	K = 12; w, h = 120, 210; S = Image.new('RGB', (w * K, h * 3), (24, 28, 36)); dr = ImageDraw.Draw(S)
	for r, n in enumerate(GAITS):
		D = design(n); M = len(D['ph'])
		for k in range(K):
			ox, oy = k * w + w / 2, (r + 1) * h - 16; sc = 125
			P = lambda z, y: (ox + z * sc, oy - y * sc)
			dr.line([(k * w, oy), ((k + 1) * w, oy)], fill=(70, 80, 90))
			for off, col in ((0.5, (90, 170, 255)), (0.0, (255, 150, 90))):
				i = int(((k / K + off) % 1) * M); b = np.radians(D['pitch'][i]); az, ay = D['az'][i], D['ay'][i]
				def pt(z, y): return az + z * np.cos(b) - y * np.sin(b), ay + z * np.sin(b) + y * np.cos(b)
				hl, bl = pt(-LEG['heel'], -LEG['ankle_h']), pt(LEG['ball'], -LEG['ankle_h'])
				tb = 0 if D['st'][i] or b < 0 else b; tip = (bl[0] + LEG['toe'] * np.cos(min(b + .84, 0) if b < 0 else b), bl[1] + LEG['toe'] * np.sin(min(b + .84, 0) if b < 0 else b))
				dr.line([P(0, D['hy'][i]), P(D['kz'][i], D['ky'][i]), P(az, ay)], fill=col, width=4)
				dr.line([P(az, ay), P(*hl), P(*bl), P(*tip)], fill=col, width=3)
			y0 = D['hy'][int(k / K * M)]; ln = dict(walk=.03, jog=.13, sprint=.24)[n]
			dr.line([P(0, y0), P(np.sin(ln) * .48, y0 + np.cos(ln) * .48)], fill=(220, 220, 220), width=4)
		dr.text((4, r * h + 4), f"{n} v={D['g']['v']} f={D['g']['f']} duty={D['g']['duty']}", fill=(255, 255, 0))
	S.save((sys.argv[1] if len(sys.argv) > 1 else 'gait.png').replace('.png', '_sticks.png'))
