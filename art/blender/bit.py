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

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shapes import (  # noqa: E402
    TO_BACK, TO_FRONT, TO_SIDE, arc, ball, carve, lathe, linear, loft, make_paint, marker, node, pebble,
    signed_power, slab, solid, tube,
)

ROOT = Path(__file__).resolve().parents[2]
PALETTE = json.loads((ROOT / "src/robot/palette.json").read_text())
SLOT = {paint["name"]: i for i, paint in enumerate(PALETTE)}

SIZES = {"upperArm": 0.30, "foreArm": 0.27, "thigh": 0.43, "shin": 0.43, "ankle": 0.105}
WAIST = Vector((0.0, 0.0, 0.94))
HIP = Vector((0.112, 0.0, 0.94))
SHOULDER = Vector((0.318, 0.0, 1.425))
NECK = Vector((0.0, 0.0, 1.55))
HANDLE = Vector((0.0, 0.0, 1.78))
CHEST_Z = 1.265
DRAWER_Z = 1.115

HEAD = (0.182, 0.138)
HEAD_SQUARE = 0.62
HEAD_BOTTOM, HEAD_TOP = 1.575, 1.855
FACE = (0.384, 0.16)
FACE_Z = 1.715


# --- Bit -------------------------------------------------------------------------------------------

def build_body():
    shell = slab("enamel", 0.50, 0.55, 0.30, 0.13, 0.055, (0, 0, CHEST_Z), segments=11, edge_segments=5)
    for v in shell.data.vertices:
        v.co.x *= 1 + 0.07 * (v.co.z - CHEST_Z) / 0.275
    plate = slab("cream", 0.36, 0.43, 0.04, 0.075, 0.008, (0, -0.14, CHEST_Z))
    hole = slab("ink", 0.285, 0.092, 0.24, 0.014, 0.002, (0, -0.08, DRAWER_Z), segments=4, edge_segments=1)
    for part in (shell, plate):
        carve(part, hole)
    bpy.data.objects.remove(hole)

    parts = [shell, plate]
    for i in range(7):
        parts.append(slab("ink", 0.155, 0.009, 0.006, 0.0044, 0.0008, (-0.062, -0.1585, 1.425 - i * 0.021),
                          segments=4, edge_segments=1))
    for z, r in ((1.398, 0.031), (1.312, 0.021)):
        parts.append(lathe("steel", [(r + 0.0075, 0), (r + 0.0075, 0.006), (r + 0.005, 0.008), (0, 0.008)],
                           Matrix.Translation((0.097, -0.16, z)) @ TO_FRONT))
        parts.append(lathe("cobalt", [(r, 0), (r, 0.021), (r - 0.004, 0.026), (0, 0.027)],
                           Matrix.Translation((0.097, -0.164, z)) @ TO_FRONT))
        parts.append(slab("cream", 0.006, r * 0.65, 0.004, 0.0028, 0.001, (0.097, -0.1905, z + r * 0.42),
                          segments=3, edge_segments=1))
    parts += back_panel()

    parts.append(lathe("ink", [(0, 0.05), (0.055, 0.05), (0.055, 0.036), (0.066, 0.030), (0.066, 0.018),
                               (0.055, 0.012), (0.055, 0), (0.066, -0.006), (0.066, -0.020), (0, -0.020)],
                       Matrix.Translation((0, 0, NECK.z - 0.006))))
    parts.append(lathe("ink", [(0, 0.03), (0.105, 0.03), (0.105, 0.018), (0.092, 0.010), (0.092, -0.004),
                               (0.105, -0.012), (0.105, -0.03), (0, -0.03)], Matrix.Translation((0, 0, 0.985))))
    parts.append(slab("ink", 0.150, 0.115, 0.15, 0.045, 0.018, (0, 0, HIP.z), segments=6))
    for side in (1, -1):
        out = TO_SIDE if side > 0 else TO_SIDE.inverted()
        parts.append(lathe("ink", [(0.070, 0), (0.070, 0.020), (0.062, 0.028), (0.030, 0.050), (0, 0.050)],
                           Matrix.Translation((side * 0.243, 0, SHOULDER.z)) @ out))
    return node("body", parts, WAIST)


