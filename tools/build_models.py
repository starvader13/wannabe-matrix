"""Builds every 3D model the game uses and writes them to assets/models as .glb files.

Run it with Blender, no window needed:
    /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/build_models.py

Scale: 1 unit = one street tile. Models face Blender -Y (which becomes "south", towards the camera).
Material names matter: the game recolours parts by material name (Coat, Skin, Hair, Wall ...).
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'models')
os.makedirs(OUT, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, rgb, rough=0.85, metal=0.0, emit=None, strength=1.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


def hexc(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)   # sRGB -> linear


def ss(t):
    """smoothstep on 0..1"""
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def keys(ks, x):
    """Linear interpolation through sorted (x, value) pairs."""
    if x <= ks[0][0]:
        return ks[0][1]
    for (x0, v0), (x1, v1) in zip(ks, ks[1:]):
        if x <= x1:
            t = (x - x0) / (x1 - x0) if x1 > x0 else 0
            return v0 + (v1 - v0) * t
    return ks[-1][1]


def ell(cx, cy, z, rx, ry, n=16, p=2.0):
    """A horizontal superellipse ring (p=2 ellipse, bigger p = boxier), counter-clockwise from +X."""
    out = []
    for i in range(n):
        a = math.tau * i / n
        c, s = math.cos(a), math.sin(a)
        out.append(Vector((cx + rx * math.copysign(abs(c) ** (2 / p), c), cy + ry * math.copysign(abs(s) ** (2 / p), s), z)))
    return out


def rrect(hw, z0, z1, rt, rb, y, k=3, cx=0.0):
    """A rounded rectangle in the XZ plane at depth y (for lofting car bodies along Y)."""
    h = z1 - z0
    rt = min(rt, h * 0.48, hw * 0.9)
    rb = min(rb, h * 0.48, hw * 0.9)
    pts = []
    for ccx, ccz, r, a0 in ((cx + hw - rb, z0 + rb, rb, -90), (cx + hw - rt, z1 - rt, rt, 0),
                            (cx - hw + rt, z1 - rt, rt, 90), (cx - hw + rb, z0 + rb, rb, 180)):
        for t in range(k):
            a = math.radians(a0 + 90 * t / (k - 1))
            pts.append(Vector((ccx + r * math.cos(a), y, ccz + r * math.sin(a))))
    return pts


AXES = {0: (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))),       # axis, u, v
        1: (Vector((0, 1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))),
        2: (Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0)))}


class Part:
    """One mesh object built up from simple shapes.

    s: a scale applied to the finished mesh and origin (used to build street props in metres).
    sharp: if set, edges sharper than this angle (radians) are split for shading, everything else is smooth.
    """

    def __init__(self, name, origin=(0, 0, 0), parent=None, s=1.0, sharp=None):
        self.name, self.origin, self.parent = name, Vector(origin), parent
        self.s, self.sharp = s, sharp
        self.bm = bmesh.new()
        self.mats = []
        self.obj = None

    def _merge(self, bm, mats, loc=(0, 0, 0), rot=(0, 0, 0)):
        """bm's faces carry material indices into `mats`; remap them to this part and merge."""
        idx = []
        for m in mats:
            if m not in self.mats:
                self.mats.append(m)
            idx.append(self.mats.index(m))
        for f in bm.faces:
            f.material_index = idx[min(f.material_index, len(idx) - 1)]
        M = Matrix.Translation(Vector(loc) - self.origin) @ Euler(rot).to_matrix().to_4x4()
        bm.transform(M)
        tmp = bpy.data.meshes.new('tmp')
        bm.to_mesh(tmp)
        bm.free()
        self.bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        return self

    def _put(self, bm, m, loc, rot, smooth):
        for f in bm.faces:
            f.material_index = 0
            f.smooth = smooth
        return self._merge(bm, [m], loc, rot)

    def box(self, size, loc, m, bevel=0.02, rot=(0, 0, 0), seg=1):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
        if bevel:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * 0.45), segments=seg, profile=0.5, affect='EDGES')
        return self._put(bm, m, loc, rot, False)

    def cyl(self, r, h, loc, m, r2=None, segs=14, rot=(0, 0, 0), smooth=True):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h)
        self._put(bm, m, loc, rot, smooth)
        return self

    def strut(self, a, b, r, m, segs=8, r2=None):
        """A cylinder from point a to point b."""
        a, b = Vector(a), Vector(b)
        d = b - a
        rot = d.to_track_quat('Z', 'Y').to_euler()
        return self.cyl(r, d.length, (a + b) / 2, m, r2=r2, segs=segs, rot=rot)

    def sph(self, r, loc, m, scale=(1, 1, 1), segs=14, cut=None, rot=(0, 0, 0)):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=max(6, segs * 2 // 3), radius=r)
        for v in bm.verts:
            v.co.x *= scale[0]; v.co.y *= scale[1]; v.co.z *= scale[2]
        if cut:      # (point, normal): throw away the side the normal points at
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector(cut[0]), plane_no=Vector(cut[1]).normalized(), clear_outer=True)
        return self._put(bm, m, loc, rot, True)

    def ico(self, r, loc, m, scale=(1, 1, 1), sub=2, smooth=False, noise=0.0, seed=1):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        for v in bm.verts:
            if noise:
                h = math.sin(v.co.x * 12.9898 * seed + v.co.y * 78.233 + v.co.z * 37.719) * 43758.5453
                v.co *= 1 + noise * ((h - math.floor(h)) - 0.5)
            v.co.x *= scale[0]; v.co.y *= scale[1]; v.co.z *= scale[2]
        return self._put(bm, m, loc, (0, 0, 0), smooth)

    def loft(self, rings, mats, matfn=None, caps=(True, True), loop=False, smooth=True, capmat=0,
             loc=(0, 0, 0), rot=(0, 0, 0), post=None):
        """Skin a list of equal-length closed rings of points. matfn(i, j, face) -> index into mats."""
        bm = bmesh.new()
        vs = [[bm.verts.new(p) for p in r] for r in rings]
        n, R = max(len(r) for r in rings), len(rings)
        info = []
        for i in range(R if loop else R - 1):
            a, b = vs[i], vs[(i + 1) % R]
            for j in range(n):
                if len(a) == 1:            # a single point closes the end with a fan
                    f = bm.faces.new((a[0], b[(j + 1) % n], b[j]))
                elif len(b) == 1:
                    f = bm.faces.new((a[j], a[(j + 1) % n], b[0]))
                else:
                    f = bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
                info.append((f, i, j))
        capf = []
        if not loop:
            if caps[0] and len(vs[0]) > 2:
                capf.append(bm.faces.new(vs[0]))
            if caps[1] and len(vs[-1]) > 2:
                capf.append(bm.faces.new(list(reversed(vs[-1]))))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        for f, i, j in info:
            f.material_index = matfn(i, j, f) if matfn else 0
            f.smooth = smooth
        for f in capf:
            f.material_index = capmat
            f.smooth = False
        if post:
            post(bm)
        return self._merge(bm, mats, loc, rot)

    def lathe(self, prof, m, segs=16, loc=(0, 0, 0), axis=2, loop=False, smooth=True, mats=None, matfn=None,
              scale=(1, 1), rot=None, a0=0.0):
        """Spin a (radius, height) profile around an axis (0=X, 1=Y, 2=Z) placed at loc."""
        ax, u, v = AXES[axis]
        rings = []
        for r, h in prof:
            if r <= 0:
                rings.append([ax * h])
                continue
            rings.append([u * (r * math.cos(a0 + math.tau * k / segs) * scale[0]) + v * (r * math.sin(a0 + math.tau * k / segs) * scale[1]) + ax * h
                          for k in range(segs)])
        return self.loft(rings, mats or [m], matfn, loop=loop, smooth=smooth, loc=loc, rot=rot or (0, 0, 0))

    def arc(self, c, axis, r0, r1, w0, w1, a0, a1, m, steps=8, smooth=True):
        """A thick curved band: rectangle (r0..r1 x w0..w1) swept from angle a0 to a1 around an axis through c."""
        ax, u, v = AXES[axis]
        c = Vector(c)
        rings = []
        for k in range(steps + 1):
            a = a0 + (a1 - a0) * k / steps
            d = u * math.cos(a) + v * math.sin(a)
            rings.append([c + d * r + ax * w for r, w in ((r0, w0), (r1, w0), (r1, w1), (r0, w1))])
        return self.loft(rings, [m], smooth=smooth)

    def quad(self, pts, m):
        """A single face with a full 0..1 UV map (for surfaces the game may draw on)."""
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new('UVMap')
        f = bm.faces.new([bm.verts.new(p) for p in pts])
        for loop, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop[uv].uv = t
        return self._put(bm, m, (0, 0, 0), (0, 0, 0), False)

    def limb(self, top, bottom, r1, r2, m, x=0, y=0, segs=10, bulge=1.0):
        """A tapered capsule from height `top` down to `bottom`, rounded at both ends."""
        L = top - bottom
        prof = [(0, bottom - r2), (r2 * 0.72, bottom - r2 * 0.7), (r2, bottom), ((r2 + (r1 - r2) * 0.55) * bulge, bottom + L * 0.55),
                (r1, top), (r1 * 0.72, top + r1 * 0.7), (0, top + r1)]
        return self.lathe(prof, m, segs, loc=(x, y, 0))

    def done(self):
        if self.s != 1.0:
            self.bm.transform(Matrix.Scale(self.s, 4))
            self.origin = self.origin * self.s
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        if self.sharp is not None:
            for poly in me.polygons:
                poly.use_smooth = True
            me.set_sharp_from_angle(angle=self.sharp)
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        if self.parent:
            ob.parent = self.parent.obj
            ob.location = self.origin - self.parent.origin
        else:
            ob.location = self.origin
        self.obj = ob
        return self


def tris():
    n = 0
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            n += len(o.data.loop_triangles)
    return n


def export(name):
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', export_yup=True,
                              export_apply=False, export_animations=False, use_selection=False)
    print('wrote', name, tris(), 'tris')


# ---------------------------------------------------------------- people

