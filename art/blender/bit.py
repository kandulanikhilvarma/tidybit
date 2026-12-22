"""Builds Bit from nothing.

  blender -b --factory-startup -P art/blender/bit.py -- export
  blender -b --factory-startup -P art/blender/bit.py -- picture three-quarter

`export` writes public/assets/bit.glb and art/blender/bit-ao.png. `picture` renders one view into art/concepts.

Blender is z-up and Bit faces -y, which becomes y-up facing +z in the game. Limb parts start at their
joint and point down, so the game only has to aim them.
"""

import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
PALETTE = json.loads((ROOT / "src/robot/palette.json").read_text())
SLOT = {paint["name"]: i for i, paint in enumerate(PALETTE)}

SIZES = {"upperArm": 0.19, "foreArm": 0.17, "thigh": 0.14, "shin": 0.13, "ankle": 0.10}
SHOULDER = Vector((0.335, 0.0, 0.72))
HIP = Vector((0.13, 0.0, 0.36))
WAIST = Vector((0.0, 0.0, 0.36))
HANDLE = Vector((0.0, 0.0, 0.915))
DRAWER_Z = 0.475
FACE = (0.384, 0.16)
FACE_Z = 0.77

TO_FRONT = Matrix.Rotation(math.pi / 2, 4, "X")  # lathe axis +z ends up facing -y
TO_BACK = Matrix.Rotation(-math.pi / 2, 4, "X")
TO_SIDE = Matrix.Rotation(math.pi / 2, 4, "Y")


# --- paint -----------------------------------------------------------------------------------------

def linear(hex_colour):
    channels = (int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels] + [1.0]


def make_paint(paint):
    mat = bpy.data.materials.new(paint["name"])
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = linear(paint["colour"])
    shader.inputs["Roughness"].default_value = paint["roughness"]
    shader.inputs["Metallic"].default_value = paint["metalness"]
    shader.inputs["Coat Weight"].default_value = paint["coat"]
    shader.inputs["Coat Roughness"].default_value = 0.12
    return mat


# --- shapes ----------------------------------------------------------------------------------------

def solid(bm, paint, place=Matrix(), sharp=38):
    mesh = bpy.data.meshes.new(paint)
    bm.transform(place)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(bpy.data.materials[paint])
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(sharp))
    ob = bpy.data.objects.new(paint, mesh)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def slab(paint, w, h, d, corner, edge, at, segments=10, edge_segments=4):
    """Upright rounded rectangle, w wide, h tall and d deep, centred on `at`."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((w, d, h, 1)))
    uprights = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > d / 2]
    bmesh.ops.bevel(bm, geom=uprights, offset=corner, segments=segments, profile=0.5, affect="EDGES")
    rims = {e for f in bm.faces if abs(f.normal.y) > 0.99 for e in f.edges}
    bmesh.ops.bevel(bm, geom=list(rims), offset=edge, segments=edge_segments, profile=0.5, affect="EDGES")
    return solid(bm, paint, Matrix.Translation(at))


def lathe(paint, profile, place=Matrix(), segments=28, sharp=38):
    """Spins (radius, height) pairs round z. Radius 0 closes an end."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
            continue
        turn = [2 * math.pi * i / segments for i in range(segments)]
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in turn])
    for low, high in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            quad = [low[i % len(low)], low[j % len(low)], high[j % len(high)], high[i % len(high)]]
            corners = list(dict.fromkeys(quad))
            if len(corners) > 2:
                bm.faces.new(corners)
    return solid(bm, paint, place, sharp)


def pebble(paint, radii, square, at=(0, 0, 0), floor=None, rings=14, segments=24, shape=None):
    """Ellipsoid pushed toward a box: `square` 1 is round, 0.3 is nearly a box."""
    def power(v):
        return math.copysign(abs(v) ** square, v)

    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1)
    for v in bm.verts:
        lat = math.asin(max(-1, min(1, v.co.z)))
        lon = math.atan2(v.co.y, v.co.x)
        ring = power(math.cos(lat)) if abs(v.co.z) < 0.9999 else 0
        v.co = Vector((
            radii[0] * ring * power(math.cos(lon)),
            radii[1] * ring * power(math.sin(lon)),
            radii[2] * power(math.sin(lat)),
        ))
        if shape:
            v.co = shape(v.co)
        v.co += Vector(at)
        if floor is not None:
            v.co.z = max(v.co.z, floor)
    return solid(bm, paint, sharp=60)


