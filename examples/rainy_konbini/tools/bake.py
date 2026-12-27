"""Bake the static light of the world with Cycles.

  <blender-python> tools/bake.py scene.bin --out assets [--fast] [--only floor,in] [--threads 3] [--raw DIR [--reuse]]

scene.bin comes from tools/bake_export.mjs. Results: <out>/gi_<name>.webp and <out>/../js/data/gi.js.
All values are irradiance / pi, i.e. the radiance that leaves a white Lambert surface.
Scene units are metres, Y up; nothing is converted, Blender does not care which way is up.
"""
import argparse, ctypes, glob, json, math, os, re, sys, time

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image

# ------------------------------------------------------------------------------------------------ what to bake

SHOP = ((-8.0, -0.2, -12.0), (8.0, 4.15, -0.02))

# y of the ground along z (road and car park 0, sidewalks 0.12); used wherever a map follows the terrain
GROUND = [(-13, 0), (8.7, 0), (9.0, 0.12), (11.85, 0.12), (12.0, 0), (22.0, 0), (22.15, 0.12), (27.5, 0.12)]

# Lightmaps, planar in xz. y: height (number or [z, y] profile), up: +1 floor / -1 ceiling, lift: how far off the surface
# hide: x0, x1, z0, z1 of shelves that dissolve in the game; the floor below them carries on the light around them
# contact: how much light is taken away, and over how many metres, right beside things that stand on the floor
MAPS = {
    'floor':  dict(x=(-7.8, 7.8), z=(-11.8, -0.05), y=0.003, up=1, size=(640, 480), spp=256, fast=24, quality=90,
                   hide=[(-5.80, -4.80, -9.04, -2.58), (-2.90, -1.90, -9.04, -2.58), (0.0, 1.0, -9.04, -2.58)], contact=((0.35, 0.05), (0.22, 0.22))),
    'ceil':   dict(x=(-7.8, 7.8), z=(-11.8, -0.05), y=2.99, up=-1, size=(192, 144), spp=512, fast=48, quality=92),
    'ground': dict(x=(-24, 24), z=(-1, 27.5), y=GROUND, up=1, size=(1408, 848), spp=128, fast=12, quality=88),
}
# Volumes of ambient cubes. n: probes along x, y, z (texel centres). exclude: boxes whose probes are never trusted
VOLUMES = {
    'in':  dict(lo=(-7.9, 0, -11.9), hi=(7.9, 3, -0.05), n=(64, 12, 48), spp=512, fast=48),
    'out': dict(lo=(-24, 0, -13), hi=(24, 9, 27.5), n=(56, 12, 44), spp=512, fast=48, exclude=[SHOP]),
}
BOUNCES = 8
CLAMP_INDIRECT = 4.0      # radiance; a white floor inside reads about 1
EMISSION_CLUSTERS = 192   # constant-emission materials
FLAT = 0.03               # things flatter than this on the ground (paint, mats) do not shade the lightmaps
DIRS = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]

# ------------------------------------------------------------------------------------------------ scene