def back_panel():
    parts = [slab("cream", 0.33, 0.42, 0.03, 0.07, 0.008, (0, 0.145, CHEST_Z))]
    vent = Matrix.Translation((0, 0.159, 1.385)) @ TO_BACK
    parts.append(lathe("ink", [(0.072, 0), (0.072, 0.003), (0, 0.003)], vent, segments=40))
    for r in (0.072, 0.052, 0.032):
        ring = [(r - 0.005 + x, z + 0.003) for x, z in arc((0, 0), 0.005, 0, 180, 6)]
        parts.append(lathe("cream", ring, vent, segments=40))
    parts.append(lathe("cobalt", [(0.015, 0), (0.015, 0.007), (0.011, 0.011), (0, 0.012)], vent))

    # The charging cord, wound on two pegs like an old vacuum cleaner.
    z, spread = 1.195, 0.070
    for r, y in ((0.030, 0.172), (0.047, 0.172), (0.0385, 0.187)):
        loop = [(spread + px, y, z + pz) for px, pz in arc((0, 0), r, -90, 90, 12)]
        loop += [(-spread + px, y, z + pz) for px, pz in arc((0, 0), r, 90, 270, 12)]
        parts.append(tube("cobalt", loop, 0.0085, closed=True))
    for x in (spread, -spread):
        peg = Matrix.Translation((x, 0.155, z)) @ TO_BACK
        parts.append(lathe("steel", [(0.018, 0), (0.018, 0.040), (0.027, 0.042), (0.027, 0.050), (0.022, 0.054), (0, 0.054)], peg))
    tail = [(-0.070, 0.187, z - 0.038), (-0.100, 0.186, z - 0.043), (-0.117, 0.182, z - 0.057), (-0.120, 0.180, z - 0.075)]
    parts.append(tube("cobalt", tail, 0.0085))
    parts.append(pebble("ink", (0.017, 0.013, 0.020), 0.55, (-0.120, 0.179, z - 0.087)))
    return parts


# --- head ------------------------------------------------------------------------------------------

def head_curve():
    """Distance along the front of the head from its middle, for each point of the curve."""
    points, travelled = [], [0.0]
    for i in range(1601):
        t = i / 1600 * 1.5
        points.append((HEAD[0] * signed_power(math.sin(t), HEAD_SQUARE), -HEAD[1] * signed_power(math.cos(t), HEAD_SQUARE)))
    for a, b in zip(points, points[1:]):
        travelled.append(travelled[-1] + math.dist(a, b))
    return points, travelled


CURVE = head_curve()


def on_visor(s, out):
    """Point `s` metres round the head from the middle of the face, lifted `out` from the shell."""
    points, travelled = CURVE
    i = min(max(next((k for k, d in enumerate(travelled) if d >= abs(s)), len(points) - 1), 1), len(points) - 2)
    (x0, y0), (x1, y1) = points[i - 1], points[i + 1]
    length = math.hypot(x1 - x0, y1 - y0)
    nx, ny = -(y0 - y1) / length, -(x1 - x0) / length
    x, y = points[i][0] + nx * out, points[i][1] + ny * out
    side = 1 if s >= 0 else -1
    return Vector((side * x, y, 0)), math.atan2(side * nx, -ny)


def visor(paint, half_wide, half_tall, corner, out, skirt=0.0):
    """Curved screen that follows the head, with rounded corners. Returns it and the (s, z) of each point."""
    ends = [(half_wide - corner + corner * math.sin(a), half_tall - corner + corner * math.cos(a))
            for a in (math.pi / 2 * i / 8 for i in range(9))]
    middle = [(-half_wide + corner + (half_wide - corner) * 2 * i / 28, half_tall) for i in range(1, 28)]
    columns = [(-s, h) for s, h in reversed(ends)] + middle + ends
    bm = bmesh.new()
    grid = []
    flat = []
    for s, h in columns:
        base, _ = on_visor(s, out)
        row = []
        for k in range(5):
            z = h * (k / 2 - 1)
            row.append(bm.verts.new((base.x, base.y, FACE_Z + z)))
            flat.append((s, z))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for k in range(4):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    if skirt:
        rim = [(c, 0) for c in range(len(columns))] + [(len(columns) - 1, k) for k in range(1, 5)]
        rim += [(c, 4) for c in reversed(range(len(columns) - 1))] + [(0, k) for k in (3, 2, 1)]
        inner = []
        for c, k in rim:
            base, _ = on_visor(columns[c][0], out - skirt)
            inner.append(bm.verts.new((base.x, base.y, grid[c][k].co.z)))
        for i, (c, k) in enumerate(rim):
            j = (i + 1) % len(rim)
            bm.faces.new((grid[c][k], grid[rim[j][0]][rim[j][1]], inner[j], inner[i]))
    return solid(bm, paint, sharp=60), flat


