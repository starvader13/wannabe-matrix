"""Builds the cars: smooth bodywork, a cabin behind real glass, lamps and panel lines laid onto the skin by ray.

    /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/build_cars.py

PREVIEW=<dir> also renders each one. Original designs, no real make or badge. Front is Blender -Y, 1 m = metre() tiles.
Material names matter: the game recolours Paint and lights Headlight and Taillight.
"""
import os, sys, math
os.environ['ONLY'] = 'none'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import build_models as B
from build_models import Part, mat, hexc, metre, export, reset

tau = math.tau


def pchip(ks):
    """A smooth curve through (x, y) points that never overshoots them."""
    xs, ys = [k[0] for k in ks], [k[1] for k in ks]
    n = len(xs)
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]]

    def f(x):
        if x <= xs[0]: return ys[0]
        if x >= xs[-1]: return ys[-1]
        i = max(k for k in range(n - 1) if xs[k] <= x)
        h = xs[i + 1] - xs[i]; t = (x - xs[i]) / h
        return (1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h * m[i + 1]
    return f


def mats():
    return dict(paint=mat('Paint', hexc('#a8342a'), 0.32, 0.2), glass=mat('Glass', hexc('#10161b'), 0.05, 0.0),
                trim=mat('Trim', hexc('#17191b'), 0.55), gloss=mat('Gloss', hexc('#0b0c0e'), 0.15),
                inside=mat('Interior', hexc('#2b2623'), 0.9), seam=mat('Seam', hexc('#060607'), 0.9),
                chrome=mat('Chrome', hexc('#d4d8da'), 0.18, 1.0), tyre=mat('Tyre', hexc('#141415'), 0.92),
                rim=mat('Rim', hexc('#aeb3b8'), 0.28, 0.9), head=mat('Headlight', hexc('#f4efe2'), 0.2),
                tail=mat('Taillight', hexc('#a3141a'), 0.25), plate=mat('Plate', hexc('#dcdcd6'), 0.6))


def wheel(name, x, y, R, tw, M, spokes):
    sd, w = (1 if x > 0 else -1), tw / 2
    p = Part(name, (x, y, R), s=metre(), sharp=0.7)
    c = (x, y, R)
    W = lambda r, h: (r * R, h * w * sd)
    p.lathe([W(.67, -.9), W(.9, -1), W(.985, -.82), W(1, -.5), W(1, .5), W(.985, .82), W(.92, .98), W(.8, 1.03), W(.69, .93)], M['tyre'], 30, loc=c, axis=0, loop=True)
    p.lathe([W(0, -.6), W(.67, -.7), W(.69, .9), W(.665, .97), W(.63, .9), W(.6, .1), W(0, .05)], M['rim'], 30, loc=c, axis=0,
            mats=[M['rim'], M['trim']], matfn=lambda i, j, f: 1 if i >= 4 else 0)
    p.cyl(.47 * R, .02, (x + .16 * w * sd, y, R), M['chrome'], segs=22, rot=(0, math.pi / 2, 0))          # the brake disc
    for k in range(spokes):
        a = tau * k / spokes
        for off in ((-.1, .1) if spokes <= 5 else (0,)):
            def at(r, da, h): return (x + h * w * sd, y - r * R * math.sin(a + da), R + r * R * math.cos(a + da))
            p.strut(at(.16, off * 1.6, .62), at(.65, off * 1.3, .84), .023, M['rim'], segs=5, r2=.017)
    p.cyl(.15 * R, .05, (x + .62 * w * sd, y, R), M['rim'], segs=14, rot=(0, math.pi / 2, 0))
    p.cyl(.07 * R, .02, (x + .86 * w * sd, y, R), M['trim'], segs=10, rot=(0, math.pi / 2, 0))
    p.done()


class Car:
    def __init__(self, name, sp):
        reset()
        self.sp, self.M, self.name = sp, mats(), name
        self.e, self.hw0 = sp['L'] / 2, sp['W'] / 2
        self.R, self.Ra = sp['R'], sp['R'] + .055
        self.top, self.bot, self.gh, self.sh = pchip(sp['top']), pchip(sp['bot']), pchip(sp['gh']), pchip(sp['sho'])
        self.p = Part('Body', s=metre(), sharp=0.62)
        self.build()
        for n, sx, ay in (('WheelFL', 1, 0), ('WheelFR', -1, 0), ('WheelRL', 1, 1), ('WheelRR', -1, 1)):
            wheel(n, sx * (self.hw0 - sp['tw'] / 2 - .012), sp['axles'][ay], self.R, sp['tw'], self.M, sp['spokes'])
        if os.environ.get('PREVIEW'): preview(name, os.environ['PREVIEW'])
        export(name)

    # ---- the skin
    def hw(self, y):
        sp, a = self.sp, abs(y)
        s = max(0, (a - (self.e - sp['plan'])) / sp['plan'])
        return self.hw0 - (sp['taper'][0] if y < 0 else sp['taper'][1]) * s ** 2.6

    def arch(self, y):
        z = self.bot(y)
        for ay in self.sp['axles']:
            d = abs(y - ay)
            if d < self.Ra: z = max(z, self.R - .02 + math.sqrt(self.Ra ** 2 - d * d))
        return z

    def side(self, y, z):
        """Half width of the flank at height z: tucked in at the sill, fullest at the waist, one crisp line along it."""
        w, zc = self.hw(y), self.sp['line']
        w -= .055 * max(0, (.52 - z) / .28) ** 2
        w -= .05 * max(0, (z - zc) / .22) ** 1.6
        w += .014 * math.exp(-((z - zc) / .022) ** 2) - .012 * math.exp(-((z - zc + .09) / .06) ** 2)
        for ay in self.sp['axles']:                               # the wings swell a little over the wheels
            r = math.hypot(y - ay, z - self.R)
            if r > self.Ra - .02: w += .03 * math.exp(-((r - self.Ra) / .1) ** 2)
        return w

    def ring(self, y, inset):
        zl, zs, zt = self.arch(y), self.sh(y), self.top(y)
        zs = max(zs, zl + .03); zt = max(zt, zs + .01)
        half, m, n = [], 11, 9
        for i in range(m):
            z = zl + (zs - zl) * i / (m - 1)
            half.append((self.side(y, z), z))
        X = half[-1][0]
        for i in range(1, n + 1):
            t = i / n * math.pi / 2
            half.append((X * max(0, math.cos(t)) ** (2 / 2.7), zs + (zt - zs) * math.sin(t) ** (2 / 2.2)))
        half[-1] = (0, zt)
        mid = (zl + zt) / 2
        pts = []
        for x, z in half:
            k = 1 - inset / max(.2, self.hw0)
            pts.append((x * k, z + (mid - z) * min(1, inset / max(.1, (zt - zl) / 2)) * .8))
        full = pts + [(-x, z) for x, z in reversed(pts[:-1])]
        return [Vector((x, y, z)) for x, z in full]

    def build(self):
        sp, M, p, e = self.sp, self.M, self.p, self.e
        ys = {round(-e + 2 * e * k / 58, 4) for k in range(4, 55)}
        for ay in sp['axles']:
            ys = {y for y in ys if abs(abs(y - ay) - self.Ra) > .03 and abs(y - ay) > self.Ra or abs(y - ay) < self.Ra * .2}
            ys |= {round(ay - self.Ra * math.cos(math.pi * k / 14), 4) for k in range(15)}
        ys = {y for y in ys if abs(y) < e - .13}
        nose = [(0, .075), (.008, .05), (.022, .03), (.045, .014), (.08, .004), (.12, 0)]
        ins = {}
        for d, q in nose:
            ins[round(-e + d, 4)] = q; ins[round(e - d, 4)] = q
        ys = sorted(ys | set(ins))
        rows = len(self.ring(0, 0))
        g0, g1 = sp['gh'][0][0], sp['gh'][-1][0]

        def bm(i, j, f):
            if f.normal.z < -.6: return 1
            y = (ys[i] + ys[min(i + 1, len(ys) - 1)]) / 2
            c = f.calc_center_median()
            return 2 if g0 + .16 < y < g1 - .12 and c.z > self.sh(y) and abs(c.x) < self.hw(y) - .2 else 0
        p.loft([self.ring(y, ins.get(y, 0)) for y in ys], [M['paint'], M['trim'], M['inside']], matfn=bm)

        # the glasshouse
        gy = {round(g0 + (g1 - g0) * k / 34, 4) for k in range(35)}
        for a, b in sp['windows'] + [sp['roof']]: gy |= {a, b}
        gy = sorted(gy); gy = [y for k, y in enumerate(gy) if k == 0 or y - gy[k - 1] > .014 or any(y in w for w in sp['windows'])]

        self.gframe = lambda y: self._gframe(y)

        def gring(y):
            zb, zt, hb, ht = self._gframe(y); h = zt - zb
            half = [(hb + (ht - hb) * (t ** 1.35), zb + (h * .84) * t) for t in (0, .1, .3, .5, .7, .9, 1)]
            x0, z0 = half[-1]
            for k in range(1, 9):
                t = k / 8 * math.pi / 2
                half.append((x0 * max(0, math.cos(t)) ** (2 / 3.4), z0 + (zt - z0) * math.sin(t) ** (2 / 2.1)))
            half[-1] = (0, zt)
            return [Vector((x, y, z)) for x, z in half + [(-x, z) for x, z in reversed(half[:-1])]]
        G = len(gring(0))
        half = (G - 1) // 2

        def gm(i, j, f):
            y = (gy[i] + gy[i + 1]) / 2
            j = min(j, G - 2 - j) if j < G - 1 else -1
            if j < 0: return 3
            if j < 5:
                if j == 0: return 2
                return 1 if any(a < y < b for a, b in sp['windows']) else 0 if sp.get('van') else 2
            if j >= 8 or (j >= 7): return 0 if sp['roof'][0] < y < sp['roof'][1] else 1
            return 0
        p.loft([gring(y) for y in gy], [M['paint'], M['glass'], M['gloss'], M['inside']], matfn=gm)

        # a chassis to hide daylight, arch liners, cabin
        p.box((sp['W'] - .56, sp['L'] - .7, .3), (0, 0, .4), M['trim'], 0)
        for ay in sp['axles']:
            for s in (1, -1):
                x0, x1 = sorted((s * (self.hw0 - .3), s * (self.hw(ay) - .03)))
                p.arc((0, ay, self.R - .02), 0, self.Ra - .004, self.Ra + .02, x0, x1, 0, math.pi, M['trim'], steps=12)
        self.cabin()
        p.bm.faces.ensure_lookup_table()
        self.tree = BVHTree.FromBMesh(p.bm)
        self.details()
        p.done()

    def _gframe(self, y):
        zb = self.sh(y) - .012 + (self.top(y) - self.sh(y)) * .25
        zt = max(self.gh(y), zb + .015)
        hb = self.side(y, self.sh(y)) - .035
        return zb, zt, hb, hb - self.sp['tumble'] * min(1, (zt - zb) / .42)

    def cabin(self):
        p, M, sp = self.p, self.M, self.sp
        for k, y in enumerate(sp['seats']):
            z = self.top(y)
            for x in ((.37, -.37) if k == 0 or not sp.get('bench') else (.42, 0, -.42)):
                p.box((.46, .13, .5), (x, y, z - .02), M['inside'], .05, rot=(.18, 0, 0), seg=2)
                p.box((.25, .09, .15), (x, y + .07, z + .31), M['inside'], .035, rot=(.12, 0, 0), seg=2)
        y = sp['dash']
        p.box((1.3, .34, .16), (0, y, self.top(y) + .01), M['trim'], .05, seg=2)
        rings = []
        for k in range(16):
            a = tau * k / 16; c, s = math.cos(a), math.sin(a)
            rings.append([Vector((.37 + (.17 + .016 * math.cos(b)) * c, y + .3 + .016 * math.sin(b) - .17 * s * .35, self.top(y) + .1 + (.17 + .016 * math.cos(b)) * s * .93)) for b in (0, 2.1, 4.2)])
        p.loft(rings, [M['trim']], loop=True)

    # ---- things laid on the skin
    def cast(self, side, u, v):
        """Where a straight line from outside first meets the body. side: F front, R rear, L/S flanks, T top."""
        o, d = {'F': ((u, -9, v), (0, 1, 0)), 'R': ((u, 9, v), (0, -1, 0)), 'L': ((9, u, v), (-1, 0, 0)), 'S': ((-9, u, v), (1, 0, 0)), 'T': ((u, v, 9), (0, 0, -1))}[side]
        hit = self.tree.ray_cast(Vector(o), Vector(d))
        return (hit[0], hit[1]) if hit[0] else (None, None)

    def patch(self, side, quad, m, off=.004, nu=8, nv=3, rim=.02):
        """A panel following the skin. quad: four (u, v) corners, going round. `rim` sinks its edge so it has thickness."""
        a, b, c, d = [Vector((*q, 0)) for q in quad]
        bm = bmesh.new(); grid = []
        for j in range(-1, nv + 2):
            row = []
            for i in range(-1, nu + 2):
                s, t = min(1, max(0, i / nu)), min(1, max(0, j / nv))
                q = (a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + c * s) * t
                h, n = self.cast(side, q.x, q.y)
                if h is None: bm.free(); return
                edge = i in (-1, nu + 1) or j in (-1, nv + 1)
                row.append(bm.verts.new(h + n * (off if not edge else -rim)))
            grid.append(row)
        for j in range(len(grid) - 1):
            for i in range(len(grid[0]) - 1):
                f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])); f.smooth = True
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        f = max(bm.faces, key=lambda f: f.calc_area())
        n = self.cast(side, (a.x + c.x) / 2, (a.y + c.y) / 2)[1]
        if f.normal.dot(n) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        self.p._merge(bm, [m])

    def line(self, side, pts, m=None, w=.0055, off=.0016, step=.05):
        """A panel gap: a thin dark strip along the skin."""
        P = []
        for (a, b), (c, d) in zip(pts, pts[1:]):
            n = max(1, round(math.hypot(c - a, d - b) / step))
            P += [(a + (c - a) * k / n, b + (d - b) * k / n) for k in range(n)]
        P.append(pts[-1])
        H = [self.cast(side, *q) for q in P]; H = [h for h in H if h[0] is not None]
        bm = bmesh.new(); prev = None
        for k, (h, n) in enumerate(H):
            t = H[min(k + 1, len(H) - 1)][0] - H[max(k - 1, 0)][0]
            s = t.cross(n).normalized() * w
            cur = (bm.verts.new(h + n * off - s), bm.verts.new(h + n * off + s))
            if prev:
                f = bm.faces.new((prev[0], prev[1], cur[1], cur[0])); f.normal_update()
                if f.normal.dot(n) < 0: f.normal_flip()
            prev = cur
        self.p._merge(bm, [m or self.M['seam']])

    def details(self):
        sp, M, p, e = self.sp, self.M, self.p, self.e
        for s in (1, -1):
            for q in sp['lamps']: self.patch('F', [(s * u, v) for u, v in q], M['gloss'], .012, 16, 9)
            for q in sp['drl']: self.patch('F', [(s * u, v) for u, v in q], M['head'], .018, 10, 1, .0)
            for q in sp['tails']:
                cu, cv = sum(u for u, v in q) / 4, sum(v for u, v in q) / 4                        # a black surround, so the lamp reads on any paint
                self.patch('R', [(s * (u + math.copysign(.022, u - cu)), v + math.copysign(.02, v - cv)) for u, v in q], M['gloss'], .006, 14, 6)
            for q in sp['tails']: self.patch('R', [(s * u, v) for u, v in q], M['tail'], .016, 14, 5)
            for u, v, r in sp['beams']:
                h, n = self.cast('F', s * u, v)
                if h: p.sph(r, h + Vector((0, .004, 0)), M['head'], scale=(1, .45, 1), segs=12)
            F = 'L' if s > 0 else 'S'
            for L in sp['doors']: self.line(F, L)
            for y in sp['handles']:
                z = self.sh(y) - .085; h, n = self.cast(F, y, z)
                if h: p.box((.026, .17, .026), h + n * .014, M['paint'] if not sp.get('van') else M['trim'], .011, seg=2)
            y0, y1 = sp['axles'][0] + self.Ra + .05, sp['axles'][1] - self.Ra - .05
            self.patch(F, [(y0, .27), (y1, .27), (y1, .335), (y0, .335)], M['trim'], .012, 14, 1)      # the sill
            h, n = self.cast(F, sp['mirror'], self.sh(sp['mirror']) + .01)
            if h:
                x = h.x + s * .1; z = self.sh(sp['mirror']) + .1
                p.box((.2, .1, .13), (x, sp['mirror'], z), M['paint'], .045, seg=3)
                p.box((.16, .012, .095), (x, sp['mirror'] + .05, z), M['chrome'], .005)
                p.strut((h.x - s * .03, sp['mirror'], z - .07), (x, sp['mirror'], z - .04), .022, M['gloss'], segs=6)
            if sp.get('fuel') and s > 0:
                y = sp['fuel']; self.line(F, [(y - .07, .75), (y + .07, .75), (y + .07, .61), (y - .07, .61), (y - .07, .75)], step=.04)
        for q in sp['grille']: self.patch('F', q, M['gloss'], .005, 10, 3)
        for z, w in sp['slats']: self.patch('F', [(-w, z), (w, z), (w, z + .012), (-w, z + .012)], M['chrome'], .014, 10, 1, .0)
        for q in sp['bonnet']: self.line('T', q)
        for q in sp['boot']: self.line('R', q)
        self.patch('R', [(-.62, .26), (.62, .26), (.66, .42), (-.66, .42)], M['trim'], .008, 12, 3)         # rear valance
        for side, z in (('F', sp['plate'][0]), ('R', sp['plate'][1])):
            h = min((self.cast(side, u, z)[0] for u in (-.2, 0, .2)), key=lambda v: v.y if side == 'F' else -v.y)
            p.box((.5, .02, .115), (0, h.y + (-.012 if side == 'F' else .012), z), M['plate'], .006)
        for s in (1, -1):
            if sp.get('pipes'): p.cyl(.035, .12, (s * .5, e - .05, .29), M['chrome'], segs=12, rot=(math.pi / 2, 0, 0))
        # wipers and an aerial
        y = sp['gh'][0][0] + .05
        for x0 in (-.42, .12): 
            a, b = self.cast('T', x0, y)[0], self.cast('T', x0 + .46, y + .16)[0]
            if a and b: p.strut(a + Vector((0, 0, .012)), b + Vector((0, 0, .014)), .008, M['seam'], segs=4)
        h = self.cast('T', 0, sp['roof'][1] - .12)[0]
        p.box((.05, .16, .06), h + Vector((0, 0, .02)), M['gloss'], .02, rot=(-.25, 0, 0), seg=2)
        if sp.get('van'): p.box((sp['W'] - .34, .04, .86), (0, sp['windows'][0][1] + .12, 1.5), M['inside'], .01)     # the bulkhead behind the seats
        if sp.get('extra'): sp['extra'](self)


