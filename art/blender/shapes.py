"""Shape helpers shared by the model scripts. Blender is z-up; sizes are metres."""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

TO_FRONT = Matrix.Rotation(math.pi / 2, 4, "X")  # lathe axis +z ends up facing -y
TO_BACK = Matrix.Rotation(-math.pi / 2, 4, "X")
TO_SIDE = Matrix.Rotation(math.pi / 2, 4, "Y")
ORIGINS = {}  # where each named node sits in the world, so children can be placed under parents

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

def in_order(bm):
    """The same shape with its corners and faces sorted. Some Blender tools leave them in a different order each run,
    and a light image only fits a model whose order stays the same."""
    verts = sorted(bm.verts, key=lambda v: tuple(v.co))
    index = {v: i for i, v in enumerate(verts)}
    faces = []
    for f in bm.faces:
        corners = [index[v] for v in f.verts]
        first = corners.index(min(corners))
        faces.append(corners[first:] + corners[:first])
    out = bmesh.new()
    copies = [out.verts.new(v.co) for v in verts]
    for corners in sorted(faces):
        out.faces.new([copies[i] for i in corners])
    bm.free()
    return out


def solid(bm, paint, place=Matrix(), sharp=38):
    mesh = bpy.data.meshes.new(paint)
    bm = in_order(bm)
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


def tube(paint, points, radius, closed=False, sides=4):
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
    ORIGINS[name] = Vector(origin)
    if parent:
        ob.parent = parent
        ob.location -= ORIGINS[parent.name]
    weighted = ob.modifiers.new("normals", "WEIGHTED_NORMAL")
    weighted.keep_sharp = True
    settle(ob)
    return ob


def marker(name, at, parent):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    ob.location = Vector(at) - ORIGINS[parent.name]
    return ob


def arc(centre, radius, start, end, steps):
    return [
        (centre[0] + radius * math.cos(a), centre[1] + radius * math.sin(a))
        for a in (math.radians(start + (end - start) * i / steps) for i in range(steps + 1))
    ]


def ball(radius, steps=10):
    return [(max(x, 0), z) for x, z in arc((0, 0), radius, -90, 90, steps)]


def signed_power(v, power):
    return math.copysign(abs(v) ** power, v)


def rounded_ring(rx, ry, square, segments):
    """Points round an ellipse pushed toward a rectangle. `square` 1 is round, 0.3 is nearly a box."""
    turn = [2 * math.pi * (i + 0.5) / segments for i in range(segments)]
    return [(rx * signed_power(math.cos(a), square), ry * signed_power(math.sin(a), square)) for a in turn]


def loft(paint, rings, square=0.7, segments=28, place=Matrix(), sharp=50):
    """Skin over (z, half width, half depth, shift in y) rings, closed at both ends."""
    bm = bmesh.new()
    rows = [
        [bm.verts.new((x, y + shift, z)) for x, y in rounded_ring(rx, ry, square, segments)]
        for z, rx, ry, shift in rings
    ]
    for low, high in zip(rows, rows[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((low[i], low[j], high[j], high[i]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    return solid(bm, paint, place, sharp)