HC = 1.1298        # the character's standing height in Blender units; measured again when character() runs
TORSO = [(0.48, 0.128, 0.077, 0.0), (0.495, 0.135, 0.082, 0.0), (0.54, 0.142, 0.086, 0.0), (0.60, 0.139, 0.084, 0.0),
         (0.68, 0.148, 0.090, -0.004), (0.76, 0.157, 0.091, -0.002), (0.805, 0.152, 0.086, 0.0),
         (0.835, 0.122, 0.074, 0.002), (0.857, 0.070, 0.055, 0.004)]          # (z, half width, half depth, y offset)
TP = 2.5


def torso_at(z):
    return (keys([(k[0], k[1]) for k in TORSO], z), keys([(k[0], k[2]) for k in TORSO], z), keys([(k[0], k[3]) for k in TORSO], z))


def chest_y(x, z):
    """Front surface of the torso (y) at x, z."""
    rx, ry, cy = torso_at(z)
    t = min(0.999, abs(x) / rx)
    return cy - ry * (1 - t ** TP) ** (1 / TP)


def front_strip(p, path, m, off0, off1):
    """A thin band lying on the chest. path: [(z, x_left, x_right)], offsets are outward from the surface."""
    rings = []
    for z, xa, xb in path:
        rings.append([Vector((xa, chest_y(xa, z) - off0, z)), Vector((xb, chest_y(xb, z) - off0, z)),
                      Vector((xb, chest_y(xb, z) - off1, z)), Vector((xa, chest_y(xa, z) - off1, z))])
    p.loft(rings, [m], smooth=False)


def character():
    global HC
    reset()
    coat = mat('Coat', hexc('#ff8a1f'), 0.9)
    skin = mat('Skin', hexc('#c98d62'), 0.75)
    hair = mat('Hair', hexc('#2c2320'), 0.95)
    pants = mat('Pants', hexc('#3b3f4a'), 0.9)
    shoes = mat('Shoes', hexc('#2a2422'), 0.7)
    eye = mat('Eye', hexc('#1b1512'), 0.4)
    stripe = mat('Stripe', hexc('#ffe14d'), 0.8)
    gun = mat('Gun', hexc('#2b2b30'), 0.45, 0.6)
    sole = mat('Sole', hexc('#4a4744'), 0.9)                  # new materials: the game leaves these alone
    belt = mat('Belt', hexc('#2e2723'), 0.6)
    buckle = mat('Buckle', hexc('#9a958c'), 0.35, 0.8)
    shirt = mat('Shirt', hexc('#dcd8cf'), 0.85)

    root = Part('Root').done()
    hips = Part('Hips', (0, 0, 0.5), root)
    HK = [(0.43, 0.1, 0.062), (0.445, 0.128, 0.076), (0.5, 0.137, 0.082), (0.555, 0.13, 0.078), (0.568, 0.1, 0.06)]
    hips.loft([ell(0, 0, z, rx, ry, 16, 2.4) for z, rx, ry in HK], [pants])
    hips.done()

    torso = Part('Torso', (0, 0, 0.5), hips)
    torso.loft([ell(0, cy, z, rx, ry, 20, TP) for z, rx, ry, cy in TORSO], [coat])
    torso.sph(0.06, (0.162, 0, 0.8), coat, scale=(1, 1.05, 0.95), segs=10).sph(0.06, (-0.162, 0, 0.8), coat, scale=(1, 1.05, 0.95), segs=10)
    torso.cyl(0.041, 0.08, (0, 0.004, 0.865), skin, r2=0.039, segs=12)
    torso.lathe([(0.06, 0), (0.077, 0), (0.07, 0.05), (0.06, 0.05)], coat, 14, loc=(0, 0.006, 0.828), loop=True,
                scale=(1, 0.86), rot=(0.18, 0, 0))                                         # collar
    vw = lambda z: 0.003 + 0.042 * (z - 0.69) / 0.16                                      # half width of the open neck
    zs = [0.69, 0.73, 0.77, 0.81, 0.85]
    front_strip(torso, [(z, -vw(z), vw(z)) for z in zs], shirt, -0.004, 0.002)          # shirt in the V
    for sx in (1, -1):                                                                     # lapels
        front_strip(torso, [(z, sx * vw(z), sx * (vw(z) + 0.012 + 0.03 * (z - 0.69) / 0.16)) for z in zs], coat, 0.0, 0.009)
    for z in (0.655, 0.605):
        torso.box((0.016, 0.008, 0.016), (0, chest_y(0, z) - 0.002, z), belt, 0, rot=(0, 0.785, 0))
    bz0, bz1 = 0.538, 0.572                                                                # belt round the coat
    torso.loft([ell(0, torso_at(z)[2], z, torso_at(z)[0] * 1.045, torso_at(z)[1] * 1.07, 20, TP) for z in (bz0, bz1)], [belt], smooth=True)
    torso.box((0.05, 0.012, 0.042), (0, chest_y(0, 0.555) * 1.07 - 0.004, 0.555), buckle, 0.006)
    torso.box((0.03, 0.014, 0.022), (0, chest_y(0, 0.555) * 1.07 - 0.006, 0.555), belt, 0)
    for sx in (1, -1):                                                                     # pocket flaps
        torso.box((0.075, 0.01, 0.022), (sx * 0.075, chest_y(0.075, 0.6) - 0.002, 0.6), coat, 0)
    torso.done()

    TAIL = [(0.545, 0.141, 0.088), (0.45, 0.152, 0.1), (0.33, 0.165, 0.114), (0.22, 0.178, 0.128)]

    def tail_ring(z, rx, ry, k=1.0, t=0.014):
        outer = [Vector((rx * k * math.cos(a), ry * k * math.sin(a), z)) for a in [math.radians(-28 + 236 * i / 9) for i in range(10)]]
        inner = [Vector((v.x * (1 - t / rx), v.y * (1 - t / ry), z)) for v in reversed(outer)]
        return outer + inner

    tail = Part('CoatTail', (0, 0, 0.5), torso)                                         # long coat, for the people who wear one
    tail.loft([tail_ring(*r) for r in TAIL], [coat])
    tail.done()

    def band(bm, x0, x1):
        g = lambda: bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=g(), plane_co=Vector((x1, 0, 0)), plane_no=Vector((1, 0, 0)), clear_outer=True)
        bmesh.ops.bisect_plane(bm, geom=g(), plane_co=Vector((x0, 0, 0)), plane_no=Vector((-1, 0, 0)), clear_outer=True)

    st = Part('Stripe', (0, 0, 0.5), torso)
    st.loft([ell(0, cy, z, rx * 1.03, ry * 1.045, 40, TP) for z, rx, ry, cy in TORSO[1:-1]], [stripe], post=lambda bm: band(bm, 0.0325, 0.0875))
    st.loft([tail_ring(z, rx, ry, 1.03, 0.03) for z, rx, ry in TAIL], [stripe], post=lambda bm: band(bm, 0.0325, 0.0875))
    st.done()

    head = Part('Head', (0, 0, 0.88), torso)
    head.sph(0.108, (0, 0, 0.985), skin, scale=(0.95, 1.0, 1.12), segs=16)
    for sx in (1, -1):
        head.sph(0.016, (sx * 0.039, -0.095, 0.995), eye, scale=(1, 0.7, 1.15), segs=6)
        head.box((0.038, 0.012, 0.011), (sx * 0.041, -0.095, 1.024), hair, 0, rot=(0.25, 0, sx * -0.12))   # eyebrows
        head.sph(0.024, (sx * 0.102, 0.004, 0.982), skin, scale=(0.42, 0.75, 1.3), segs=8)                    # ears
    head.sph(0.018, (0, -0.104, 0.968), skin, scale=(0.75, 0.9, 1.45), segs=8, rot=(0.25, 0, 0))   # nose
    head.sph(0.011, (0, -0.116, 0.957), skin, segs=6)
    head.done()

    h = Part('Hair', (0, 0, 0.88), head)
    h.sph(0.118, (0, 0.012, 1.0), hair, scale=(0.97, 1.02, 1.1), segs=18, cut=((0, -0.02, -0.005), (0, -0.75, -0.66)))
    h.done()
    hl = Part('HairLong', (0, 0, 0.88), head)                                           # shoulder-length, worn by some
    hl.sph(0.12, (0, 0.05, 0.93), hair, scale=(0.95, 0.75, 1.25), segs=14, cut=((0, -0.03, 0), (0, -1, 0)))
    hl.done()
    hb = Part('HairBun', (0, 0, 0.88), head)
    hb.sph(0.055, (0, 0.085, 1.09), hair, segs=10)
    hb.lathe([(0.03, 0), (0.05, 0), (0.05, 0.012), (0.03, 0.012)], hair, 8, loc=(0, 0.06, 1.05), loop=True, rot=(-0.9, 0, 0))
    hb.done()

    for side, sx in (('L', 1), ('R', -1)):
        x = 0.185 * sx
        arm = Part('Arm' + side, (x, 0, 0.8), torso)
        arm.limb(0.8, 0.615, 0.052, 0.046, coat, x=x, bulge=1.04).done()
        fore = Part('Fore' + side, (x, 0, 0.61), arm)
        fore.limb(0.61, 0.47, 0.045, 0.039, coat, x=x)
        fore.lathe([(0.036, 0), (0.049, 0), (0.05, 0.03), (0.04, 0.035)], coat, 10, loc=(x, 0, 0.445), loop=True)   # cuff
        fore.cyl(0.027, 0.04, (x, 0, 0.44), skin, segs=10)                                                       # wrist
        fore.sph(0.046, (x, 0.002, 0.398), skin, scale=(0.6, 0.95, 1.22), segs=10)                               # mitten hand
        fore.sph(0.017, (x - sx * 0.008, -0.036, 0.414), skin, scale=(0.95, 1, 1.75), segs=6, rot=(0.3, 0, 0))   # thumb
        fore.done()
        if side == 'R':
            g = Part('Gun', (x, 0, 0.405), fore)
            g.box((0.03, 0.05, 0.1), (x, -0.01, 0.39), gun, 0.008)
            g.box((0.034, 0.055, 0.2), (x, -0.04, 0.31), gun, 0.008)
            g.box((0.036, 0.04, 0.12), (x, -0.03, 0.3), gun, 0.004)
            g.cyl(0.009, 0.02, (x, -0.05, 0.205), gun, segs=8)
            g.done()
        leg = Part('Leg' + side, (0.082 * sx, 0, 0.5), hips)
        leg.limb(0.5, 0.275, 0.07, 0.058, pants, x=0.082 * sx, segs=10, bulge=1.03).done()
        shin = Part('Shin' + side, (0.082 * sx, 0, 0.27), leg)
        shin.lathe([(0, 0.326), (0.04, 0.31), (0.056, 0.27), (0.058, 0.21), (0.05, 0.14), (0.046, 0.1), (0.05, 0.085), (0.04, 0.07), (0, 0.07)],
                   pants, 10, loc=(0.082 * sx, 0, 0))
        shin.sph(0.06, (0.082 * sx, -0.033, 0.03), shoes, scale=(0.82, 1.72, 0.85), segs=12, cut=((0, 0, -0.012), (0, 0, -1)))
        shin.sph(0.045, (0.082 * sx, 0.0, 0.05), shoes, scale=(1.05, 1.1, 0.9), segs=8)              # heel and ankle
        shin.loft([ell(0.082 * sx, -0.034, z, 0.051 * k, 0.109 * k, 14, 3.0) for z, k in ((0, 0.93), (0.006, 1.0), (0.024, 1.0))], [sole])
        shin.done()
    bpy.context.view_layer.update()
    HC = max((o.matrix_world @ v.co).z for o in (head.obj, h.obj) for v in o.data.vertices)
    print('character height (Hc) =', round(HC, 4))
    export('character')


