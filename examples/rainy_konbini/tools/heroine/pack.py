"""Container for heroine.bin: 'HRN1', u32 packed size, u32 json size, deflate-raw( json + numeric streams ), images."""
import json, struct, zlib
import numpy as np


class Pack:

	def __init__(self): self.head = dict(arrays={}, images=[]); self.bin = b''; self.img = b''

	def array(self, name, a, kind='u8', delta=False, lo=None, hi=None):
		"""kind: u8 u16 i8 i16 f32, or q16 (float, quantised per component to the full 16 bit range)"""
		a = np.asarray(a); a = a.reshape(len(a), -1); n, c = a.shape; m = dict(n=n, c=c, t=kind)
		if kind == 'q16':
			lo = a.min(0) if lo is None else np.broadcast_to(lo, c); hi = a.max(0) if hi is None else np.broadcast_to(hi, c); s = np.where(hi > lo, hi - lo, 1)
			m['lo'] = [round(float(x), 6) for x in lo]; m['s'] = [round(float(x), 6) for x in s]; a = np.round((a - np.array(m['lo'])) / np.array(m['s']) * 65535).clip(0, 65535).astype(np.uint16); w = 2
		elif kind == 'f32': a = a.astype('<f4'); w = 4
		else: a = a.astype(dict(u8='u1', i8='i1', u16='<u2', i16='<i2')[kind]); w = a.dtype.itemsize
		s = a.T.copy()  # component streams
		if delta and w <= 2:
			t = s.view(np.uint8 if w == 1 else np.uint16); t[:, 1:] = t[:, 1:] - t[:, :-1]; m['d'] = 1
			if w == 2: z = t.astype(np.uint16); t[:] = ((z << 1) ^ (0 - (z >> 15))) & 0xffff  # zig-zag
		b = s.tobytes()
		if w > 1: b = np.frombuffer(b, np.uint8).reshape(-1, w).T.tobytes()  # split bytes
		m['o'] = len(self.bin); self.bin += b; self.head['arrays'][name] = m

	def image(self, name, data, w, h): self.head['images'].append(dict(name=name, o=len(self.img), n=len(data), w=w, h=h)); self.img += data

	def write(self, path):
		j = json.dumps(self.head, separators=(',', ':')).encode(); c = zlib.compressobj(9, zlib.DEFLATED, -15); z = c.compress(j + self.bin) + c.flush()
		out = b'HRN1' + struct.pack('<II', len(z), len(j)) + z + self.img; open(path, 'wb').write(out); return len(out), len(z), len(self.img)
