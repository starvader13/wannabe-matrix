# Read the source action without the GLB exporter. Cache only local study data.
import bpy, json, math, pathlib, struct, sys
import numpy as np
from mathutils import Matrix

work = pathlib.Path('_ref/sprint/work')
work.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
src = sys.argv[sys.argv.index('--') + 1]
bpy.ops.import_scene.fbx(filepath=src, automatic_bone_orientation=False, ignore_leaf_bones=True)
a = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
frames = []
for i in range(1, 18):
    bpy.context.scene.frame_set(i)
    pose = {}
    for b in a.pose.bones:
        m = b.parent.matrix.inverted() @ b.matrix if b.parent else Matrix.Rotation(-math.pi/2, 4, 'X') @ a.matrix_world @ b.matrix
        q = m.to_quaternion()
        pose[b.name.split(':')[-1]] = [q.x, q.y, q.z, q.w]
        if not b.parent:
            pose['root'] = list(m.translation)
    frames.append(pose)
print('Root', frames[0]['root'], frames[-1]['root'], frames[0]['Hips'])
(work / 'raw.json').write_text(json.dumps(frames))

data = pathlib.Path('assets/people/wren.glb').read_bytes()
end = 20 + struct.unpack_from('<I', data, 12)[0]
doc = json.loads(data[20:end])
for image in doc['images']:
    name = image['name']
    if name not in ('Dye', 'Strands'):
        continue
    view = doc['bufferViews'][image['bufferView']]
    start = end + 8 + view['byteOffset']
    path = work / (name + ('.png' if name == 'Strands' else '.jpg'))
    path.write_bytes(data[start:start+view['byteLength']])
    im = bpy.data.images.load(str(path.absolute()))
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    buf = np.empty(w*h*4, dtype=np.float32)
    im.pixels.foreach_get(buf)
    rgba = (buf.reshape(h, w, 4)[::-1]*255 + .5).astype('uint8')
    print(name, w, h, rgba[0,0])
    (work / (name + '.rgba')).write_bytes(struct.pack('<II', w, h) + rgba.tobytes())