def sleeper():
    """Someone lying on a cot under a thin blanket. Head towards +Y (north)."""
    reset()
    blanket = mat('Blanket', hexc('#5a6e72'), 0.95)
    skin = mat('Skin', hexc('#c98d62'), 0.75)
    hair = mat('Hair', hexc('#2c2320'), 0.95)
    body = Part('Body')
    body.sph(0.3, (0, -0.15, 0.06), blanket, scale=(0.95, 2.3, 0.42), segs=20)
    body.sph(0.16, (0, 0.33, 0.1), blanket, scale=(1.5, 0.75, 0.62), segs=14)            # shoulders
    body.sph(0.14, (0, -0.72, 0.1), blanket, scale=(1.4, 0.8, 0.8), segs=12)             # feet
    for sx in (-1, 1):
        body.sph(0.07, (sx * 0.09, -0.74, 0.14), blanket, scale=(0.9, 1.2, 0.9), segs=10)
    body.sph(0.3, (0, 0.27, 0.115), blanket, scale=(0.97, 0.13, 0.3), segs=18)          # turned-down edge
    body.done()
    head = Part('Head')
    head.sph(0.105, (0, 0.62, 0.12), skin, scale=(0.95, 1.1, 0.95), segs=18)
    head.sph(0.018, (0, 0.57, 0.215), skin, scale=(0.75, 1.45, 0.9), segs=10)           # nose, pointing up
    for sx in (-1, 1):
        head.sph(0.024, (sx * 0.1, 0.63, 0.12), skin, scale=(0.42, 1.3, 0.75), segs=8)  # ears
        head.box((0.03, 0.012, 0.006), (sx * 0.038, 0.598, 0.205), mat('Hair', (0, 0, 0)), 0.002)   # closed eyes
    head.sph(0.112, (0, 0.65, 0.115), hair, scale=(0.97, 1.05, 0.98), segs=18, cut=((0, -0.02, 0.01), (0, -0.7, 0.7)))
    head.done()
    crumple = Part('Crumple')                                                          # the blanket someone threw back when they got up
    crumple.ico(0.3, (0.08, -0.45, 0.07), blanket, scale=(1.0, 1.25, 0.4), sub=2, smooth=True, noise=0.25)
    crumple.ico(0.2, (-0.1, -0.2, 0.06), blanket, scale=(1.1, 0.9, 0.4), sub=2, smooth=True, noise=0.25, seed=2)
    crumple.ico(0.14, (0.15, -0.12, 0.05), blanket, scale=(1.2, 0.8, 0.45), sub=2, smooth=True, noise=0.3, seed=3)
    crumple.done()
    export('sleeper')


# ---------------------------------------------------------------- the city

def window(p, x, y, z, w, h, facing, frame, glass, sill=True):
    """facing: 'S' (front, -Y), 'N', 'E' (+X), 'W'."""
    d = 0.05
    if facing in ('S', 'N'):
        s = -1 if facing == 'S' else 1
        p.box((w + 0.1, d, h + 0.1), (x, y + s * 0.005, z), frame, 0.012)
        p.box((w, d, h), (x, y + s * 0.02, z), glass, 0)
        p.box((0.03, d, h), (x, y + s * 0.03, z), frame, 0)
        if sill:
            p.box((w + 0.18, 0.1, 0.05), (x, y + s * 0.04, z - h / 2 - 0.06), frame, 0.01)
    else:
        s = 1 if facing == 'E' else -1
        p.box((d, w + 0.1, h + 0.1), (x + s * 0.005, y, z), frame, 0.012)
        p.box((d, w, h), (x + s * 0.02, y, z), glass, 0)
        p.box((d, 0.03, h), (x + s * 0.03, y, z), frame, 0)
        if sill:
            p.box((0.1, w + 0.18, 0.05), (x + s * 0.04, y, z - h / 2 - 0.06), frame, 0.01)


def tree():
    reset()
    bark = mat('Bark', hexc('#7a5a44'), 0.95)
    l1 = mat('Leaf', hexc('#7fb685'), 0.95)
    l2 = mat('Leaf2', hexc('#a3d0a0'), 0.95)
    p = Part('Tree', sharp=0.9)
    p.lathe([(0, 0), (0.12, 0), (0.1, 0.03), (0.075, 0.1), (0.064, 0.3), (0.056, 0.62), (0.045, 0.9), (0, 0.98)], bark, 10)
    for k in range(4):                                                      # root flares
        a = math.tau * k / 4 + 0.4
        p.strut((0.03 * math.cos(a), 0.03 * math.sin(a), 0.14), (0.13 * math.cos(a), 0.13 * math.sin(a), 0.012), 0.026, bark, segs=5, r2=0.012)
    for a, z, ln in ((0.3, 0.72, 0.3), (2.4, 0.78, 0.28), (4.3, 0.68, 0.3)):  # branches up into the crown
        p.strut((0, 0, z), (ln * math.cos(a), ln * math.sin(a), z + 0.3), 0.03, bark, segs=6, r2=0.015)
    for k, (r, loc, m, sc) in enumerate((
            (0.4, (0, 0, 1.08), l1, (1, 1, 0.85)), (0.3, (0.24, -0.12, 1.3), l2, (1, 1, 0.85)), (0.28, (-0.25, 0.1, 1.24), l1, (1, 1, 1)),
            (0.25, (-0.05, -0.2, 1.48), l2, (1, 1, 0.9)), (0.26, (0.1, 0.25, 1.22), l1, (1, 1, 1)), (0.22, (0.28, 0.12, 1.05), l2, (1, 1, 0.9)),
            (0.2, (-0.22, -0.2, 1.0), l2, (1, 1, 0.9)), (0.18, (0.05, 0.08, 1.6), l1, (1, 1, 0.9)))):
        p.ico(r, loc, m, scale=sc, sub=2, noise=0.14, seed=k + 1)
    p.done()
    export('tree')


def lamp():
    reset()
    dark = mat('Dark', hexc('#3a3d40'), 0.6, 0.5)
    glow = mat('Lamp', hexc('#fff2c8'), 0.3, emit=hexc('#ffe2a0'), strength=3)
    p = Part('LampPost', sharp=0.7)
    p.lathe([(0, 0), (0.085, 0), (0.085, 0.03), (0.065, 0.05), (0.06, 0.2), (0.045, 0.26), (0.034, 0.3), (0, 0.3)], dark, 12)
    p.cyl(0.03, 1.6, (0, 0, 1.1), dark, r2=0.024, segs=12)
    for z in (0.3, 1.2):
        p.lathe([(0.03, z), (0.042, z + 0.012), (0.03, z + 0.03)], dark, 12, loop=True)
    p.sph(0.034, (0, 0, 1.9), dark, segs=10)
    pts = [(0, 0, 1.87)] + [(0, -0.34 * math.sin(t * math.pi / 2), 1.87 + 0.05 * math.sin(t * math.pi)) for t in (0.33, 0.66, 1.0)]
    for a, b in zip(pts, pts[1:]):                                          # gently curved arm
        p.strut(a, b, 0.017, dark, segs=8)
        p.sph(0.017, b, dark, segs=8)
    brace = [(0, -0.02 - 0.2 * math.sin(t * math.pi / 2), 1.66 + 0.2 * (1 - math.cos(t * math.pi / 2))) for t in (0, 0.33, 0.66, 1.0)]
    for a, b in zip(brace, brace[1:]):
        p.strut(a, b, 0.009, dark, segs=6)
    hy = -0.36
    p.lathe([(0, 1.95), (0.02, 1.95), (0.03, 1.92), (0.1, 1.85), (0.115, 1.82), (0.1, 1.815)], dark, 14, loc=(0, hy, 0))   # shade
    p.lathe([(0.09, 1.818), (0.08, 1.79), (0.05, 1.77), (0, 1.765)], glow, 14, loc=(0, hy, 0))
    p.done()
    export('lamp')


def bench():
    reset()
    wood = mat('Wood', hexc('#a07850'), 0.85)
    dark = mat('Dark', hexc('#3a3d40'), 0.6, 0.5)
    p = Part('Bench')
    for i in range(3):
        p.box((1.1, 0.1, 0.035), (0, -0.12 + i * 0.12, 0.3), wood, 0.01)
    for i in range(2):
        p.box((1.1, 0.03, 0.1), (0, 0.2, 0.42 + i * 0.13), wood, 0.01)
    for x in (-0.45, 0.45):
        p.box((0.05, 0.4, 0.3), (x, 0, 0.15), dark, 0.01)
        p.box((0.05, 0.04, 0.35), (x, 0.2, 0.45), dark, 0.01)
    p.done()
    export('bench')