def build_head(body):
    round_off = 0.042
    rings = []
    for i in range(7):
        a = math.pi / 2 * i / 6
        inset = round_off * (1 - math.sin(a))
        rings.append((HEAD_BOTTOM + round_off * (1 - math.cos(a)), HEAD[0] - inset, HEAD[1] - inset, 0))
    rings += [(HEAD_TOP + HEAD_BOTTOM - z, rx, ry, 0) for z, rx, ry, _ in reversed(rings)]
    parts = [loft("enamel", rings, HEAD_SQUARE, segments=52, sharp=60)]
    parts.append(visor("ink", 0.212, 0.093, 0.052, 0.005, 0.012)[0])
    parts.append(visor("glass", 0.203, 0.085, 0.045, 0.009, 0.012)[0])
    for side in (1, -1):
        out = TO_SIDE if side > 0 else TO_SIDE.inverted()
        parts.append(lathe("steel", [(0.036, -0.02), (0.036, 0.012), (0.030, 0.018), (0, 0.018)],
                           Matrix.Translation((side * HEAD[0], 0.045, HANDLE.z)) @ out))
    parts.append(slab("cream", 0.17, 0.10, 0.02, 0.03, 0.005, (0, HEAD[1] - 0.002, FACE_Z), segments=6))
    for i in range(3):
        parts.append(slab("ink", 0.11, 0.010, 0.006, 0.0048, 0.0008, (0, HEAD[1] + 0.0085, FACE_Z + 0.022 - i * 0.022),
                          segments=4, edge_segments=1))
    head = node("head", parts, NECK, body)

    top, bend, reach, y = 0.165, 0.065, HEAD[0] + 0.012, 0.045
    path = [(-reach, 0)] + arc((-reach + bend, top - bend), bend, 180, 90, 8)
    path += arc((reach - bend, top - bend), bend, 90, 0, 8) + [(reach, 0)]
    pivot = HANDLE + Vector((0, y, 0))
    handle = [tube("ink", [(x, y, HANDLE.z + z) for x, z in path], 0.0145, sides=6)]
    grip = [(0.0, -0.092), (0.018, -0.092), (0.024, -0.086)]
    for i in range(6):
        z = -0.070 + i * 0.028
        grip += [(0.025, z - 0.009), (0.025, z + 0.009), (0.0225, z + 0.012), (0.0225, z + 0.016)]
    grip += [(0.024, 0.092), (0.018, 0.098), (0.0, 0.098)]
    handle.append(lathe("cream", grip, Matrix.Translation((-0.003, y, HANDLE.z + top)) @ TO_SIDE, sharp=50))
    node("handle", handle, pivot, head)

    screen, flat = visor("glass", FACE[0] / 2, FACE[1] / 2, 0.001, 0.0105)
    layer = screen.data.attributes.new("flat", "FLOAT2", "POINT")
    layer.data.foreach_set("vector", [v for pair in flat for v in pair])
    node("face", [screen], NECK, head)


