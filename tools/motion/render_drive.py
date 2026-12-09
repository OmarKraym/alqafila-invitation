"""
Timing pulley + belt for the Engineered Motion system, rendered with Blender
Cycles in a straight (orthographic) side elevation.

Why this view and this light:
- A face-on orthographic image can be rotated in 2D and stay physically correct.
- The world light is symmetric around the view axis and there are no lamps, so
  rotating the pulley image never makes its highlights sweep around, and the
  straight belt tiles seamlessly (light does not depend on position).

Layers written to --out (transparent PNG):
  pulley.png     pulley body + hub, groove centred at the bottom (rotates)
  belt-ring.png  belt wrapped on the pitch circle, tooth at the bottom (rotates, masked)
  belt-strip.png straight belt, exactly N pitches wide, tooth centred at pitch/2 (tiles)

  python render_drive.py --part pulley|ring|strip|all --samples 96 [--scale 24]
"""
import argparse
import json
import math
from pathlib import Path

import bpy  # must load before bmesh/mathutils
import bmesh
from mathutils import Vector
from shapely.geometry import Point, Polygon, box
from shapely.affinity import rotate, translate
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
D = json.loads((HERE / 'drive.json').read_text())

ap = argparse.ArgumentParser()
ap.add_argument('--part', default='all')
ap.add_argument('--samples', type=int, default=96)
ap.add_argument('--scale', type=float, default=D['render']['pxPerMm'])
ap.add_argument('--out', default=str(HERE / 'out'))
args = ap.parse_args()
OUT = Path(args.out)
OUT.mkdir(parents=True, exist_ok=True)

P, Z = D['pitch'], D['teeth']
RP = Z * P / (2 * math.pi)                 # pitch radius 30.558
LAND = RP - D['pitchLineDifferential']     # pulley outer radius = belt land 29.872
B = D['belt']
BACK = B['totalHeight'] - B['toothHeight']  # 2.2
PU = D['pulley']
QS = 24                                     # shapely quarter-circle segments


def rounded(poly, convex=0.35, concave=0.3):
    """Round convex corners (opening) then concave ones (closing)."""
    poly = poly.buffer(-convex, quad_segs=QS).buffer(convex, quad_segs=QS)
    return poly.buffer(concave, quad_segs=QS).buffer(-concave, quad_segs=QS)


def radial_lobe(center_r, radius, outer_r, angle_deg):
    """Circle at radius center_r plus a radial bar out to outer_r, at an angle (deg, 0 = +X)."""
    c = Point(center_r, 0).buffer(radius, quad_segs=QS)
    bar = box(center_r, -radius, outer_r, radius)
    return rotate(unary_union([c, bar]), angle_deg, origin=(0, 0))


def pulley_shape():
    body = Point(0, 0).buffer(LAND, quad_segs=256)
    g_center = LAND - PU['grooveDepth'] + PU['grooveRadius']
    grooves = [radial_lobe(g_center, PU['grooveRadius'], LAND + 2, -90 + k * 360 / Z) for k in range(Z)]
    body = rounded(body.difference(unary_union(grooves)), convex=0.45, concave=0.35)
    return body.difference(Point(0, 0).buffer(PU['bodyInnerRadius'], quad_segs=128))


def belt_ring_shape():
    ring = Point(0, 0).buffer(LAND + BACK, quad_segs=256).difference(Point(0, 0).buffer(LAND, quad_segs=256))
    t_center = LAND - (B['toothHeight'] - B['toothRadius'])
    # tooth: round tip at t_center (inside the land), radial bar out to the land
    teeth = [radial_lobe(t_center, B['toothRadius'], LAND + 0.3, -90 + k * 360 / Z) for k in range(Z)]
    return rounded(unary_union([ring, *teeth]), convex=0.3, concave=0.45)


def belt_strip_shape(n):
    """Straight belt, x along the belt, +y toward the pulley (teeth up). Land at y = 0."""
    length = (n + 2) * P
    back = box(-P, -BACK, length - P, 0.0)
    teeth = []
    for k in range(-1, n + 1):
        x = k * P + P / 2
        teeth.append(Point(x, B['toothHeight'] - B['toothRadius']).buffer(B['toothRadius'], quad_segs=QS))
        teeth.append(box(x - B['toothRadius'], -0.3, x + B['toothRadius'], B['toothHeight'] - B['toothRadius']))
    return rounded(unary_union([back, *teeth]), convex=0.3, concave=0.45)