def tower():
    reset()
    stone = mat('Stone', hexc('#e8c07a'), 0.9)
    trim = mat('Trim', hexc('#fbf3e4'), 0.85)
    tile = mat('RoofTile', hexc('#b0604a'), 0.85)
    face = mat('Face', hexc('#fbf3e4'), 0.6)
    ink = mat('Ink', hexc('#3a2e2a'), 0.6)
    p = Part('Tower')
    p.box((2.0, 2.0, 0.9), (0, 0, 0.45), stone, 0.05)
    p.box((2.1, 2.1, 0.14), (0, 0, 0.93), trim, 0.03)
    p.box((1.55, 1.55, 2.6), (0, 0, 2.2), stone, 0.04)
    p.box((0.5, 0.1, 0.9), (0, -1.0, 0.45), ink, 0.03)                                   # door
    for z in (1.6, 2.6):
        window(p, 0, -0.775, z, 0.3, 0.5, 'S', trim, ink, sill=False)
    p.box((1.75, 1.75, 0.14), (0, 0, 3.5), trim, 0.03)
    p.box((1.8, 1.8, 1.8), (0, 0, 4.45), stone, 0.05)                                    # clock housing
    p.box((1.95, 1.95, 0.14), (0, 0, 5.38), trim, 0.03)
    R = 0.72
    for ang, (dx, dy) in ((0, (0, -1)), (math.pi, (0, 1)), (math.pi / 2, (1, 0)), (-math.pi / 2, (-1, 0))):
        rot = (math.pi / 2, 0, ang)
        c = Vector((dx * 0.91, dy * 0.91, 4.45))
        p.cyl(R + 0.07, 0.05, c, ink, segs=28, rot=rot, smooth=False)
        p.cyl(R, 0.05, c + Vector((dx * 0.02, dy * 0.02, 0)), face, segs=28, rot=rot, smooth=False)
        for i in range(12):
            a = i / 12 * math.tau
            r = R * 0.86
            off = Vector((math.cos(a) * r, 0, math.sin(a) * r)) if dx == 0 else Vector((0, math.cos(a) * r, math.sin(a) * r))
            big = i % 3 == 0
            s = 0.07 if big else 0.04
            p.box((s, s, s), c + off + Vector((dx * 0.04, dy * 0.04, 0)), ink, 0)
    p.cyl(1.45, 1.5, (0, 0, 6.2), tile, r2=0.0, segs=4, rot=(0, 0, math.pi / 4), smooth=False)
    p.cyl(0.03, 0.6, (0, 0, 7.1), ink, segs=6)
    p.sph(0.08, (0, 0, 7.4), mat('Gold', hexc('#e0a83a'), 0.3, 0.9), segs=8)
    p.done()
    export('tower')


# ---------------------------------------------------------------- the Hall

def cot():
    reset()
    frame = mat('Frame', hexc('#3a4a50'), 0.5, 0.6)
    bed = mat('Mattress', hexc('#55686d'), 0.95)
    pillow = mat('Pillow', hexc('#8fa0a2'), 0.95)
    port = mat('Port', hexc('#22343a'), 0.5, 0.4)
    p = Part('Cot')
    p.box((1.0, 1.95, 0.06), (0, 0, 0.3), frame, 0.02)
    for x in (-0.45, 0.45):
        for y in (-0.9, 0.9):
            p.cyl(0.035, 0.3, (x, y, 0.15), frame, segs=8)
    p.box((0.92, 1.85, 0.12), (0, 0, 0.39), bed, 0.04)
    p.box((0.6, 0.36, 0.09), (0, 0.68, 0.48), pillow, 0.04)
    p.box((1.0, 0.06, 0.5), (0, 0.98, 0.5), frame, 0.02)                                 # headboard with the line socket
    p.box((0.3, 0.1, 0.2), (0, 1.03, 0.6), port, 0.02)
    p.done()
    export('cot')


def hall_props():
    reset()
    metal = mat('Metal', hexc('#2f4349'), 0.55, 0.5)
    metal2 = mat('Metal2', hexc('#3d555c'), 0.5, 0.6)
    dark = mat('Dark', hexc('#172428'), 0.6, 0.4)
    amber = mat('TinLight', hexc('#e0a83a'), 0.4, emit=hexc('#e0a83a'), strength=3)
    glow = mat('Glow', hexc('#2aa7c9'), 0.4, emit=hexc('#2aa7c9'), strength=3)
    screen = mat('Screen', hexc('#2aa7c9'), 0.3, emit=hexc('#2aa7c9'), strength=2)
    wood = mat('Wood', hexc('#6a5238'), 0.9)
    tin = mat('Tin', hexc('#c9a24a'), 0.35, 0.8)
    water = mat('Water', hexc('#7fb7c4'), 0.2, 0.3)
    lampglow = mat('LampGlow', hexc('#ffd98a'), 0.3, emit=hexc('#ffd98a'), strength=4)

    # each prop is built around its own origin, then moved along X so they do not overlap in the file
    def at(i):
        return i * 6.0

    x = at(0)
    p = Part('Locker', (x, 0, 0))
    p.box((1.35, 0.8, 1.7), (x, 0, 0.85), metal, 0.03)
    for sx in (-0.335, 0.335):
        p.box((0.62, 0.04, 1.56), (x + sx, -0.41, 0.85), metal2, 0.015)
        p.box((0.3, 0.02, 0.05), (x + sx, -0.435, 1.35), dark, 0)
        p.box((0.3, 0.02, 0.05), (x + sx, -0.435, 1.25), dark, 0)
        p.box((0.04, 0.04, 0.18), (x + sx * 0.3, -0.45, 0.85), dark, 0.01)
    p.done()
    lt = Part('LockerLight', (x, 0, 0), p)
    lt.box((0.16, 0.06, 0.08), (x + 0.4, -0.44, 1.55), amber, 0.02).done()

    x = at(1)
    p = Part('Tap', (x, 0, 0))
    p.box((0.6, 0.5, 0.8), (x, 0, 0.4), metal, 0.03)
    p.box((0.66, 0.56, 0.1), (x, 0, 0.85), metal2, 0.03)
    p.box((0.46, 0.36, 0.03), (x, 0, 0.905), water, 0)
    p.cyl(0.03, 0.35, (x, 0.2, 1.05), metal2, segs=8)
    p.cyl(0.03, 0.22, (x, 0.1, 1.2), metal2, segs=8, rot=(math.pi / 2, 0, 0))
    p.done()

    x = at(2)
    p = Part('Cabinet', (x, 0, 0))
    p.box((2.1, 2.4, 2.8), (x, 0, 1.4), dark, 0.05)
    p.box((2.2, 2.5, 0.15), (x, 0, 0.075), metal, 0.03)
    p.box((2.2, 2.5, 0.12), (x, 0, 2.82), metal, 0.03)
    for sx in (-0.95, 0.95):
        p.box((0.08, 0.06, 2.6), (x + sx, -1.22, 1.4), metal2, 0.01)
    p.done()
    g = Part('CabinetGlow', (x, 0, 0), p)
    for i in range(5):
        g.box((1.5, 0.05, 0.14), (x, -1.22, 0.55 + i * 0.45), glow, 0.02)
    g.box((0.3, 0.3, 0.06), (x, 0, 2.9), glow, 0.02)
    g.done()

    x = at(3)
    p = Part('Console', (x, 0, 0))
    p.box((1.3, 0.7, 0.06), (x, 0, 0.72), metal2, 0.02)
    for sx in (-0.58, 0.58):
        p.box((0.06, 0.6, 0.72), (x + sx, 0, 0.36), metal, 0.015)
    p.box((1.0, 0.08, 0.6), (x, 0.22, 1.08), dark, 0.03, rot=(-0.2, 0, 0))
    p.box((0.7, 0.26, 0.03), (x, -0.14, 0.765), dark, 0.01)
    p.box((0.4, 0.4, 0.45), (x + 0.3, 0.1, 0.24), dark, 0.03)
    p.done()
    s = Part('ConsoleScreen', (x, 0, 0), p)
    s.box((0.88, 0.02, 0.48), (x, 0.172, 1.07), screen, 0, rot=(-0.2, 0, 0)).done()
    p2 = Part('Stool', (x, 0, 0), p)
    p2.cyl(0.2, 0.06, (x, -0.75, 0.45), wood, segs=12)
    p2.cyl(0.04, 0.45, (x, -0.75, 0.22), metal, segs=8)
    p2.done()

    x = at(4)
    p = Part('Crate', (x, 0, 0))
    p.box((0.9, 0.7, 0.5), (x, 0, 0.25), wood, 0.02)
    for z in (0.1, 0.4):
        p.box((0.94, 0.74, 0.07), (x, 0, z), mat('Wood2', hexc('#4f3d2a'), 0.9), 0.01)
    p.done()
    for i, (dx, dy) in enumerate(((-0.25, -0.1), (0, 0.12), (0.25, -0.08), (-0.1, -0.22), (0.14, 0.2), (-0.3, 0.18))):
        t = Part('Tin%d' % i, (x, 0, 0), p)
        t.cyl(0.085, 0.13, (x + dx, dy, 0.565), tin, segs=10).done()

    x = at(5)
    p = Part('Lantern', (x, 0, 0))
    p.cyl(0.11, 0.05, (x, 0, 0.025), dark, segs=10)
    p.cyl(0.09, 0.04, (x, 0, 0.26), dark, segs=10)
    p.cyl(0.02, 0.1, (x, 0, 0.32), dark, segs=6)
    p.done()
    g = Part('LanternGlow', (x, 0, 0), p)
    g.cyl(0.075, 0.2, (x, 0, 0.15), lampglow, segs=10).done()

    x = at(6)
    p = Part('TinCarried', (x, 0, 0))
    p.cyl(0.085, 0.13, (x, 0, 0), tin, segs=10).done()
    export('hall_props')


def drone():
    reset()
    shell_m = mat('Shell', hexc('#cfd8da'), 0.35, 0.3)
    dark = mat('Dark', hexc('#22292c'), 0.5, 0.5)
    eye = mat('Eye', hexc('#2aa7c9'), 0.2, emit=hexc('#2aa7c9'), strength=5)
    p = Part('Drone')
    p.sph(0.36, (0, 0, 0), shell_m, scale=(1, 1.15, 0.5), segs=16)
    p.sph(0.2, (0, 0, 0.1), shell_m, scale=(1, 1, 0.6), segs=12)
    p.cyl(0.38, 0.04, (0, 0, -0.02), dark, segs=20)
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.box((0.3, 0.05, 0.03), (sx * 0.38, sy * 0.3, 0.02), dark, 0.01, rot=(0, 0, sx * sy * 0.6))
            p.cyl(0.16, 0.02, (sx * 0.5, sy * 0.38, 0.06), dark, segs=12)
    p.cyl(0.04, 0.22, (0, 0, -0.16), dark, segs=8)
    p.done()
    e = Part('DroneEye', (0, 0, 0), p)
    e.sph(0.1, (0, -0.36, -0.03), eye, segs=12).done()
    export('drone')


