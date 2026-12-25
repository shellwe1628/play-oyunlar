"""
The archers of Noodle Archers, modelled for the game's own skeleton.

  python archer.py [out.glb] [out.blend]      (needs `pip install bpy`, Blender as a module)
  blender -b -P archer.py -- out.glb out.blend

Writes public/assets/archer.glb: one mesh per part (body, faces, armour pieces, hats …), modelled in
the reference pose the game bends (view/rig.ts): arms straight out, already turned three quarters
toward the aim. Proportions are the ragdoll's own (sim/ragdoll.ts BONES), so nothing is stretched.
Every vertex carries `_SEG` (segment a, segment b, weight of b) and `_AO` (baked occlusion).
JOINTS below is the contract with view/rig.ts: change both.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

from lib import SEG, TAU, Part, ball, box, chain, cowl, flip, lathe, lerp, loop, move, only, ring, shell, smooth, tube, yaw  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
GLB = args[0] if args else os.path.join(HERE, '..', 'public', 'assets', 'archer.glb')
BLEND = args[1] if len(args) > 1 else None

# ---------------------------------------------------------------- the reference pose (keep in step with rig.ts)
TY, HY, LY, FY = 0.5, 0.6, 0.3, 0.75  # how far torso, head, hips and feet are turned toward the aim
HEAD = (1.0, 75.0, 0.0)
SHOULDER, HIP = 12.0, 7.0
UPPER, FORE = 17.0, 20.0
SF = yaw(TY)((SHOULDER, 40.0, 0.0))
SB = yaw(TY)((-SHOULDER, 40.0, 0.0))
HF = yaw(LY)((HIP, -2.0, 0.0))
HB = yaw(LY)((-HIP, -2.0, 0.0))
KNEE, ANKLE, SOLE = -26.0, -44.0, -52.0

SLOTS = {  # preview colours only; the game paints the slots (view/archers/looks.ts)
    'skin': 'f2b48a', 'blush': 'ec8a72', 'hair': '7a4424', 'ink': '2a1a22', 'white': 'ffffff', 'mouth': '7c2330', 'tongue': 'f0707a',
    'dye': 'f2a52a', 'dye2': 'c9741a', 'trim': 'fff0cf', 'accent': 'd8343f', 'accent2': '9c1f30',
    'leather': '7a4a2a', 'leather2': '53301d', 'pants': '5b4a44',
    'steel': 'c3ccdb', 'steel2': '7c879b', 'gold': 'f5b83a', 'bone': 'efe0c0', 'wood': 'a0673a', 'leaf': '4fae3c', 'glow': 'ffd23f',
}


def srgb(h):
    v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v] + [1]


bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {}
for n, h in SLOTS.items():
    m = bpy.data.materials.new(n)
    m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = srgb(h)
    b.inputs['Metallic'].default_value = 0.9 if n in ('steel', 'steel2', 'gold') else 0
    b.inputs['Roughness'].default_value = 0.35 if n in ('steel', 'steel2', 'gold') else 0.7
    m.diffuse_color = srgb(h)
    MATS[n] = m

parts = []


def part(name, at=None, seg=None):
    p = Part(name, at, seg)
    parts.append(p)
    return p


T = yaw(TY)
H = chain(yaw(HY), move(HEAD))
in_head = only('head')

# ---------------------------------------------------------------- head and face (head space, facing +z)
HR = (22.0, 20.5, 21.0)


def skull(p):
    """rounder cheeks low, a little narrower at the brow"""
    x, y, z = p
    k = 1 + 0.05 * smooth(4, -10, y) - 0.05 * smooth(4, 20, y)
    return (x * k, y, z * (1 + 0.03 * smooth(2, -10, y)))


def on_face(x, y, lift=0.0):
    """the point of the face in front of (x, y)"""
    k = 1 + 0.05 * smooth(4, -10, y) - 0.05 * smooth(4, 20, y)
    q = max(0.02, 1 - (x / (HR[0] * k)) ** 2 - (y / HR[1]) ** 2)
    return (x, y, HR[2] * (1 + 0.03 * smooth(2, -10, y)) * math.sqrt(q) + lift)


def dot(cx, cy, rx, ry, rise=0.9, n=18, turn=0.0):
    """a soft pad on the face"""
    rows = []
    for k, h in ((1.0, -0.6), (1.0, 0.25), (0.86, 0.72), (0.55, 0.95), (0.02, 1.0)):
        row = []
        for j in range(n):
            f = TAU * j / n
            x, y = rx * k * math.cos(f), ry * k * math.sin(f)
            c, s = math.cos(turn), math.sin(turn)
            row.append(on_face(cx + x * c - y * s, cy + x * s + y * c, rise * h))
        rows.append(row)
    v = [p for r in rows for p in r]
    fs = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(rows) - 1) for j in range(n)]
    return v, fs


def stroke(pts, w, rise=0.7, n=8):
    """a drawn line on the face; w = half width (one number or one per point)"""
    ws = w if hasattr(w, '__len__') else [w] * len(pts)
    path = [on_face(x, y, rise * 0.4) for x, y in pts]
    return tube(path, ws, n=n, flat=0.6, up=(0, 0, 1))


def arc(cx, cy, rx, ry, a0, a1, n=9):
    return [(cx + rx * math.cos(lerp(a0, a1, i / (n - 1))), cy + ry * math.sin(lerp(a0, a1, i / (n - 1)))) for i in range(n)]


FWD = (0.56, 0.0, 0.83)  # a decal's own way out, in the game's frame

p = part('head', H, in_head)
p.add(ball((0, 0, 0), HR, 24, 16, skull), 'skin')
p.add(ball((0, -3.6, 21.2), (3.0, 2.5, 2.8), 12, 8), 'skin')
p.add(tube([(0, -26, -2), (0, -18, -1)], [6.6, 6.2], 14), 'skin', seg=lambda q: (SEG['torso'], SEG['head'], smooth(49, 56, q[1])))

p = part('ears', H, in_head)
p.both(ball((21.6, -2, -1), (3.4, 5.0, 3.6), 10, 7), 'skin')
p = part('blush', H, in_head)
p.both(dot(13.2, -6.2, 3.6, 2.3, 0.35), 'blush', open_=FWD)
p = part('freckles', H, in_head)
for x, y in ((10.4, -3.6), (13.6, -2.8), (12.2, -5.6)):
    p.both(dot(x, y, 0.8, 0.8, 0.4, 8), 'blush', open_=FWD)

EX, EY = 8.2, 1.6


def eyes(name, f):
    q = part('eyes_' + name, H, in_head)
    f(q)


def eye_open(rx, ry, dy=0.0):
    def f(q):
        q.both(dot(EX, EY + dy, rx + 1.5, ry + 1.3, 0.55), 'white', open_=FWD)
        q.both(dot(EX + 0.2, EY + dy - 0.3, rx * 0.86, ry * 0.86, 1.25), 'ink', open_=FWD)
        for s in (-1, 1):
            q.add(dot(s * EX + 1.2, EY + dy + ry * 0.34, rx * 0.36, ry * 0.3, 2.0, 10), 'white', open_=FWD)
    return f


eyes('open', eye_open(3.4, 4.9))
eyes('wide', eye_open(3.9, 5.7, 0.5))


def eye_squint(q):
    q.both(dot(EX, EY, 4.7, 3.7, 0.55), 'white', open_=FWD)
    q.both(dot(EX + 0.2, EY - 0.2, 3.1, 3.0, 1.2), 'ink', open_=FWD)
    for s in (-1, 1):
        q.add(dot(s * EX + 1.1, EY + 0.9, 1.1, 1.0, 1.9, 10), 'white', open_=FWD)
    q.both(stroke(arc(EX, EY + 1.2, 5.2, 2.6, math.pi * 0.96, math.pi * 0.04), 1.0, 1.6), 'ink')


eyes('squint', eye_squint)
eyes('blink', lambda q: q.both(stroke(arc(EX, EY + 0.6, 4.4, 2.6, math.pi * 1.05, math.pi * 1.95), [0.7, 1.0, 1.15, 1.2, 1.2, 1.2, 1.15, 1.0, 0.7]), 'ink'))
eyes('happy', lambda q: q.both(stroke(arc(EX, EY - 1.4, 4.4, 4.4, math.pi * 0.98, math.pi * 0.02), [0.8, 1.1, 1.3, 1.35, 1.35, 1.35, 1.3, 1.1, 0.8]), 'ink'))


def eye_dizzy(q):
    for a in (0.8, -0.8):
        d = (4.0 * math.cos(a), 4.0 * math.sin(a))
        q.both(stroke([(EX + d[0] * k, EY + d[1] * k) for k in (-1, -0.5, 0, 0.5, 1)], 1.15), 'ink')


eyes('dizzy', eye_dizzy)
# eyes that burn in a dark visor or hood
eyes('glow', lambda q: q.both(dot(EX, EY, 3.9, 3.0, 1.4, turn=0.35), 'glow', open_=FWD))
eyes('glowshut', lambda q: q.both(stroke([(EX - 3.6, EY - 0.6), (EX, EY), (EX + 3.6, EY + 0.6)], 0.9, 1.6), 'glow'))

for n, pts, w in (('hero', [(-4.2, -0.6), (-1.4, 1.0), (1.6, 1.3), (4.4, 0.1)], [1.0, 1.35, 1.35, 0.8]),
                  ('foe', [(-4.6, -2.2), (-1.5, -0.4), (1.8, 1.4), (4.8, 2.2)], [1.6, 1.7, 1.45, 0.9]),
                  ('boss', [(-5.0, -3.2), (-1.6, -0.6), (2.0, 1.9), (5.6, 4.0)], [2.3, 2.4, 2.0, 1.1])):
    q = part('brow_' + n, H, in_head)
    q.both(stroke([(EX + x, EY + 8.0 + y) for x, y in pts], w, 1.2), 'hair')

MY = -11.0


def mouth(name, f):
    f(part('mouth_' + name, H, in_head))


mouth('smile', lambda q: q.add(stroke(arc(0, MY + 2.4, 4.6, 3.2, math.pi * 1.08, math.pi * 1.92), 0.8), 'ink'))
mouth('flat', lambda q: q.add(stroke([(-2.8, MY + 0.4), (0, MY), (2.8, MY + 0.4)], 0.8), 'ink'))
mouth('frown', lambda q: q.add(stroke(arc(0, MY - 2.4, 3.8, 2.8, math.pi * 0.92, math.pi * 0.08), 0.8), 'ink'))


def mouth_o(rx, ry):
    def f(q):
        q.add(dot(0, MY + 0.4, rx, ry, 0.45), 'mouth', open_=FWD)
    return f


mouth('o', mouth_o(2.2, 2.7))


def grin(w, h, teeth):
    def f(q):
        n, rows = 18, []
        for k, r in ((1.0, -0.6), (1.0, 0.3), (0.6, 0.45), (0.02, 0.5)):
            row = []
            for j in range(n):
                a = TAU * j / n
                y = math.sin(a) * (h if math.sin(a) < 0 else h * 0.16)
                row.append(on_face(w * k * math.cos(a), MY + 2.2 + (y - h * 0.3) * k + h * 0.3 * k - (1 - k) * h * 0.3, r))
            rows.append(row)
        v = [p for r in rows for p in r]
        fs = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(3) for j in range(n)]
        q.add((v, fs), 'mouth', open_=FWD)
        if teeth:
            q.add(dot(0, MY + 1.6, w * 0.74, 1.05, 0.75, 14), 'white', open_=FWD)
        q.add(dot(0, MY + 2.4 - h * 0.78, w * 0.46, h * 0.2, 0.7, 12), 'tongue', open_=FWD)
    return f


mouth('grin', grin(5.2, 4.6, True))
mouth('laugh', grin(6.0, 7.0, True))
mouth('roar', grin(6.6, 8.2, True))
q = part('fangs', H, in_head)
q.both(tube([on_face(4.6, MY + 0.2, 0.4), on_face(4.9, MY + 3.2, 1.2), on_face(4.8, MY + 5.2, 1.4)], [1.4, 1.1, 0.3], 8), 'bone')

# ---------------------------------------------------------------- hair and headgear

q = part('hair', H, in_head)


def mop(p):
    x, y, z = p
    w = 1 + 0.05 * math.sin(math.atan2(z, x) * 7 + y * 0.2)
    return (x * w, y, z * w)


q.add(cowl((0, 0.8, -0.6), (23.2, 22.2, 22.6), lambda f: math.radians(63 - 17 * max(0, math.sin(f)) + 24 * max(0, -math.sin(f)) + 5 * math.sin(f * 9)), 2.0, 34, 12, mop, 0.6), 'hair')
# the fringe and the tufts on top, for heads without a hat
q = part('hairtop', H, in_head)
for x, y, dx, dy, r in ((-9, 17, -7, -9, 4.2), (-2.5, 19, -5, -11, 4.6), (5, 18.6, 1, -9.5, 4.4), (11.5, 16, 5, -8, 3.8)):
    q.add(tube([(x, y, 13), (x + dx * 0.35, y + dy * 0.45, 19.2), (x + dx * 0.8, y + dy, 20.2 - abs(x) * 0.16)], [r * 0.9, r, r * 0.25], 9, 0.5), 'hair')
q.add(tube([(2, 21, -4), (5, 27, -7), (12, 30, -9)], [4.2, 3.0, 0.5], 9), 'hair')
q.add(tube([(-3, 21, -6), (-4, 27.5, -9), (1, 32, -13)], [4.0, 2.8, 0.5], 9), 'hair')

# the hero's feathered archer's cap
q = part('hat_hero', H, in_head)


def brim(p, f):
    # the brim turns up at the back and sides and dips to a beak in front
    r = math.hypot(p[0], p[2])
    k = smooth(20, 29, r)
    return (p[0], p[1] + 1.6 + k * (3.4 - 4.2 * max(0, math.cos(f)) ** 2 + 4.6 * max(0, -math.cos(f))), p[2] * (1 + 0.3 * k * max(0, math.cos(f)) ** 3))


q.add(loop([(22.4, 8.6), (25.6, 8.2), (29.4, 8.6), (29.8, 9.4), (25.4, 9.9), (23.6, 10.4)], n=30, warp=brim), 'dye2')


def fold(p):
    x, y, z = p
    k = smooth(4, 22, y)
    return (x * (1 - 0.35 * k), y + 1.6 + 3 * k - 0.02 * z * k * 6, z * (1 + 0.08 * k) - 5 * k)


q.add(lathe([(23.6, 9), (23.8, 12), (22.6, 17), (18.6, 22.5), (11.5, 26.6), (4, 28.2), (0.01, 28.5)], n=24, warp=lambda p, f: fold(p)), 'dye')
q.add(ring((0, 13.2, 0), 23.4, 23.4, 1.9, 1.0, 26), 'accent')
q.add(tube([(-20, 12, 6), (-24, 21, -3), (-24.5, 30, -14), (-21, 36, -26)], [1.6, 4.6, 4.8, 0.7], 10, 0.24, (1, 0.1, 0.25)), 'accent', seg=lambda v: (SEG['head'], SEG['band1'], 0.0))
q.add(tube([(-20.6, 11, 7), (-25, 21, -3), (-25.6, 30, -14)], [0.9, 0.8, 0.4], 6), 'trim')

# a pointed hood that frames the face, its tip flopping back
q = part('hood', H, in_head)


def hood_tip(p):
    x, y, z = p
    d = max(0.0, (y * 0.62 - z * 0.78) / 24)
    k = smooth(0.72, 1.06, d)
    y2 = y if y > -15 else -15 + (y + 15) * 0.25
    return (x * (1 - 0.45 * k), y2 + 7 * k, z - 11 * k)


def hood_open(f):
    s = math.sin(f)
    return math.radians(58 - 14 * max(0, s) + 9 * max(0, -s))


q.add(cowl((0, 0.8, -0.8), (24.4, 24.0, 24.0), hood_open, 1.8, 30, 14, hood_tip, 1.7), 'dye')
q = part('hood_trim', H, in_head)
rim = []
for j in range(31):
    f = TAU * j / 30
    a = hood_open(f)
    rim.append((23.4 * math.sin(a) * math.cos(f), 0.8 + 22.9 * math.sin(a) * math.sin(f), -0.8 + 23.4 * math.cos(a)))
q.add(tube(rim, 2.5, 10, ends=False), 'dye2')

# a cloth mask over the lower face (bandits), and a strip across the eyes
q = part('mask', H, in_head)
rows = []
for i in range(6):
    y = lerp(-3.4, -18.5, i / 5)
    rows.append([on_face(x, y - 1.2 * math.cos(x / 19 * 1.57) + 1.2, (0.5, 1.2, 1.3, 1.2, 0.9, -0.2)[i]) for x in [19.5 * math.sin(lerp(-1.35, 1.35, j / 16)) for j in range(17)]])
v = [p for r in rows for p in r]
q.add((v, [(i * 17 + j, i * 17 + j + 1, (i + 1) * 17 + j + 1, (i + 1) * 17 + j) for i in range(5) for j in range(16)]), 'dye2', open_=FWD)

# headband with two tails
q = part('band', H, in_head)
q.add(ring((0, 9.6, -0.2), 21.4, 20.6, 2.9, 1.1, 28, 0.05), 'accent')
q.add(ball((-3, 9, -21.6), (3.2, 2.8, 2.4), 10, 7), 'accent2')
TAILS = lambda v: (SEG['head'], SEG['band1'], smooth(-12, -20, v[0])) if v[0] > -22 else (SEG['band1'], SEG['band2'], smooth(-28, -36, v[0]))
for dz, k in ((0, 1.0), (2.6, 0.8)):
    # authored in the game's frame: straight back from the knot
    parts[-1].pieces.append((
        [(a - 11.2, b + HEAD[1] + 9 - dz * 1.6, c - 16.5 + dz) for a, b, c in tube([(0, 0, 0), (-10 * k, -0.4, 0), (-20 * k, 0.8, 0), (-31 * k, 0, 0)], [1.4, 2.6, 3.1, 2.7], 8, 0.3)[0]],
        tube([(0, 0, 0), (-10 * k, -0.4, 0), (-20 * k, 0.8, 0), (-31 * k, 0, 0)], [1.4, 2.6, 3.1, 2.7], 8, 0.3)[1], 'accent', TAILS, False, 48))

# bomber: leather flying cap and brass goggles pushed over the brow
q = part('hat_goggles', H, in_head)
q.add(cowl((0, 0.8, -0.6), (23.6, 22.8, 23.2), lambda f: math.radians(66 - 22 * max(0, math.sin(f)) + 6 * max(0, -math.sin(f))), 1.8, 28, 12, lambda p: (p[0], max(p[1], -17), p[2]), 1.2), 'leather')
q.add(ring((0, 12.6, -0.4), 22.6, 22.0, 1.7, 1.0, 28, -0.06), 'leather2')
for s in (-1, 1):
    a = chain(lambda p: (p[0], p[1] * 0.9 - p[2] * 0.38, p[2] + p[1] * 0.3), move((s * 7.6, 14.6, 19.0)))
    q.add(tube([(0, 0, -2.4), (0, 0, 2.4)], 6.4, 18), 'gold', at=a)
    q.add(ball((0, 0, 3.4), (5.0, 5.0, 2.4), 16, 8), 'glow', at=a)
q.add(box((0, 14.4, 21.0), (4, 2.6, 2.4), 0.7), 'gold')
q.both(ball((22.8, -3, -1), (3.0, 6.4, 6.2), 12, 8), 'leather2')

# horns
for n, slot, L, r, spread in (('horns', 'bone', 1.0, 5.2, 0), ('imphorns', 'accent', 0.52, 3.4, -5)):
    q = part('hat_' + n, H, in_head)
    q.both(tube([(15 + spread, 12.5, -1), (24 * (1 + spread * 0.04), 19, -1.4), (27.5 - (1 - L) * 12, 21 + 9 * L, -1), (24.6 - (1 - L) * 11, 20 + 21 * L, 1.5)], [r, r * 0.86, r * 0.56, 0.5], 12), slot)
    if n == 'horns':
        q.both(ring((0, 0, 0), r + 0.7, r + 0.7, 1.2, 0.8, 14), 'gold', at=chain(lambda p: (p[0] * 0.56 + p[1] * 0.83, -p[0] * 0.83 + p[1] * 0.56, p[2]), move((18.4, 14.9, -1.1))))
q = part('impears', H, in_head)
q.both(tube([(20, -1, -1), (28, 2.5, -2.5), (36, 7.5, -5)], [4.4, 4.6, 0.5], 10, 0.45, (0.2, 0, 1)), 'skin')
q.both(tube([(21.5, -0.6, 1.0), (28, 2.6, -0.4), (33, 6, -2.4)], [2.4, 2.4, 0.4], 8, 0.35, (0.2, 0, 1)), 'blush')

# crown of leaves with berries
q = part('hat_leafcrown', H, in_head)
q.add(ring((0, 10.6, -0.2), 21.8, 21.0, 1.3, 1.2, 28), 'wood')
for j in range(14):
    f = TAU * (j + 0.5 * (j % 2) * 0.4) / 14
    up = 1 if j % 2 else 0.35
    b = (22.0 * math.sin(f), 10.6, 21.2 * math.cos(f))
    o = (math.sin(f), 0, math.cos(f))
    q.add(tube([b, (b[0] + o[0] * 3.4, b[1] + 5.4 * up + 1, b[2] + o[2] * 3.4), (b[0] + o[0] * 4.2, b[1] + 11.5 * up + 1, b[2] + o[2] * 4.2)], [1.4, 3.7, 0.4], 8, 0.3, o), 'leaf')
for f in (0.25, 1.9, 3.6, 5.2):
    q.add(ball((23.8 * math.sin(f), 10.4, 23 * math.cos(f)), 2.3, 10, 7), 'accent')

# turban with a jewel
q = part('hat_turban', H, in_head)
for i, (y, r, h) in enumerate(((10.2, 21.0, 4.2), (15.6, 18.0, 4.4), (20.6, 12.6, 4.0))):
    q.add(ring((0, y, -0.4), r, r, h, 4.2 - i * 0.3, 30, 0.12 * (1 if i % 2 else -1), 10, lambda f, i=i: 1.1 * math.sin(f * 2 + i)), 'accent')
q.add(ball((0, 23.4, -0.6), (9.6, 4.4, 9.6), 16, 8), 'accent2')
q.add(ball((0, 13.8, 24.0), (3.6, 4.2, 2.4), 12, 8), 'gold')
q.add(ball((0, 13.8, 25.4), (2.3, 2.9, 2.0), 10, 7), 'glow')
q.add(tube([(0, 16, 24.6), (0.6, 24, 25), (3.6, 31, 21)], [1.0, 3.4, 0.4], 9, 0.3), 'trim')

# catcher: a cap and a big glove on the free hand
q = part('hat_cap', H, in_head)
q.add(lathe([(22.6, 6.6), (23.4, 8.4), (22.9, 13), (19.6, 18.6), (12.4, 22.8), (4, 24.4), (0.01, 24.6)], n=26), 'accent')
q.add(tube([(0, 8.4, 17), (0, 8.0, 27), (0, 6.2, 35)], [16.5, 16.5, 11.5], 16, 0.11, (0, 1, 0)), 'dye2')
q.add(ball((0, 24.6, 0), (2.6, 1.7, 2.6), 10, 7), 'dye2')
q.add(ball((0, 15.0, 20.4), (4.6, 4.2, 1.6), 12, 7), 'dye')
q = part('mitt', move(yaw(0)((SB[0] - UPPER - FORE, SB[1], SB[2]))), only('handB'))
q.add(ball((-2.6, 0, 1), (9.4, 9.8, 6.8), 16, 11), 'leather')
for y in (-6.4, -2.2, 2.2, 6.4):
    q.add(tube([(-6, y, 2), (-11.5, y * 1.12, 3)], [3.0, 2.6], 9), 'leather')
q.add(ball((-3.5, 0, 6.2), (5, 5.4, 2.4), 12, 8), 'leather2')

# straight helmets ---------------------------------------------------------------
# a steel kettle cap: above the brow, a drooping brim (veterans and shield bearers)
q = part('cap_steel', H, in_head)
q.add(shell([(29.5, 6.2), (30.2, 7.0), (24.6, 9.8), (23.8, 11), (22.8, 16), (18.6, 21.6), (11.4, 25.4), (4, 26.9), (0.05, 27.1)], 1.2, n=28), 'steel')
q.add(ring((0, 10.6, 0), 23.6, 23.6, 1.6, 0.9, 28), 'steel2')
for j in range(8):
    f = TAU * (j + 0.5) / 8
    q.add(ball((24.6 * math.sin(f), 10.6, 24.6 * math.cos(f)), 1.25, 8, 6), 'gold')
q.add(ball((0, 27.4, 0), (2.4, 2.0, 2.4), 10, 7), 'steel2')


def helm_open(f):
    s = math.sin(f)
    return math.radians(60 - 24 * max(0, s) ** 0.7 + 8 * max(0, -s))


def helm_shape(p):
    x, y, z = p
    y2 = y if y > -13.5 else -13.5 + (y + 13.5) * 0.12
    k = smooth(-7, -15, y)
    return (x * (1 + 0.05 * k), y2, z * (1 + 0.12 * k * (1 if z < 0 else 0.3)))


# the hero's open helm: brow band, cheek plates, neck guard; `metal` is painted steel or gold
q = part('helm', H, in_head)
q.add(cowl((0, 0.8, -0.6), (24.2, 24.0, 23.8), helm_open, 1.7, 32, 14, helm_shape, 0.4), 'steel')
rim = []
for j in range(33):
    f = TAU * j / 32
    a = helm_open(f)
    rim.append(helm_shape((24.7 * math.sin(a) * math.cos(f), 24.4 * math.sin(a) * math.sin(f), 24.2 * math.cos(a))))
q.add(tube([(x, y + 0.8, z - 0.6) for x, y, z in rim], 1.5, 8, ends=False), 'gold')
q.both(ball((24.4, -1.0, -2), (1.9, 3.6, 3.6), 12, 8), 'gold')
# its crest: a comb and a brush of red bristle
q = part('crest', H, in_head)
rows = []
q.add(tube([(0, 24.4 * math.sin(a) + 1.2, 24.4 * math.cos(a) - 0.6) for a in [lerp(0.95, 3.0, i / 12) for i in range(13)]], 1.7, 8), 'gold')
q.add(tube([(0, (24.6 + 5.2 * math.sin(i / 14 * math.pi) ** 0.5) * math.sin(a) + 1.2, (24.6 + 5.2 * math.sin(i / 14 * math.pi) ** 0.5) * math.cos(a) - 0.6) for i, a in ((i, lerp(1.0, 3.05, i / 14)) for i in range(15))], [2] + [5.4] * 13 + [2], 12, 0.5, (1, 0, 0)), 'accent')

# captain's helm wears a tall plume instead
q = part('plume', H, in_head)
q.add(tube([(0, 23, -2), (0, 28, -2)], [2.6, 1.8], 10), 'gold')
q.add(tube([(0, 27, -2), (0, 37, -4), (0, 42, -13), (0, 38, -24), (0, 28, -31)], [1.8, 4.6, 6.0, 5.2, 0.8], 12, 0.6, (1, 0, 0)), 'accent', seg=in_head)

# the armoured archer's great helm: only a burning slit
q = part('helm_great', H, in_head)
q.add(lathe([(20, -19.5), (23.6, -19), (24.2, -14), (24.0, 2), (24.4, 6), (24.0, 13), (20.5, 19.5), (12, 23.6), (0.01, 24.8)], n=30), 'steel')
q.add(ring((0, 5.6, 0), 24.0, 24.0, 5.4, 0.9, 30), 'steel2')
q.add(tube([on_face(x, 1.6, 4.0) for x in (-16, -10, -4, 4, 10, 16)], [2.2, 3.4, 3.6, 3.6, 3.4, 2.2], 10, 0.4), 'ink')
q.add(tube([(0, -18.6, 24.4), (0, -4, 25.2), (0, 9, 25.2), (0, 18.6, 19.6)], [1.4, 1.7, 1.7, 1.4], 8), 'gold')
for s in (-1, 1):
    for y in (-7, -11, -15):
        q.add(ball((s * 8.6, y, 22.6), (1.4, 1.1, 1.2), 8, 6), 'ink')
q.add(ring((0, -18.4, 0), 22.8, 22.8, 1.5, 1.6, 30), 'gold')

# the lantern knight's helm: a dark sallet with a lamp on top
q = part('hat_lantern', H, in_head)
q.add(cowl((0, 0.8, -0.6), (24.2, 23.6, 23.8), lambda f: math.radians(60 - 18 * max(0, math.sin(f)) ** 0.7 + 8 * max(0, -math.sin(f))), 1.7, 30, 13, helm_shape, 1.6), 'steel2')
q.add(ring((0, 24.8, 0), 5.0, 5.0, 1.2, 1.4, 16), 'gold')
q.add(ball((0, 31.5, 0), (4.4, 5.4, 4.4), 12, 9), 'glow')
for j in range(4):
    f = TAU * (j + 0.5) / 4
    q.add(tube([(6 * math.sin(f), 25, 6 * math.cos(f)), (6.4 * math.sin(f), 31, 6.4 * math.cos(f)), (4.6 * math.sin(f), 37.5, 4.6 * math.cos(f))], 0.9, 7), 'gold')
q.add(lathe([(7.4, 37), (7.6, 38.2), (4, 41.4), (1.2, 42.6), (0.01, 43)], n=16), 'steel2')
q.add(ring((0, 0, 0), 2.6, 2.6, 0.8, 0.8, 14), 'gold', at=chain(lambda p: (p[0], p[2], p[1]), move((0, 45.2, 0))))

# the cinder king: a basalt crown with fire in it
q = part('hat_ember', H, in_head)
q.add(shell([(22.4, 6.4), (24.2, 7), (24.8, 13), (23.8, 14)], 2.0, n=26), 'steel2')
for j in range(9):
    f = TAU * j / 9
    h = 15 if j % 3 == 0 else 9.5
    b = (23.2 * math.sin(f), 12, 23.2 * math.cos(f))
    q.add(tube([b, (b[0] * 1.06, 12 + h * 0.55, b[2] * 1.06), (b[0] * 1.0, 12 + h, b[2] * 1.0)], [4.2, 2.9, 0.4], 7), 'steel2', sharp=25)
for j in range(7):
    f = TAU * (j + 0.4) / 7
    r, h = (13, 19) if j % 2 else (15.5, 13)
    q.add(tube([(r * math.sin(f), 13, r * math.cos(f)), (r * 0.98 * math.sin(f + 0.12), 13 + h * 0.45, r * math.cos(f + 0.12)), (r * 0.6 * math.sin(f), 13 + h, r * 0.6 * math.cos(f))], [4.8, 4.2, 0.4], 9), 'glow')
q.add(tube([(0, 14, 0), (1.4, 26, 0), (-1, 38, -2)], [9.5, 6.8, 0.5], 12), 'glow')

# the wizard: a crooked hat, brows and a beard
q = part('hat_wizard', H, in_head)
q.add(loop([(20, 8.6), (30, 7.0), (35.4, 7.8), (35.8, 9.0), (29, 10), (21, 12)], n=30, warp=lambda p, f: (p[0], p[1] + 2.6 * math.sin(f * 2 + 0.6) * smooth(22, 35, math.hypot(p[0], p[2])), p[2])), 'dye2')
q.add(tube([(0, 8, 0), (0, 16, -0.6), (-1, 27, -2.6), (-4, 38, -6), (-11, 46, -9), (-20, 48.5, -10)], [21.6, 18.6, 13, 8.4, 4.8, 0.7], 22), 'dye')
q.add(ring((0, 12.4, -0.2), 20.6, 20.6, 2.5, 1.0, 28), 'gold')
for x, y, z, r in ((3, 22.4, 14.6, 3.4), (-8, 30, 7.4, 2.3), (9, 33, 3.6, 1.9)):
    pts = [(math.cos(TAU * k / 10 + math.pi / 2) * (r if k % 2 == 0 else r * 0.45), math.sin(TAU * k / 10 + math.pi / 2) * (r if k % 2 == 0 else r * 0.45)) for k in range(10)]
    q.add(([(x + a, y + b, z + 1.6) for a, b in pts] + [(x + a, y + b, z - 1.5) for a, b in pts] + [(x, y, z + 2.6), (x, y, z - 1.6)],
           [(i, (i + 1) % 10, 20) for i in range(10)] + [(i + 10, (i + 1) % 10 + 10, 21) for i in range(10)] + [(i, (i + 1) % 10, (i + 1) % 10 + 10, i + 10) for i in range(10)]), 'glow')
q = part('beard', H, in_head)
q.add(tube([(0, -10, 16), (0, -17, 19), (-0.6, -27, 18.5), (1.2, -37, 16)], [11.5, 11.8, 7.6, 0.8], 16, 0.5), 'hair')
q.both(tube([(0.4, -7.4, 21.6), (6, -9.4, 21), (12.4, -7.2, 17.6)], [2.0, 2.7, 0.5], 9), 'hair')

# the storm caller: a halo that holds a ring of cloud
q = part('hat_halo', H, in_head)
q.add(ring((0, 28.4, -1), 21, 21, 1.7, 1.7, 32, 0.08), 'gold')
for j in range(9):
    f = TAU * j / 9
    r = (5.4, 4.2, 4.8)[j % 3]
    q.add(ball((20.5 * math.sin(f), 29 + (j % 2) * 1.6 + 1.7 * math.cos(f), 20.5 * math.cos(f) - 1), (r * 1.15, r * 0.9, r), 12, 8), 'trim')
q.both(tube([(20, 6, -2), (27, 11, -5), (33, 18, -9)], [2.4, 4.0, 0.5], 9, 0.35, (0.4, 0, 1)), 'trim')
q.both(tube([(20.5, 2.6, -2.5), (27, 5.6, -6), (31.5, 10.4, -10)], [2.0, 3.2, 0.5], 9, 0.35, (0.4, 0, 1)), 'trim')

# ---------------------------------------------------------------- torso (facing +z, turned by TY)
BODY = [(9.5, 47.5), (12.6, 45), (15.0, 40), (15.4, 33), (14.4, 24), (13.6, 14), (13.8, 6)]


def body_r(y):
    for (r1, y1), (r0, y0) in zip(BODY, BODY[1:]):
        if y0 <= y <= y1:
            return lerp(r0, r1, (y - y0) / (y1 - y0))
    return BODY[0][0] if y > BODY[0][1] else BODY[-1][0]


def skirted(v):
    """cloth over the hips follows the thigh under it"""
    w = 0.62 * smooth(3, -17, v[1])
    return (SEG['torso'], SEG['thighF'] if v[0] > 0 else SEG['thighB'], w)


q = part('tunic', T)
q.add(lathe([(0.01, 48.6)] + BODY + [(13.8, 3), (0.01, 2)], n=26, sz=0.8), 'dye')


def pleat(k=1.0):
    return lambda p, f: (p[0] * (1 + 0.045 * k * math.cos(f * 9) * smooth(2, -12, p[1])), p[1] + 0.9 * k * math.cos(f * 9) * smooth(-6, -12, p[1]), p[2] * (1 + 0.045 * k * math.cos(f * 9) * smooth(2, -12, p[1])))


q.add(shell([(18.6, -13.6), (17.6, -9), (15.6, -1), (13.8, 6)], 1.7, n=36, sz=0.84, warp=pleat()), 'dye', seg=skirted)
q.add(shell([(19.2, -14.4), (19.0, -13.0), (18.5, -10.9)], 1.4, n=36, sz=0.84, warp=pleat()), 'dye2', seg=skirted)
q = part('belt', T)
q.add(ring((0, 5.4, 0), 14.4, 11.7, 2.5, 1.1, 24), 'leather')
q.add(box((0, 5.4, 12.9), (7.4, 6.6, 2.4), 1.0), 'gold')
q.add(box((0, 5.4, 13.6), (3.8, 3.0, 2.0), 0.6), 'leather2')
# stitched placket and collar
q = part('collar', T)
q.add(tube([(0, 44, 8.2), (0, 38, 12.4), (0, 30, 12.9)], [1.0, 1.5, 0.5], 8, 0.5), 'dye2')
q.add(ring((0, 46.6, 0), 9.6, 8.4, 2.4, 1.5, 24, -0.12), 'dye2')

# robe hem for the healer and the wizard
q = part('robe', T, skirted)
q.add(shell([(22.4, -27), (21.4, -20), (18.6, -9), (15.4, 2), (14.2, 6)], 1.7, n=36, sz=0.86, warp=pleat(1.4)), 'dye')
q.add(shell([(23.1, -28.2), (22.7, -25.6), (22.0, -22.6)], 1.4, n=36, sz=0.86, warp=pleat(1.4)), 'accent')

# quiver on the back, over the string shoulder
q = part('quiver', chain(lambda p: (p[0] * 0.9 - p[1] * 0.42, p[1] * 0.9 + p[0] * 0.42, p[2]), move((-1.5, 30, -15.6)), T))
q.add(lathe([(0.01, -17.5), (5.2, -17), (5.6, -15), (6.4, 12), (6.8, 15), (5.4, 15), (5.0, 8), (0.01, 7)], n=16), 'leather')
q.add(ring((0, 13.4, 0), 6.4, 6.4, 1.5, 0.7, 16), 'gold')
q.add(ring((0, -13, 0), 5.7, 5.7, 1.5, 0.7, 16), 'gold')
for x, z, h in ((-2.4, 1, 24), (2.2, 1.6, 26), (0.2, -2.4, 22.5)):
    q.add(tube([(x, 6, z), (x * 1.3, h, z * 1.2)], 0.8, 6), 'wood')
    for a in (0, TAU / 3, 2 * TAU / 3):
        o = (math.cos(a), 0, math.sin(a))
        q.add(tube([(x * 1.2 + o[0] * 1.2, h - 6.4, z * 1.2 + o[2] * 1.2), (x * 1.25 + o[0] * 1.9, h - 2.6, z * 1.2 + o[2] * 1.9), (x * 1.3 + o[0] * 1.5, h + 0.8, z * 1.2 + o[2] * 1.5)], [0.6, 2.0, 1.4], 6, 0.3, (o[2], 0, -o[0])), 'accent')
q = part('strap', T)
q.add(tube([(13.4, 41.5, 1), (8.2, 35, 11.8), (0, 24.5, 12.6), (-8, 14, 10.8), (-13.6, 7.5, 3)], 1.9, 10, 0.42), 'leather')

# scarf: a fat knot and two tails that fly behind
q = part('scarf', T)
q.add(ring((0, 48.2, 0.4), 12.2, 11.0, 3.4, 2.7, 26, -0.1, 10, lambda f: 0.7 * math.sin(f * 3)), 'accent')
q.add(ball((-7, 46.4, 9.6), (3.8, 3.4, 3.2), 12, 8), 'accent2')
SC = (-13.0, 47.0, -6.0)
SCARF = lambda v: (SEG['torso'], SEG['scarf1'], smooth(SC[0] + 2, SC[0] - 3, v[0])) if v[0] > SC[0] - 9 else (SEG['scarf1'], SEG['scarf2'], smooth(SC[0] - 13, SC[0] - 21, v[0]))
q = part('scarftail', move(SC), SCARF)
q.add(tube([(3, 0, 0), (-7, 0.6, 0), (-17, -0.6, 0.4), (-27, 0.8, 0), (-36, 0, 0)], [2.4, 3.6, 4.2, 4.4, 4.0], 10, 0.28), 'accent')
q.add(tube([(3, -2, 2), (-6, -3.6, 2.6), (-14, -4.8, 2.6), (-23, -4.6, 2.4)], [2.0, 3.0, 3.6, 3.4], 10, 0.28), 'accent2')

# cape: three links, hanging from the shoulders behind the body
q = part('cape', T)
CY = (44.0, 25.0, 6.0, -16.0)


def cape_seg(v):
    y = v[1]
    if y > CY[0] - 3:
        return (SEG['torso'], SEG['cape1'], smooth(CY[0] + 3, CY[0] - 3, y))
    if y > CY[1] - 5:
        return (SEG['cape1'], SEG['cape2'], smooth(CY[1] + 5, CY[1] - 5, y))
    return (SEG['cape2'], SEG['cape3'], smooth(CY[2] + 5, CY[2] - 5, y))


rows_o, rows_i = [], []
for i in range(11):
    t = i / 10
    y = lerp(46.5, -24, t)
    ro, ri = [], []
    for j in range(15):
        u = lerp(-1, 1, j / 14)
        w = lerp(12.5, 23, t ** 0.8)
        fall = math.cos(u * 7.5) * 1.5 * t
        x = w * math.sin(u * 1.25)
        z = -lerp(3.5, 9.5, math.cos(u * 1.35)) - 4.5 * (1 - abs(u)) - 3 * t + fall
        hem = 1.2 * math.cos(u * 7.5) * smooth(0.8, 1, t)
        ro.append((x, y + hem, z - 0.7))
        ri.append((x * 0.985, y + hem, z + 0.7))
    rows_o.append(ro)
    rows_i.append(ri)
q.add(([p for r in rows_o for p in r] + [p for r in rows_i for p in r],
       [(i * 15 + j, i * 15 + j + 1, (i + 1) * 15 + j + 1, (i + 1) * 15 + j) for i in range(10) for j in range(14)]
       + [(165 + i * 15 + j, 165 + i * 15 + j + 1, 165 + (i + 1) * 15 + j + 1, 165 + (i + 1) * 15 + j) for i in range(10) for j in range(14)]
       + [(i * 15 + e, (i + 1) * 15 + e, 165 + (i + 1) * 15 + e, 165 + i * 15 + e) for i in range(10) for e in (0, 14)]
       + [(r * 15 + j, r * 15 + j + 1, 165 + r * 15 + j + 1, 165 + r * 15 + j) for r in (0, 10) for j in range(14)]), 'accent', seg=cape_seg)
q.both(ball((10.8, 44.6, 7.4), (3.0, 3.0, 2.0), 12, 8), 'gold')
q.add(tube([(-10.6, 44, 8.2), (-5, 41, 11.6), (0, 40, 12.4), (5, 41, 11.6), (10.6, 44, 8.2)], 0.9, 7), 'gold')

# fur mantle of the bosses
q = part('mantle', T)
for k, (y, r, m, sz) in enumerate(((46.5, 13.5, 11, 5.6), (41.5, 17.0, 13, 6.0))):
    for j in range(m):
        f = TAU * (j + 0.5 * k) / m
        q.add(ball((r * math.sin(f), y + 0.8 * math.sin(j * 2.3), r * 0.82 * math.cos(f)), (sz, sz * 0.8, sz), 7, 5), 'trim' if k else 'bone', sharp=70)

# ---------------------------------------------------------------- armour on the torso
q = part('cuirass', T)
PL = [(11.4, 46.6), (14.6, 44.4), (17.4, 39), (17.9, 33), (17.0, 25), (15.2, 15), (15.0, 9.5), (16.4, 7.6)]


def keel(p, f):
    k = max(0.0, math.cos(f)) ** 6 * smooth(10, 26, p[1]) * smooth(47, 38, p[1])
    return (p[0], p[1], p[2] + 1.9 * k)


q.add(shell([(r, y) for r, y in reversed(PL)], 1.6, n=34, sz=0.84, warp=keel), 'steel')
q.add(ring((0, 8.4, 0), 16.4, 13.8, 1.6, 1.0, 32), 'gold')
q.add(ring((0, 45.4, 0), 13.4, 11.2, 1.3, 1.1, 30, -0.05), 'gold')
q.both(tube([(1.4, 32.6, 16.6), (7, 34.6, 15.2), (13.4, 37.8, 10.6)], [0.6, 1.0, 0.6], 8, 0.6), 'gold')
q.add(ball((0, 31.6, 17.0), (3.1, 3.6, 1.5), 14, 8), 'gold')

q = part('gorget', T)
q.add(shell([(16.4, 43.6), (15.0, 46.4), (12.4, 49.4), (11.8, 53), (12.8, 54.4)], 1.4, n=30, sz=0.88), 'steel')
q.add(ring((0, 54, 0), 12.6, 11.2, 1.0, 1.0, 28), 'gold')

q = part('tassets', T, skirted)
for c, hw in ((0.0, 0.42), (1.02, 0.46), (-1.02, 0.46), (2.1, 0.46), (-2.1, 0.46), (math.pi, 0.44)):
    a = (c - hw, c + hw)
    q.add(shell([(21.2, -13.5), (20.6, -10), (18.4, -2), (16.4, 6.6)], 1.4, n=8, sz=0.86, arc=a), 'steel')
    q.add(shell([(21.8, -14.6), (21.6, -13.2), (21.1, -11.4)], 1.7, n=8, sz=0.86, arc=a), 'gold')

for side, S, g in (('F', SF, 1), ('B', SB, -1)):
    mir = (lambda p: p) if g > 0 else flip
    arm = chain(mir, move(S))
    A, E, W = SEG['arm' + side], SEG['fore' + side], SEG['hand' + side]
    eb = lambda v, g=g, S=S, A=A, E=E: (A, E, smooth(UPPER - 4.5, UPPER + 4.5, (v[0] - S[0]) * g))
    # --- the arm: a sleeve to below the elbow, a glove with a cuff
    q = part('arm' + side, arm, eb)
    q.add(tube([(-1.5, 0, 0), (3, 0, 0), (8, -0.2, 0), (12, 0, 0), (15, 0, 0), (17, 0, 0), (19, 0, 0), (22, 0, 0), (27, 0, 0)], [7.4, 7.2, 6.3, 5.7, 5.5, 5.5, 5.5, 5.4, 5.0], 14), 'dye')
    q.add(ring((0, 0, 0), 5.9, 5.9, 1.3, 1.0, 16), 'dye2', at=chain(lambda p: (p[1], p[0], p[2]), move((25.5, 0, 0))))
    q = part('hand' + side, arm, only('hand' + side))
    c = UPPER + FORE
    q.add(ball((c, 0, 0), (6.0, 6.2, 5.6), 16, 10), 'leather')
    if side == 'F':  # a fist round the grip: thumb and fingers wrap toward the camera
        for y in (-3.6, -0.6, 2.4):
            q.add(tube([(c + 3.4, y, 3.4), (c + 1.8, y, 6.2), (c - 2.4, y, 6.0)], [1.7, 1.9, 1.6], 8), 'leather')
        q.add(tube([(c - 2, 3.4, 2.4), (c + 0.5, 6.6, 4.4), (c + 3.4, 6.4, 5.4)], [2.2, 2.1, 1.7], 8), 'leather')
    else:  # fingers hooked on the string (drawn, the hand is turned half round: the thumb is modelled below)
        for y in (-2.6, 0.4, 3.2):
            q.add(tube([(c + 1.5, y, 3.4), (c + 5.4, y, 4.8), (c + 5.8, y, 1.6)], [1.8, 1.8, 1.4], 8), 'leather')
        q.add(tube([(c - 1, -4.6, 2.6), (c + 3, -6.2, 3.2)], [2.1, 1.7], 8), 'leather')
    q.add(shell([(6.4, 0), (6.7, 1.0), (5.9, 5.6), (5.5, 7)], 0.9, n=16), 'leather2', at=chain(lambda p: (c - 3.4 - (7 - p[1]), p[0], p[2])))
    # --- steel
    q = part('bracer' + side, arm, only('fore' + side))
    lay = lambda p: (UPPER + 2.2 + p[1], p[0], p[2])
    q.add(shell([(7.5, 0), (8.0, 1.2), (7.2, 3), (6.8, 8), (6.4, 12.4), (7.1, 13.6)], 1.2, n=20), 'steel', at=lay)
    q.add(ring((0, 1.0, 0), 7.7, 7.7, 1.1, 0.8, 18), 'gold', at=lay)
    q.add(ring((0, 12.8, 0), 6.9, 6.9, 1.0, 0.8, 18), 'gold', at=lay)
    q = part('pauldron' + side, arm, only('pad' + side))
    for i, (x, y, r) in enumerate(((7.0, -3.6, 8.6), (3.6, -0.8, 9.8), (-0.4, 1.8, 10.8))):
        a = chain(lambda p, i=i: (p[0] * math.cos(-0.62 + i * 0.2) - p[1] * math.sin(-0.62 + i * 0.2), p[0] * math.sin(-0.62 + i * 0.2) + p[1] * math.cos(-0.62 + i * 0.2), p[2]), move((x, y, 0)))
        q.add(shell([(r + 0.4, -1.0), (r, 1.6), (r * 0.86, 4.9), (r * 0.52, 7.4), (0.05, 8.5)], 1.2, n=22), 'steel', at=a)
        q.add(ring((0, -0.8, 0), r, r, 1.0, 0.9, 22), 'gold', at=a)
    q = part('spikes' + side, arm, only('pad' + side))
    for x, y, dx, dy, L in ((-1, 9.6, 0.15, 1, 11), (6.6, 6.2, 0.72, 0.8, 9)):
        q.add(tube([(x, y, 0), (x + dx * L * 0.5, y + dy * L * 0.5, 0), (x + dx * L, y + dy * L, 0)], [3.4, 2.0, 0.3], 10), 'bone')

for side, P, g in (('F', HF, 1), ('B', HB, -1)):
    leg = move((P[0], 0, P[2]))
    TH, SH = SEG['thigh' + side], SEG['shin' + side]
    kn = lambda v, TH=TH, SH=SH: (TH, SH, smooth(KNEE + 4.5, KNEE - 4.5, v[1]))
    q = part('leg' + side, leg, kn)
    q.add(tube([(0, 0, 0), (0, -6, 0), (0, -14, 0), (0, -19, 0), (0, -22.5, 0), (0, -26, 0), (0, -29.5, 0), (0, -33, 0), (0, -40, 0)], [7.6, 7.8, 7.2, 6.7, 6.5, 6.4, 6.2, 6.0, 5.4], 14), 'pants')
    # --- the boot: shaft on the shin, foot turned out toward the aim
    q = part('boot' + side, leg, lambda v, SH=SH, s=side: (SH, SEG['foot' + s], smooth(-41, -46, v[1])))
    q.add(shell([(6.0, -46), (6.7, -42), (7.0, -36), (7.6, -32.4), (8.3, -31.6)], 1.2, n=18), 'leather')
    q.add(ring((0, -32.6, 0), 7.7, 7.7, 2.1, 1.2, 18), 'leather2')
    foot = chain(yaw(FY if side == 'F' else FY - 0.25), leg)
    q = part('foot' + side, foot, only('foot' + side))

    def vamp(p):
        x, y, z = p
        y2 = max(y, -4.4)
        return (x * (1 + 0.1 * smooth(-4, 6, z)), y2 * (1 - 0.22 * smooth(2, 11, z)), z)

    q.add(ball((0, -46.0, 3.4), (6.4, 6.6, 10.6), 18, 12, vamp), 'leather')
    q.add(tube([(0, SOLE + 0.9, -6), (0, SOLE + 0.9, 0), (0, SOLE + 0.9, 8), (0, SOLE + 1.1, 12)], [4.6, 5.4, 5.8, 3.8], 14, 0.17, (0, 1, 0)), 'leather2')
    # --- greave, knee cop
    q = part('greave' + side, leg, lambda v, SH=SH, TH=TH: (TH, SH, 0.55) if v[1] > -31 else (SH, SH, 0.0))
    q.add(shell([(8.8, -46), (9.2, -44.6), (8.2, -42), (8.8, -36), (9.2, -32.6), (9.8, -31.4)], 1.4, n=22), 'steel')
    q.add(ring((0, -45.2, 0), 8.8, 8.8, 1.1, 0.8, 20), 'gold')
    q.add(ball((0, -26.4, 3.4), (7.4, 6.4, 6.0), 16, 10), 'steel', at=yaw(0.5))
    q.add(ball((0, -26.4, 9.2), (2.0, 2.0, 1.4), 10, 7), 'gold', at=yaw(0.5))
    q = part('sabaton' + side, foot, only('foot' + side))
    q.add(ball((0, -45.4, 3.6), (7.3, 7.0, 11.4), 18, 11, lambda p: vamp((p[0], max(p[1], -3.4), p[2]))), 'steel')
    q.add(tube([(-6.6, -47.2, 6.5), (0, -40.8, 8.4), (6.6, -47.2, 6.5)], 1.0, 7), 'gold')

# ---------------------------------------------------------------- what some of them carry on the body
q = part('sash', T)
q.add(tube([(12.6, 42.6, 2), (8.4, 37, 12), (1, 26, 14.2), (-7, 14.5, 12.8), (-13.2, 7, 4.6)], [3.0, 3.6, 3.8, 3.6, 3.0], 12, 0.26), 'accent')
q.add(tube([(-13, 7, 5.4), (-14.6, -3, 6.6), (-14.4, -13, 7.4)], [2.4, 3.6, 3.2], 10, 0.26), 'accent', seg=skirted)
q.add(ball((-12.6, 7.4, 6.8), (3.4, 3.4, 2.6), 12, 8), 'gold')

q = part('bandolier', T)
q.add(tube([(12.8, 42, 2), (8.2, 36, 12.2), (0.6, 25.5, 13.6), (-7.4, 14.2, 12), (-13.6, 7, 4)], 2.6, 10, 0.34), 'leather2')
for t in (0.1, 0.32, 0.54, 0.76):
    x, y = lerp(9.4, -9, t), lerp(37.6, 12.4, t)
    q.add(tube([(x - 1.6, y - 3.2, 14.2 - abs(x) * 0.16), (x + 1.8, y + 4, 14.6 - abs(x) * 0.16)], 1.6, 8), 'gold')

q = part('pouch', T, skirted)
q.add(ball((11.4, -1, 9.4), (5.4, 5.6, 4.4), 14, 9), 'leather')
q.add(tube([(7.4, 1.4, 12.2), (11.6, 0.4, 14), (15.4, 1.4, 10.4)], 1.4, 8), 'leather2')
q.add(tube([(11.6, 3.6, 10), (12.4, 8, 10.8), (15, 10, 11)], 0.8, 6), 'trim')

# the shellback's dome
q = part('shell', T)
q.add(ball((0, 24, -13), (22, 25, 14.5), 26, 16, lambda p: (p[0], p[1], p[2] if p[2] < 2 else 2)), 'dye2')
q.add(ring((0, 0, 0), 22.4, 25.4, 2.4, 2.4, 34), 'bone', at=chain(lambda p: (p[0], p[2], p[1]), move((0, 24, -11.6))))
for x, y, r in ((0, 24, 7.6), (0, 38.6, 6.2), (0, 9.4, 6.2), (12.4, 31.4, 5.8), (-12.4, 31.4, 5.8), (12.4, 16.6, 5.8), (-12.4, 16.6, 5.8)):
    d = math.sqrt(max(0.05, 1 - (x / 22) ** 2 - ((y - 24) / 25) ** 2))
    n = Vector((x / 22 ** 2, (y - 24) / 25 ** 2, -d / 14.5)).normalized()
    o = Vector((x, y, -13 - 14.5 * d))
    s = n.cross(Vector((0, 1, 0))).normalized()
    u = s.cross(n)
    hexa = [o + (s * math.cos(TAU * k / 6) + u * math.sin(TAU * k / 6)) * r for k in range(6)]
    rows = [[tuple(h - n * 2.4) for h in hexa], [tuple(h + n * 0.6) for h in hexa], [tuple(o + (h - o) * 0.78 + n * 1.8) for h in hexa]]
    v = [p for r_ in rows for p in r_] + [tuple(o + n * 2.0), tuple(o - n * 2.4)]
    q.add((v, [(i * 6 + j, i * 6 + (j + 1) % 6, (i + 1) * 6 + (j + 1) % 6, (i + 1) * 6 + j) for i in range(2) for j in range(6)] + [(12 + j, 12 + (j + 1) % 6, 18) for j in range(6)] + [(j, (j + 1) % 6, 19) for j in range(6)]), 'dye', sharp=25)

# the seedpod's pod, splitting along its seam
q = part('pod', T)
q.add(ball((0, 29, -20), (13.5, 19, 12), 20, 14, lambda p: (p[0] * (1 - 0.12 * smooth(4, 18, p[1])), p[1], p[2])), 'leaf')
q.add(tube([(0, 29 + 19.4 * math.cos(a), -20 - 12.4 * math.sin(a)) for a in [lerp(0.15, 3.0, i / 14) for i in range(15)]], [0.5] + [2.0] * 13 + [0.5], 8), 'glow')
for s in (-1, 1):
    q.add(tube([(0, 47, -20), (s * 8, 53, -20), (s * 17, 52, -21)], [1.8, 4.6, 0.5], 9, 0.3, (0, 1, 0.2)), 'leaf')

# ---------------------------------------------------------------- build, bake the occlusion, write
obs = {p.name: p.build(MATS) for p in parts}
assert len(obs) == len(parts), 'two parts share a name'

# what a part is shaded by: itself and the plain body
BASE = ['head', 'tunic', 'armF', 'armB', 'handF', 'handB', 'legF', 'legB', 'bootF', 'bootB', 'footF', 'footB']
DIRS = []
for i in range(40):
    z = 1 - (i + 0.5) / 40
    r, a = math.sqrt(z), i * 2.399963
    DIRS.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - z))))
REACH = 15.0


def bvh(names):
    vs, fs = [], []
    for n in names:
        me = obs[n].data
        o = len(vs)
        vs += [v.co.copy() for v in me.vertices]
        fs += [tuple(o + i for i in f.vertices) for f in me.polygons]
    return BVHTree.FromPolygons(vs, fs)


# the head is shaded by the brim and hood it nearly always wears, but not by the parts of the face
for name, ob in obs.items():
    me = ob.data
    skip = name.startswith(('eyes', 'mouth', 'brow', 'blush', 'freckles', 'fangs'))
    ao = me.attributes.new('_AO', 'FLOAT', 'POINT')
    if skip:
        for d in ao.data:
            d.value = 1.0
        continue
    tree = bvh(list(dict.fromkeys([name] + BASE)))
    for v, d in zip(me.vertices, ao.data):
        n = v.normal
        t = n.orthogonal().normalized()
        b = n.cross(t)
        o = v.co + n * 0.35
        k = 0.0
        for q in DIRS:
            hit = tree.ray_cast(o, t * q.x + b * q.y + n * q.z, REACH)
            if hit[0] is not None:
                k += 1 - hit[3] / REACH
        d.value = 1 - k / len(DIRS)

tris = {n: sum(len(f.vertices) - 2 for f in o.data.polygons) for n, o in obs.items()}
print('parts', len(obs), 'triangles', sum(tris.values()))
def total(names):
    return sum(tris[n] for n in names.split())


PLAIN = ' '.join(BASE)
print('hero', total(PLAIN + ' ears hair belt collar hat_hero quiver strap scarf scarftail blush freckles'),
      'full plate', total(PLAIN + ' helm crest cape gorget cuirass tassets ' + ' '.join(n + s for n in ('bracer', 'greave', 'sabaton', 'pauldron') for s in 'FB')))
print(' '.join(f'{n}:{t}' for n, t in sorted(tris.items(), key=lambda x: -x[1])[:16]))

bpy.ops.export_scene.gltf(filepath=os.path.abspath(GLB), export_format='GLB', export_yup=True, export_attributes=True, export_animations=False, export_skins=False,
                          export_morph=False, export_texcoords=False, export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False)
if BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(BLEND), compress=True)
print('wrote', os.path.abspath(GLB), os.path.getsize(GLB) // 1024, 'KB')