def tube(paint, points, radius, closed=False, sides=5):
    curve = bpy.data.curves.new(paint, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = sides
    curve.use_fill_caps = not closed
    line = curve.splines.new("POLY")
    line.points.add(len(points) - 1)
    for point, co in zip(line.points, points):
        point.co = (*co, 1)
    line.use_cyclic_u = closed
    ob = bpy.data.objects.new(paint, curve)
    bpy.context.scene.collection.objects.link(ob)
    mesh = bpy.data.meshes.new_from_object(ob)
    bpy.data.objects.remove(ob)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    return solid(bm, paint, sharp=60)


def carve(target, cutter):
    cut = target.modifiers.new("cut", "BOOLEAN")
    cut.object = cutter
    cut.operation = "DIFFERENCE"
    cut.solver = "EXACT"
    cut.material_mode = "TRANSFER"
    settle(target)


def settle(ob):
    """Replaces the mesh with the result of its modifiers."""
    evaluated = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = bpy.data.meshes.new_from_object(evaluated)
    ob.modifiers.clear()
    ob.data = mesh


def node(name, parts, origin=(0, 0, 0), parent=None, turn=None):
    """Joins parts into one named object that pivots about `origin`."""
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = parts[0]
    ob.name = ob.data.name = name
    ob.data.transform(Matrix.Translation(-Vector(origin)))
    ob.location = Vector(origin)
    if turn:
        ob.rotation_euler = turn
    if parent:
        ob.parent = parent
        ob.location -= parent.location
    weighted = ob.modifiers.new("normals", "WEIGHTED_NORMAL")
    weighted.keep_sharp = True
    settle(ob)
    return ob


def marker(name, at, parent):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    ob.location = Vector(at) - parent.location
    return ob


def arc(centre, radius, start, end, steps):
    return [
        (centre[0] + radius * math.cos(a), centre[1] + radius * math.sin(a))
        for a in (math.radians(start + (end - start) * i / steps) for i in range(steps + 1))
    ]


def ball(radius, steps=10):
    return [(max(x, 0), z) for x, z in arc((0, 0), radius, -90, 90, steps)]


# --- Bit -------------------------------------------------------------------------------------------

def build_body():
    shell = slab("enamel", 0.62, 0.62, 0.40, 0.17, 0.06, (0, 0, 0.65), segments=14, edge_segments=7)
    for v in shell.data.vertices:
        v.co.x *= 1 - 0.045 * (v.co.z - 0.65) / 0.31  # a little wider at the hips
    plate = slab("cream", 0.46, 0.47, 0.04, 0.085, 0.008, (0, -0.19, 0.645))
    hole = slab("ink", 0.345, 0.092, 0.32, 0.014, 0.002, (0, -0.10, DRAWER_Z), segments=4, edge_segments=1)
    for part in (shell, plate):
        carve(part, hole)
    bpy.data.objects.remove(hole)

    parts = [shell, plate]
    parts.append(slab("ink", 0.425, 0.203, 0.03, 0.058, 0.006, (0, -0.2005, FACE_Z)))
    parts.append(slab("glass", 0.405, 0.183, 0.03, 0.050, 0.008, (0, -0.2065, FACE_Z)))
    for i in range(4):
        parts.append(slab("ink", 0.20, 0.009, 0.006, 0.0044, 0.0008, (-0.085, -0.2085, 0.640 - i * 0.021),
                          segments=4, edge_segments=1))
    parts.append(lathe("steel", [(0.0385, 0), (0.0385, 0.006), (0.036, 0.008), (0, 0.008)],
                       Matrix.Translation((0.125, -0.21, 0.608)) @ TO_FRONT))
    parts.append(lathe("cobalt", [(0.031, 0), (0.031, 0.021), (0.027, 0.026), (0, 0.027)],
                       Matrix.Translation((0.125, -0.214, 0.608)) @ TO_FRONT))
    parts.append(slab("cream", 0.006, 0.020, 0.004, 0.0028, 0.001, (0.125, -0.2405, 0.621),
                      segments=3, edge_segments=1))

    parts += back_panel()
    for side in (1, -1):
        parts.append(lathe("ink", [(0.064, 0), (0.064, 0.010), (0.058, 0.016), (0.044, 0.016), (0.040, 0.004), (0, 0.004)],
                           Matrix.Translation((side * 0.300, 0, SHOULDER.z)) @ (TO_SIDE if side > 0 else TO_SIDE.inverted())))
        parts.append(lathe("ink", [(0.066, 0.01), (0.066, -0.006), (0.058, -0.012), (0, -0.012)],
                           Matrix.Translation((side * HIP.x, 0, 0.345))))
        parts.append(lathe("steel", [(0.034, -0.020), (0.034, 0.018), (0.028, 0.024), (0, 0.024)],
                           Matrix.Translation((side * 0.236, 0, HANDLE.z)) @ TO_SIDE))
    return node("body", parts, WAIST)


def back_panel():
    parts = [slab("cream", 0.40, 0.44, 0.03, 0.08, 0.008, (0, 0.195, 0.655))]
    vent = Matrix.Translation((0, 0.209, 0.765)) @ TO_BACK
    parts.append(lathe("ink", [(0.082, 0), (0.082, 0.003), (0, 0.003)], vent, segments=40))
    for r in (0.082, 0.060, 0.038):
        ring = [(r - 0.005 + x, z + 0.003) for x, z in arc((0, 0), 0.005, 0, 180, 6)]
        parts.append(lathe("cream", ring, vent, segments=40))
    parts.append(lathe("cobalt", [(0.017, 0), (0.017, 0.007), (0.012, 0.011), (0, 0.012)], vent))

    # The charging cord, wound on two pegs like an old vacuum cleaner.
    z, spread = 0.545, 0.085
    for i, (r, y) in enumerate([(0.030, 0.222), (0.047, 0.222), (0.0385, 0.237)]):
        loop = [(spread + px, y, z + pz) for px, pz in arc((0, 0), r, -90, 90, 12)]
        loop += [(-spread + px, y, z + pz) for px, pz in arc((0, 0), r, 90, 270, 12)]
        parts.append(tube("cobalt", loop, 0.0085, closed=True))
    for x in (spread, -spread):
        peg = Matrix.Translation((x, 0.205, z)) @ TO_BACK
        parts.append(lathe("steel", [(0.018, 0), (0.018, 0.040), (0.027, 0.042), (0.027, 0.050), (0.022, 0.054), (0, 0.054)], peg))
    parts.append(tube("cobalt", [(-0.085, 0.237, 0.507), (-0.115, 0.236, 0.502), (-0.132, 0.232, 0.488), (-0.135, 0.230, 0.470)], 0.0085))
    parts.append(pebble("ink", (0.017, 0.013, 0.020), 0.55, (-0.135, 0.229, 0.458)))
    return parts


def build_details(body):
    top = 0.170
    bend = 0.075
    reach = 0.236
    path = [(-reach, 0)] + arc((-reach + bend, top - bend), bend, 180, 90, 8)
    path += arc((reach - bend, top - bend), bend, 90, 0, 8) + [(reach, 0)]
    handle = [tube("ink", [(x, 0, HANDLE.z + z) for x, z in path], 0.0165, sides=6)]
    grip = [(0.0, -0.118), (0.020, -0.118), (0.026, -0.112)]
    for i in range(8):
        z = -0.098 + i * 0.028
        grip += [(0.027, z - 0.009), (0.027, z + 0.009), (0.0245, z + 0.012), (0.0245, z + 0.016)]
    grip += [(0.026, 0.120), (0.020, 0.126), (0.0, 0.126)]
    handle.append(lathe("cream", grip, Matrix.Translation((-0.004, 0, HANDLE.z + top)) @ TO_SIDE, sharp=50))
    node("handle", handle, HANDLE, body)

    drawer = [slab("oak", 0.362, 0.108, 0.024, 0.020, 0.006, (0, -0.2165, DRAWER_Z), segments=6)]
    for size, at in [
        ((0.325, 0.26, 0.006), (0, -0.085, DRAWER_Z - 0.036)),
        ((0.006, 0.26, 0.066), (0.160, -0.085, DRAWER_Z - 0.006)),
        ((0.006, 0.26, 0.066), (-0.160, -0.085, DRAWER_Z - 0.006)),
        ((0.325, 0.006, 0.066), (0, 0.045, DRAWER_Z - 0.006)),
    ]:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        drawer.append(solid(bm, "cream", Matrix.Translation(at)))
    drawer.append(lathe("brass", [(0.008, 0), (0.007, 0.010), (0.0145, 0.016), (0.0165, 0.023), (0.0135, 0.030), (0.006, 0.033), (0, 0.0335)],
                        Matrix.Translation((0, -0.228, DRAWER_Z)) @ TO_FRONT))
    node("drawer", drawer, (0, -0.2, DRAWER_Z), body)

    bm = bmesh.new()
    corners = [bm.verts.new((x * FACE[0], 0, z * FACE[1])) for x, z in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))]
    bm.faces.new(corners)
    face = solid(bm, "glass", Matrix.Translation((0, -0.2225, FACE_Z)))
    node("face", [face], (0, -0.2225, FACE_Z), body)

    for name, side in (("L", 1), ("R", -1)):
        marker("shoulder" + name, (side * SHOULDER.x, 0, SHOULDER.z), body)
        marker("hip" + name, (side * HIP.x, 0, HIP.z), body)


