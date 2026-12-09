"""
Photo-real still of an Al-Qafila deep-groove ball bearing, rendered with
Blender Cycles (bpy). The outer ring carries the engraving texture made by
engraving.mjs; the inner ring carries the small emblem from emblem_mask.py.

  python render.py --out out/bearing.png --size 1800 --samples 160
"""
import argparse
import json
import math
from pathlib import Path

import bpy  # must load before bmesh/mathutils
import bmesh
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
P = json.loads((HERE / 'params.json').read_text())

ap = argparse.ArgumentParser()
ap.add_argument('--out', default=str(HERE / 'out' / 'bearing.png'))
ap.add_argument('--size', type=int, default=1800)
ap.add_argument('--samples', type=int, default=160)
ap.add_argument('--yaw', type=float, default=27.0)
ap.add_argument('--elev', type=float, default=7.0)
ap.add_argument('--mirror', action='store_true', help='turn the bearing the other way and mirror the lights (engraving stays readable)')
args = ap.parse_args()

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

Ro, Rs, Ri, Rb = P['outerR'], P['outerShoulderR'], P['innerShoulderR'], P['boreR']
h, c = P['halfWidth'], P['chamfer']
rb, rg, N = P['ballR'], P['grooveR'], P['balls']
rp = (Rs + Ri) / 2
g = math.sqrt(rg * rg - (Rs - rp) ** 2)
STEPS = 384

# ---------------------------------------------------------------- materials
def principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    return m, nt, bsdf