def build_details(body):
    drawer = [slab("oak", 0.300, 0.108, 0.024, 0.020, 0.006, (0, -0.1665, DRAWER_Z), segments=6)]
    for size, at in [
        ((0.268, 0.20, 0.006), (0, -0.060, DRAWER_Z - 0.036)),
        ((0.006, 0.20, 0.066), (0.131, -0.060, DRAWER_Z - 0.006)),
        ((0.006, 0.20, 0.066), (-0.131, -0.060, DRAWER_Z - 0.006)),
        ((0.268, 0.006, 0.066), (0, 0.037, DRAWER_Z - 0.006)),
    ]:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        drawer.append(solid(bm, "cream", Matrix.Translation(at)))
    drawer.append(lathe("brass", [(0.008, 0), (0.007, 0.010), (0.0145, 0.016), (0.0165, 0.023), (0.0135, 0.030), (0.006, 0.033), (0, 0.0335)],
                        Matrix.Translation((0, -0.178, DRAWER_Z)) @ TO_FRONT))
    node("drawer", drawer, (0, -0.15, DRAWER_Z), body)

    for name, side in (("L", 1), ("R", -1)):
        marker("shoulder" + name, (side * SHOULDER.x, 0, SHOULDER.z), body)
        marker("hip" + name, (side * HIP.x, 0, HIP.z), body)


# --- limbs -----------------------------------------------------------------------------------------

def hinge(radius, half_wide):
    """A joint you can see: a dark barrel across the limb with a steel cap at each end."""
    barrel = [(0, -half_wide), (radius - 0.004, -half_wide), (radius, -half_wide + 0.004),
              (radius, half_wide - 0.004), (radius - 0.004, half_wide), (0, half_wide)]
    parts = [lathe("ink", barrel, TO_SIDE, segments=24)]
    for out in (TO_SIDE, TO_SIDE.inverted()):
        cap = [(radius * 0.62, half_wide - 0.004), (radius * 0.62, half_wide + 0.004), (radius * 0.52, half_wide + 0.008), (0, half_wide + 0.008)]
        parts.append(lathe("steel", cap, out, segments=20))
    return parts


def welt(paint, margin, z, thick):
    """A band that follows the outline of the boot."""
    length = 0.146 + margin
    return pebble(paint, (0.082 + margin, length, thick), 0.72, (0, -0.042, z), segments=34, rings=8,
                  shape=lambda co: Vector((co.x * (1 + 0.10 * co.y / -length), co.y, co.z)))


def build_arm(name, side):
    node("upperArm" + name, [
        lathe("ink", ball(0.050), segments=24),
        loft("cream", [(0.052, 0.030, 0.034, 0), (0.046, 0.048, 0.054, 0), (0.026, 0.062, 0.068, 0), (-0.010, 0.067, 0.073, 0),
                       (-0.070, 0.062, 0.067, 0), (-0.150, 0.053, 0.057, 0), (-0.215, 0.047, 0.050, 0),
                       (-0.226, 0.043, 0.046, 0), (-0.228, 0.030, 0.032, 0)], 0.78),
        lathe("ink", [(0.036, -0.220), (0.036, -0.240), (0.030, -0.244), (0, -0.244)], segments=20),
    ])
    node("foreArm" + name, hinge(0.040, 0.044) + [
        loft("cream", [(-0.040, 0.036, 0.036, 0), (-0.042, 0.056, 0.058, 0), (-0.047, 0.060, 0.062, 0), (-0.068, 0.060, 0.062, 0),
                       (-0.073, 0.056, 0.058, 0), (-0.074, 0.040, 0.040, 0)], 0.85),
        loft("cobalt", [(-0.066, 0.040, 0.040, 0), (-0.070, 0.054, 0.056, 0), (-0.120, 0.053, 0.056, 0), (-0.190, 0.045, 0.048, 0),
                        (-0.238, 0.037, 0.040, 0), (-0.246, 0.033, 0.036, 0), (-0.247, 0.020, 0.022, 0)], 0.85),
    ])
    for piece in ("upperTube", "foreTube"):
        node(piece + name, [lathe("steel", [(0.022, 0), (0.022, -1), (0, -1)], segments=20)])

    hand = node("hand" + name, [
        lathe("ink", ball(0.031), segments=20),
        pebble("cobalt", (0.034, 0.055, 0.056), 0.62, (0, 0, -0.068)),
        pebble("ink", (0.013, 0.037, 0.036), 0.7, (-side * 0.026, 0, -0.070), rings=10, segments=16),
    ])
    knuckles = [
        ("finger1", (0, -0.028, -0.108), 0.080, 0.0235, (0, 0, 0)),
        ("finger2", (0, 0.028, -0.108), 0.074, 0.0235, (0, 0, 0)),
        ("finger3", (-side * 0.004, -0.047, -0.055), 0.066, 0.0220, (-0.75, 0, 0)),
    ]
    for finger, at, length, r, turn in knuckles:
        capsule = [(max(x, 0), z) for x, z in arc((0, r * 0.5), r, 90, 0, 6)]
        capsule += [(max(x, 0), z) for x, z in arc((0, -length + r), r * 0.94, 0, -90, 7)]
        node(finger + name, [lathe("cobalt", capsule, segments=18, sharp=70)], parent=hand, turn=turn).location = at