def bellows(length, wide, narrow, folds):
    profile = [(0, 0.006), (narrow, 0.004)]
    for i in range(folds):
        z = -length * i / folds
        step = length / folds
        profile += [(narrow, z - step * 0.08), (wide, z - step * 0.35), (wide, z - step * 0.65), (narrow, z - step * 0.92)]
    return profile + [(narrow, -length - 0.004), (0, -length - 0.006)]


def welt(paint, margin, z, thick):
    """A band that follows the outline of the boot."""
    length = 0.130 + margin
    return pebble(paint, (0.084 + margin, length, thick), 0.72, (0, -0.036, z), segments=40, rings=10,
                  shape=lambda co: Vector((co.x * (1 + 0.10 * co.y / -length), co.y, co.z)))


def build_limbs(name, side):
    node("upperArm" + name, [
        lathe("cobalt", ball(0.054), segments=28),
        lathe("cobalt", [(0.034, -0.02), (0.038, -0.06), (0.043, -0.170), (0.043, -0.184), (0.038, -0.188), (0.026, -0.188), (0.026, -0.150)]),
    ])
    node("foreArm" + name, [
        lathe("ink", ball(0.040), segments=24),
        lathe("cobalt", [(0.034, -0.015), (0.040, -0.05), (0.052, -0.128), (0.052, -0.132)]),
        lathe("cream", [(0.052, -0.130), (0.057, -0.133), (0.057, -0.152), (0.052, -0.156), (0.030, -0.156), (0.026, -0.130)]),
    ])
    for piece in ("upperTube", "foreTube"):
        node(piece + name, [lathe("steel", [(0.021, 0), (0.021, -1), (0, -1)], segments=20)])

    hand = node("hand" + name, [
        lathe("ink", ball(0.030), segments=20),
        pebble("cream", (0.031, 0.050, 0.050), 0.62, (0, 0, -0.062)),
        pebble("ink", (0.012, 0.033, 0.032), 0.7, (-side * 0.024, 0, -0.064), rings=10, segments=16),
    ])
    knuckles = [
        ("finger1", (0, -0.025, -0.098), 0.072, 0.0215, (0, 0, 0)),
        ("finger2", (0, 0.025, -0.098), 0.066, 0.0215, (0, 0, 0)),
        ("finger3", (-side * 0.004, -0.043, -0.050), 0.060, 0.0205, (-0.75, 0, 0)),
    ]
    for finger, at, length, r, turn in knuckles:
        capsule = [(max(x, 0), z) for x, z in arc((0, r * 0.5), r, 90, 0, 6)]
        capsule += [(max(x, 0), z) for x, z in arc((0, -length + r), r * 0.94, 0, -90, 7)]
        node(finger + name, [lathe("cream", capsule, segments=18, sharp=70)], parent=hand, turn=turn).location = at

    node("thigh" + name, [lathe("ink", bellows(SIZES["thigh"], 0.054, 0.044, 4), sharp=60)])
    node("shin" + name, [lathe("ink", bellows(SIZES["shin"], 0.052, 0.043, 4), sharp=60)])

    def boot_shape(co):
        toe = max(0.0, -co.y / 0.135)
        co.x *= 1 + 0.10 * toe - 0.10 * max(0.0, co.y / 0.135)
        co.z *= 1 - 0.16 * toe
        return co

    node("boot" + name, [
        pebble("cobalt", (0.084, 0.130, 0.074), 0.78, (0, -0.036, 0.062), floor=0.020, segments=36, rings=20, shape=boot_shape),
        lathe("cobalt", [(0.062, 0.070), (0.060, 0.108), (0.064, 0.118), (0.069, 0.127), (0.064, 0.136), (0.054, 0.136), (0.048, 0.100)]),
        welt("cream", 0.006, 0.031, 0.010),
        welt("ink", 0.008, 0.012, 0.012),
    ])


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for paint in PALETTE:
        make_paint(paint)
    body = build_body()
    build_details(body)
    for name, side in (("L", 1), ("R", -1)):
        build_limbs(name, side)
    for key, value in SIZES.items():
        body[key] = value
    return body