def log(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


def load(path):
    raw = np.fromfile(path, np.uint8)
    magic, version, n, _ = raw[:16].view('<u4')
    if magic != 0x4b424947 or version != 1:
        sys.exit(f'{path}: not a bake export')
    head = json.loads(raw[16:16 + n].tobytes())
    types = dict(Float32Array='<f4', Uint32Array='<u4', Uint8Array='u1')
    out = {}
    for k, b in head['blobs'].items():
        t = np.dtype(types[b['type']])
        o = 16 + int(n) + b['offset']
        out[k] = raw[o:o + b['length'] * t.itemsize].view(t)
    head['pos'] = out['position'].reshape(-1, 3, 3)
    head['alb'] = (out['albedo'].reshape(-1, 3, 3).astype('f4') / 255) ** 2
    head['cov'] = out['coverage'].astype('f4') / 255
    head['two'] = out['flag'].astype(bool)
    head['eidx'] = out['emitIndex'].astype('i8')
    head['erad'] = out['emitRadiance'].reshape(-1, 3)
    return head


def new_mesh(name, pos, attrs=(), mats=(), mat_index=None):
    """Triangle soup → object. pos (n, 3, 3), attrs: (name, (n, 3, 4) floats)"""
    n = len(pos)
    me = bpy.data.meshes.new(name)
    me.vertices.add(n * 3)
    me.vertices.foreach_set('co', np.ascontiguousarray(pos, 'f4').ravel())
    me.loops.add(n * 3)
    me.loops.foreach_set('vertex_index', np.arange(n * 3, dtype='i4'))
    me.polygons.add(n)
    me.polygons.foreach_set('loop_start', np.arange(0, n * 3, 3, dtype='i4'))
    for m in mats:
        me.materials.append(m)
    if mat_index is not None:
        me.polygons.foreach_set('material_index', np.ascontiguousarray(mat_index, 'i4'))
    for key, v in attrs:
        a = me.color_attributes.new(key, 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.ascontiguousarray(v, 'f4').ravel())
    me.update(calc_edges=True)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def material(name, emission=None, coverage=False):
    """Diffuse with the albedo attribute, plus a constant emission (constants are what the light tree can rate)"""
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    new, link = nt.nodes.new, nt.links.new
    attr = new('ShaderNodeAttribute')
    attr.attribute_name = 'alb'
    bsdf = new('ShaderNodeBsdfDiffuse')
    link(attr.outputs['Color'], bsdf.inputs['Color'])
    out = bsdf.outputs[0]
    if emission is not None:
        em = new('ShaderNodeEmission')
        em.inputs['Color'].default_value = (*[float(c) for c in emission], 1)
        em.inputs['Strength'].default_value = 1
        add = new('ShaderNodeAddShader')
        link(out, add.inputs[0])
        link(em.outputs[0], add.inputs[1])
        out = add.outputs[0]
        m.cycles.emission_sampling = 'FRONT'
    if coverage:
        mix = new('ShaderNodeMixShader')
        link(attr.outputs['Alpha'], mix.inputs[0])
        link(new('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[1])
        link(out, mix.inputs[2])
        out = mix.outputs[0]
    link(out, new('ShaderNodeOutputMaterial').inputs[0])
    return m


def cluster(rad, area, k):
    """k-means in log radiance, weighted by power → (colour per cluster, index per triangle). Keeps the total power."""
    lum = rad @ np.array([0.2126, 0.7152, 0.0722], 'f4')
    p = np.log2(np.maximum(rad, lum[:, None] * 0.02) + 1e-6)
    w = area * lum + 1e-9
    uniq = np.unique(np.round(p * 24).astype('i4'), axis=0)
    k = min(k, len(uniq))
    rng = np.random.default_rng(7)
    order = np.argsort(-w)
    c = p[np.concatenate([order[:k // 2], rng.choice(len(p), k - k // 2, replace=len(p) < k)])]
    idx = None
    for _ in range(24):
        idx = np.concatenate([((q[:, None] - c[None]) ** 2).sum(-1).argmin(1) for q in np.array_split(p, max(1, len(p) // 4096))])
        s = np.bincount(idx, w, k)
        for i in range(3):
            c[:, i] = np.where(s > 0, np.bincount(idx, w * p[:, i], k) / np.maximum(s, 1e-20), c[:, i])
    a = np.bincount(idx, area, k)
    col = np.stack([np.bincount(idx, area * rad[:, i], k) / np.maximum(a, 1e-20) for i in range(3)], 1)
    return col, idx


def build(sc):
    """Creates the Blender scene. Returns the object that holds the flat things on the ground."""
    pos, alb, cov = sc['pos'], sc['alb'], sc['cov']
    N = len(pos)
    emits = np.zeros(N, bool)
    emits[sc['eidx']] = True
    e1, e2 = pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0]
    cr = np.cross(e1, e2)
    area = 0.5 * np.linalg.norm(cr, axis=1)
    normal = cr / np.maximum(2 * area[:, None], 1e-20)
    sc['normal'], sc['area'] = normal, area

    ymin, ymax, zc = pos[:, :, 1].min(1), pos[:, :, 1].max(1), pos[:, :, 2].mean(1)
    g = profile(zc)
    flat = (ymin > g - 0.01) & (ymax > g + 0.0035) & (ymax < g + FLAT) & ~emits
    rgba = np.concatenate([alb, np.repeat(cov[:, None, None], 3, 1)], 2)

    solid = cov > 0.98
    plain, cut = material('lit'), material('cutout', coverage=True)
    obs = {}
    for name, mask, mat in (('lit', solid & ~emits & ~flat, plain), ('cutout', ~solid & ~emits & ~flat, cut), ('flat', flat, cut)):
        if mask.any():
            obs[name] = new_mesh(name, pos[mask], [('alb', rgba[mask])], [mat])

    idx, rad = sc['eidx'], sc['erad']
    if len(idx):
        col, ci = cluster(rad, area[idx], EMISSION_CLUSTERS)
        for name, mask in (('emit', solid[idx]), ('emitcut', ~solid[idx])):
            if not mask.any():
                continue
            used, slot = np.unique(ci[mask], return_inverse=True)
            mats = [material(f'{name}{u}', col[u], coverage=name == 'emitcut') for u in used]
            for m in mats:
                if sc['two'][idx[mask]].any():
                    m.cycles.emission_sampling = 'FRONT_BACK'
            obs[name] = new_mesh(name, pos[idx[mask]], [('alb', rgba[idx[mask]])], mats, slot)
        # one-sided emitters get a backing sheet: cheaper for the sampler than a shader that asks for the facing
        back = idx[~sc['two'][idx] & solid[idx]]
        if len(back):
            p = (pos[back] - normal[back][:, None] * 0.0006)[:, ::-1]
            obs['backing'] = new_mesh('backing', p, [('alb', rgba[back][:, ::-1])], [plain])
        err = np.abs(col[ci] - rad).max(1) / np.maximum(rad.max(1), 1e-6)
        log(f'{len(idx)} emitters → {len(np.unique(ci))} emission materials, mean error {np.average(err, weights=area[idx] * rad.max(1)):.3f}')

    for i, l in enumerate(sc['lights']):
        add_light(i, l)

    sn = bpy.context.scene
    w = sn.world = bpy.data.worlds.new('sky')
    if not w.node_tree:
        w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (*sc['ambient'], 1)
    bg.inputs['Strength'].default_value = 1
    w.cycles.sampling_method = 'NONE'
    sc['sky'] = bg
    return obs


def add_light(i, l):
    kind = l['type']
    d = bpy.data.lights.new(f'light{i}', dict(point='POINT', spot='SPOT', area='AREA')[kind])
    d.color = l['color']
    if kind == 'area':
        w = l.get('width', l.get('size', 1))
        h = l.get('height', w)
        d.shape, d.size, d.size_y = 'RECTANGLE', w, h
        d.energy = l['power'] if 'power' in l else math.pi * w * h * l.get('radiance', l.get('intensity', 1))
    else:
        # radiant intensity I [radiance · m²] of a Blender point or spot light is power / 4 pi
        d.energy = l['power'] if 'power' in l else 4 * math.pi * l.get('intensity', 1)
        d.shadow_soft_size = l.get('size', 0.05)
        if kind == 'spot':
            d.spot_size = min(math.pi, 2 * l.get('angle', math.pi / 4))
            d.spot_blend = l.get('blend', l.get('penumbra', 0.5))
    ob = bpy.data.objects.new(d.name, d)
    ob.location = l['position']
    if l.get('target'):
        ob.rotation_euler = (Vector(l['target']) - Vector(l['position'])).to_track_quat('-Z', 'Y').to_euler()
    elif kind != 'point':
        ob.rotation_euler = Vector((0, -1, 0)).to_track_quat('-Z', 'Z').to_euler()
    bpy.context.scene.collection.objects.link(ob)


def profile(z, y=GROUND):
    k = np.array(y, 'f8')
    return np.interp(z, k[:, 0], k[:, 1])


# ------------------------------------------------------------------------------------------------ baking


def setup(threads):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sn = bpy.context.scene
    sn.render.engine = 'CYCLES'
    sn.render.threads_mode, sn.render.threads = 'FIXED', threads
    c = sn.cycles
    c.device = 'CPU'
    c.use_adaptive_sampling = c.use_denoising = False
    c.max_bounces = c.diffuse_bounces = BOUNCES
    c.transparent_max_bounces = 16
    c.sample_clamp_indirect = CLAMP_INDIRECT
    c.use_light_tree = True
    c.light_sampling_threshold = 0.0005
    c.caustics_reflective = c.caustics_refractive = False
    c.seed = 11


def bake(ob, w, h, spp):
    """Irradiance / pi for every texel of the object's uv layout → (h, w, 3), row 0 at v = 0"""
    sn = bpy.context.scene
    img = bpy.data.images.new('bake', w, h, float_buffer=True, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('receiver')
    if not m.node_tree:
        m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    d = nt.nodes.new('ShaderNodeBsdfDiffuse')
    nt.links.new(d.outputs[0], nt.nodes.new('ShaderNodeOutputMaterial').inputs[0])
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    nt.nodes.active = t
    ob.data.materials.clear()
    ob.data.materials.append(m)
    for k in ('diffuse', 'glossy', 'transmission', 'volume_scatter', 'shadow'):
        setattr(ob, 'visible_' + k, False)
    for o in sn.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    sn.cycles.samples = spp
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=True, target='IMAGE_TEXTURES', save_mode='INTERNAL')
    px = np.empty(w * h * 4, 'f4')
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    bpy.data.objects.remove(ob)
    return px.reshape(h, w, 4)[..., :3].copy()


def set_uv(ob, uv):
    ob.data.uv_layers.new(name='uv').data.foreach_set('uv', np.ascontiguousarray(uv, 'f4').ravel())


def map_receiver(c):
    (x0, x1), (z0, z1) = c['x'], c['z']
    lift = c.get('lift', 0.0025) * c['up']
    ys = c['y'] if isinstance(c['y'], list) else [(z0, c['y']), (z1, c['y'])]
    zs = sorted({z0, z1, *[z for z, _ in ys if z0 < z < z1]})
    pos, uv = [], []
    for a, b in zip(zs, zs[1:]):
        ya, yb = profile(a, ys) + lift, profile(b, ys) + lift
        q = [(x0, ya, a), (x0, yb, b), (x1, yb, b), (x1, ya, a)]  # counter-clockwise from above
        t = [((p[0] - x0) / (x1 - x0), (p[2] - z0) / (z1 - z0)) for p in q]
        for tri in ((0, 1, 2), (0, 2, 3)):
            tri = tri if c['up'] > 0 else tri[::-1]
            pos.append([q[i] for i in tri])
            uv.append([t[i] for i in tri])
    ob = new_mesh('map', np.array(pos, 'f4'))
    set_uv(ob, np.array(uv, 'f4'))
    return ob


def probe_positions(c):
    lo, hi, n = np.array(c['lo'], 'f8'), np.array(c['hi'], 'f8'), c['n']
    ax = [lo[i] + (np.arange(n[i]) + 0.5) / n[i] * (hi[i] - lo[i]) for i in range(3)]
    k, j, i = np.meshgrid(np.arange(n[2]), np.arange(n[1]), np.arange(n[0]), indexing='ij')
    return np.stack([ax[0][i], ax[1][j], ax[2][k]], -1)  # (nz, ny, nx, 3)


def volume_receiver(c):
    """One 1 mm triangle per probe and direction. Texel ( i + nx·j, k + nz·d ): slices in xz, y across, directions down."""
    nx, ny, nz = c['n']
    P = probe_positions(c)
    W, H = nx * ny, nz * 6
    pos, uv = [], []
    k, j, i = np.meshgrid(np.arange(nz), np.arange(ny), np.arange(nx), indexing='ij')
    for d, nrm in enumerate(DIRS):
        n = Vector(nrm)
        t = n.orthogonal().normalized()
        b = n.cross(t)
        off = np.array([-0.5 * t - 0.4 * b, 0.5 * t - 0.4 * b, 0.6 * b]) * 0.001
        pos.append((P[..., None, :] + off).reshape(-1, 3, 3))
        cx, cy = (i + nx * j + 0.5), (k + nz * d + 0.5)
        c2 = np.stack([cx, cy], -1)[..., None, :] + np.array([(-0.45, -0.4), (0.45, -0.4), (0, 0.45)])
        uv.append((c2 / (W, H)).reshape(-1, 3, 2))
    ob = new_mesh('probes', np.concatenate(pos))
    set_uv(ob, np.concatenate(uv))
    return ob, W, H


# ------------------------------------------------------------------------------------------------ validity


class Rays:
    """Visibility queries against everything but the flat things"""

    def __init__(self, obs):
        dg = bpy.context.evaluated_depsgraph_get()
        self.trees = [(k, BVHTree.FromObject(o, dg)) for k, o in obs.items() if k in ('lit', 'emit')]

    def nearest(self, p, d, dist=1e4):
        best = (dist, 0.0)
        for _, t in self.trees:
            _, n, i, l = t.ray_cast(p, d, best[0])
            if i is not None:
                best = (l, n.dot(d))
        return best


def sphere(n):
    i = np.arange(n) + 0.5
    y = 1 - 2 * i / n
    r = np.sqrt(1 - y * y)
    a = i * math.pi * (1 + 5 ** 0.5)
    return np.stack([np.cos(a) * r, y, np.sin(a) * r], 1)


def probe_valid(c, rays, count):
    P = probe_positions(c)
    dirs = [Vector(v) for v in sphere(count)]
    ok = np.ones(P.shape[:3], bool)
    for idx in np.ndindex(ok.shape):
        p = Vector(P[idx])
        if any(all(b[0][a] < p[a] < b[1][a] for a in range(3)) for b in c.get('exclude', ())):
            ok[idx] = False
            continue
        back = 0
        for d in dirs:
            l, f = rays.nearest(p, d)
            if l < 0.02:
                back = count
                break
            back += f > 0
            if back > count * 0.25:
                break
        ok[idx] = back <= count * 0.25
    return ok


def map_valid(c, rays):
    """Texels whose view along the normal is blocked right away lie under furniture, inside a wall or behind a lamp"""
    w, h = c['size']
    (x0, x1), (z0, z1) = c['x'], c['z']
    ys = c['y'] if isinstance(c['y'], list) else [(z0, c['y']), (z1, c['y'])]
    up = Vector((0, c['up'], 0))
    ok = np.ones((h, w), bool)
    zs = z0 + (np.arange(h) + 0.5) / h * (z1 - z0)
    y = profile(zs, ys) + 0.004 * c['up']
    xs = x0 + (np.arange(w) + 0.5) / w * (x1 - x0)
    for j in range(h):
        for i in range(w):
            l, f = rays.nearest(Vector((xs[i], y[j], zs[j])), up, 4.0)
            ok[j, i] = not (l < 0.02 or (f > 0 and l < 4.0))
    return ok


# ------------------------------------------------------------------------------------------------ filters


def fill_map(a, ok):
    """Push-pull: invalid texels take the colour of the nearest valid surroundings"""
    if ok.all() or not ok.any():
        return a
    levels = [(a * ok[..., None], ok.astype('f4'))]
    while max(levels[-1][1].shape) > 1:
        v, w = levels[-1]
        h, k = v.shape[:2]
        v = np.pad(v, ((0, h % 2), (0, k % 2), (0, 0)))
        w = np.pad(w, ((0, h % 2), (0, k % 2)))
        q = lambda x: x[0::2, 0::2] + x[1::2, 0::2] + x[0::2, 1::2] + x[1::2, 1::2]
        s = q(w)
        levels.append((q(v) / np.maximum(s, 1e-6)[..., None] * (s > 0)[..., None], (s > 0).astype('f4')))
        # colours are kept normalised, so every level is a plain average of what is known
    up = levels[-1][0]
    for v, w in reversed(levels[:-1]):
        h, k = w.shape
        im = np.stack([np.asarray(Image.fromarray(up[..., i]).resize((k, h), Image.BILINEAR)) for i in range(3)], -1)
        up = np.where(w[..., None] > 0, v, im)
    return up


def smooth_volume(q, ok, passes=2):
    """Take the sampling noise out of a volume: binomial 3x3x3 filter that only listens to valid probes.
    Works on the cube root, so a probe next to a lamp does not flood its neighbours."""
    from scipy.ndimage import convolve1d
    six, nz, ny, nx, _ = q.shape
    w = ok.reshape(-1, nz, ny, nx).astype('f4')
    if w.shape[0] == 1:
        w = np.repeat(w, six, 0)
    k = np.array([1, 2, 1], 'f4') / 4
    v = np.cbrt(np.maximum(q, 0))
    for _ in range(passes):
        a, b = v * w[..., None], w.copy()
        for ax in (1, 2, 3):
            a, b = convolve1d(a, k, axis=ax, mode='nearest'), convolve1d(b, k, axis=ax, mode='nearest')
        v = np.where(w[..., None] > 0, a / np.maximum(b[..., None], 1e-6), v)
    return v ** 3


def fill_volume(v, ok):
    """v (6, nz, ny, nx, 3): grow the valid probes into the invalid ones, nearest first"""
    v, ok = v.copy(), ok.copy()
    v[:, ~ok] = 0
    while not ok.all():
        if not ok.any():
            return v
        acc, wsum = np.zeros_like(v), np.zeros(ok.shape, 'f4')
        for o in np.ndindex(3, 3, 3):
            o = np.array(o) - 1
            r = np.abs(o).sum()
            if r == 0:
                continue
            w = (1, 0.35, 0.15)[r - 1]
            src = tuple(slice(max(0, -d), n - max(0, d)) for d, n in zip(o, ok.shape))
            dst = tuple(slice(max(0, d), n - max(0, -d)) for d, n in zip(o, ok.shape))
            m = ok[src] * w
            wsum[dst] += m
            acc[(slice(None), *dst)] += v[(slice(None), *src)] * m[None, ..., None]
        new = ~ok & (wsum > 0)
        v[:, new] = acc[:, new] / wsum[new][None, :, None]
        ok |= new
    return v


class Oidn:
    """Intel Open Image Denoise straight from Blender's own library"""

    def __init__(self, threads):
        P = ctypes.c_void_p
        home = os.path.dirname(bpy.utils.resource_path('LOCAL'))
        L = self.L = ctypes.CDLL(sorted(glob.glob(os.path.join(home, 'lib', 'libOpenImageDenoise.so*')))[0])
        L.oidnNewDevice.restype = L.oidnNewFilter.restype = P
        L.oidnNewDevice.argtypes = [ctypes.c_int]
        L.oidnCommitDevice.argtypes = L.oidnCommitFilter.argtypes = L.oidnExecuteFilter.argtypes = L.oidnReleaseFilter.argtypes = [P]
        L.oidnSetDeviceInt.argtypes = [P, ctypes.c_char_p, ctypes.c_int]
        L.oidnGetDeviceError.argtypes = [P, ctypes.POINTER(ctypes.c_char_p)]
        L.oidnNewFilter.argtypes = [P, ctypes.c_char_p]
        L.oidnSetSharedFilterImage.argtypes = [P, ctypes.c_char_p, P, ctypes.c_int] + [ctypes.c_size_t] * 5
        L.oidnSetFilterBool.argtypes = [P, ctypes.c_char_p, ctypes.c_bool]
        self.dev = L.oidnNewDevice(1)  # CPU
        L.oidnSetDeviceInt(self.dev, b'numThreads', threads)
        L.oidnSetDeviceInt(self.dev, b'setAffinity', 0)
        L.oidnCommitDevice(self.dev)

    def __call__(self, a, hdr=True):
        L, P = self.L, ctypes.c_void_p
        src = np.ascontiguousarray(a, 'f4')
        out = np.empty_like(src)
        h, w = src.shape[:2]
        f = L.oidnNewFilter(self.dev, b'RT')
        L.oidnSetSharedFilterImage(f, b'color', src.ctypes.data_as(P), 3, w, h, 0, 0, 0)
        L.oidnSetSharedFilterImage(f, b'output', out.ctypes.data_as(P), 3, w, h, 0, 0, 0)
        L.oidnSetFilterBool(f, b'hdr', hdr)
        L.oidnCommitFilter(f)
        L.oidnExecuteFilter(f)
        msg = ctypes.c_char_p()
        if L.oidnGetDeviceError(self.dev, ctypes.byref(msg)):
            sys.exit(f'OIDN: {msg.value}')
        L.oidnReleaseFilter(f)
        return np.maximum(out, 0)


# ------------------------------------------------------------------------------------------------ output


def encode(a, percentile=99.9):
    """value = ( byte / 255 )³ × scale"""
    m = a.max(-1)
    scale = float(max(1e-4, np.percentile(m, percentile) * 1.02))
    return np.round(np.cbrt(np.clip(a / scale, 0, 1)) * 255).astype('u1'), scale


def save_webp(path, img, quality=None):
    im = Image.fromarray(img)
    if quality is None:
        im.save(path, lossless=True, quality=100, method=6, exact=True)
    else:
        im.save(path, quality=quality, method=6)
    return os.path.getsize(path)


def write_meta(path, entries):
    old = {}
    if os.path.exists(path):
        m = re.search(r'=\s*(\{.*\})\s*;', open(path).read(), re.S)
        old = json.loads(m.group(1)) if m else {}
    old.update(entries)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    body = ',\n'.join(f'\t{json.dumps(k)}: {json.dumps(old[k])}' for k in sorted(old))
    open(path, 'w').write('// Written by tools/bake.py. value = ( byte / 255 )^3 * scale = irradiance / pi\nexport const GI_DATA = {\n' + body + '\n};\n')


def contact(sc, c):
    """Factor per texel. So many lamps hang over this floor that the true shadow beside a machine is next to nothing and
    everything seems to hover; this puts the dark line back that the eye looks for."""
    from scipy.ndimage import distance_transform_edt
    fine, (w, h) = 3, c['size']
    texel = (c['x'][1] - c['x'][0]) / (w * fine)
    tri = sc['pos'][(sc['cov'] > 0.98) & (sc['pos'][:, :, 1].max(1) > FLAT)]
    cuts = []
    for y in (0.008, 0.02, 0.035):  # where a thin slice above the floor cuts through the triangles
        up = tri[:, :, 1] > y
        t = tri[up.any(1) & ~up.all(1)]
        up = t[:, :, 1] > y
        lone = np.where(up.sum(1) == 1, up.argmax(1), (~up).argmax(1))  # the corner that is alone on its side
        r = np.arange(len(t))
        a = t[r, lone]
        for k1 in (1, 2):
            b = t[r, (lone + k1) % 3]
            cuts.append((a + (b - a) * ((y - a[:, 1]) / (b[:, 1] - a[:, 1]))[:, None])[:, [0, 2]])
    a, b = np.concatenate(cuts[0::2]), np.concatenate(cuts[1::2])
    lo, hi = np.array([c['x'][0], c['z'][0]]), np.array([c['x'][1], c['z'][1]])
    near = ((np.minimum(a, b) < hi) & (np.maximum(a, b) > lo)).all(1)
    a, b = a[near], b[near]
    n = np.ceil(np.linalg.norm(b - a, axis=1) / (0.7 * texel)).astype('i8') + 1
    i = np.repeat(np.arange(len(n)), n)
    s = (np.arange(len(i)) - np.repeat(np.cumsum(n) - n, n)) / np.maximum(n - 1, 1)[i]
    p = a[i] + (b[i] - a[i]) * s[:, None]
    at = lambda q, r, n: ((q - r[0]) / (r[1] - r[0]) * n).astype('i8')
    ix, iz = at(p[:, 0], c['x'], w * fine), at(p[:, 1], c['z'], h * fine)
    keep = (ix >= 0) & (iz >= 0) & (ix < w * fine) & (iz < h * fine)
    touch = np.zeros((h * fine, w * fine), bool)
    touch[iz[keep], ix[keep]] = True
    for x0, x1, z0, z1 in c.get('hide', ()):  # nothing in the middle of a shelf: the floor there can be seen
        x, z = at(np.array([x0 + 0.16, x1 - 0.16]), c['x'], w * fine), at(np.array([z0 + 0.16, z1 - 0.16]), c['z'], h * fine)
        touch[z[0]:z[1], x[0]:x[1]] = False
    d = distance_transform_edt(~touch) * texel
    return (1 - sum(k * np.exp(-d / reach) for k, reach in c['contact'])).reshape(h, fine, w, fine).mean((1, 3)).astype('f4')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('scene')
    ap.add_argument('--out', default='assets')
    ap.add_argument('--meta')
    ap.add_argument('--fast', action='store_true')
    ap.add_argument('--only', default='')
    ap.add_argument('--threads', type=int, default=3)
    ap.add_argument('--samples', type=float, default=1, help='scale all sample counts')
    ap.add_argument('--raw', help='keep the unfiltered results here')
    ap.add_argument('--reuse', action='store_true', help='take results from --raw instead of baking again')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    todo = [n for n in [*VOLUMES, *MAPS] if not a.only or n in a.only.split(',')]
    meta = a.meta or os.path.join(os.path.dirname(os.path.abspath(a.out)), 'js', 'data', 'gi.js')
    raw = a.raw
    if raw:
        os.makedirs(raw, exist_ok=True)

    sc = load(a.scene)
    log(f"{a.scene}: {sc['tris']} triangles, {sc['emitters']} emitting, {len(sc['lights'])} lights")
    setup(a.threads)
    obs = build(sc)
    rays = None
    oidn = Oidn(a.threads)
    done, total = {}, 0
    for name in todo:
        t = time.time()
        vol = name in VOLUMES
        c = VOLUMES[name] if vol else MAPS[name]
        spp = max(1, round((c['fast'] if a.fast else c['spp']) * a.samples))
        cache = raw and os.path.join(raw, name + '.npz')
        if a.reuse and cache and os.path.exists(cache):
            z = np.load(cache)
            v, ok = z['v'], z['ok']
        else:
            if vol:
                ob, w, h = volume_receiver(c)
            else:
                ob, (w, h) = map_receiver(c), c['size']
            if 'flat' in obs:
                obs['flat'].hide_render = not vol
            v = bake(ob, w, h, spp)
            t1 = time.time()
            rays = rays or Rays(obs)
            ok = probe_valid(c, rays, 24 if a.fast else 48) if vol else map_valid(c, rays)
            log(f'{name}: {w}×{h} at {spp} spp in {t1 - t:.1f} s, validity {time.time() - t1:.1f} s')
            if cache:
                np.savez(cache, v=v, ok=ok)

        if vol:
            nx, ny, nz = c['n']
            q = smooth_volume(v.reshape(6, nz, ny, nx, 3), ok, 2 if a.fast else 1)
            q = fill_volume(q, ok)
            img, scale = encode(q.reshape(6 * nz, ny * nx, 3))
            entry = dict(file=f'gi_{name}.webp', type='volume', n=[nx, ny, nz], lo=c['lo'], hi=c['hi'], scale=round(scale, 5))
            size = save_webp(os.path.join(a.out, entry['file']), img)
        else:
            for x0, x1, z0, z1 in c.get('hide', ()):
                at = lambda q, r, n: int(round((q - r[0]) / (r[1] - r[0]) * n))
                ok[at(z0, c['z'], ok.shape[0]):at(z1, c['z'], ok.shape[0]), at(x0, c['x'], ok.shape[1]):at(x1, c['x'], ok.shape[1])] = False
            v = oidn(fill_map(v, ok))
            if 'contact' in c:
                v = v * contact(sc, c)[..., None]
            img, scale = encode(v)
            entry = dict(file=f'gi_{name}.webp', type='map', size=c['size'], x=c['x'], z=c['z'], scale=round(scale, 5))
            size = save_webp(os.path.join(a.out, entry['file']), img, c['quality'])
        done[name] = entry
        total += size
        log(f"{name}: {100 * ok.mean():.1f} % valid, scale {scale:.3f}, {size / 1024:.0f} KB, {time.time() - t:.1f} s")
    write_meta(meta, done)
    log(f'{total / 1024:.0f} KB in total → {meta}')


if __name__ == '__main__':
    T0 = time.time()
    main()
