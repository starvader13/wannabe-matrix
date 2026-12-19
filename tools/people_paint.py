# Paint in bind space across UV seams. All swatches here are sRGB.
import bpy
import numpy as np

SKIN, EYE, TOP, LEG, SHOE, TRIM, LEATHER, HAIR, LASH, TIGHTS, GLOVE, MASK = range(1, 13)
# Colours for the cut pieces. Last 1/32 of the atlas.
SWATCH = ['202031', '3a3644', 'd44619', 'ff7217', 'ffbc33', 'fff0c3', '8d3027', '345564',
          'ebece6', 'b9c6c7', '334550', '151e29', 'f0ac3c', '5bbdc5', 'd6eafa', '9c523a']


def rgb(code):
    return np.array(list(bytes.fromhex(code)), 'f') / 255


def maps(role, size):
    def sample(image, n):
        if image.size[0] != n:
            image.scale(n, n)
        a = np.empty((n, n, 4), 'f')
        image.pixels.foreach_get(a.ravel())
        return a[::-1]

    def sources(mat):
        result = {}
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE':
                for link in node.outputs['Color'].links:
                    result[link.to_socket.name] = node.image
        return result

    def body(mat, n):
        s = sources(mat)
        diffuse = sample(s['Base Color'], n)
        normal = sample(s['Color'], n)[:, :, :3].copy()
        gloss = sample(s['Roughness'], n)[:, :, 0].copy()
        spec = sample(s['Specular IOR Level'], n)[:, :, 0].copy()
        return diffuse, normal, gloss, spec

    if role == 'res4':
        mats = bpy.data.materials
        tiles = [body(mats[k + 'mat'], size // 2) for k in ('Body', 'Top', 'Bottom', 'Shoes')]
        data = [np.vstack([np.hstack(t[:2]), np.hstack(t[2:])]) for t in zip(*tiles)]
        hair = sample(bpy.data.images['Remy_Hair_Diffuse'], 512).copy()
        hair[:, :, 3] = sample(bpy.data.images['Remy_Hair_Opacity'], 512)[:, :, 0]
        # Lash UVs refer to the face atlas. Put them in their own small tile.
        lashes = sample(bpy.data.images['Remy_Body_Opacity1'], 512)[153:206, 256:308, 0]
        hair[:53, :52, :3] = .06
        hair[:53, :52, 3] = lashes
    else:
        data = body(next(m for m in bpy.data.materials if m.name.endswith('_body')), size)
        hair = None
        if role != 'guard':
            s = sources(next(m for m in bpy.data.materials if m.name.endswith('_hair')))
            hair = sample(s['Base Color'], 768 if role in ('wren', 'sol', 'res1') else 512).copy()
    return *data, hair


def project(parts, size, height):
    # Rasterise the triangles in batches of similar footprint.
    kind = np.zeros((height, size), 'u1')
    xyz = np.zeros((height, size, 3), 'f')
    for p, _, uv, _, _, tag, idx in parts:
        triangles = idx.reshape(-1, 3)
        t = (uv * [size, height] - .5)[triangles]
        lo = np.maximum(0, np.ceil(t.min(1)).astype(int))
        hi = np.minimum([size - 1, height - 1], np.floor(t.max(1)).astype(int))
        wh = np.maximum(0, hi - lo + 1)
        area = wh.prod(1)
        band = np.ceil(np.log2(np.maximum(1, area))).astype(int)
        for exponent in np.unique(band):
            group = np.flatnonzero((band == exponent) & (area > 0))
            stride = max(1, 262144 >> exponent)
            for start in range(0, len(group), stride):
                sel = group[start:start + stride]
                a, b, c = np.moveaxis(t[sel], 1, 0)
                n = np.arange(area[sel].max())
                x = lo[sel, 0, None] + n % wh[sel, 0, None]
                y = lo[sel, 1, None] + n // wh[sel, 0, None]
                bx, by = (b - a).T
                cx, cy = (c - a).T
                det = bx * cy - by * cx
                dx, dy = x - a[:, 0, None], y - a[:, 1, None]
                inv = np.where(abs(det) > 1e-8, det, 1)[:, None]
                u = (dx * cy[:, None] - dy * cx[:, None]) / inv
                v = (dy * bx[:, None] - dx * by[:, None]) / inv
                row, col = np.nonzero((n < area[sel, None]) & (abs(det[:, None]) > 1e-8)
                                      & (u >= 0) & (v >= 0) & (u + v <= 1))
                at = y[row, col], x[row, col]
                i, j, k = triangles[sel[row]].T
                kind[at] = tag[0, 0]
                xyz[at] = p[i] + (p[j] - p[i]) * u[row, col, None] + (p[k] - p[i]) * v[row, col, None]
    return kind, xyz


def bleed(mask, data, rounds):
    # Extend colours past island boundaries for bilinear filtering and lower mips.
    for _ in range(rounds):
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            dst = ~mask & np.roll(mask, step, axis)
            y, x = np.nonzero(dst)
            src = ((y - step) % mask.shape[0], x) if not axis else (y, (x - step) % mask.shape[1])
            for a in data:
                a[y, x] = a[src]
            mask[dst] = True


def jacket(x, y, z):
    # A short flight jacket. Split sunrise on the back, offset zip and a single striped sleeve.
    a = abs(x)
    front = z > -.035
    sleeve = a > .205
    colour = np.tile(rgb('f3691c'), (len(x), 1))

    def panel(where, code):
        colour[where] = rgb(code)

    line = y - 1.355 - .28 * a
    panel((a > .134 + .06 * (y - 1.1)) & (y < 1.36), 'b6381a')
    panel((line > 0) & ~sleeve, 'e65215')
    panel((abs(line) < .006) & ~sleeve, 'ffbf48')
    panel(sleeve & (y > 1.425), 'ff9820')
    panel((x < -.265) & (x > -.345), '3c3040')
    panel((x < -.276) & (x > -.302) | (x < -.317) & (x > -.334), 'ffdb6b')
    panel((x > .266) & (x < .31), 'fbc241')
    panel((a > .54) | (y < 1.078), '292737')
    panel((abs(a - .563) < .006) | (abs(y - 1.061) < .005), 'ffae34')
    panel((a > .536) & (a < .548), '9b3520')
    # Welt pockets and zip teeth.
    pocket = abs(a - .085 - .48 * (1.235 - y))
    panel(front & (y > 1.115) & (y < 1.225) & (pocket < .008), '5d2923')
    panel(front & (y > 1.115) & (y < 1.225) & (pocket < .003), 'ffc65b')
    zipper = abs(x - .013 - .24 * np.maximum(0, y - 1.32))
    panel(front & (zipper < .012), '302332')
    panel(front & (zipper < .0035) & ((y * 180 % 1) < .68), 'f5ab4a')
    panel(front & (zipper < .008) & (y > 1.345) & (y < 1.393), 'f5d698')
    # The missing sector follows the line of the hour hand.
    dy = y - 1.235
    r = np.hypot(x, dy)
    mark = ((r > .078) & (r < .105) & (abs(x + .46 * dy) > .018)) | ((r < .12) & (abs(x + .46 * dy) < .007))
    panel(~front & mark, 'fff1bc')
    # Topstitch along both sides of the zip and the lower rib.
    stitch = (abs(zipper - .016) < .0015) & (y * 128 % 1 < .58)
    panel(front & stitch, 'ffae47')
    panel((abs(y - 1.084) < .0018) & (x * 128 % 1 < .58), 'ffb141')
    panel(front & (np.hypot(x - .092, y - 1.314) < .027), '402b2b')
    panel(front & (abs(x - .092) < .006) & (abs(y - 1.314) < .021), 'ffd357')
    return colour


def fabric(role, kind, pos, base):
    x, y, z = pos.T
    a = abs(x)
    luma = base @ np.array([.28, .58, .14], dtype='f')
    c = base.copy()
    if role == 'wren':
        if kind == TOP:
            c = jacket(x, y, z)
        if kind == LEG:
            c = rgb('2f3044') * (.52 + luma * 2.4)[:, None]
            c[(a > .18) & (z < .044) & (z > -.002)] = rgb('b94624')
        if kind == TIGHTS:
            c = rgb('272737') * (.65 + .6 * luma)[:, None]
            c[(y > .398) & (y < .53) & (z > -.01)] *= 1.28
            c[abs(y - .44 - a * .34) < .005] *= .65
            c[abs(y - .21) < .007] = rgb('ec5d1e')
        if kind == SHOE:
            gold = base[:, 0] - base[:, 2] > .18
            c[gold] = rgb('fb6519') * (luma[gold] * 1.33)[:, None]
            c[(y < .048) & (y > .023)] = rgb('38313b')
        if kind == TRIM:
            c *= rgb('453342')
        if kind == SKIN:
            c[a > .62] = rgb('342936') * (.6 + luma[a > .62])[:, None]
            c[(a > .661) & (a < .688)] = rgb('ffa620')
            c[(a > .694) & (a < .70)] = rgb('e45a18')
            freckle = (np.sin(x * 3119 + y * 1373) * np.sin(y * 4421 - x * 972)) ** 8
            c[(a < .05) & (abs(y - 1.618) < .008) & (z > .064) & (freckle > .42)] *= .82
    if role == 'oda':
        if kind == SKIN:
            # Smile lines, lower lids and small creases across the brow.
            brow = (y - .14 * a - .0008 * np.sin(200 * x))
            under = y - 1.609 - .68 * abs(a - .031)
            smile = a - .018 - .27 * (1.581 - y)
            crease = np.exp(-((brow - 1.657) / .0017)**2) + .6 * np.exp(-((brow - 1.665) / .0016)**2)
            crease += np.exp(-(under / .002)**2) * (abs(a - .031) < .019)
            crease += np.exp(-(smile / .0026)**2) * (abs(y - 1.565) < .019)
            c *= 1 - .16 * (crease * (z > .103))[:, None]
            silver = (z < .084) & (y > 1.64) & (luma < .28)
            c[silver] = rgb('d5cebb') * (.59 + luma[silver])[:, None]
        if kind == TOP:
            c = rgb('ffc633') * np.clip(.26 + luma * 3, .24, 1.18)[:, None]
            c[(y < .995) | (a > .556)] *= rgb('db8642')
            c[(abs(y - .993) < .006) | (abs(a - .56) < .007)] = rgb('fff0ab')
            c[(z < -.015) & (abs(y - 1.282 - .48 * a) < .012)] = rgb('ffe4a3')
        if kind == LEG:
            c *= rgb('a696a1')
        if kind == TRIM:
            c *= rgb('ffedcd')
    if role == 'sol':
        if kind == TOP:
            c = rgb('32566a') * (luma * 1.48)[:, None]
            yoke = y - 1.28 - .45 * a
            c[yoke > 0] *= rgb('9495b5')
            c[abs(yoke) < .018] = rgb('e4af68')
            c[(abs(yoke + .04) < .005) | (a > .34)] = rgb('9fbeb9')
            c[(a < .013) & (z > 0)] *= .65
            c[(z > 0) & (np.hypot(x, y % .075 - .038) < .006)] = rgb('f8c479')
        if kind == SKIN:
            # Salt and pepper scalp and beard, taper off around the lips.
            def fade(edge, width):
                return np.clip(.5 + edge / width, 0, 1)
            grain = np.sin((x + y) * 4471) * np.sin(y * 3601 - x * 192)
            scalp = fade(y - 1.683 - .42 * z + .015 * np.cos(x * 93), .018)
            scalp *= fade(.1 - a, .02) * fade(y - 1.63, .03)
            silver = rgb('8a8379') * (.82 + grain * .23 + 2.8 * a)[:, None]
            c += (silver - c) * scalp[:, None]
            beard = fade(1.562 + a * .83 - y, .027) * fade(y - 1.514, .019) * fade(z - .051, .028)
            beard += .56 * fade(.033 - a, .014) * fade(.012 - abs(y - 1.592), .009) * fade(z - .114, .02)
            beard *= fade(np.hypot(x, (y - 1.576) * 2) - .017, .012)
            c += (.58 * silver - c) * ((.61 + grain * .29) * beard)[:, None]
    if role == 'guard':
        if kind == TOP:
            c = rgb('e8e9e1') * np.clip(.61 + luma * 3.7, .48, 1.04)[:, None]
            c[(abs(a - .606) < .011) | (abs(y - 1.00) < .006)] = rgb('405461')
            c[(z < 0) & (a < .009)] = rgb('6c8b90')
            r = np.hypot(x, y - 1.325)
            c[(z < 0) & (r > .053) & (r < .065)] = rgb('3d535b')
        if kind == LEG:
            c = rgb('d5dbda') * np.clip(.76 + luma, .72, 1.08)[:, None]
            seam = abs(z + .013) < .006
            c[seam & (a > .127)] *= .78
        if kind == GLOVE:
            c = rgb('d1d9d9') * (.35 + luma)[:, None]
        if kind == SHOE:
            c = rgb('a6adb0') * np.clip(.45 + 2 * luma, .3, 1.1)[:, None]
        if kind == TRIM:
            c = rgb('293b48') * (.57 + .58 * luma)[:, None]
            c[(a < .006) & (y > 1.34)] = rgb('95d3cf')
    if role.startswith('res'):
        # Neutral midtone cloth retains the gradients, knit and wear for dyeing in game.
        if kind in (TOP, LEG):
            mid = max(.035, np.median(luma))
            c = rgb('bbc2c5' if kind == TOP else '7b8591') * np.clip((luma / mid) ** .8, .13, 1.45)[:, None]
    return c


def finish(role, zones, xyz, base, normals, gloss, spec):
    rough = np.full_like(gloss, .78)
    for k in np.unique(zones):
        if not k:
            continue
        m = zones == k
        col = fabric(role, k, xyz[m], base[m])
        # Specular is almost flat (0.22) on most of these FBXs. Treat as dielectric reflectance.
        g = gloss[m]
        response = {SKIN: (.53, .24), EYE: (.22, .13), TOP: (.84, .32), LEG: (.88, .34),
                    LEATHER: (.57, .36), GLOVE: (.56, .28), TRIM: (.74, .32),
                    SHOE: (.69, .38), TIGHTS: (.79, .23)}[k]
        centre, slope = response
        rough[m] = np.clip(centre - slope * (g - .32) - .13 * (spec[m] - .22), centre - .16, centre + .11)
        if k == SKIN:
            if role == 'wren':
                rough[m] = np.where(abs(xyz[m, 0]) > .62, .59, rough[m])
            col *= np.array([1.085, 1.103, 1.094])
        if k == EYE:
            # Bring up the limbus and sclera without bleaching the pupil.
            col = np.power(col, .73)
            col[:, 1:] = np.maximum(col[:, 1:], col[:, :1] * .67)
            if role == 'res4':
                # The shared idle tips this head up. Set the gaze just below the eye axis.
                x, y, z = xyz[m].T
                distance = np.hypot(x - np.where(x > 0, .069, -.050), y - np.where(x > 0, 3.494, 3.491))
                iris = (distance < .016) & (z > .189)
                col = np.tile(rgb('d9ccbd'), (len(x), 1))
                col[iris] = rgb('55493d') * (1.05 + .28 * np.cos(distance[iris] * 560))[:, None]
                col[(distance < .007) & iris] = rgb('17161c')
            normals[m] = [.5, .5, 1]
        base[m] = col
    bleed(zones != 0, [base, rough], 7)
    return rough


def paint(pack, role, levels):
    size = 2048 if role in ('wren', 'res4') else 1536 if role in ('oda', 'sol') else 1280
    height = size * 31 // 32
    diffuse, normal, gloss, spec, hair = maps(role, size)
    # Reserve the strip before painting. Sample the same texel in all four sources.
    rows = ((np.arange(height) + .5) * size / height).astype(int)
    base = diffuse[rows, :, :3].copy()
    normal = normal[rows]
    zones, xyz = project(levels[0][0], size, height)
    rough = finish(role, zones, xyz, base, normal, gloss[rows], spec[rows])
    if role == 'wren':
        # Clear the old chest print from relief and gloss. Raise the new seams slightly.
        patch = (np.abs(xyz[:, :, 0]) < .105) & (xyz[:, :, 2] > .066) & (zones == TOP)
        patch &= abs(xyz[:, :, 1] - 1.29) < .085
        normal[patch] = [.5, .5, 1]
        rough[patch] = .84
        dy, dx = np.gradient(base.mean(2))
        cloth = zones == TOP
        normal[cloth, 0] -= .28 * dx[cloth]
        normal[cloth, 1] += .28 * dy[cloth]
    def strip(image, colours):
        edge = np.repeat(np.array(colours, 'f'), size // 16, axis=0)
        return np.vstack([image, np.tile(edge, (size - height, 1, 1))])

    albedo = strip(base, [rgb(c) for c in SWATCH])
    n = strip(normal, [[.5, .5, 1]] * 16)
    r = strip(np.repeat(rough[:, :, None], 3, axis=2), [[.72]*3] * 8 + [[.38]*3] * 4 + [[.57]*3] * 4)
    def half(im):
        return im.reshape(size//2, 2, size//2, 2, 3).mean((1, 3))

    pbr = dict(baseColorTexture=pack.texture('Dye', albedo, 92), metallicFactor=0,
               metallicRoughnessTexture=pack.texture('Weave', half(r), 87))
    mat = dict(name='Figure', pbrMetallicRoughness=pbr,
               normalTexture=dict(**pack.texture('Relief', n if role == 'wren' else half(n), 92), scale=.78))
    pack.doc['materials'].append(mat)
    if hair is None:
        return
    # Straight alpha with colour beneath transparent texels. The PNG stores coverage, not gloss.
    bleed(hair[:, :, 3] > .15, [hair[:, :, :3]], 5)
    if role == 'oda':
        hair[:, :, :3] = np.clip(hair[:, :, :3].mean(2, keepdims=True) * 2.2 + .51, 0, .95) * rgb('fff6e6')
    if role == 'wren':
        hair[:, :, :3] *= rgb('754e44')
    if role == 'res4':
        for _, cards in levels:
            for part in cards:
                if part[5][0, 0] == LASH:
                    part[2][:] -= [.5, 153/512]
    pbr = dict(baseColorTexture=pack.texture('Strands', hair), roughnessFactor=.61, metallicFactor=0)
    pack.doc['materials'].append(dict(name='Strands', alphaMode='MASK', alphaCutoff=.38, doubleSided=True,
                                      pbrMetallicRoughness=pbr))
