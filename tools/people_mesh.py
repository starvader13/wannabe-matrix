# Keep Blender's skin and inverse bind matrices. Batch clothes and body into one draw.
import os, struct, json, tempfile
import bpy
import numpy as np
import OpenImageIO as oiio
from people_paint import paint, SKIN, EYE, TOP, LEG, SHOE, TRIM, LEATHER, HAIR, LASH, TIGHTS, GLOVE, MASK
from people_cut import details, accessory

CAST = {'Ch02': 'wren', 'Ch01': 'sol', 'Ch27': 'oda', 'Ch33': 'guard',
        'Ch12': 'res1', 'Ch22': 'res2', 'Ch31': 'res3', 'Remy': 'res4'}


def read_rig(objects, folder):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        if o.animation_data:
            o.animation_data_clear()
        if o.type == 'ARMATURE':
            o.select_set(True)
    next(o for o in objects if o.type == 'MESH').select_set(True)
    path = os.path.join(folder, 'rig.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_animations=False,
                              export_materials='NONE', export_skins=True, export_yup=True)
    with open(path, 'rb') as f:
        data = f.read()
    size = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + size])
    skin, = doc['skins']
    acc = doc['accessors'][skin['inverseBindMatrices']]
    view = doc['bufferViews'][acc['bufferView']]
    start = 28 + size + view.get('byteOffset', 0)
    binary = bytearray(data[start:start + view['byteLength']])
    skin['inverseBindMatrices'] = acc['bufferView'] = 0
    view['byteOffset'] = 0
    doc.update(accessors=[acc], bufferViews=[view], images=[], textures=[], materials=[], meshes=[])
    return doc, binary


class Pack:
    def __init__(self, folder):
        self.folder = folder
        self.doc, self.binary = read_rig(bpy.context.scene.objects, folder)
        self.joints = {self.doc['nodes'][n]['name']: i for i, n in enumerate(self.doc['skins'][0]['joints'])}

    def buffer(self, b):
        views = self.doc['bufferViews']
        self.binary.extend(bytes(-len(self.binary) % 4))
        views.append(dict(buffer=0, byteLength=len(b), byteOffset=len(self.binary)))
        self.binary.extend(b)
        return len(views) - 1

    def texture(self, name, pixels, quality=88):
        h, w, n = pixels.shape
        path = os.path.join(self.folder, name + ('.png' if n == 4 else '.jpg'))
        im = oiio.ImageOutput.create(path)
        spec = oiio.ImageSpec(w, h, n, oiio.UINT8)
        spec.attribute('CompressionQuality', quality)
        spec.attribute('oiio:UnassociatedAlpha', 1)
        assert im.open(path, spec)
        assert im.write_image(np.ascontiguousarray((pixels.clip(0, 1) * 255).round().astype('u1')))
        im.close()
        with open(path, 'rb') as f:
            buf = self.buffer(f.read())
        i = len(self.doc['images'])
        self.doc['images'].append(dict(name=name, bufferView=buf, mimeType='image/png' if n == 4 else 'image/jpeg'))
        self.doc['textures'].append(dict(source=i))
        return dict(index=i)

    def array(self, a, normalized=False, position=False):
        a = np.ascontiguousarray(a)
        acc = dict(bufferView=self.buffer(a.tobytes()), count=len(a),
                   type='SCALAR' if a.ndim == 1 else 'VEC' + str(a.shape[1]),
                   componentType={'B': 5121, 'H': 5123, 'f': 5126}[a.dtype.char])
        if normalized:
            acc['normalized'] = True
        if position:
            acc.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        self.doc['accessors'].append(acc)
        return len(self.doc['accessors']) - 1

    def primitive(self, parts, mat):
        pos, normal, uv, joints, weights, zone, indices = combine(parts)
        assert len(pos) < 65535
        # Keep the sum exact after quantising the four influences.
        w = np.round(weights * 255).astype('i4')
        w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
        assert w.min() >= 0 and w.max() <= 255
        attrs = dict(POSITION=self.array(pos.astype('f'), position=True), NORMAL=self.array(normal.astype('f')),
                     TEXCOORD_0=self.array((uv.clip(0, 1) * 65535).round().astype('u2'), True),
                     JOINTS_0=self.array(joints.astype('u1')), WEIGHTS_0=self.array(w.astype('u1'), True),
                     _ZONE=self.array(zone.astype('u1')))
        print('packed', mat, len(indices)//3, 'triangles', len(pos), 'vertices')
        return dict(attributes=attrs, material=mat, indices=self.array(indices.astype('u2')))

    def save(self, path):
        self.doc['buffers'] = [dict(byteLength=len(self.binary))]
        self.binary.extend(bytes(-len(self.binary) % 4))
        h = json.dumps(self.doc, separators=(',', ':')).encode()
        h += b' ' * (-len(h) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(h) + len(self.binary), len(h), b'JSON'))
            f.write(h)
            f.write(struct.pack('<I4s', len(self.binary), b'BIN\0'))
            f.write(self.binary)


