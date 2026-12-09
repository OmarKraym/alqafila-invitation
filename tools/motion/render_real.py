"""
Photographic timing pulley + belt for the Engineered Motion drive (Blender Cycles).

Why frames:
  A real photo has light from one side; turning the part must not turn the light.
  The pulley has 24 teeth, so it looks the same every 15°. We render FRAMES views
  over one 15° period under a fixed light; the page picks the two nearest frames,
  turns each by the small remainder and blends them. Geometry is exact
  (s = r·θ) and the light stays where it is.

Cameras:
  pulley  perspective on the axis (rotating the image about the axis stays exact,
          and the tooth walls and the recessed face read as depth)
  ring    orthographic, belt wrapped on the pulley (masked to the wrap arc on the page)
  strip   orthographic, straight belt, N pitches, tiles (sun + world light only, so
          the light does not depend on position)
  The belt front faces and the pulley front face share the plane z = 0, which both
  cameras map at the same scale, so belt and pulley meet exactly.

  python render_real.py --part pulley|ring|strip|preview [--frames 12] [--samples 64] [--px 1280]
"""
import argparse
import json
import math
from pathlib import Path

import bpy  # must load before bmesh/mathutils
import bmesh
from mathutils import Vector
from shapely.geometry import Point, box
from shapely.affinity import rotate
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
D = json.loads((HERE / 'drive.json').read_text())

ap = argparse.ArgumentParser()
ap.add_argument('--part', default='preview')
ap.add_argument('--frames', type=int, default=D['render']['frames'])
ap.add_argument('--only', type=int, default=-1, help='render one frame index only')
ap.add_argument('--samples', type=int, default=64)
ap.add_argument('--px', type=int, default=1280, help='pulley/ring image side in pixels')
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
FRAME = D['render']['frameMm']             # image side, mm (pulley and ring)
CAM_D = D['render']['cameraDistance']      # pulley camera distance to the face plane, mm
QS = 24

# ---------------------------------------------------------------- 2-D shapes (mm, +y up)

def rounded(poly, convex=0.35, concave=0.3):
    poly = poly.buffer(-convex, quad_segs=QS).buffer(convex, quad_segs=QS)
    return poly.buffer(concave, quad_segs=QS).buffer(-concave, quad_segs=QS)


def radial_lobe(center_r, radius, outer_r, angle_deg):
    c = Point(center_r, 0).buffer(radius, quad_segs=QS)
    bar = box(center_r, -radius, outer_r, radius)
    return rotate(unary_union([c, bar]), angle_deg, origin=(0, 0))


def toothed_rim(inner_r):
    body = Point(0, 0).buffer(LAND, quad_segs=256)
    g_center = LAND - PU['grooveDepth'] + PU['grooveRadius']
    grooves = [radial_lobe(g_center, PU['grooveRadius'], LAND + 2, -90 + k * 360 / Z) for k in range(Z)]
    body = rounded(body.difference(unary_union(grooves)), convex=0.5, concave=0.4)
    return body.difference(Point(0, 0).buffer(inner_r, quad_segs=192))


def belt_ring_shape():
    ring = Point(0, 0).buffer(LAND + BACK, quad_segs=256).difference(Point(0, 0).buffer(LAND, quad_segs=256))
    t_center = LAND - (B['toothHeight'] - B['toothRadius'])
    teeth = [radial_lobe(t_center, B['toothRadius'], LAND + 0.3, -90 + k * 360 / Z) for k in range(Z)]
    return rounded(unary_union([ring, *teeth]), convex=0.3, concave=0.45)


def belt_strip_shape(n):
    back = box(-P, -BACK, (n + 1) * P, 0.0)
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


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def mesh_from_polygon(name, poly, depth, z_top=0.0, bevel=0.3, seg=3):
    bm = bmesh.new()
    polys = list(poly.geoms) if poly.geom_type == 'MultiPolygon' else [poly]
    edges = []
    for pg in polys:
        for ring in [pg.exterior, *pg.interiors]:
            vs = [bm.verts.new((x, y, z_top)) for x, y in list(ring.coords)[:-1]]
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
    ob = link(bpy.data.objects.new(name, me))
    if bevel:
        m = ob.modifiers.new('bevel', 'BEVEL')
        m.width, m.segments, m.limit_method, m.angle_limit = bevel, seg, 'ANGLE', math.radians(40)
        m.harden_normals = True
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(40))
    return ob