# ---------------------------------------------------------------- street furniture and traffic
# Everything below is built in metres and scaled so that a person (HC units tall) is 1.75 m.

def metre():
    return HC / 1.75


def car_mats():
    return dict(paint=mat('Paint', hexc('#b8382c'), 0.35, 0.25), glass=mat('Glass', hexc('#2c3a48'), 0.2, 0.35),
                trim=mat('Trim', hexc('#2a2c2f'), 0.6), tyre=mat('Tyre', hexc('#1d1d1f'), 0.92),
                rim=mat('Rim', hexc('#b9bdc2'), 0.3, 0.8), head=mat('Headlight', hexc('#efeadb'), 0.2),
                tail=mat('Taillight', hexc('#a3141a'), 0.3), plate=mat('Plate', hexc('#dcdcd6'), 0.6))


def wheel(name, x, y, R, tw, M):
    """A wheel object with its origin on the hub, axle along X: spin it about local X."""
    sd = 1 if x > 0 else -1
    w = tw / 2
    p = Part(name, (x, y, R), s=metre(), sharp=0.7)
    c = (x, y, R)
    p.lathe([(0.62 * R, -0.9 * w * sd), (0.88 * R, -w * sd), (R, -0.6 * w * sd), (R, 0.6 * w * sd), (0.88 * R, w * sd), (0.62 * R, 0.9 * w * sd)],
            M['tyre'], 14, loc=c, axis=0, loop=True, a0=-math.pi / 2)
    p.lathe([(0, -0.75 * w * sd), (0.64 * R, -0.75 * w * sd), (0.665 * R, 0.86 * w * sd), (0.6 * R, 0.93 * w * sd), (0.55 * R, 0.62 * w * sd),
             (0.2 * R, 0.56 * w * sd), (0, 0.56 * w * sd)], M['rim'], 12, loc=c, axis=0,
            mats=[M['rim'], M['trim']], matfn=lambda i, j, f: 1 if i >= 4 else 0)
    for k in range(5):
        a = math.tau * k / 5
        r = 0.36 * R
        p.box((0.035, 0.06, 0.44 * R), (x + 0.66 * w * sd, y - r * math.sin(a), R + r * math.cos(a)), M['rim'], 0, rot=(a, 0, 0))
    p.cyl(0.15 * R, 0.04, (x + 0.7 * w * sd, y, R), M['rim'], segs=10, rot=(0, math.pi / 2, 0))
    p.done()


def build_car(name, sp):
    reset()
    M = car_mats()
    paint, glass, trim = M['paint'], M['glass'], M['trim']
    L, W, R = sp['L'], sp['W'], sp['R']
    e, hw0 = L / 2, W / 2
    Ra, zc = R + 0.075, R - 0.03

    def hw(y):
        t = ss((abs(y) - (e - 0.6)) / 0.6)
        return hw0 - 0.1 * t * t

    def zhi(y):
        return keys(sp['top'], y)

    def zlo(y):
        z = keys(sp['bot'], y)
        for ay in sp['axles']:
            d = y - ay
            if abs(d) < Ra:
                z = max(z, zc + math.sqrt(Ra * Ra - d * d))
        return z

    # body: rounded sections lofted from nose to tail, wheel arches cut into the underside
    arch = [ay - Ra * math.cos(math.pi * k / 8) for ay in sp['axles'] for k in range(9)]
    N = sp.get('n', 12)
    uni = [-e + 0.2 + (2 * e - 0.4) * k / N for k in range(N + 1)]
    uni = [y for y in uni if all(abs(y - a) > 0.07 for a in arch) and all(abs(y - ay) > Ra for ay in sp['axles'])]
    ends = {-e: 0.07, -e + 0.03: 0.022, -e + 0.09: 0.005, e - 0.09: 0.005, e - 0.03: 0.022, e: 0.07}
    ys = sorted(set(arch + uni + list(ends)))
    rings = []
    for y in ys:
        d = ends.get(y, 0.0)
        rings.append(rrect(hw(y) - d, zlo(y) + d * 0.8, zhi(y) - d, 0.12, 0.08, y))
    body = Part('Body', s=metre(), sharp=0.87)
    body.loft(rings, [paint, trim], matfn=lambda i, j, f: 1 if f.normal.z < -0.55 else 0, capmat=0)

    # glasshouse: sides and windscreens are Glass, roof and pillars Paint
    g0, g1 = sp['gh_range']
    gn = sp.get('gn', 12)
    gys = [g0 + (g1 - g0) * k / gn for k in range(gn + 1)]
    for a, b in sp['windows'] + sp['bpillar'] + [sp['roof']]:
        gys += [a, b]
    gys = sorted(y for y in set(round(v, 4) for v in gys) if g0 <= y <= g1)
    gys = [y for k, y in enumerate(gys) if k == 0 or y - gys[k - 1] > 0.012]

    def gframe(y):
        zb = zhi(y) - 0.03
        zt = max(keys(sp['gh'], y), zb + 0.02)
        h = zt - zb
        hwb = hw(y) - sp['shoulder']
        hwt = hwb - sp['tumble'] * min(1.0, h / 0.4)
        zr = max(zb + 0.004, zt - sp.get('rail', 0.075))
        return zb, zt, h, hwb, hwt, zr

    def gring(y):
        zb, zt, h, hwb, hwt, zr = gframe(y)
        c = min(0.05, h * 0.3)
        hz = hwb + (hwt - hwb) * (zr - zb) / h
        pts = [(hwb, zb), (hz, zr), (hwt, zt - c), (hwt - c * 0.8, zt), (-(hwt - c * 0.8), zt), (-hwt, zt - c), (-hz, zr), (-hwb, zb)]
        return [Vector((x, y, z)) for x, z in pts]

    def gmat(i, j, f):
        y = (gys[i] + gys[i + 1]) / 2
        if j in (0, 6):
            if any(a <= y <= b for a, b in sp['windows']):
                return 1
            if any(a <= y <= b for a, b in sp['bpillar']):
                return 2
            return 0
        if j == 3:
            return 0 if sp['roof'][0] <= y <= sp['roof'][1] else 1
        return 2 if j == 7 else 0

    body.loft([gring(y) for y in gys], [paint, glass, trim], matfn=gmat)

    # wheel arch trims
    for ay in sp['axles']:
        h = hw(ay)
        for sd in (1, -1):
            w0, w1 = sorted((sd * (h - 0.06), sd * (h + 0.022)))
            body.arc((0, ay, zc), 0, Ra, Ra + 0.045, w0, w1, 0, math.pi, trim, steps=6)
    # chassis block so you cannot see through the arches
    body.box((W - 0.62, L - 0.9, 0.3), (0, 0, 0.42), trim, 0)

    # lights, grille, plates
    hx, hz, hwid, hh = sp['hl']
    tx, tz, twid, th = sp['tl']
    for sd in (1, -1):
        body.box((hwid, 0.14, hh), (sd * hx, -e + 0.06 + sp.get('hl_back', 0), hz), M['head'], 0.03, rot=(0, 0, sd * 0.12))
        body.box((twid, 0.14, th), (sd * tx, e - 0.06 - sp.get('tl_back', 0), tz), M['tail'], 0.03, rot=(0, 0, -sd * 0.12))
        # mirrors
        my = g0 + sp.get('mirror', 0.22)
        mz = zhi(my) + 0.1
        mx = hw(my) - sp['shoulder'] + 0.13
        body.box((0.17, 0.11, 0.11), (sd * mx, my, mz), paint, 0.035)
        body.box((0.14, 0.01, 0.085), (sd * mx, my + 0.056, mz), trim, 0.004)
        body.box((0.12, 0.05, 0.035), (sd * (mx - 0.09), my + 0.01, mz - 0.03), trim, 0.01)
        # door seams and handles
        for y in sp['seams']:
            x = hw(y) + 0.002
            body.strut((sd * x, y, zlo(y) + 0.07), (sd * x, y, zhi(y) - 0.09), 0.007, trim, segs=4)
        for y in sp['handles']:
            body.box((0.03, 0.14, 0.032), (sd * (hw(y) + 0.008), y, zhi(y) - sp.get('handle_dz', 0.12)), trim, 0.01)
    gz, gw, gh = sp['grille']
    body.box((gw, 0.06, gh), (0, -e + 0.02, gz), trim, 0.02)
    body.box((gw * 1.02, 0.07, 0.025), (0, -e + 0.016, gz + gh / 2 - 0.01), trim, 0.01)
    pz = sp['plate_z']
    body.box((0.52, 0.03, 0.12), (0, -e - 0.004, pz[0]), M['plate'], 0.01)
    body.box((0.52, 0.03, 0.12), (0, e + 0.004, pz[1]), M['plate'], 0.01)
    body.box((W - 0.4, 0.08, 0.07), (0, -e + 0.03, zlo(-e) + 0.1), trim, 0.02)                 # lower lip
    body.box((W - 0.4, 0.08, 0.07), (0, e - 0.03, zlo(e) + 0.1), trim, 0.02)
    body.cyl(0.035, 0.12, (hw0 * 0.55, e - 0.02, zlo(e) + 0.02), trim, segs=8, rot=(math.pi / 2, 0, 0))   # exhaust
    wy = g0 + 0.06                                                                              # wipers
    for sd in (-1, 1):
        body.box((0.55, 0.025, 0.02), (sd * 0.3 - 0.05, wy, zhi(wy) + 0.0), trim, 0.006, rot=(0, 0, 0.12))
    if 'extra' in sp:
        sp['extra'](body, dict(e=e, hw=hw, zhi=zhi, zlo=zlo, gframe=gframe, M=M))
    body.done()

    for nm, sy, ay in (('F', -1, sp['axles'][0]), ('R', 1, sp['axles'][1])):
        for side, sx in (('L', -1), ('R', 1)):
            wheel('Wheel' + nm + side, sx * (hw(ay) - sp['tw'] / 2 - 0.01), ay, R, sp['tw'], M)
    export(name)


