# Tailored pieces. Horizontal profiles in centimetres, positive z faces forward.
import numpy as np
from people_paint import TOP, TRIM, MASK


def rings(joints, bone, steps, rows, zone, shape=None, offset=0):
    # Each row gives height, half width, front, back and dye for the next panel.
    t = np.arange(steps) * (np.pi * 2 / steps)
    points = []
    for h, width, front, back, _ in rows:
        x = width * np.sin(t)
        y = np.zeros_like(x) + h
        z = (front + back + (front - back) * np.cos(t)) * .5
        if shape:
            x, y, z = shape(x, y, z, t)
        points.append(np.stack([x + offset, y, z], axis=1) * .01)
    p = np.array(points)
    n = np.cross(np.roll(p, -1, 1) - np.roll(p, 1, 1), np.gradient(p, axis=0))
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    # Split the UV at changes of cloth, keep the smooth normal.
    j = next(i for name, i in joints.items() if name.endswith(':' + bone))
    for r, row in enumerate(rows[:-1]):
        swatch = row[-1]
        if swatch is None:
            continue
        k = np.arange(steps)
        l = (k + 1) % steps
        idx = np.stack([k, l, l + steps, k, l + steps, k + steps], axis=1)
        uv = np.tile([(swatch + .5) / 16, .984375], (2 * steps, 1))
        tags = np.tile([zone, swatch, 0, 0], (2 * steps, 1))
        joint = np.tile([j, 0, 0, 0], (2 * steps, 1))
        weights = np.tile([1, 0, 0, 0], (2 * steps, 1))
        yield p[r:r+2].reshape(-1, 3), n[r:r+2].reshape(-1, 3), uv, joint, weights, tags, idx.ravel()


def details(joints, role, far):
    steps = 16 if far else 36
    if role == 'wren':
        # Rolled storm hood with a deep centre fold, gold binding and ink lining.
        def hood(x, y, z, t):
            back = .5 - .5 * np.cos(t)
            fold = np.maximum(0, 1 - abs(x) / 11)
            return x, y - back * (1 + .24 * (154 - y)) * fold, z - back * 1.5 * fold
        yield from rings(joints, 'Spine2', steps, [
            (145, 9, 2, -12, 2), (144, 12, 3.7, -15.2, 3), (146, 13, 4.5, -16.8, 2),
            (148, 12.6, 4.9, -16.5, 3), (151, 12, 5, -15, 3), (152.2, 11.5, 4.7, -14.7, 4),
            (153, 11.2, 4.5, -14, 0), (153.4, 10.4, 4, -13.5, 0), (149, 6, 2, -8, 0),
            (146, 6, 1, -8, 0)], TRIM, hood)
    if role == 'oda':
        def scarf(x, y, z, t):
            return x, y + .18 * x - np.cos(t) * 1.6, z
        yield from rings(joints, 'Spine2', steps, [
            (144, 9, 10, -7, 6), (146, 10.3, 10.8, -8.3, 6), (147.5, 10.6, 11.3, -8.1, 12),
            (148.1, 10.6, 11.4, -8, 6), (149, 9, 11.3, -8, 6), (151, 8.4, 10.6, -7, 6),
            (152, 7.5, 9.5, -6.2, 6), (149, 5, 6, -4, 6)], TRIM, scarf)
    if role == 'sol':
        yield from rings(joints, 'Spine2', steps, [
            (147, 11, 9.3, -10, 7), (152, 10.3, 8.4, -9.9, 7), (154, 9.8, 8, -9, 12),
            (154.6, 9.6, 8, -8.9, 1), (154, 9, 7, -8.6, 1), (150, 6, 4, -7, 1)], TRIM,
            lambda x, y, z, t: (x, y - 7 * np.maximum(0, np.cos(t)) ** 4, z))
    if role == 'guard':
        # Closed porcelain face, no holes or detail which could read as an expression.
        def planes(x, y, z, t):
            return x, y + np.minimum(1, np.maximum(0, (166 - y) / 10)) * (1 - np.cos(t)) * 1.7, z
        yield from rings(joints, 'Head', steps, [
            (154, .3, 6.6, 6, 8), (154.4, 3, 9.8, 1, 8), (156.6, 5.2, 11, -4, 8),
            (160.7, 7.4, 11.7, -8.2, 8), (164.5, 8.15, 11.6, -9.2, 8),
            (166, 8.35, 11.5, -9.3, 8), (169, 8.45, 11.3, -9.1, 8),
            (172, 7.9, 10.1, -8, 8), (174.5, 6.3, 8.2, -6.2, 8),
            (176.1, 4.1, 5.6, -3.2, 8), (176.9, 2.4, 3.9, -1.5, 8),
            (177.2, .02, 1.2, 1.16, 8)], MASK, planes)
        yield from rings(joints, 'Neck', steps, [
            (147, 6.4, 5, -7.9, 11), (155, 6, 5.2, -7, 9), (162, 5, 5.9, -5, 9)], TRIM)
        yield from rings(joints, 'Spine2', steps, [
            (147, 10, 7, -9, 8), (151, 9.6, 7.2, -9.7, 8), (154, 9.5, 7.7, -10, 10),
            (154.6, 9.6, 7.8, -10.1, 8), (155.4, 9.8, 8, -10.4, 9), (155.6, 9, 7, -10, 10),
            (150, 7, 5, -8, 10)], TOP, lambda x, y, z, t: (x, y - 2.3 * np.cos(t), z))


def accessory(joints, style):
    if style == 'tick':
        # The loom operator's cap. Remy is authored at just over twice the scale.
        yield from rings(joints, 'Head', 32, [
            (355, 22, 24, -20, 0), (354, 26.2, 27, -23, 7), (356, 26.4, 27.5, -23, 4),
            (358, 26.3, 27.5, -23, 7), (364, 26.3, 27.5, -23, 0), (365, 25, 27, -21.8, 7),
            (369, 24, 26, -21, 7), (377, 21, 18, -20, 7), (382, 14, 10, -16, 7),
            (386, .1, -5, -5.2, 7)], TRIM, lambda x, y, z, t: (x, y + .16 * z, z))
    if style in ('caller', 'keeper'):
        # Fan collar opens behind the head.
        yield from rings(joints, 'Spine2', 28, [
            (143, 13, 9, -12, 8), (151, 15, 10, -14, 8), (157, 17, 10, -16, 10),
            (159, 17.5, 10, -16, 8), (160, 17.8, 10, -16.4, 12), (161, 17.7, 9.9, -16.2, 10),
            (161, 17, 9.4, -15.2, 10), (151, 13, 9, -13, 10), (143, 11, 6, -11, 10)],
            TOP, lambda x, y, z, t: (x, y - (10 if style == 'caller' else 13) * np.cos(t), z))
    if style in ('bulwark', 'keeper'):
        for side, bone in ((1, 'LeftArm'), (-1, 'RightArm')):
            yield from rings(joints, bone, 20, [
                (137, 5.5, 6, -9, 10), (138, 7, 7.5, -9.5, 9), (140, 8.4, 8, -10.1, 8),
                (144, 9.2, 8.7, -10.4, 8), (147, 9.5, 9.2, -10.1, 10), (147.8, 9.4, 9.1, -10, 8),
                (150, 8.4, 8, -9, 8), (151, 6, 6, -8, 8), (151.5, .2, -.8, -1.2, 8)], TOP,
                lambda x, y, z, t: (x, y - side * .24 * x, z), side * 20)
