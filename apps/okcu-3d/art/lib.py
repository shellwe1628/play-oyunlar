"""
Small modelling kit on top of Blender's mesh data. Everything is written in the GAME's frame, in
simulation px at scale 1: x = the way the archer aims, y = up, z = toward the camera; the pelvis is
the origin. `Part.build` turns it into a Blender object (Blender is z up: (x, -z, y)).

A part is a set of closed pieces. Every piece has a colour slot (a Blender material; the game gives
it its colour) and a segment rule: which one or two rigid segments of the body carry each vertex.
"""
import math

import bmesh
import bpy
from mathutils import Vector

SEG = {n: i for i, n in enumerate((
    'torso neck head armF foreF handF armB foreB handB thighF shinF footF thighB shinB footB '
    'cape1 cape2 cape3 scarf1 scarf2 band1 band2 padF padB').split())}

TAU = math.tau


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def only(name):
    s = SEG[name]
    return lambda p: (s, s, 0.0)


def yaw(a, c=(0, 0, 0)):
    """turn a piece built facing the camera toward the aim (+x) about the vertical axis through c"""
    ca, sa = math.cos(a), math.sin(a)

    def f(p):
        x, y, z = p[0] - c[0], p[1], p[2] - c[2]
        return (c[0] + x * ca + z * sa, y, c[2] - x * sa + z * ca)

    return f


def move(d):
    return lambda p: (p[0] + d[0], p[1] + d[1], p[2] + d[2])


def flip(p):
    return (-p[0], p[1], p[2])


def chain(*fs):
    def f(p):
        for g in fs:
            p = g(p)
        return p

    return f


class Part:
    def __init__(self, name, at=None, seg=None):
        self.name = name
        self.at = at or (lambda p: p)
        self.seg = seg or only('torso')
        self.pieces = []

    def add(self, shape, slot, seg=None, at=None, open_=False, sharp=48):
        """shape = (verts, faces); `at` maps it into the part's local frame, `self.at` into the game's"""
        verts, faces = shape
        a = at or (lambda p: p)
        self.pieces.append(([self.at(a(v)) for v in verts], faces, slot, seg or self.seg, open_, sharp))
        return self

    def both(self, shape, slot, **kw):
        """the piece and its mirror image across the part's own middle"""
        at = kw.pop('at', None) or (lambda p: p)
        self.add(shape, slot, at=at, **kw)
        return self.add(shape, slot, at=chain(at, flip), **kw)

    def build(self, mats):
        bm = bmesh.new()
        ls = bm.verts.layers.float_vector.new('_SEG')
        slots = []
        for verts, faces, slot, seg, open_, sharp in self.pieces:
            if slot not in slots:
                slots.append(slot)
            mi = slots.index(slot)
            vs = []
            for p in verts:
                v = bm.verts.new((p[0], -p[2], p[1]))
                v[ls] = Vector(seg(p))
                vs.append(v)
            fs = []
            for f in faces:
                ids = [vs[i] for i in f]
                if len(set(ids)) < 3:
                    continue
                try:
                    g = bm.faces.new(ids)
                except ValueError:
                    continue
                g.material_index = mi
                g.smooth = True
                fs.append(g)
            bmesh.ops.remove_doubles(bm, verts=vs, dist=1e-4)
            fs = [g for g in fs if g.is_valid]
            if open_:
                # a decal on the face: it looks away from the middle of its own back
                c = sum((g.calc_center_median() for g in fs), Vector()) / len(fs)
                bm.normal_update()
                want = Vector(open_)
                want = Vector((want.x, -want.z, want.y))
                if sum((g.normal * g.calc_area() for g in fs), Vector()).dot(want) < 0:
                    bmesh.ops.reverse_faces(bm, faces=fs)
                del c
            else:
                bmesh.ops.recalc_face_normals(bm, faces=fs)
            bm.normal_update()
            lim = math.radians(sharp)
            for g in fs:
                for e in g.edges:
                    if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim:
                        e.smooth = False
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for s in slots:
            me.materials.append(mats[s])
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


# ---------------------------------------------------------------- shapes: (verts, faces)

def thin(n, least=6):
    """every round shape's facets, a notch under what the eye asks for at phone size"""
    return max(least, round(n * 0.8))


def grid(rows, wrap=True, cap0=False, cap1=False):
    """quads between rows of equal length; caps close the first / last row with a fan"""
    n = len(rows[0])
    verts = [p for r in rows for p in r]
    faces = []
    for i in range(len(rows) - 1):
        for j in range(n if wrap else n - 1):
            k = (j + 1) % n
            faces.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    for on, r in ((cap0, 0), (cap1, len(rows) - 1)):
        if on:
            c = tuple(sum(p[a] for p in rows[r]) / n for a in range(3))
            verts.append(c)
            m = len(verts) - 1
            faces += [(r * n + j, r * n + (j + 1) % n, m) for j in range(n)]
    return verts, faces


def ball(c, r, nu=18, nv=11, warp=None):
    nu, nv = thin(nu), thin(nv, 5)
    a, b, d = (r, r, r) if isinstance(r, (int, float)) else r
    rows = []
    for i in range(nv + 1):
        t = math.pi * i / nv
        row = []
        for j in range(nu):
            f = TAU * j / nu
            p = (a * math.sin(t) * math.cos(f), b * math.cos(t), d * math.sin(t) * math.sin(f))
            if warp:
                p = warp(p)
            row.append((c[0] + p[0], c[1] + p[1], c[2] + p[2]))
        rows.append(row)
    return grid(rows)