def car_sedan():
    build_car('car_sedan', dict(
        L=4.6, W=1.8, R=0.33, tw=0.22, axles=(-1.36, 1.36),
        top=[(-2.3, 0.66), (-2.2, 0.76), (-1.6, 0.84), (-0.95, 0.9), (0.0, 0.93), (1.4, 0.95), (2.0, 0.96), (2.3, 0.9)],
        bot=[(-2.3, 0.4), (-2.05, 0.3), (2.05, 0.3), (2.3, 0.42)],
        gh_range=(-0.98, 1.62),
        gh=[(-0.98, 0.9), (-0.6, 1.17), (-0.25, 1.38), (-0.05, 1.44), (0.25, 1.46), (0.7, 1.44), (0.95, 1.36), (1.3, 1.15), (1.62, 0.97)],
        roof=(-0.12, 0.88), windows=[(-0.94, -0.03), (0.07, 0.98)], bpillar=[(-0.03, 0.07)],
        shoulder=0.05, tumble=0.13, seams=[-0.92, 0.02, 0.93], handles=[-0.2, 0.74],
        hl=(0.6, 0.63, 0.36, 0.1), tl=(0.62, 0.8, 0.36, 0.11), grille=(0.56, 0.62, 0.11), plate_z=(0.44, 0.62)))


def car_hatch():
    def extra(p, c):
        p.box((1.25, 0.3, 0.045), (0, 1.7, 1.47), c['M']['paint'], 0.02, seg=2, rot=(-0.1, 0, 0))   # roof spoiler
    build_car('car_hatch', dict(
        L=4.05, W=1.76, R=0.31, tw=0.21, axles=(-1.27, 1.27),
        top=[(-2.025, 0.66), (-1.93, 0.76), (-1.4, 0.84), (-0.85, 0.9), (1.0, 0.95), (1.85, 0.97), (2.025, 0.93)],
        bot=[(-2.025, 0.4), (-1.8, 0.3), (1.8, 0.3), (2.025, 0.42)],
        gh_range=(-0.88, 1.92),
        gh=[(-0.88, 0.9), (-0.5, 1.18), (-0.15, 1.42), (0.1, 1.5), (1.45, 1.49), (1.7, 1.44), (1.82, 1.3), (1.92, 0.99)],
        roof=(0.02, 1.64), windows=[(-0.84, 0.12), (0.21, 1.3)], bpillar=[(0.12, 0.21)],
        shoulder=0.05, tumble=0.12, seams=[-0.86, 0.165, 0.86], handles=[-0.05, 0.72],
        hl=(0.58, 0.64, 0.34, 0.1), tl=(0.6, 0.86, 0.26, 0.16), tl_back=0.0,
        grille=(0.57, 0.6, 0.1), plate_z=(0.44, 0.62), extra=extra))


def car_van():
    def extra(p, c):
        M, e = c['M'], c['e']
        for sd in (1, -1):
            p.box((0.66, 0.03, 0.52), (sd * 0.43, e - 0.015, 1.6), M['glass'], 0.02)           # rear door windows
            for y in (-1.02, 0.4):                                                              # seams up the tall sides
                zb, zt, h, hwb, hwt, zr = c['gframe'](y)
                p.strut((sd * (hwb + 0.003), y, zb), (sd * (hwt + (hwb - hwt) * (zt - zr) / h + 0.003), y, zr - 0.02), 0.007, M['trim'], segs=4)
            p.box((0.03, 1.3, 0.03), (sd * (c['hw'](0) - 0.012), -0.3, 1.72), M['trim'], 0.01)    # sliding door rail
        p.strut((0, e + 0.004, 0.5), (0, e + 0.004, 1.95), 0.008, M['trim'], segs=4)            # rear doors split
        p.box((1.7, 0.22, 0.12), (0, e + 0.02, 0.45), M['trim'], 0.03)                          # step bumper
    build_car('car_van', dict(
        L=4.9, W=1.95, R=0.34, tw=0.23, axles=(-1.58, 1.62), n=10,
        top=[(-2.45, 0.74), (-2.38, 0.88), (-2.05, 0.99), (-1.78, 1.04), (2.45, 1.06)],
        bot=[(-2.45, 0.42), (-2.2, 0.33), (2.25, 0.33), (2.45, 0.42)],
        gh_range=(-1.8, 2.43),
        gh=[(-1.8, 1.06), (-1.4, 1.55), (-1.12, 1.88), (-0.95, 1.97), (-0.6, 2.0), (2.43, 2.0)],
        roof=(-0.97, 2.5), windows=[(-1.76, -1.05)], bpillar=[], rail=0.1,
        shoulder=0.015, tumble=0.05, seams=[-1.13, -1.02, 0.4], handles=[-1.25, 0.25],
        hl=(0.66, 0.78, 0.34, 0.13), tl=(0.86, 1.0, 0.14, 0.32), tl_back=0.0,
        grille=(0.66, 0.85, 0.16), plate_z=(0.47, 0.66), mirror=0.3, extra=extra))


def traffic_light():
    reset()
    metal = mat('Metal', hexc('#5b6066'), 0.45, 0.6)
    dark = mat('Housing', hexc('#26282b'), 0.55, 0.3)
    red = mat('LampRed', hexc('#6e1712'), 0.3)
    amber = mat('LampAmber', hexc('#6e4a0e'), 0.3)
    green = mat('LampGreen', hexc('#0f5a35'), 0.3)
    p = Part('TrafficLight', s=metre(), sharp=0.6)
    p.lathe([(0, 0), (0.2, 0), (0.2, 0.05), (0.15, 0.09), (0.11, 0.3), (0.085, 0.36), (0, 0.36)], metal, 16)
    p.cyl(0.075, 2.95, (0, 0, 0.36 + 1.475), metal, r2=0.068, segs=14)
    p.lathe([(0.075, 1.0), (0.095, 1.0), (0.095, 1.06), (0.075, 1.06)], metal, 14, loop=True)
    p.lathe([(0, 3.3), (0.085, 3.3), (0.085, 3.33), (0.05, 3.37), (0, 3.38)], metal, 14)
    za = 3.15                                                                     # the arm
    p.cyl(0.05, 1.6, (0.8, 0, za), metal, r2=0.04, segs=10, rot=(0, math.pi / 2, 0))
    p.lathe([(0.04, 1.6), (0.045, 1.6), (0.03, 1.64), (0, 1.645)], metal, 10, loc=(0, 0, za), axis=0)
    p.strut((0.06, 0, 2.72), (0.95, 0, za - 0.04), 0.022, metal, segs=8)
    p.lathe([(0.075, za - 0.08), (0.1, za - 0.08), (0.1, za + 0.08), (0.075, za + 0.08)], metal, 14, loop=True)
    hx, hz = 1.3, 2.5                                                             # signal head, facing -Y
    p.box((0.36, 0.26, 1.0), (hx, 0.0, hz), dark, 0.05, seg=2)
    p.box((0.6, 0.03, 1.24), (hx, 0.15, hz), dark, 0.03)                          # back plate
    p.box((0.52, 0.035, 1.16), (hx, 0.135, hz), mat('Trim', hexc('#e8e6df'), 0.7), 0.02)   # its pale border
    p.box((0.06, 0.06, za - hz - 0.5), (hx, 0.0, (za + hz + 0.5) / 2), metal, 0.01)
    p.box((0.16, 0.14, 0.05), (hx, 0.0, za - 0.06), metal, 0.015)
    lamps = []
    for k, (nm, m) in enumerate((('LampRed', red), ('LampAmber', amber), ('LampGreen', green))):
        z = hz + 0.31 - k * 0.31
        p.arc((hx, -0.13, z), 1, 0.118, 0.132, 0.0, -0.2, -0.25, math.pi + 0.25, dark, steps=8)   # visor
        lamps.append((nm, m, z))
    p.done()
    for nm, m, z in lamps:
        l = Part(nm, (hx, -0.13, z), p, s=metre())
        l.sph(0.1, (hx, -0.13, z), m, scale=(1, 0.35, 1), segs=14, cut=((0, 0.0, 0), (0, 1, 0)))
        l.done()
    # pedestrian box on the pole
    q = Part('PedSignal', (0, -0.12, 2.05), p, s=metre(), sharp=0.6)
    q.box((0.28, 0.2, 0.48), (0, -0.2, 2.05), dark, 0.03, seg=2)
    q.box((0.08, 0.12, 0.12), (0, -0.09, 2.05), metal, 0.01)
    for z in (2.16, 1.94):
        q.box((0.3, 0.12, 0.025), (0, -0.33, z + 0.1), dark, 0.008, rot=(-0.25, 0, 0))
    q.done()
    for nm, z, col in (('PedStop', 2.16, '#6e3412'), ('PedWalk', 1.94, '#cfd3cf')):
        l = Part(nm, (0, -0.3, z), q, s=metre())
        l.box((0.2, 0.02, 0.17), (0, -0.305, z), mat(nm, hexc(col), 0.3), 0.01)
        l.done()
    b = Part('PushButton', (0, -0.08, 1.1), p, s=metre(), sharp=0.6)
    b.box((0.11, 0.07, 0.18), (0, -0.105, 1.1), mat('Housing', (0, 0, 0)), 0.02)
    b.cyl(0.022, 0.02, (0, -0.145, 1.11), metal, segs=10, rot=(math.pi / 2, 0, 0))
    b.done()
    export('traffic_light')