def preview(name, out):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .62, .72, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .8
    added = []
    for loc, e, size in (((-4, -5, 6), 500, 3), ((5, 3, 4), 250, 4)):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = size; o = bpy.data.objects.new('l', l); sc.collection.objects.link(o); o.location = loc
        o.rotation_euler = (Vector((0, 0, .4)) - o.location).to_track_quat('-Z', 'Y').to_euler(); added.append(o)
    me = bpy.data.meshes.new('floor'); me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
    fl = bpy.data.objects.new('floor', me); sc.collection.objects.link(fl); added.append(fl); me.materials.append(mat('Floor', (.12, .12, .13), .7))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; added.append(cam); cam.data.lens = 50
    g = bpy.data.materials['Glass'].node_tree.nodes['Principled BSDF']; g.inputs['Alpha'].default_value = .45
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 800, 450; sc.view_settings.view_transform = 'AgX'
    for tag, loc in (('front', (-3.1, -4.0, 1.5)), ('rear', (3.3, 3.8, 1.7))):
        cam.location = loc; cam.rotation_euler = (Vector((0, 0, .42)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, f'{name}_{tag}.png'); bpy.ops.render.render(write_still=True)
    g.inputs['Alpha'].default_value = 1
    for o in added: bpy.data.objects.remove(o)


def sedan():
    Car('car_sedan', dict(
        L=4.62, W=1.84, R=.335, tw=.23, axles=(-1.4, 1.38), spokes=5, plan=1.0, taper=(.19, .13), line=.72, tumble=.2,
        top=[(-2.31, .66), (-2.1, .75), (-1.6, .835), (-.95, .91), (0, .93), (1.5, .97), (2.15, .985), (2.31, .95)],
        sho=[(-2.31, .56), (-2.1, .65), (-1.6, .745), (-.9, .83), (0, .865), (1.5, .9), (2.15, .9), (2.31, .86)],
        bot=[(-2.31, .3), (-2.05, .22), (0, .21), (2.05, .24), (2.31, .36)],
        gh=[(-1.02, .89), (-.7, 1.1), (-.3, 1.33), (0, 1.42), (.3, 1.445), (.75, 1.42), (1.2, 1.28), (1.62, 1.08), (1.86, .97)],
        roof=(-.22, .95), windows=[(-.72, .12), (.2, 1.28)], seats=(.2, 1.02), bench=True, dash=-.5, mirror=-.66,
        doors=[[(-.86, .83), (-.93, .7), (-.93, .34)], [(.16, .86), (.16, .34)], [(1.2, .88), (1.16, .72), (.97, .5), (.93, .34)]], handles=(-.02, .95), fuel=1.62,
        lamps=[[(.42, .6), (.85, .63), (.86, .72), (.44, .675)]], drl=[[(.43, .668), (.85, .712), (.85, .724), (.43, .68)]], beams=[(.56, .638, .03), (.68, .652, .03)],
        tails=[[(.36, .79), (.86, .78), (.87, .87), (.36, .855)]],
        grille=[[(-.4, .5), (.4, .5), (.42, .655), (-.42, .655)], [(-.72, .3), (.72, .3), (.62, .42), (-.62, .42)]], slats=[(.54, .37), (.58, .38), (.62, .385)], plate=(.46, .6),
        bonnet=[[(-.66, -2.0), (-.72, -1.5), (-.76, -.98)], [(.66, -2.0), (.72, -1.5), (.76, -.98)]],
        boot=[[(-.7, .74), (.7, .74)], [(-.7, .74), (-.74, .9)], [(.7, .74), (.74, .9)]], pipes=True))


def hatch():
    def extra(c):
        c.p.box((1.16, .26, .035), (0, 1.7, 1.4), c.M['paint'], .015, seg=2, rot=(-.12, 0, 0))
    Car('car_hatch', dict(
        L=4.06, W=1.78, R=.315, tw=.215, axles=(-1.26, 1.27), spokes=7, plan=.85, taper=(.2, .1), line=.75, tumble=.17,
        top=[(-2.03, .68), (-1.85, .78), (-1.4, .87), (-.9, .94), (0, .95), (1.4, .98), (1.9, .99), (2.03, .96)],
        sho=[(-2.03, .57), (-1.85, .67), (-1.4, .78), (-.9, .85), (0, .885), (1.4, .92), (1.9, .92), (2.03, .88)],
        bot=[(-2.03, .3), (-1.8, .22), (0, .21), (1.8, .24), (2.03, .36)],
        gh=[(-.98, .92), (-.65, 1.16), (-.3, 1.37), (0, 1.47), (.5, 1.5), (1.3, 1.48), (1.66, 1.4), (1.84, 1.2), (1.96, .99)],
        roof=(-.2, 1.68), windows=[(-.68, .2), (.28, 1.36)], seats=(.22, 1.0), dash=-.48, mirror=-.62,
        doors=[[(-.82, .85), (-.88, .7), (-.88, .34)], [(.24, .88), (.24, .34)], [(1.1, .9), (1.05, .72), (.88, .5), (.84, .34)]], handles=(.06, .9), fuel=1.5,
        lamps=[[(.46, .62), (.82, .65), (.83, .77), (.5, .74)]], drl=[[(.48, .625), (.82, .655), (.82, .668), (.48, .638)]], beams=[(.66, .706, .042)],
        tails=[[(.58, .7), (.82, .69), (.81, .87), (.63, .86)]],
        grille=[[(-.44, .63), (.44, .63), (.46, .69), (-.46, .69)], [(-.66, .29), (.66, .29), (.56, .5), (-.56, .5)]], slats=[(.655, .42), (.39, .5)], plate=(.56, .68),
        bonnet=[[(-.62, -1.72), (-.68, -1.3), (-.72, -.92)], [(.62, -1.72), (.68, -1.3), (.72, -.92)]],
        boot=[[(-.58, .6), (.58, .6)], [(-.58, .6), (-.6, .94)], [(.58, .6), (.6, .94)]], extra=extra))


def van():
    def extra(c):
        p, M, e = c.p, c.M, c.e
        for s in (1, -1):
            c.patch('R', [(s * .07, 1.25), (s * .68, 1.25), (s * .66, 1.72), (s * .07, 1.72)], M['gloss'], .006, 5, 4)
        c.line('R', [(0, .5), (0, 1.9)], step=.1)
        p.box((1.66, .2, .12), (0, e + .03, .42), M['trim'], .03, seg=2)
        for F in 'LS':
            c.line(F, [(-.12, 1.05), (1.9, 1.05)], M['trim'], w=.012, off=.004)
            for y in (-.14, .86): c.line(F, [(y, .34), (y, 1.8)], step=.1)
    Car('car_van', dict(
        L=4.95, W=1.96, R=.345, tw=.24, axles=(-1.62, 1.6), spokes=6, van=True, plan=.7, taper=(.17, .05), line=.8, tumble=.1,
        top=[(-2.475, .78), (-2.3, .93), (-1.95, 1.05), (-1.6, 1.12), (0, 1.13), (2.3, 1.13), (2.475, 1.13)],
        sho=[(-2.475, .66), (-2.3, .82), (-1.95, .95), (-1.6, 1.02), (0, 1.05), (2.3, 1.05), (2.475, 1.05)],
        bot=[(-2.475, .32), (-2.2, .24), (0, .24), (2.2, .26), (2.475, .38)],
        gh=[(-1.9, 1.05), (-1.55, 1.42), (-1.15, 1.79), (-.85, 1.94), (-.4, 1.99), (2.2, 1.99), (2.38, 1.94), (2.45, 1.7)],
        roof=(-1.02, 3), windows=[(-1.48, -.34)], seats=(-.5,), dash=-1.3, mirror=-1.42,
        doors=[[(-1.6, .98), (-1.16, .62), (-1.14, .34)], [(-.26, 1.04), (-.26, .34)]], handles=(-.42, .02), fuel=None,
        lamps=[[(.52, .7), (.88, .73), (.9, .93), (.6, .86)]], drl=[[(.54, .705), (.88, .735), (.88, .75), (.54, .72)]], beams=[(.74, .81, .05)],
        tails=[[(.78, .7), (.9, .7), (.9, 1.12), (.78, 1.12)]],
        grille=[[(-.5, .62), (.5, .62), (.5, .8), (-.5, .8)], [(-.74, .33), (.74, .33), (.68, .5), (-.68, .5)]], slats=[(.67, .46), (.715, .46), (.76, .46)], plate=(.55, .62),
        bonnet=[[(-.7, -2.25), (-.78, -1.8)], [(.7, -2.25), (.78, -1.8)]], boot=[], extra=extra))


for f in (sedan, hatch, van): f()
print('CARS DONE')