# --- export ----------------------------------------------------------------------------------------

def meshes():
    return [ob for ob in bpy.context.scene.objects if ob.type == "MESH"]


def paint_uvs():
    """First UV set points every face at its paint in the palette strip."""
    for ob in meshes():
        # Meshes made from curves arrive with a UV set of their own, which would take the first slot.
        while ob.data.uv_layers:
            ob.data.uv_layers.remove(ob.data.uv_layers[0])
        layer = ob.data.uv_layers.new(name="palette")
        if ob.name == "face":
            for loop, uv in zip(ob.data.loops, layer.uv):
                co = ob.data.vertices[loop.vertex_index].co
                uv.vector = (co.x / FACE[0] + 0.5, co.z / FACE[1] + 0.5)
            continue
        slots = [SLOT[m.name.split(".")[0]] for m in ob.data.materials]
        for poly in ob.data.polygons:
            u = (slots[poly.material_index] + 0.5) / len(PALETTE)
            for loop in poly.loop_indices:
                layer.uv[loop].vector = (u, 0.5)


def bake_shade(size=1024):
    """Second UV set holds soft shadow in the creases. Each part is baked alone, since parts move."""
    parts = [ob for ob in meshes() if ob.name != "face"]
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.data.uv_layers.active = ob.data.uv_layers.new(name="shade")
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")

    image = bpy.data.images.new("shade", size, size)
    image.colorspace_settings.name = "Non-Color"
    for mat in bpy.data.materials:
        if mat.node_tree:
            target = mat.node_tree.nodes.new("ShaderNodeTexImage")
            target.image = image
            mat.node_tree.nodes.active = target

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.world = bpy.data.worlds.new("shade")
    scene.world.light_settings.distance = 0.12
    scene.render.bake.margin = 6
    scene.render.bake.use_clear = False
    for ob in meshes():
        ob.hide_render = True
    for ob in parts:
        ob.hide_render = False
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type="AO")
        ob.hide_render = True
    image.filepath_raw = str(ROOT / "art/blender/bit-ao.png")
    image.file_format = "PNG"
    image.save()