def hydrant():
    reset()
    body = mat('Hydrant', hexc('#c43c2c'), 0.55, 0.1)
    cap = mat('HydrantCap', hexc('#d9d4c4'), 0.45, 0.3)
    p = Part('Hydrant', s=metre(), sharp=0.6)
    p.lathe([(0, 0), (0.17, 0), (0.17, 0.035), (0.135, 0.06), (0.122, 0.1), (0.115, 0.5), (0.135, 0.515), (0.135, 0.555),
             (0.118, 0.57), (0.11, 0.62), (0.08, 0.68), (0.04, 0.705), (0, 0.71)], body, 18)
    p.lathe([(0.115, 0.27), (0.128, 0.27), (0.128, 0.3), (0.115, 0.3)], body, 18, loop=True)       # a raised band
    for k in range(6):                                                                 # flange bolts
        a = math.tau * k / 6 + 0.3
        p.cyl(0.014, 0.025, (0.15 * math.cos(a), 0.15 * math.sin(a), 0.045), cap, segs=6)
    p.cyl(0.032, 0.06, (0, 0, 0.73), cap, segs=5)                                      # operating nut
    for sd in (1, -1):                                                                 # side outlets
        p.cyl(0.048, 0.1, (sd * 0.15, 0, 0.42), body, segs=12, rot=(0, math.pi / 2, 0))
        p.cyl(0.058, 0.04, (sd * 0.215, 0, 0.42), cap, segs=12, rot=(0, math.pi / 2, 0))
        p.cyl(0.022, 0.03, (sd * 0.248, 0, 0.42), cap, segs=5, rot=(0, math.pi / 2, 0))
    p.cyl(0.068, 0.11, (0, -0.16, 0.4), body, segs=14, rot=(math.pi / 2, 0, 0))         # big front outlet
    p.cyl(0.078, 0.05, (0, -0.235, 0.4), cap, segs=14, rot=(math.pi / 2, 0, 0))
    p.cyl(0.026, 0.035, (0, -0.275, 0.4), cap, segs=5, rot=(math.pi / 2, 0, 0))
    p.done()
    export('hydrant')


def bin_():
    reset()
    body = mat('Bin', hexc('#2f5a48'), 0.6, 0.3)
    trim = mat('BinTrim', hexc('#3a3d40'), 0.5, 0.5)
    dark = mat('Dark', hexc('#141516'), 0.9)
    p = Part('Bin', s=metre(), sharp=0.6)
    p.lathe([(0, 0), (0.25, 0), (0.25, 0.05), (0.215, 0.07), (0, 0.07)], trim, 20)                    # plinth
    p.lathe([(0, 0.07), (0.22, 0.07), (0.25, 0.74), (0, 0.74)], body, 20)
    for k in range(16):                                                                             # slats
        a = math.tau * (k + 0.5) / 16
        r = 0.247
        p.box((0.035, 0.03, 0.6), (r * math.cos(a), r * math.sin(a), 0.42), body, 0.008, rot=(-0.045 * math.sin(a), 0.045 * math.cos(a), a))
    p.lathe([(0.25, 0.68), (0.262, 0.68), (0.262, 0.74), (0.25, 0.74)], trim, 20, loop=True)       # top band
    p.lathe([(0.25, 0.12), (0.258, 0.12), (0.258, 0.16), (0.25, 0.16)], trim, 20, loop=True)
    p.cyl(0.21, 0.12, (0, 0, 0.8), dark, segs=20)                                                   # the opening
    for k in range(4):
        a = math.tau * k / 4 + math.pi / 4
        p.box((0.035, 0.035, 0.13), (0.235 * math.cos(a), 0.235 * math.sin(a), 0.8), trim, 0.008)
    p.lathe([(0.27, 0.86), (0.275, 0.88), (0.25, 0.93), (0.17, 0.975), (0.05, 0.99), (0, 0.99)], trim, 20)   # lid
    p.done()
    export('bin')


def bus_stop():
    reset()
    metal = mat('Frame', hexc('#4a5056'), 0.45, 0.6)
    glass = mat('Glass', hexc('#9fb6c4'), 0.1, 0.2)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.35
    roof = mat('Roof', hexc('#3c4247'), 0.6, 0.3)
    seat = mat('Seat', hexc('#8a6a4a'), 0.8)
    panel = mat('AdPanel', hexc('#dfe2e2'), 0.5)
    p = Part('BusStop', s=metre(), sharp=0.6)
    X, YB, YF, H = 1.45, 0.62, -0.62, 2.35
    for x in (-X, 0, X):                                                          # posts
        p.box((0.08, 0.08, H), (x, YB, H / 2), metal, 0.015)
        p.box((0.2, 0.2, 0.02), (x, YB, 0.01), metal, 0.005)
    for x in (-X, X):
        p.box((0.08, 0.08, H), (x, YF, H / 2), metal, 0.015)
        p.box((0.2, 0.2, 0.02), (x, YF, 0.01), metal, 0.005)
    for z in (0.22, 2.12):                                                        # rails holding the back glass
        p.box((2 * X, 0.06, 0.06), (0, YB, z), metal, 0.01)
    for sx in (-1, 1):
        p.box((1.37, 0.02, 1.84), (sx * X / 2, YB, 1.17), glass, 0)
    # side panels: glass on the left, a blank lit panel on the right
    for sx in (-1, 1):
        p.box((0.06, 0.78, 0.06), (sx * X, YB - 0.39, 0.22), metal, 0.01)
        p.box((0.06, 0.78, 0.06), (sx * X, YB - 0.39, 2.12), metal, 0.01)
        p.box((0.07, 0.07, 1.9), (sx * X, YB - 0.78, 1.17), metal, 0.01)
    p.box((0.02, 0.72, 1.84), (-X, YB - 0.39, 1.17), glass, 0)
    p.box((0.16, 0.72, 1.84), (X, YB - 0.39, 1.17), metal, 0.02)
    p.box((0.17, 0.66, 1.76), (X, YB - 0.39, 1.17), panel, 0.01)
    # roof, gently falling to the back, with a fascia
    p.box((3.2, 1.62, 0.08), (0, 0, H + 0.05), roof, 0.025, rot=(0.04, 0, 0))
    p.box((3.24, 0.05, 0.2), (0, -0.83, H + 0.02), metal, 0.015)
    p.box((3.24, 0.05, 0.14), (0, 0.79, H + 0.08), metal, 0.015)
    for x in (-1.6, 1.6):
        p.box((0.05, 1.66, 0.16), (x, -0.02, H + 0.05), metal, 0.015)
    # bench
    p.box((2.0, 0.36, 0.05), (0, YB - 0.24, 0.46), seat, 0.015)
    p.box((2.0, 0.04, 0.22), (0, YB - 0.05, 0.62), seat, 0.015)
    for x in (-0.8, 0, 0.8):
        p.box((0.05, 0.34, 0.04), (x, YB - 0.2, 0.42), metal, 0.008)
        p.box((0.05, 0.04, 0.42), (x, YB - 0.38, 0.21), metal, 0.008)
    p.done()
    export('bus_stop')


def street_sign():
    reset()
    metal = mat('Metal', hexc('#7c8288'), 0.4, 0.7)
    back = mat('SignBack', hexc('#8f959a'), 0.5, 0.6)
    face = mat('SignPlate', hexc('#f2f2ee'), 0.6)
    p = Part('StreetSign', s=metre(), sharp=0.6)
    p.lathe([(0, 0), (0.07, 0), (0.07, 0.03), (0.045, 0.06), (0.04, 0.22), (0, 0.22)], metal, 12)
    p.cyl(0.03, 2.5, (0, 0, 1.25), metal, segs=12)
    p.lathe([(0, 2.5), (0.035, 2.5), (0.02, 2.53), (0, 2.535)], metal, 12)
    W, H, Z = 0.62, 0.46, 2.2
    p.box((W, 0.025, H), (0, -0.055, Z), back, 0.012)
    for z in (Z - 0.13, Z + 0.13):                                               # clamps
        p.lathe([(0.03, -0.015), (0.04, -0.015), (0.04, 0.015), (0.03, 0.015)], metal, 12, loc=(0, 0, z), loop=True)
        p.box((0.07, 0.045, 0.03), (0, -0.033, z), metal, 0.006)
    p.done()
    f = Part('SignPlate', (0, -0.07, Z), p, s=metre())
    m = 0.018
    f.quad([(-W / 2 + m, -0.0685, Z - H / 2 + m), (W / 2 - m, -0.0685, Z - H / 2 + m), (W / 2 - m, -0.0685, Z + H / 2 - m), (-W / 2 + m, -0.0685, Z + H / 2 - m)], face)
    f.done()
    export('street_sign')


def ac_unit_model():
    reset()
    mach = mat('Machine', hexc('#c3c6c2'), 0.55, 0.3)
    dark = mat('Dark', hexc('#26292b'), 0.7, 0.3)
    grille = mat('Grille', hexc('#7d8285'), 0.4, 0.7)
    pipe = mat('Pipe', hexc('#2e3134'), 0.8)
    p = Part('ACUnit', s=metre(), sharp=0.6)
    for x in (-0.38, 0.38):                                                       # base rails
        p.box((0.1, 0.86, 0.08), (x, 0, 0.04), dark, 0.01)
    p.box((1.0, 0.8, 0.72), (0, 0, 0.44), mach, 0.03, seg=2)
    p.box((1.03, 0.83, 0.04), (0, 0, 0.8), mach, 0.015)
    for k in range(9):                                                            # louvres on front and sides
        z = 0.2 + k * 0.055
        p.box((0.8, 0.02, 0.022), (0, -0.405, z), grille, 0.004, rot=(0.5, 0, 0))
        p.box((0.02, 0.6, 0.022), (0.505, 0, z), grille, 0.004, rot=(0, -0.5, 0))
        p.box((0.02, 0.6, 0.022), (-0.505, 0, z), grille, 0.004, rot=(0, 0.5, 0))
    fc = (0, 0, 0.82)                                                             # the fan on top
    p.lathe([(0.29, 0.0), (0.335, 0.0), (0.335, 0.07), (0.315, 0.09), (0.29, 0.09)], mach, 20, loc=fc, loop=True)
    p.cyl(0.29, 0.02, (0, 0, 0.83), dark, segs=20)
    p.cyl(0.06, 0.06, (0, 0, 0.86), grille, segs=12)
    for k in range(4):
        a = math.tau * k / 4
        p.box((0.22, 0.08, 0.008), (0.16 * math.cos(a), 0.16 * math.sin(a), 0.865), grille, 0, rot=(0.35, 0, a))
    for r in (0.12, 0.21):
        p.lathe([(r - 0.006, 0.085), (r + 0.006, 0.085), (r + 0.006, 0.095), (r - 0.006, 0.095)], grille, 16, loc=fc, loop=True)
    for a in (0, math.pi / 2):
        p.box((0.62, 0.012, 0.012), (0, 0, 0.91), grille, 0, rot=(0, 0, a))
    p.box((0.18, 0.1, 0.24), (0.36, 0.42, 0.5), mach, 0.015)                     # service box and pipes at the back
    for x in (-0.2, -0.08):
        p.cyl(0.025, 0.2, (x, 0.48, 0.3), pipe, segs=8, rot=(math.pi / 2, 0, 0))
    p.done()
    export('ac_unit')