def steel_material(name, mask_path=None, uv_engraved=False):
    m, nt, bsdf = principled(name)
    N_, L = nt.nodes, nt.links
    bsdf.inputs['Metallic'].default_value = 1.0
    bsdf.inputs['Base Color'].default_value = (0.56, 0.575, 0.59, 1)
    # Turned / ground finish: circumferential anisotropy plus a little noise.
    tan = N_.new('ShaderNodeTangent')
    tan.direction_type = 'RADIAL'
    tan.axis = 'Z'
    L.new(tan.outputs['Tangent'], bsdf.inputs['Tangent'])
    bsdf.inputs['Anisotropic'].default_value = 0.55
    tc = N_.new('ShaderNodeTexCoord')
    noise = N_.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 38.0
    noise.inputs['Detail'].default_value = 6.0
    L.new(tc.outputs['Object'], noise.inputs['Vector'])
    rough = N_.new('ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = 0.17
    rough.inputs['To Max'].default_value = 0.27
    L.new(noise.outputs['Fac'], rough.inputs['Value'])
    if not mask_path:
        L.new(rough.outputs['Result'], bsdf.inputs['Roughness'])
        return m
    img = bpy.data.images.load(str(mask_path))
    img.colorspace_settings.name = 'Non-Color'
    tex = N_.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Cubic'
    uv = N_.new('ShaderNodeUVMap')
    L.new(uv.outputs['UV'], tex.inputs['Vector'])
    # Laser etching: darker, matte, slightly recessed.
    col = N_.new('ShaderNodeMix'); col.data_type = 'RGBA'
    col.inputs['A'].default_value = (0.56, 0.575, 0.59, 1)
    col.inputs['B'].default_value = (0.045, 0.047, 0.05, 1)
    L.new(tex.outputs['Color'], col.inputs['Factor'])
    L.new(col.outputs['Result'], bsdf.inputs['Base Color'])
    rmix = N_.new('ShaderNodeMix'); rmix.data_type = 'FLOAT'
    L.new(tex.outputs['Color'], rmix.inputs['Factor'])
    L.new(rough.outputs['Result'], rmix.inputs['A'])
    rmix.inputs['B'].default_value = 0.55
    L.new(rmix.outputs['Result'], bsdf.inputs['Roughness'])
    met = N_.new('ShaderNodeMix'); met.data_type = 'FLOAT'
    L.new(tex.outputs['Color'], met.inputs['Factor'])
    met.inputs['A'].default_value = 1.0
    met.inputs['B'].default_value = 0.55
    L.new(met.outputs['Result'], bsdf.inputs['Metallic'])
    aniso = N_.new('ShaderNodeMix'); aniso.data_type = 'FLOAT'
    L.new(tex.outputs['Color'], aniso.inputs['Factor'])
    aniso.inputs['A'].default_value = 0.55
    aniso.inputs['B'].default_value = 0.0
    L.new(aniso.outputs['Result'], bsdf.inputs['Anisotropic'])
    bump = N_.new('ShaderNodeBump')
    bump.invert = True
    bump.inputs['Strength'].default_value = 0.5
    bump.inputs['Distance'].default_value = 0.004
    L.new(tex.outputs['Color'], bump.inputs['Height'])
    L.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def simple_material(name, color, metallic, roughness, spec=0.5):
    m, nt, bsdf = principled(name)
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Specular IOR Level'].default_value = spec
    return m


M_STEEL = steel_material('steel')
M_OUTER_FACE = steel_material('outer face', HERE / 'out' / 'engraving-outer.png')
M_INNER_FACE = steel_material('inner face', HERE / 'out' / 'engraving-inner.png')
M_BALL = simple_material('ball', (0.80, 0.81, 0.82), 1.0, 0.035)
M_CAGE = simple_material('cage', (0.012, 0.012, 0.013), 0.0, 0.5, 0.35)

# ---------------------------------------------------------------- geometry
def lathe(name, profile, face_z=None, face_mat=None, uv_fn=None):
    """Spin a closed (r, z) profile around Z. Faces on the front plane z=face_z
    get face_mat and UVs from uv_fn(x, y)."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[(i + 1) % len(verts)])) for i in range(len(verts))]
    bmesh.ops.spin(bm, geom=verts + edges, axis=(0, 0, 1), cent=(0, 0, 0),
                   angle=2 * math.pi, steps=STEPS, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        cz = f.calc_center_median().z
        if face_z is not None and abs(cz - face_z) < 1e-5 and f.normal.z > 0.99:
            f.material_index = 1
            uvs = [uv_fn(l.vert.co.x, l.vert.co.y) for l in f.loops]
            us = [u for u, _ in uvs]
            if max(us) - min(us) > 0.5:  # face crosses the u seam
                uvs = [(u + 1 if u < 0.5 else u, v) for u, v in uvs]
            for l, uv in zip(f.loops, uvs):
                l[uv_layer].uv = uv
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(35))
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(M_STEEL)
    if face_mat:
        ob.data.materials.append(face_mat)
    return ob


def arc(center_r, sign, z0, z1, n=48):
    pts = []
    for i in range(n + 1):
        z = z0 + (z1 - z0) * i / n
        pts.append((center_r + sign * math.sqrt(max(rg * rg - z * z, 0)), z))
    return pts


face_in, face_out = Rs + c, Ro - c

def outer_uv(x, y):
    phi = math.atan2(y, x)
    u = (-phi / (2 * math.pi)) % 1.0
    r = math.hypot(x, y)
    return (u, (r - face_in) / (face_out - face_in))

outer_profile = (
    [(Rs + c, h), (Ro - c, h), (Ro, h - c), (Ro, -h + c), (Ro - c, -h), (Rs + c, -h), (Rs, -h + c)]
    + arc(rp, +1, -g, g)
    + [(Rs, h - c)]
)
span = 2 * Ri
inner_profile = (
    [(Rb + c, h), (Ri - c, h), (Ri, h - c)]
    + arc(rp, -1, g, -g)
    + [(Ri, -h + c), (Ri - c, -h), (Rb + c, -h), (Rb, -h + c), (Rb, h - c)]
)

group = bpy.data.objects.new('bearing', None)
scene.collection.objects.link(group)

def add(ob):
    scene.collection.objects.link(ob)
    ob.parent = group
    return ob

add(lathe('outer ring', outer_profile, h, M_OUTER_FACE, outer_uv))
add(lathe('inner ring', inner_profile, h, M_INNER_FACE, lambda x, y: (0.5 + x / span, 0.5 + y / span)))

# Balls
ball_angles = [math.pi / 2 + (i + 0.5) * 2 * math.pi / N for i in range(N)]
bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=rb)
ball_src = bpy.context.active_object
ball_src.data.shade_smooth()
ball_src.data.materials.append(M_BALL)
balls = []
for a in ball_angles:
    b = ball_src.copy()
    b.location = (rp * math.cos(a), rp * math.sin(a), 0)
    add(b)
    balls.append(b)
bpy.data.objects.remove(ball_src)

# Crown cage: a black ring with spherical pockets; prongs show between balls.
cw = 0.058
cage = add(lathe('cage', [(rp - cw, -0.15), (rp + cw, -0.15), (rp + cw, 0.078), (rp - cw, 0.078)]))
cage.data.materials.clear()
cage.data.materials.append(M_CAGE)
cutter_me = bpy.data.meshes.new('cutter')
bm = bmesh.new()
for a in ball_angles:
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=rb + 0.007,
                              matrix=Matrix.Translation((rp * math.cos(a), rp * math.sin(a), 0)))
bm.to_mesh(cutter_me)
bm.free()
cutter = bpy.data.objects.new('cutter', cutter_me)
scene.collection.objects.link(cutter)
mod = cage.modifiers.new('pockets', 'BOOLEAN')
mod.operation = 'DIFFERENCE'
mod.solver = 'EXACT'
mod.object = cutter
bpy.context.view_layer.objects.active = cage
cage.select_set(True)
bpy.ops.object.modifier_apply(modifier='pockets')
bpy.data.objects.remove(cutter)
cage.data.set_sharp_from_angle(angle=math.radians(30))

# Stand the bearing on its edge, front face toward the camera, turned a little.
yaw = -args.yaw if args.mirror else args.yaw
group.rotation_euler = (math.radians(90), 0, math.radians(yaw))
group.location = (0, 0, Ro)

# ---------------------------------------------------------------- stage
ground = bpy.data.objects.new('ground', bpy.data.meshes.new('ground'))
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
bm.to_mesh(ground.data)
bm.free()
ground.is_shadow_catcher = True
scene.collection.objects.link(ground)

def area(name, loc, size, power, size_y=None):
    if args.mirror:
        loc = (-loc[0], loc[1], loc[2])
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy = power
    ld.shape = 'RECTANGLE'
    ld.size = size
    ld.size_y = size_y or size
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    scene.collection.objects.link(ob)
    d = Vector((0, 0, Ro)) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob

area('key softbox', (-3.6, -3.4, 5.6), 3.6, 800, 2.4)
area('fill', (4.6, -2.6, 2.0), 2.2, 260, 3.2)
area('top strip', (0.6, 1.2, 6.5), 7.0, 650, 1.0)
area('low kicker', (-4.0, 1.5, 0.8), 2.0, 140)

world = bpy.data.worlds.new('studio')
world.use_nodes = True
bg = world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.09, 0.095, 0.1, 1)
bg.inputs['Strength'].default_value = 1.0
scene.world = world

# ---------------------------------------------------------------- camera
cam_d = bpy.data.cameras.new('cam')
cam_d.lens = 70
cam_d.sensor_width = 36
cam = bpy.data.objects.new('cam', cam_d)
scene.collection.objects.link(cam)
dist = 5.0
el = math.radians(args.elev)
target = Vector((0, 0, Ro * 0.97))
cam.location = target + Vector((0, -dist * math.cos(el), dist * math.sin(el)))
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam

# ---------------------------------------------------------------- render
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = args.samples
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.015
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.glossy_bounces = 6
scene.render.film_transparent = True
scene.render.resolution_x = args.size
scene.render.resolution_y = args.size
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '16'
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except TypeError:
    pass
scene.render.filepath = args.out
bpy.ops.render.render(write_still=True)
print('rendered', args.out)