def lathe(name, profile, steps=384):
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
    me.set_sharp_from_angle(angle=math.radians(30))
    return link(bpy.data.objects.new(name, me))


def chamfered_ring(name, r0, r1, z0, z1, c=0.35):
    """Annulus r0..r1, z0 (back) .. z1 (front), small chamfers on the front edges."""
    return lathe(name, [(r0, z0), (r1, z0), (r1, z1 - c), (r1 - c, z1), (r0 + c, z1), (r0, z1 - c)])


def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k].default_value = v
    return n


def material(name, color, metallic, rough, *, grain=0.0, grain_scale=6.0, turned=0.0, aniso=0.0, spec=0.5,
             polish_r=None, polish_rough=None, tint_var=0.0):
    """Principled metal/rubber with optional sintered grain, turning marks and polished outer crowns."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Specular IOR Level'].default_value = spec
    tc = nt.nodes.new('ShaderNodeTexCoord')
    normal = None
    rough_out = None
    if aniso:
        bsdf.inputs['Anisotropic'].default_value = aniso
        tan = nt.nodes.new('ShaderNodeTangent')
        tan.direction_type, tan.axis = 'RADIAL', 'Z'
        nt.links.new(tan.outputs['Tangent'], bsdf.inputs['Tangent'])
    # base colour with a little mottling (sintered steel is never one flat grey)
    col = node(nt, 'ShaderNodeRGB')
    col.outputs[0].default_value = (*color, 1)
    if tint_var:
        nz = node(nt, 'ShaderNodeTexNoise', Scale=0.35, Detail=6.0, Roughness=0.6)
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.inputs['Factor'].default_value = tint_var
        nt.links.new(col.outputs[0], mix.inputs['A'])
        dark = node(nt, 'ShaderNodeRGB')
        dark.outputs[0].default_value = (color[0] * 0.72, color[1] * 0.7, color[2] * 0.66, 1)
        nt.links.new(dark.outputs[0], mix.inputs['B'])
        mf = node(nt, 'ShaderNodeMath')
        mf.operation = 'MULTIPLY'
        nt.links.new(nz.outputs['Fac'], mf.inputs[0])
        mf.inputs[1].default_value = tint_var * 2
        nt.links.new(mf.outputs[0], mix.inputs['Factor'])
        nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    else:
        nt.links.new(col.outputs[0], bsdf.inputs['Base Color'])
    rough_node = node(nt, 'ShaderNodeValue')
    rough_node.outputs[0].default_value = rough
    rough_out = rough_node.outputs[0]
    if grain:  # sintered: fine sandy relief + rougher where the grain is deep
        g = node(nt, 'ShaderNodeTexNoise', Scale=grain_scale, Detail=12.0, Roughness=0.75)
        nt.links.new(tc.outputs['Object'], g.inputs['Vector'])
        bump = node(nt, 'ShaderNodeBump', Strength=grain, Distance=0.02)
        nt.links.new(g.outputs['Fac'], bump.inputs['Height'])
        normal = bump
        rm = node(nt, 'ShaderNodeMapRange', **{'To Min': rough * 0.8, 'To Max': rough * 1.2})
        nt.links.new(g.outputs['Fac'], rm.inputs['Value'])
        rough_out = rm.outputs['Result']
    if turned:  # concentric turning marks (rotation invariant)
        w = nt.nodes.new('ShaderNodeTexWave')
        w.wave_type, w.rings_direction = 'RINGS', 'Z'
        w.inputs['Scale'].default_value = 1.4
        w.inputs['Distortion'].default_value = 0.8
        w.inputs['Detail'].default_value = 3.0
        nt.links.new(tc.outputs['Object'], w.inputs['Vector'])
        bump = node(nt, 'ShaderNodeBump', Strength=turned, Distance=0.01)
        nt.links.new(w.outputs['Fac'], bump.inputs['Height'])
        if normal:
            nt.links.new(normal.outputs['Normal'], bump.inputs['Normal'])
        normal = bump
    if polish_r is not None:  # crowns of the teeth are worn bright by the belt
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
        ln = node(nt, 'ShaderNodeVectorMath')
        ln.operation = 'LENGTH'
        comb = nt.nodes.new('ShaderNodeCombineXYZ')
        nt.links.new(sep.outputs['X'], comb.inputs['X'])
        nt.links.new(sep.outputs['Y'], comb.inputs['Y'])
        nt.links.new(comb.outputs['Vector'], ln.inputs[0])
        mr = node(nt, 'ShaderNodeMapRange', **{'From Min': polish_r - 0.5, 'From Max': polish_r, 'To Min': 0.0, 'To Max': 1.0})
        nt.links.new(ln.outputs['Value'], mr.inputs['Value'])
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'FLOAT'
        nt.links.new(mr.outputs['Result'], mix.inputs['Factor'])
        nt.links.new(rough_out, mix.inputs['A'])
        mix.inputs['B'].default_value = polish_rough
        rough_out = mix.outputs['Result']
    nt.links.new(rough_out, bsdf.inputs['Roughness'])
    if normal:
        nt.links.new(normal.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def add(ob, mat):
    ob.data.materials.append(mat)
    return ob

# ---------------------------------------------------------------- light: one fixed studio set-up

def direction(az_deg, el_deg):
    """Unit vector toward the light: azimuth on screen (0 = right, 90 = up), elevation from the face plane."""
    a, e = math.radians(az_deg), math.radians(el_deg)
    return Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))


KEY = direction(135, 50)   # soft box high on the upper left
FILL = direction(-30, 25)  # weaker, lower right
TOP = direction(95, 12)    # grazing strip light from the top: lights the tooth crowns


def sun(name, toward, strength, angle_deg, color=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'SUN')
    d.energy, d.angle, d.color = strength, math.radians(angle_deg), color
    ob = link(bpy.data.objects.new(name, d))
    ob.rotation_euler = (-toward).to_track_quat('-Z', 'Y').to_euler()
    return ob


def studio(scene):
    """Suns (shadows) + a world that metal can reflect: dark studio with a big soft box at the key, warm paper below."""
    sun('key', KEY, 4.2, 20)
    sun('fill', FILL, 0.6, 35, (0.95, 0.97, 1.0))
    sun('top', TOP, 1.6, 6)
    w = bpy.data.worlds.new('studio')
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    def lobe(toward, cos_in, cos_out, rgb):
        dp = nt.nodes.new('ShaderNodeVectorMath')
        dp.operation = 'DOT_PRODUCT'
        nt.links.new(tc.outputs['Generated'], dp.inputs[0])
        dp.inputs[1].default_value = toward
        mr = node(nt, 'ShaderNodeMapRange', **{'From Min': cos_out, 'From Max': cos_in})
        mr.interpolation_type = 'SMOOTHSTEP'
        nt.links.new(dp.outputs['Value'], mr.inputs['Value'])
        c = nt.nodes.new('ShaderNodeVectorMath')
        c.operation = 'SCALE'
        c.inputs[0].default_value = rgb
        nt.links.new(mr.outputs['Result'], c.inputs['Scale'])
        return c.outputs['Vector']
    parts = [
        lobe(KEY, math.cos(math.radians(16)), math.cos(math.radians(34)), (5.0, 4.9, 4.7)),
        lobe(FILL, math.cos(math.radians(25)), math.cos(math.radians(60)), (0.9, 0.95, 1.0)),
        lobe(TOP, math.cos(math.radians(8)), math.cos(math.radians(22)), (2.2, 2.2, 2.2)),
        lobe(direction(-90, 10), math.cos(math.radians(30)), math.cos(math.radians(80)), (0.55, 0.5, 0.42)),  # paper bounce
    ]
    acc = parts[0]
    for p in parts[1:]:
        s = nt.nodes.new('ShaderNodeVectorMath')
        s.operation = 'ADD'
        nt.links.new(acc, s.inputs[0])
        nt.links.new(p, s.inputs[1])
        acc = s.outputs['Vector']
    base = nt.nodes.new('ShaderNodeVectorMath')
    base.operation = 'ADD'
    nt.links.new(acc, base.inputs[0])
    base.inputs[1].default_value = (0.045, 0.045, 0.05)
    nt.links.new(base.outputs['Vector'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    scene.world = w


def camera(scene, perspective, cx=0.0, cy=0.0, side_mm=FRAME, px=None, py=None):
    cam_d = bpy.data.cameras.new('cam')
    if perspective:
        cam_d.type = 'PERSP'
        cam_d.sensor_fit = 'HORIZONTAL'
        cam_d.sensor_width = 36
        cam_d.lens = 36 * CAM_D / side_mm  # the plane z = 0 fills the frame exactly
        cam_d.clip_start, cam_d.clip_end = 1, 2000
        z = CAM_D
    else:
        cam_d.type = 'ORTHO'
        cam_d.ortho_scale = side_mm
        z = 300
    cam = link(bpy.data.objects.new('cam', cam_d))
    cam.location = (cx, cy, z)
    scene.camera = cam
    r = scene.render
    r.resolution_x = px or args.px
    r.resolution_y = py or args.px
    r.resolution_percentage = 100


def shadow_catcher(z):
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, z))
    ob = bpy.context.active_object
    ob.is_shadow_catcher = True
    return ob


def setup_render(scene):
    scene.render.engine = 'CYCLES'
    c = scene.cycles
    c.device = 'CPU'
    c.samples = args.samples
    c.use_adaptive_sampling = True
    c.use_denoising = True
    c.max_bounces = 8
    c.pixel_filter_type = 'BLACKMAN_HARRIS'
    c.filter_width = 1.0
    scene.render.film_transparent = True
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth = 'PNG', 'RGBA', '16'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'


def render(scene, path):
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    print('rendered', path, flush=True)


def materials():
    return {
        # sintered steel, warm gunmetal like the reference; crowns polished by the belt
        'sinter': material('sinter', (0.40, 0.375, 0.345), 1.0, 0.42, grain=0.45, grain_scale=11.0, tint_var=0.45,
                           polish_r=LAND - 0.15, polish_rough=0.14),
        'sinter_dark': material('sinter_dark', (0.30, 0.29, 0.28), 1.0, 0.5, grain=0.2, grain_scale=9.0, tint_var=0.3),
        'bearing': material('bearing', (0.86, 0.86, 0.87), 1.0, 0.1, turned=0.05, aniso=0.4),
        'seal': material('seal', (0.025, 0.025, 0.027), 0.0, 0.55, spec=0.4),
        'oxide': material('oxide', (0.2, 0.2, 0.21), 1.0, 0.3, turned=0.14, aniso=0.5),
        'flange': material('flange', (0.40, 0.40, 0.41), 1.0, 0.36, grain=0.08, grain_scale=14.0),
        'bore': material('bore', (0.05, 0.05, 0.05), 1.0, 0.45),
        'rubber': material('rubber', (0.014, 0.014, 0.016), 0.0, 0.58, grain=0.05, grain_scale=20.0, spec=0.32),
        'cord': material('cord', (0.16, 0.15, 0.13), 0.0, 0.6),
    }

# ---------------------------------------------------------------- parts

def build_pulley(M):
    """Idler pulley like the reference: toothed rim, recessed face, sealed bearing, black spacer."""
    W = PU['width']
    rim_in = PU['rimInnerRadius']
    rim = add(mesh_from_polygon('rim', toothed_rim(rim_in), depth=W, z_top=0, bevel=0.75, seg=4), M['sinter'])
    rec = PU['recessDepth']
    # recessed face: inner wall of the rim, then the floor
    floor = add(lathe('floor', [(PU['bearingOuterRadius'], -rec - 2), (rim_in + 0.01, -rec - 2), (rim_in + 0.01, -0.4), (rim_in - 0.4, 0.0),
                                (rim_in - 0.6, 0.0), (rim_in - 0.6, -rec + 0.6), (rim_in - 1.2, -rec), (PU['bearingOuterRadius'], -rec)]), M['sinter_dark'])
    bo, bi = PU['bearingOuterRadius'], PU['bearingInnerRadius']
    add(chamfered_ring('bearing-outer', bo - 1.8, bo, -rec - 6, -rec + 0.9, 0.3), M['bearing'])
    add(lathe('seal', [(bi + 1.6, -rec - 2), (bo - 1.8, -rec - 2), (bo - 1.8, -rec + 0.3), (bi + 1.6, -rec + 0.3)]), M['seal'])
    add(chamfered_ring('bearing-inner', bi, bi + 1.6, -rec - 6, -rec + 0.9, 0.3), M['bearing'])
    # spacer washer (black oxide) standing proud of the face, with the bore through it
    sp_out, bore = PU['spacerRadius'], PU['boreRadius']
    add(lathe('spacer', [(bore, -rec - 6), (sp_out, -rec - 6), (sp_out, PU['spacerProud'] - 0.6), (sp_out - 0.6, PU['spacerProud']),
                         (bore + 0.5, PU['spacerProud']), (bore, PU['spacerProud'] - 0.5)]), M['oxide'])
    add(lathe('bore', [(bore - 0.05, -W - 4), (bore, -W - 4), (bore, PU['spacerProud'] - 0.5), (bore - 0.05, PU['spacerProud'] - 0.5)]), M['bore'])
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']


def do_pulley():
    scene = reset()
    M = materials()
    parts = build_pulley(M)
    pivot = bpy.data.objects.new('pivot', None)
    link(pivot)
    for o in parts:
        o.parent = pivot
    shadow_catcher(-PU['width'] - 3)
    studio(scene)
    camera(scene, perspective=True)
    setup_render(scene)
    n = args.frames
    step = 360 / Z / n
    for f in range(n):
        if args.only >= 0 and f != args.only:
            continue
        # frame f = the pulley turned f·step degrees CLOCKWISE on screen (Blender +Z is anticlockwise)
        pivot.rotation_euler = (0, 0, -math.radians(f * step))
        render(scene, OUT / f'pulley-f{f:02d}.png')


def do_ring():
    scene = reset()
    M = materials()
    add(mesh_from_polygon('belt', belt_ring_shape(), depth=PU['width'] - 2, z_top=0, bevel=0.3), M['rubber'])
    cord = Point(0, 0).buffer(RP + 0.22, quad_segs=256).difference(Point(0, 0).buffer(RP - 0.22, quad_segs=256))
    add(mesh_from_polygon('cord', cord, depth=0.05, z_top=0.02, bevel=0), M['cord'])
    studio(scene)
    camera(scene, perspective=False)
    setup_render(scene)
    render(scene, OUT / 'belt-ring.png')


def do_strip():
    scene = reset()
    M = materials()
    n = D['render']['stripPitches']
    add(mesh_from_polygon('belt', belt_strip_shape(n), depth=PU['width'] - 2, z_top=0, bevel=0.3), M['rubber'])
    add(mesh_from_polygon('cord', box(-P, -D['pitchLineDifferential'] - 0.22, (n + 1) * P, -D['pitchLineDifferential'] + 0.22), depth=0.05, z_top=0.02, bevel=0), M['cord'])
    studio(scene)
    y0, y1 = -BACK - 0.6, B['toothHeight'] + 0.6
    width = (n + 2) * P
    px = round(width * args.px / FRAME)  # same px per mm as the pulley and ring
    camera(scene, perspective=False, cx=n * P / 2, cy=(y0 + y1) / 2, side_mm=width, px=px, py=px)
    setup_render(scene)
    render(scene, OUT / 'belt-strip-raw.png')


if __name__ == '__main__':
    print(f'pitch radius {RP:.4f} mm, land {LAND:.4f} mm, frames {args.frames} × {360 / Z / args.frames:.3f}°', flush=True)
    {'pulley': do_pulley, 'ring': do_ring, 'strip': do_strip}[args.part]()