def water_tank():
    reset()
    wood = mat('Tank', hexc('#8a6a4e'), 0.9)
    wood2 = mat('Tank2', hexc('#7a5c43'), 0.9)
    metal = mat('Metal', hexc('#4e5357'), 0.45, 0.7)
    roofm = mat('TankRoof', hexc('#5d5f60'), 0.7, 0.3)
    p = Part('WaterTank', s=metre(), sharp=0.6)
    lg, LH = 0.55, 1.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.box((0.09, 0.09, LH), (sx * lg, sy * lg, LH / 2), metal, 0.01)
            p.box((0.18, 0.18, 0.02), (sx * lg, sy * lg, 0.01), metal, 0.005)
    for sd in (-1, 1):                                                            # cross braces
        p.strut((sd * lg, -lg, 0.1), (sd * lg, lg, LH - 0.08), 0.015, metal, segs=6)
        p.strut((sd * lg, lg, 0.1), (sd * lg, -lg, LH - 0.08), 0.015, metal, segs=6)
        p.strut((-lg, sd * lg, 0.1), (lg, sd * lg, LH - 0.08), 0.015, metal, segs=6)
        p.strut((lg, sd * lg, 0.1), (-lg, sd * lg, LH - 0.08), 0.015, metal, segs=6)
    p.box((1.36, 1.36, 0.08), (0, 0, LH + 0.04), metal, 0.015)
    p.lathe([(0, LH + 0.08), (0.7, LH + 0.08), (0.7, 2.25), (0, 2.25)], wood, 24, mats=[wood, wood2],
            matfn=lambda i, j, f: j % 2)
    for z in (1.3, 1.7, 2.1):
        p.lathe([(0.7, z), (0.718, z), (0.718, z + 0.04), (0.7, z + 0.04)], metal, 24, loop=True)
    p.lathe([(0, 2.24), (0.76, 2.24), (0.76, 2.29), (0.08, 2.58), (0, 2.6)], roofm, 24)
    p.cyl(0.05, 0.1, (0, 0, 2.62), roofm, segs=8)
    p.sph(0.05, (0, 0, 2.7), metal, segs=8)
    for sx in (-0.18, 0.18):                                                      # ladder, facing the street
        p.box((0.035, 0.035, 2.2), (sx, -0.76, 1.1 + 0.05), metal, 0.006)
    for k in range(10):
        p.box((0.36, 0.025, 0.025), (0, -0.76, 0.2 + k * 0.21), metal, 0.004)
    p.cyl(0.04, 0.9, (0.6, -0.3, 0.6), metal, segs=8)                             # overflow pipe
    p.done()
    export('water_tank')


def antenna():
    reset()
    metal = mat('Metal', hexc('#9aa0a5'), 0.4, 0.8)
    dark = mat('Dark', hexc('#33373a'), 0.6, 0.4)
    beacon = mat('Beacon', hexc('#b8261c'), 0.3, emit=hexc('#ff3020'), strength=1.5)
    dish = mat('Dish', hexc('#dfe1df'), 0.5)
    p = Part('Antenna', s=metre(), sharp=0.6)
    p.box((0.5, 0.5, 0.04), (0, 0, 0.02), dark, 0.01)
    for k in range(3):                                                            # tripod
        a = math.tau * k / 3 + 0.5
        p.strut((0.32 * math.cos(a), 0.32 * math.sin(a), 0.03), (0, 0, 0.55), 0.016, metal, segs=6)
        p.box((0.1, 0.1, 0.02), (0.32 * math.cos(a), 0.32 * math.sin(a), 0.01), dark, 0.004)
    p.cyl(0.03, 2.0, (0, 0, 1.0), metal, r2=0.02, segs=8)
    for k in range(3):                                                            # guy wires
        a = math.tau * k / 3 + 0.5 + math.pi / 3
        p.strut((0.38 * math.cos(a), 0.38 * math.sin(a), 0.02), (0, 0, 1.6), 0.004, dark, segs=4)
    for z, n, ln in ((1.75, 6, 0.75), (1.4, 5, 0.6)):                             # two directional aerials
        p.cyl(0.012, ln, (0, -ln / 2 + 0.05, z), metal, segs=6, rot=(math.pi / 2, 0, 0))
        for k in range(n):
            y = 0.02 - k * (ln - 0.06) / (n - 1)
            w = 0.5 - 0.05 * k
            p.cyl(0.006, w, (0, y, z), metal, segs=4, rot=(0, math.pi / 2, 0))
    p.box((0.06, 0.06, 0.08), (0, 0, 1.4), dark, 0.01)
    p.box((0.06, 0.06, 0.08), (0, 0, 1.75), dark, 0.01)
    p.lathe([(0, 0.0), (0.16, -0.03), (0.2, -0.07), (0.205, -0.075), (0.16, -0.04), (0, -0.01)], dish, 16,
            loc=(0, -0.08, 0.95), axis=1, rot=(0, 0, 0))                          # small dish, facing -Y
    p.done()
    q = Part('AntennaDish', (0, 0, 0.95), p, s=metre(), sharp=0.6)
    q.box((0.05, 0.08, 0.05), (0, -0.04, 0.95), dark, 0.01)
    q.strut((0, -0.08, 0.95), (0, -0.3, 0.95), 0.008, dark, segs=4)
    q.done()
    b = Part('Beacon', (0, 0, 2.03), p, s=metre())
    b.sph(0.035, (0, 0, 2.03), beacon, segs=10)
    b.done()
    export('antenna')


def planter():
    reset()
    stone = mat('Planter', hexc('#b7b1a6'), 0.9)
    soil = mat('Soil', hexc('#4a3b2e'), 0.95)
    l1 = mat('Leaf', hexc('#6fa877'), 0.9)
    l2 = mat('Leaf2', hexc('#93c48f'), 0.9)
    flower = mat('Flower', hexc('#e8d27a'), 0.8)
    p = Part('Planter', s=metre(), sharp=0.6)
    p.box((1.2, 0.5, 0.42), (0, 0, 0.23), stone, 0.04, seg=2)
    p.box((1.26, 0.56, 0.06), (0, 0, 0.45), stone, 0.02)
    p.box((1.08, 0.38, 0.04), (0, 0, 0.45), soil, 0)
    for x in (-0.45, 0.45):
        p.box((0.2, 0.42, 0.03), (x, 0, 0.015), stone, 0.01)
    bushes = ((-0.34, 0.0, 0.62, 0.2, l1), (0.0, 0.04, 0.68, 0.24, l2), (0.33, -0.02, 0.62, 0.2, l1),
              (-0.15, -0.08, 0.58, 0.16, l2), (0.17, 0.08, 0.6, 0.16, l1))
    for k, (x, y, z, r, m) in enumerate(bushes):
        p.ico(r, (x, y, z), m, scale=(1.1, 0.9, 0.85), sub=2, noise=0.12, seed=k + 1)
    for k, (x, y, z) in enumerate(((-0.4, -0.12, 0.7), (-0.1, -0.15, 0.78), (0.22, -0.12, 0.74), (0.4, 0.05, 0.72), (0.05, 0.14, 0.85))):
        p.ico(0.03, (x, y, z), flower, sub=1)
    p.done()
    export('planter')


def parking_meter():
    reset()
    post = mat('Metal', hexc('#4f555b'), 0.45, 0.7)
    body = mat('MeterBody', hexc('#3e4a56'), 0.45, 0.5)
    top = mat('MeterTop', hexc('#a8adb0'), 0.35, 0.8)
    glass = mat('Glass', hexc('#2c3a48'), 0.2, 0.35)
    disp = mat('Display', hexc('#5c7a6a'), 0.3)
    p = Part('ParkingMeter', s=metre(), sharp=0.6)
    p.lathe([(0, 0), (0.09, 0), (0.09, 0.03), (0.05, 0.06), (0, 0.06)], post, 12)
    p.cyl(0.035, 1.05, (0, 0, 0.56), post, segs=10)
    p.lathe([(0, 1.02), (0.07, 1.04), (0.08, 1.08), (0, 1.08)], post, 12)
    rings = [ell(0, 0, z, rx, ry, 16, 3.0) for z, rx, ry in ((1.08, 0.1, 0.085), (1.1, 0.115, 0.095), (1.36, 0.12, 0.1), (1.4, 0.11, 0.09))]
    p.loft(rings, [body])
    p.sph(0.11, (0, 0, 1.4), top, scale=(1, 0.82, 0.75), segs=14, cut=((0, 0, -0.005), (0, 0, -1)))
    p.sph(0.07, (0, -0.06, 1.42), glass, scale=(1, 0.5, 0.75), segs=12, cut=((0, 0.01, 0), (0, 1, 0)))
    p.box((0.13, 0.02, 0.07), (0, -0.1, 1.28), disp, 0.008)
    p.box((0.16, 0.02, 0.1), (0, -0.098, 1.28), body, 0.01)
    p.box((0.05, 0.02, 0.01), (0, -0.104, 1.19), mat('Dark', hexc('#141516'), 0.8), 0)   # coin slot
    p.box((0.07, 0.02, 0.012), (0, -0.104, 1.155), mat('Dark', (0, 0, 0)), 0)            # card slot
    p.cyl(0.012, 0.03, (0.06, -0.1, 1.17), top, segs=8, rot=(math.pi / 2, 0, 0))
    p.done()
    export('parking_meter')


ALL = [character, sleeper, tree, lamp, bench, tower, cot, hall_props, drone,
       traffic_light,                                  # the cars are built by build_cars.py
       hydrant, bin_, bus_stop, street_sign, ac_unit_model,
       water_tank, antenna, planter, parking_meter]
only = os.environ.get('ONLY')
for f in ALL:
    if not only or f.__name__ in only.split(','):
        f()
print('ALL DONE')