def lathe(profile, c=(0, 0, 0), n=20, sx=1.0, sz=1.0, warp=None, arc=None):
    """(radius, y) pairs turned about the vertical; closed by caps, or give an inner profile back to the start"""
    rows = []
    for r, y in profile:
        row = []
        for j in range(n if arc is None else n + 1):
            f = TAU * j / n if arc is None else lerp(arc[0], arc[1], j / n)
            p = (c[0] + r * sx * math.sin(f), c[1] + y, c[2] + r * sz * math.cos(f))
            row.append(warp(p, f) if warp else p)
        rows.append(row)
    if arc is None:
        return grid(rows, True, profile[0][0] > 1e-3, profile[-1][0] > 1e-3)
    # an open arc of a closed profile: add the two end faces
    v, f = grid(rows, False)
    m, k = len(rows), n + 1
    f.append(tuple(i * k for i in range(m)))
    f.append(tuple(i * k + n for i in range(m)))
    return v, f


def shell(profile, t, **kw):
    """a lathe with thickness: out along the profile and back inside it"""
    inner = [(max(0.05, r - t), y) for r, y in reversed(profile)]
    p = list(profile) + inner
    if kw.get('arc') is None:
        rows_closed = p + [p[0]]
        v, f = lathe([(max(r, 1e-4), y) for r, y in rows_closed], **kw)
        # drop the caps: the profile is a loop
        n = kw.get('n', 20)
        return v[:len(rows_closed) * n], [g for g in f if len(g) == 4]
    return lathe(p + [p[0]], **kw)


def loop(profile, **kw):
    """a lathe of a closed profile (brims)"""
    p = list(profile) + [profile[0]]
    v, f = lathe(p, **kw)
    return v[:len(p) * kw.get('n', 20)], [g for g in f if len(g) == 4]


def ring(c, rx, rz, h, t, n=22, tilt=0.0, m=8, wave=None):
    """a band round an ellipse: h = half height, t = half thickness"""
    n, m = thin(n, 10), thin(m)
    rows = []
    for j in range(n):
        f = TAU * j / n
        row = []
        for i in range(m):
            g = TAU * i / m
            k = t * math.cos(g)
            y = h * math.sin(g) + (wave(f) if wave else 0)
            x, z = (rx + k) * math.sin(f), (rz + k) * math.cos(f)
            row.append((c[0] + x, c[1] + y + z * math.tan(tilt), c[2] + z))
        rows.append(row)
    rows.append(rows[0])
    return grid(rows)


def tube(path, radii, n=10, flat=None, up=(0, 0, 1), ends=True):
    """a rounded bar along a path; `flat` = thickness / width with `up` the thin direction"""
    n = thin(n, 5)
    pts = [Vector(p) for p in path]
    rs = list(radii) if hasattr(radii, '__len__') else [radii] * len(pts)
    if ends:
        a, b = pts[0], pts[-1]
        da, db = (pts[0] - pts[1]).normalized(), (pts[-1] - pts[-2]).normalized()
        k0, k1 = rs[0] * (flat or 1), rs[-1] * (flat or 1)
        pts = [a + da * k0, a + da * k0 * 0.7] + pts + [b + db * k1 * 0.7, b + db * k1]
        rs = [rs[0] * 0.02, rs[0] * 0.7] + rs + [rs[-1] * 0.7, rs[-1] * 0.02]
    rows = []
    side = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if flat is not None:
            u = Vector(up)
            u = (u - d * u.dot(d)).normalized()
            s = d.cross(u)
        else:
            if side is None:
                side = d.orthogonal().normalized()
            s = (side - d * side.dot(d)).normalized()
            side = s
            u = s.cross(d)
        k = flat if flat is not None else 1.0
        rows.append([tuple(p + s * (rs[i] * math.cos(TAU * j / n)) + u * (rs[i] * k * math.sin(TAU * j / n))) for j in range(n)])
    return grid(rows, True, True, True)


def box(c, size, bevel=0.8, seg=2, warp=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect='EDGES', profile=0.6)
    bm.verts.index_update()
    vs = [(v.co.x + c[0], v.co.y + c[1], v.co.z + c[2]) for v in bm.verts]
    fs = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return ([warp(p) for p in vs] if warp else vs), fs


def cowl(c, r, opening, thick=1.6, nu=26, nv=12, warp=None, lip=0.9):
    """
    A shell round a head that looks along +z, open toward the face. `opening(phi)` is the angle from
    straight ahead where the edge sits (phi: 0 = the head's left, pi/2 = up). The edge is rolled.
    """
    nu, nv = thin(nu), thin(nv)
    out, inn = [], []
    for i in range(nv + 1):
        ro, ri = [], []
        for j in range(nu):
            f = TAU * j / nu
            t0 = opening(f)
            t = lerp(t0, math.pi, (i / nv) ** 0.9)
            d = (math.sin(t) * math.cos(f), math.sin(t) * math.sin(f), math.cos(t))
            fat = lip * max(0.0, 1 - i / 1.2)
            o = (d[0] * (r[0] + fat), d[1] * (r[1] + fat), d[2] * (r[2] + fat))
            q = (d[0] * (r[0] - thick), d[1] * (r[1] - thick), d[2] * (r[2] - thick))
            if warp:
                o, q = warp(o), warp(q)
            ro.append((c[0] + o[0], c[1] + o[1], c[2] + o[2]))
            ri.append((c[0] + q[0], c[1] + q[1], c[2] + q[2]))
        out.append(ro)
        inn.append(ri)
    v, f = grid(list(reversed(out)) + inn)
    return v, f
