# Convert Mixamo FBX downloads into small GLB files the game can load.
# Run headless:
#   Blender -b --python tools/convert_mixamo.py -- char  <in.fbx> <out.glb> [preview.png]
#   Blender -b --python tools/convert_mixamo.py -- anims <dir of anim fbx> <out.glb>
# Characters: bake nonPBR maps, pack two levels of detail and keep the original rig.
# Animations: every clip in the folder on one skeleton, each action named after its file, hips kept in place.
import bpy, sys, os, math

args = sys.argv[sys.argv.index('--') + 1:]
mode = args[0]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False, ignore_leaf_bones=True)
    return [o for o in bpy.data.objects if o not in before]


def preview(png):
    # A quick front view so a person can tell the characters apart.
    scene = bpy.context.scene
    meshes = [o for o in scene.objects if o.type == 'MESH']
    lo = [min((o.matrix_world @ v.co)[i] for o in meshes for v in o.data.vertices) for i in range(3)]
    hi = [max((o.matrix_world @ v.co)[i] for o in meshes for v in o.data.vertices) for i in range(3)]
    h = hi[2] - lo[2]; cz = (hi[2] + lo[2]) / 2
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam)
    cam.location = (0, -h * 2.4, cz); cam.rotation_euler = (math.pi / 2, 0, 0); scene.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scene.collection.objects.link(sun)
    sun.rotation_euler = (0.9, 0.2, 0.4); sun.data.energy = 4
    w = bpy.data.worlds.new('w'); scene.world = w; w.color = (0.6, 0.6, 0.6)
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_WORKBENCH'
    scene.render.resolution_x = 240; scene.render.resolution_y = 320
    scene.render.filepath = png
    bpy.ops.render.render(write_still=True)


if mode == 'char':
    src, out = args[1], args[2]
    reset()
    import_fbx(src)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from people_mesh import build
    build(os.path.basename(src).split('.')[0].split('_')[0], os.path.abspath(out))
    if len(args) > 3:
        reset()
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(out))
        preview(args[3])

elif mode == 'anims':
    folder, out = args[1], args[2]
    reset()
    files = sorted(f for f in os.listdir(folder) if f.lower().endswith('.fbx'))
    keep = None
    for f in files:
        new = import_fbx(os.path.join(folder, f))
        arm = next(o for o in new if o.type == 'ARMATURE')
        act = arm.animation_data.action
        act.name = os.path.splitext(f)[0]
        act.use_fake_user = True
        # (Drift of the hips across the floor is removed in the game, where it knows which way is up.)
        if keep is None:
            keep = arm
        else:
            for o in new: bpy.data.objects.remove(o, do_unlink=True)
    # Put every action on the one armature as NLA strips so the exporter writes each as its own clip.
    keep.animation_data.action = None
    for act in bpy.data.actions:
        tr = keep.animation_data.nla_tracks.new(); tr.name = act.name
        tr.strips.new(act.name, int(act.frame_range[0]), act)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True,
                              export_animation_mode='NLA_TRACKS', export_skins=True, export_yup=True,
                              export_force_sampling=True, export_frame_step=1)
print('done', mode)