# ---------------------------------------------------------------- blender helpers

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def mesh_from_polygon(name, poly, depth, z_top=0.0, bevel=0.3):
    bm = bmesh.new()
    polys = list(poly.geoms) if poly.geom_type == 'MultiPolygon' else [poly]
    edges = []
    for pg in polys:
        for ring in [pg.exterior, *pg.interiors]:
            coords = list(ring.coords)[:-1]
            vs = [bm.verts.new((x, y, z_top)) for x, y in coords]
            edges += [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
    res = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges)
    faces = [f for f in res['geom'] if isinstance(f, bmesh.types.BMFace)]
    for f in faces:
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    ext = bmesh.ops.extrude_face_region(bm, geom=faces)
    moved = [v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=moved, vec=(0, 0, -depth))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if bevel:
        m = ob.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = 3
        m.limit_method = 'ANGLE'
        m.angle_limit = math.radians(40)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(40))
    return ob


def lathe(name, profile, steps=256):
    """Closed (r, z) profile spun around Z."""
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in profile]
    es = [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
    bmesh.ops.spin(bm, geom=vs + es, axis=(0, 0, 1), cent=(0, 0, 0), angle=2 * math.pi, steps=steps, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(35))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def material(name, color, metallic, rough, aniso=0.0, radial=False, spec=0.5, noise=0.0, turned=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Specular IOR Level'].default_value = spec
    if aniso:
        bsdf.inputs['Anisotropic'].default_value = aniso
        if radial:
            tan = nt.nodes.new('ShaderNodeTangent')
            tan.direction_type = 'RADIAL'
            tan.axis = 'Z'
            nt.links.new(tan.outputs['Tangent'], bsdf.inputs['Tangent'])
    if turned:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'RINGS'
        wave.rings_direction = 'Z'
        wave.inputs['Scale'].default_value = 0.9
        wave.inputs['Distortion'].default_value = 1.2
        wave.inputs['Detail'].default_value = 4.0
        nt.links.new(tc.outputs['Object'], wave.inputs['Vector'])
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = turned
        bump.inputs['Distance'].default_value = 0.01
        nt.links.new(wave.outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
        rmap = nt.nodes.new('ShaderNodeMapRange')
        rmap.inputs['To Min'].default_value = rough * 0.75
        rmap.inputs['To Max'].default_value = rough * 1.25
        nt.links.new(wave.outputs['Fac'], rmap.inputs['Value'])
        nt.links.new(rmap.outputs['Result'], bsdf.inputs['Roughness'])
    if noise:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = 3.0
        nz.inputs['Detail'].default_value = 8.0
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = noise
        bump.inputs['Distance'].default_value = 0.02
        nt.links.new(nz.outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def world_ring_light(scene):
    """Light from every direction around the view axis, brightest in a cone ~45° off-axis."""
    w = bpy.data.worlds.new('ring')
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
    mr = nt.nodes.new('ShaderNodeMapRange')  # z in [-1, 1] -> [0, 1]
    mr.inputs['From Min'].default_value = -1
    mr.inputs['From Max'].default_value = 1
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    cr = ramp.color_ramp
    cr.elements[0].position = 0.0
    cr.elements[0].color = (0.0, 0.0, 0.0, 1)
    cr.elements[1].position = 1.0
    cr.elements[1].color = (0.62, 0.62, 0.63, 1)
    for pos, v in [(0.40, 0.03), (0.50, 0.9), (0.535, 2.2), (0.60, 0.9), (0.70, 0.22), (0.86, 0.3), (0.96, 0.85)]:
        e = cr.elements.new(pos)
        e.color = (v, v * 0.985, v * 0.96, 1)
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.35
    scene.world = w


def camera(scene, cx, cy, width_mm, height_mm):
    cam_d = bpy.data.cameras.new('cam')
    cam_d.type = 'ORTHO'
    cam_d.ortho_scale = max(width_mm, height_mm)
    cam = bpy.data.objects.new('cam', cam_d)
    cam.location = (cx, cy, 200)
    scene.collection.objects.link(cam)
    scene.camera = cam
    r = scene.render
    r.resolution_x = round(width_mm * args.scale)
    r.resolution_y = round(height_mm * args.scale)
    r.resolution_percentage = 100


def render(scene, path):
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = args.samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
    scene.cycles.filter_width = 1.0
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '16'
    scene.view_settings.view_transform = 'AgX'
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    print('rendered', path)


def materials():
    return {
        'steel': material('steel', (0.58, 0.59, 0.60), 1.0, 0.3, aniso=0.7, radial=True, turned=0.18),
        'hub': material('hub', (0.66, 0.67, 0.68), 1.0, 0.22, aniso=0.7, radial=True, turned=0.12),
        'flange': material('flange', (0.46, 0.47, 0.48), 1.0, 0.38, aniso=0.6, radial=True, turned=0.2),
        'seal': material('seal', (0.03, 0.03, 0.032), 0.0, 0.5, spec=0.45, noise=0.15),
        'rubber': material('rubber', (0.03, 0.03, 0.033), 0.0, 0.52, spec=0.45, noise=0.35),
        'cord': material('cord', (0.62, 0.58, 0.48), 0.0, 0.55),
    }


def add(ob, mat):
    ob.data.materials.append(mat)
    return ob


# ---------------------------------------------------------------- parts

def do_pulley():
    scene = reset()
    M = materials()
    body = add(mesh_from_polygon('pulley', pulley_shape(), depth=10, z_top=0, bevel=0), M['steel'])
    w_in, w_out, depth = PU['bodyInnerRadius'] + 1.6, LAND - PU['grooveDepth'] - 2.2, 1.8
    cutter = lathe('web-cut', [(w_in + depth, -depth), (w_out - depth, -depth), (w_out, 0.0), (w_out, 3), (w_in, 3), (w_in, 0.0)])
    bm = body.modifiers.new('web', 'BOOLEAN')
    bm.operation = 'DIFFERENCE'
    bm.solver = 'EXACT'
    bm.object = cutter
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier='web')
    bpy.data.objects.remove(cutter)
    bev = body.modifiers.new('bevel', 'BEVEL')
    bev.width = 0.32
    bev.segments = 3
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(25)
    body.data.set_sharp_from_angle(angle=math.radians(25))
    # rear flange: fills the belt/groove clearance and frames the belt, like a real flanged pulley
    fl = PU['flangeRadius']
    add(lathe('flange', [(PU['bodyInnerRadius'], -14.5), (fl, -14.5), (fl, -13.4), (fl - 0.5, -12.9), (PU['bodyInnerRadius'], -12.9)]), M['flange'])
    # sealed bearing in the hub: black 2RS seal, then a raised turned inner ring
    s_in, s_out = PU['sealInnerRadius'], PU['bodyInnerRadius']
    add(lathe('seal', [(s_in, -1.6), (s_out, -1.6), (s_out, -0.6), (s_out - 0.6, -0.9), (s_in + 0.5, -0.9), (s_in, -0.4)]), M['seal'])
    b = PU['boreRadius']
    add(lathe('hub', [(b, -8), (s_in, -8), (s_in, 1.4), (s_in - 0.5, 1.9), (b + 0.5, 1.9), (b, 1.4)]), M['hub'])
    world_ring_light(scene)
    f = D['render']['frameMm']
    camera(scene, 0, 0, f, f)
    render(scene, OUT / 'pulley.png')


def do_ring():
    scene = reset()
    M = materials()
    add(mesh_from_polygon('belt', belt_ring_shape(), depth=12, z_top=0, bevel=0.25), M['rubber'])
    cord = Point(0, 0).buffer(RP + 0.22, quad_segs=256).difference(Point(0, 0).buffer(RP - 0.22, quad_segs=256))
    add(mesh_from_polygon('cord', cord, depth=0.05, z_top=0.02, bevel=0), M['cord'])
    world_ring_light(scene)
    f = D['render']['frameMm']
    camera(scene, 0, 0, f, f)
    render(scene, OUT / 'belt-ring.png')


def do_strip():
    scene = reset()
    M = materials()
    n = D['render']['stripPitches']
    add(mesh_from_polygon('belt', belt_strip_shape(n), depth=12, z_top=0, bevel=0.25), M['rubber'])
    add(mesh_from_polygon('cord', box(-P, -D['pitchLineDifferential'] - 0.22, (n + 1) * P, -D['pitchLineDifferential'] + 0.22), depth=0.05, z_top=0.02, bevel=0), M['cord'])
    world_ring_light(scene)
    # frame: N + 2 pitches wide (cropped to N later), height covers back to tooth tip
    y0, y1 = -BACK - 0.6, B['toothHeight'] + 0.6
    width = (n + 2) * P
    camera(scene, n * P / 2, (y0 + y1) / 2, width, width)  # square ortho; crop after
    scene.render.resolution_y = round(width * args.scale)
    render(scene, OUT / 'belt-strip-raw.png')
    # export_drive.py crops it to exactly N pitches (x 0..N*P) and the belt height


if __name__ == '__main__':
    print(f'pitch radius {RP:.4f} mm, outer radius {LAND:.4f} mm, belt back {LAND + BACK:.4f} mm')
    parts = ['pulley', 'ring', 'strip'] if args.part == 'all' else [args.part]
    for p in parts:
        {'pulley': do_pulley, 'ring': do_ring, 'strip': do_strip}[p]()