def lengthen(rings, factor):
    return [(z * factor if z < 0 else z, *rest) for z, *rest in rings]


def build_leg(name, side):
    longer = SIZES["thigh"] / 0.39
    thigh = [
        lathe("ink", ball(0.058), segments=24),
        loft("cream", lengthen([(0.060, 0.030, 0.036, 0), (0.054, 0.052, 0.060, 0), (0.034, 0.068, 0.078, 0), (-0.010, 0.074, 0.086, 0),
                       (-0.090, 0.073, 0.085, -0.004), (-0.200, 0.066, 0.075, -0.006), (-0.290, 0.058, 0.064, -0.004),
                       (-0.318, 0.055, 0.060, -0.002), (-0.330, 0.048, 0.052, 0), (-0.332, 0.034, 0.036, 0)], longer), 0.74, segments=32),
        lathe("ink", [(0.040, -0.355), (0.040, -0.405), (0, -0.405)], segments=20),
        lathe("steel", [(0.030, 0), (0.030, 0.008), (0.024, 0.013), (0, 0.013)],
              Matrix.Translation((side * 0.070, 0, 0)) @ (TO_SIDE if side > 0 else TO_SIDE.inverted())),
    ]
    node("thigh" + name, thigh)
    node("shin" + name, hinge(0.050, 0.052) + [
        pebble("enamel", (0.044, 0.024, 0.052), 0.62, (0, -0.052, -0.004), rings=12, segments=20),
        lathe("ink", [(0.040, -0.03), (0.040, -0.08), (0, -0.08)], segments=20),
        loft("cream", [(-0.066, 0.045, 0.048, 0), (-0.068, 0.070, 0.076, 0.004), (-0.074, 0.075, 0.081, 0.004),
                       (-0.100, 0.075, 0.081, 0.005), (-0.106, 0.070, 0.076, 0.005), (-0.107, 0.050, 0.050, 0.005)], 0.8, segments=32),
        loft("cobalt", lengthen([(-0.090, 0.050, 0.050, 0.005), (-0.100, 0.068, 0.075, 0.005), (-0.170, 0.067, 0.076, 0.010),
                        (-0.260, 0.058, 0.065, 0.008), (-0.340, 0.050, 0.055, 0.002), (-0.352, 0.045, 0.050, 0), (-0.353, 0.03, 0.03, 0)], longer),
             0.8, segments=32),
        lathe("ink", ball(0.042), Matrix.Translation((0, 0, -SIZES["shin"])), segments=20),
    ])

    def boot_shape(co):
        toe = max(0.0, -co.y / 0.150)
        co.x *= 1 + 0.10 * toe - 0.10 * max(0.0, co.y / 0.150)
        co.z *= 1 - 0.16 * toe
        return co

    node("boot" + name, [
        pebble("cobalt", (0.082, 0.146, 0.076), 0.78, (0, -0.042, 0.062), floor=0.020, segments=30, rings=16, shape=boot_shape),
        lathe("cobalt", [(0.060, 0.070), (0.058, 0.110), (0.061, 0.118), (0.064, 0.126), (0.060, 0.134), (0.050, 0.134), (0.044, 0.100)]),
        welt("cream", 0.006, 0.031, 0.010),
        welt("ink", 0.008, 0.012, 0.012),
    ])


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for paint in PALETTE:
        make_paint(paint)
    body = build_body()
    build_head(body)
    build_details(body)
    for name, side in (("L", 1), ("R", -1)):
        build_arm(name, side)
        build_leg(name, side)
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
                s, z = ob.data.attributes["flat"].data[loop.vertex_index].vector
                uv.vector = (s / FACE[0] + 0.5, z / FACE[1] + 0.5)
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