def export():
    paint_uvs()
    bake_shade()
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public/assets/bit.glb"),
        export_format="GLB",
        export_materials="NONE",
        export_extras=True,
        export_yup=True,
    )
    triangles = 0
    for ob in meshes():
        ob.data.calc_loop_triangles()
        triangles += len(ob.data.loop_triangles)
    print(f"BIT {len(meshes())} parts, {triangles} triangles")


# --- pictures --------------------------------------------------------------------------------------

CURIOUS = [".###.", "#####", "#####", "#####", "#####", "#####", ".###."]
VIEWS = {
    "front": (0, 0.06),
    "side": (90, 0.06),
    "back": (180, 0.10),
    "three-quarter": (32, 0.16),
}


def aim(ob, start, end, stretch_length=None):
    direction = Vector(end) - Vector(start)
    ob.rotation_mode = "QUATERNION"
    ob.location = start
    ob.rotation_quaternion = Vector((0, 0, -1)).rotation_difference(direction)
    if stretch_length:
        ob.scale.z = direction.length / stretch_length


def pose():
    objects = bpy.data.objects
    for name, side in (("L", 1), ("R", -1)):
        shoulder = Vector((side * SHOULDER.x, 0, SHOULDER.z))
        elbow = shoulder + Vector((side * 0.075, 0.045, -0.168))
        if name == "L":
            wrist = elbow + Vector((0.055, -0.10, 0.125))
        else:
            wrist = elbow + Vector((-0.005, -0.075, -0.152))
        aim(objects["upperArm" + name], shoulder, elbow)
        aim(objects["foreArm" + name], elbow, wrist)
        aim(objects["upperTube" + name], shoulder, elbow, 1)
        aim(objects["foreTube" + name], elbow, wrist, 1)
        aim(objects["hand" + name], wrist, wrist + (wrist - elbow))
        hip = Vector((side * HIP.x, 0, HIP.z))
        ankle = Vector((side * 0.135, 0, SIZES["ankle"]))
        knee = Vector((side * 0.135, -0.025, (hip.z + ankle.z) / 2))
        aim(objects["thigh" + name], hip, knee, SIZES["thigh"])
        aim(objects["shin" + name], knee, ankle, SIZES["shin"])
        objects["boot" + name].location = (side * 0.135, 0, 0)
        objects["boot" + name].rotation_euler = (0, 0, side * 0.12)
    objects["handle"].rotation_euler = (0.22, 0, 0)