def combine(parts):
    offsets = np.cumsum([0] + [len(p[0]) for p in parts])
    arrays = [np.concatenate(a) for a in list(zip(*parts))[:-1]]
    return (*arrays, np.concatenate([p[-1] + i for p, i in zip(parts, offsets)]))


def positions(o, m):
    p = np.array([o.matrix_world @ v.co for v in m.vertices], dtype='f')
    return p[:, [0, 2, 1]] * np.array([1, 1, -1], dtype='f')


def regions(o, role):
    key = o.name.split('_')[-1]
    simple = {'Hair': HAIR, 'Eyelashes': LASH, 'Eyes': EYE, 'Shoes': SHOE, 'Sneakers': SHOE,
              'Socks': TRIM, 'Heels': LEATHER, 'Shirt': TRIM if role in ('oda', 'guard') else TOP,
              'Suit': TOP, 'Tie': TRIM, 'Belt': LEATHER, 'Pants': LEG, 'Bottoms': LEG,
              'Tops': TOP, 'Sweater': TOP, 'Collar': TRIM}
    if key in simple:
        return np.full(len(o.data.vertices), simple[key])
    # These files include eyes inside Body and, on Ch12, every outfit in one mesh.
    p = positions(o, o.data)
    group = list(range(len(p)))

    def root(i):
        while group[i] != i:
            i = group[i]
        return i

    for e in o.data.edges:
        a, b = e.vertices
        group[root(a)] = root(b)
    island = np.array([root(i) for i in range(len(p))])
    category = np.full(len(p), SKIN)
    for i in np.unique(island):
        part = p[island == i]
        x, y, z = part.min(0)
        a, b, c = part.max(0)
        if key == 'Cloth':
            category[i] = TOP if b > 1.2 else LEG
        elif role == 'guard':
            category[i] = GLOVE if abs(x) > .6 else 0
        elif 1.59 < y < 1.65 and a - x < .04 and 350 <= len(part) <= 460:
            category[i] = EYE
        elif role == 'wren' and b < .95:
            category[i] = TIGHTS
        elif key == 'Ch12':
            if y > 1.5:
                category[i] = LASH if b < 1.67 and y > 1.60 and z > .08 else HAIR
            elif b < .2:
                category[i] = SHOE
            elif b < 1.1:
                category[i] = LEG if y < .3 else LEATHER
            elif y < 1.3:
                category[i] = TOP
    return category[island]


def label(o, role):
    zones = regions(o, role)
    m = o.data
    # Preserve part boundaries through collapse. All are disconnected shells.
    m.materials.clear()
    for i in range(int(zones.max()) + 1):
        m.materials.append(None)
    for face in m.polygons:
        face.material_index = int(zones[face.vertices[0]])
    for mod in o.modifiers:
        mod.show_viewport = False
    # Spend the near budget on eyelids, fingers, profile and the hero.
    dec = o.modifiers.new('simplify', 'DECIMATE')
    key = o.name.split('_')[-1]
    if key in ('Body', 'Ch12', 'Eyes'):
        p = positions(o, m)
        group = o.vertex_groups.new(name='simplify')
        protect = (zones == EYE) | (p[:, 1] > 1.52) | (abs(p[:, 0]) > .70)
        group.add(np.flatnonzero(protect).tolist(), .15, "REPLACE")
        group.add(np.flatnonzero(~protect).tolist(), 1, 'REPLACE')
        dec.vertex_group = group.name
        dec.vertex_group_factor = .6
    return dec, key