def pose(view):
    objects = bpy.data.objects
    for name, side in (("L", 1), ("R", -1)):
        shoulder = Vector((side * SHOULDER.x, 0, SHOULDER.z))
        elbow = shoulder + Vector((side * 0.085, 0.060, -0.280))
        if name == "L":
            wrist = elbow + Vector((0.050, -0.150, 0.215))
        else:
            wrist = elbow + Vector((-0.010, -0.130, -0.235))
        aim(objects["upperArm" + name], shoulder, elbow)
        aim(objects["foreArm" + name], elbow, wrist)
        aim(objects["upperTube" + name], shoulder, elbow, 1)
        aim(objects["foreTube" + name], elbow, wrist, 1)
        aim(objects["hand" + name], wrist, wrist + (wrist - elbow))
        hip = Vector((side * HIP.x, 0, HIP.z - 0.03))
        step = -0.10 if name == "L" else 0.08
        ankle = Vector((side * 0.125, step, SIZES["ankle"]))
        reach = (ankle - hip).length / 2
        knee = (hip + ankle) / 2 + Vector((0, -math.sqrt(SIZES["thigh"] ** 2 - reach ** 2), 0))
        aim(objects["thigh" + name], hip, knee)
        aim(objects["shin" + name], knee, ankle)
        objects["boot" + name].location = (side * 0.125, step, 0)
        objects["boot" + name].rotation_euler = (0, 0, side * 0.12)
    objects["body"].location.z -= 0.03
    for name in ("L", "R"):
        for part in ("upperArm", "foreArm", "upperTube", "foreTube", "hand"):
            objects[part + name].location.z -= 0.03
    objects["handle"].rotation_euler = (0.22, 0, 0)
    # In the game the head turns to look at the player, so the pictures do the same.
    objects["head"].rotation_euler = (0, 0, min(math.radians(VIEWS[view][0]) * 0.75, 1.9))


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
                    at, angle = on_visor((left + c + 0.5) * cell - FACE[0] / 2, 0.0107)
                    at.z = FACE_Z + FACE[1] / 2 - (2 + r + 0.5) * cell
                    ob = lathe("glow", [(cell * 0.40, 0), (cell * 0.36, 0.0012), (0, 0.0016)],
                               Matrix.Translation(at - NECK) @ Matrix.Rotation(angle, 4, "Z") @ TO_FRONT, segments=12)
                    ob.parent = bpy.data.objects["head"]


def studio(view, size, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = size
    scene.render.resolution_y = int(size * 1.35)
    scene.view_settings.view_transform = "Khronos PBR Neutral"

    world = bpy.data.worlds.new("studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = linear("#FFF3E2")
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.42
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
        ((-2.4, -2.7, 3.2), 120, 1.8, "#FFE8CC"),
        ((3.0, -1.7, 1.9), 38, 2.2, "#DCE8FF"),
        ((1.3, 1.4, 3.1), 80, 1.0, "#FFF1DD"),
    ):
        lamp = bpy.data.lights.new("lamp", "AREA")
        lamp.energy, lamp.size, lamp.color = power, wide, linear(colour)[:3]
        ob = bpy.data.objects.new("lamp", lamp)
        ob.location = turn @ Vector(at)
        ob.rotation_euler = (Vector((0, 0, 1.0)) - ob.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(ob)

    camera = bpy.data.cameras.new("camera")
    camera.lens = 70
    ob = bpy.data.objects.new("camera", camera)
    ob.location = turn @ Vector((0, -4.9, 1.02 + lift * 5))
    ob.rotation_euler = (Vector((0, 0, 0.98)) - ob.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)
    scene.camera = ob


def picture(view, size=1200, samples=96):
    light_face()
    pose(view)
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