def light_face():
    glow = bpy.data.materials.new("glow")
    glow.use_nodes = True
    shader = glow.node_tree.nodes["Principled BSDF"]
    shader.inputs["Emission Color"].default_value = linear("#FFE9C4")
    shader.inputs["Emission Strength"].default_value = 3.2
    cell = FACE[0] / 24
    for left, mirror in ((4, False), (15, True)):
        for r, row in enumerate(CURIOUS):
            for c, dot in enumerate(row[::-1] if mirror else row):
                if dot == "#":
                    x = (left + c + 0.5) * cell - FACE[0] / 2
                    z = FACE_Z + FACE[1] / 2 - (2 + r + 0.5) * cell
                    lathe("glow", [(cell * 0.40, 0), (cell * 0.36, 0.0012), (0, 0.0016)],
                          Matrix.Translation((x, -0.2228, z)) @ TO_FRONT, segments=12)


def studio(view, size, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = size
    scene.render.resolution_y = int(size * 1.15)
    scene.view_settings.view_transform = "Khronos PBR Neutral"

    world = bpy.data.worlds.new("studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = linear("#FFF3E2")
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    scene.world = world

    sweep = [(-4.0, 0.0), (1.2, 0.0)] + [(1.2 + x, 0.9 + z) for x, z in arc((0, 0), 0.9, -90, 0, 14)] + [(2.1, 5.0)]
    angle, lift = VIEWS[view]
    turn = Matrix.Rotation(math.radians(angle), 4, "Z")
    bm = bmesh.new()
    rows = [[bm.verts.new((x, y, z)) for y, z in sweep] for x in (-6, 6)]
    for i in range(len(sweep) - 1):
        bm.faces.new((rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]))
    backdrop = bpy.data.materials.new("backdrop")
    backdrop.use_nodes = True
    backdrop.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = linear("#E9DFCB")
    backdrop.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.8
    solid(bm, "backdrop", turn, sharp=80)

    for at, power, wide, colour in (
        ((-1.7, -1.9, 2.3), 95, 1.3, "#FFE8CC"),
        ((2.1, -1.2, 1.3), 28, 1.6, "#DCE8FF"),
        ((0.9, 1.0, 2.2), 60, 0.7, "#FFF1DD"),
    ):
        lamp = bpy.data.lights.new("lamp", "AREA")
        lamp.energy, lamp.size, lamp.color = power, wide, linear(colour)[:3]
        ob = bpy.data.objects.new("lamp", lamp)
        ob.location = turn @ Vector(at)
        ob.rotation_euler = (Vector((0, 0, 0.6)) - ob.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(ob)

    camera = bpy.data.cameras.new("camera")
    camera.lens = 70
    ob = bpy.data.objects.new("camera", camera)
    ob.location = turn @ Vector((0, -3.05, 0.60 + lift * 3))
    ob.rotation_euler = (Vector((0, 0, 0.545)) - ob.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)
    scene.camera = ob


def picture(view, size=1200, samples=96):
    pose()
    light_face()
    studio(view, size, samples)
    bpy.context.scene.render.filepath = str(ROOT / f"art/concepts/bit-{view}.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    build()
    if args[0] == "export":
        export()
    else:
        picture(args[1], *map(int, args[2:]))