def geometry(o, pack, role):
    m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    m.calc_loop_triangles()
    p = positions(o, m)
    joint = np.zeros((len(p), 4), dtype='u1')
    weight = np.zeros_like(joint, dtype='f')
    groups = {g.index: pack.joints[g.name] for g in o.vertex_groups if g.name in pack.joints}
    for i, v in enumerate(m.vertices):
        influences = sorted(((g.weight, groups[g.group]) for g in v.groups if g.group in groups), reverse=True)
        for k, (w, j) in enumerate(influences[:4]):
            weight[i, k], joint[i, k] = w, j
    # A few Ch22 card tips were bound to the right arm.
    if role == 'res2' and o.name.endswith('Hair'):
        joint[:] = 0
        joint[:, 0] = next(v for k, v in pack.joints.items() if k.endswith(':Head'))
        weight[:] = [1, 0, 0, 0]
    assert weight.sum(1).min() > 0
    weight /= weight.sum(1)[:, None]
    vi = np.array([l.vertex_index for l in m.loops])
    uv = np.array([l.uv[:] for l in m.uv_layers.active.data], dtype='f')
    uv[:, 1] = 1 - uv[:, 1]
    n = np.array([l.vector[:] for l in m.corner_normals], dtype='f')
    rot = np.array(o.matrix_world.to_3x3().normalized(), dtype='f')
    n = (n @ rot.T)[:, [0, 2, 1]] * [1, 1, -1]
    # Some imported split normals on the cuffs have zero length.
    bad = np.linalg.norm(n, axis=1) < 1e-6
    if bad.any():
        fallback = np.array([v.normal[:] for v in m.vertices]) @ rot.T
        n[bad] = fallback[vi[bad]][:, [0, 2, 1]] * [1, 1, -1]
        n[np.linalg.norm(n, axis=1) < 1e-6] = [0, 1, 0]
    n /= np.linalg.norm(n, axis=1)[:, None]
    tri = np.array([t.loops[:] for t in m.loop_triangles])
    cats = np.array([t.material_index for t in m.loop_triangles])
    for zone in np.unique(cats):
        if not zone or (role == 'guard' and zone in (HAIR, LASH)):
            continue
        idx = tri[cats == zone].ravel()
        # Keep UV splits and hard normals without turning every corner into a vertex.
        data = np.column_stack([vi[idx], (uv[idx] * 65535).round(), (n[idx] * 2048).round()])
        _, first, index = np.unique(data, axis=0, return_index=True, return_inverse=True)
        corners = idx[first]
        v = vi[corners]
        tags = np.zeros((len(v), 4), dtype='u1')
        tags[:, 0] = zone
        coords = uv[corners]
        if role == 'res4' and zone != HAIR:
            q = {TOP: (1, 0), LEG: (0, 1), SHOE: (1, 1)}.get(zone, (0, 0))
            coords = (coords + q) * .5
        yield p[v], n[corners], coords, joint[v], weight[v], tags, index.ravel()


def build(src, out):
    role = CAST[src]
    with tempfile.TemporaryDirectory(dir=os.path.dirname(out)) as folder:
        pack = Pack(folder)
        objects = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        setup = [label(o, role) for o in objects]
        levels = []
        for far in (False, True):
            for dec, key in setup:
                face = key in ('Body', 'Ch12', 'Eyes')
                if far:
                    dec.ratio = {'Ch12': .225, 'Tops': .27, 'Hair': .16, 'Shirt': .18}.get(key, .14 if face else .11)
                    dec.vertex_group = ""
                elif role == 'wren':
                    dec.ratio = 1 if face else .86
                else:
                    dec.ratio = .81 if face else .56
            bpy.context.view_layer.update()
            solid, cards = [], []
            for o in objects:
                if far and o.name.endswith('Eyelashes'):
                    continue
                for part in geometry(o, pack, role):
                    (cards if part[5][0, 0] in (HAIR, LASH) else solid).append(part)
            if role == 'res1' and far:
                # Most of Ch12's hair is disconnected quads. Keep one pair in six.
                light = []
                for part in cards:
                    if part[5][0, 0] == HAIR:
                        index = part[-1]
                        keep = np.arange(len(index)) // 6 % 6 == 0
                        used, remap = np.unique(index[keep], return_inverse=True)
                        light.append((*[a[used] for a in part[:-1]], remap))
                cards = light
            levels.append((solid, cards))
        paint(pack, role, levels)
        for i, (solid, cards) in enumerate(levels):
            # Extras use swatches in the last rows of the atlas.
            for part in solid:
                part[2][:, 1] *= .96875
            solid.extend(details(pack.joints, role, i))
            primitives = [pack.primitive(solid, 0)]
            if cards:
                primitives.append(pack.primitive(cards, 1))
            pack.doc['meshes'].append(dict(name=role + ('Far' if i else 'Near'), primitives=primitives))
        # The far mesh shares the same joints, textures and inverse binds. Only load its buffers in game.
        pack.doc['scenes'][0]['extras'] = dict(farMesh=1)
        next(n for n in pack.doc['nodes'] if 'mesh' in n)['name'] = role + 'Skin'
        styles = {'guard': ('caller', 'bulwark', 'keeper'), 'res4': ('tick',)}
        for style in styles.get(role, ()):
            extra = pack.primitive(list(accessory(pack.joints, style)), 0)
            pack.doc['meshes'].append(dict(name=style, primitives=[extra]))
        pack.save(out)
