"""What every room needs: paint, walls, doors, windows, light, baking and export.

A room script calls `begin`, makes the objects "floor", "walls" and "outside", hands everything else to
`furnish`, and ends with `run`. Its command line is then:

  blender -b --factory-startup -P art/blender/<room>.py -- export [bake samples]
  blender -b --factory-startup -P art/blender/<room>.py -- picture [width] [samples]

`export` writes public/assets/<room>.glb, two light images next to this script, and
src/world/<room>-boxes.json: the boxes Bit walks round and can touch. With 0 samples the light images stay
as they are, which is right as long as no shape has changed.

A room is 4.6 m deep and open at the front (-y, which becomes +z in the game). Direct sun is left out of the
baked light because the game adds it live.
"""

import json
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from shapes import TO_FRONT, lathe, linear, make_paint, node, pebble, slab, solid, tube

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
PALETTE = json.loads((ROOT / "src/world/palette.json").read_text())
SLOT = {paint["name"]: i for i, paint in enumerate(PALETTE)}

NAME = ""
HALF_W, HALF_D, WALL_H = 3.0, 2.3, 2.7
DOORS = ()  # which side wall, and from where to where along it. DOORS in src/game/house.ts agrees.
DOOR_H = 2.05
SUN = Vector((-2.2, -3.0, 4.4))  # same direction as the light in src/world/House.tsx
MAP_SPAN = 9.3
LIGHT_RANGE = 1.6  # brightest light the 8-bit images can hold

boxes = []
dice = random.Random(7)


def begin(name, doors, half_w=3.0):
    """Empties Blender and gets the paints ready."""
    global NAME, DOORS, HALF_W
    NAME, DOORS, HALF_W = name, doors, half_w
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for paint in PALETTE:
        make_paint({**paint, "coat": 0})


# --- simple shapes ---------------------------------------------------------------------------------

def block(x0, x1, y0, y1, height, low=0.0, solid_box=True):
    """Something Bit can touch, and walk round if it is solid. Saved in game axes."""
    boxes.append({
        "x": round((x0 + x1) / 2, 3), "z": round(-(y0 + y1) / 2, 3),
        "halfX": round((x1 - x0) / 2, 3), "halfZ": round((y1 - y0) / 2, 3),
        "low": low, "high": height, "solid": solid_box,
    })


def board(paint, x0, x1, y0, y1, z0, z1, bevel=0.004, segments=1):
    bm = bmesh.new()
    size = Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1))
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ size)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segments, profile=0.5, affect="EDGES")
    return solid(bm, paint, sharp=50)


def sheet(paint, corners):
    """One flat piece, kept facing the way its corners say."""
    mesh = bpy.data.meshes.new(paint)
    mesh.from_pydata([Vector(c) for c in corners], [], [tuple(range(len(corners)))])
    mesh.materials.append(bpy.data.materials[paint])
    ob = bpy.data.objects.new(paint, mesh)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def studs(pieces, place, groove):
    """Flat pieces with sloped rims that meet in a groove: planks and tiles. (paint, u0, u1, v0, v1)"""
    by_paint = {}
    for paint, *rect in pieces:
        by_paint.setdefault(paint, []).append(rect)
    out = []
    for paint, rects in by_paint.items():
        points, faces = [], []
        for u0, u1, v0, v1 in rects:
            base, g = len(points), groove
            for inset, depth in ((0, g), (g, 0)):
                points += [place(u0 + inset, v0 + inset, depth), place(u1 - inset, v0 + inset, depth),
                           place(u1 - inset, v1 - inset, depth), place(u0 + inset, v1 - inset, depth)]
            faces.append([base + i for i in (4, 5, 6, 7)])
            faces += [[base + i, base + (i + 1) % 4, base + 4 + (i + 1) % 4, base + 4 + i] for i in range(4)]
        mesh = bpy.data.meshes.new(paint)
        mesh.from_pydata(points, [], faces)
        mesh.materials.append(bpy.data.materials[paint])
        ob = bpy.data.objects.new(paint, mesh)
        bpy.context.scene.collection.objects.link(ob)
        out.append(ob)
    return out


def pot(paint, profile, x, y, z, segments=24):
    return lathe(paint, profile, Matrix.Translation((x, y, z)), segments=segments, sharp=45)


# --- walls, floor, doors and windows ----------------------------------------------------------------

def plank_floor():
    planks, width = [], 0.143
    rows = round(2 * HALF_D / width)
    width = 2 * HALF_D / rows
    for row in range(rows):
        x = -HALF_W
        length = dice.uniform(0.5, 1.7)
        while x < HALF_W:
            end = HALF_W if HALF_W - (x + length) < 0.35 else x + length
            planks.append((f"plank{dice.choice((1, 1, 2, 2, 3, 4))}", x, end, -HALF_D + row * width, -HALF_D + (row + 1) * width))
            x, length = end, dice.uniform(1.1, 1.9)
    parts = studs(planks, lambda u, v, d: (u, v, -d), 0.0022)
    return node("floor", parts)


def back_wall(windows, low=0.0):
    """Plaster round the windows, from `low` up."""
    def wall(a, b, z0, z1):
        return sheet("plaster", [(a, HALF_D, z0), (b, HALF_D, z0), (b, HALF_D, z1), (a, HALF_D, z1)])

    parts, start = [], -HALF_W
    for x0, x1, z0, z1 in windows:
        parts += [wall(start, x0, low, WALL_H), wall(x0, x1, z1, WALL_H)]
        if z0 > low:
            parts.append(wall(x0, x1, low, z0))
        start = x1
    return parts + [wall(start, HALF_W, low, WALL_H)]


def beside_doors(side, start, end):
    """The stretches of a side wall that no door takes up."""
    stretches = []
    for _, y0, y1 in sorted(door for door in DOORS if door[0] == side):
        stretches.append((start, y0))
        start = y1
    return stretches + [(start, end)]


def side_walls(low=0.0):
    """Plaster round the doors, from `low` up."""
    parts = []
    for side in (-1, 1):
        x = side * HALF_W

        def wall(a, b, z0, z1):
            near, far = (a, b) if side < 0 else (b, a)
            parts.append(sheet("plaster", [(x, near, z0), (x, far, z0), (x, far, z1), (x, near, z1)]))

        for a, b in beside_doors(side, -HALF_D, HALF_D):
            wall(a, b, low, WALL_H)
        for at, a, b in DOORS:
            if at == side:
                wall(a, b, DOOR_H, WALL_H)
    return parts


def capping():
    parts = []
    # Capping where the walls are cut away. It belongs to the walls because walls throw no shadow.
    parts.append(board("trim", -HALF_W - 0.10, HALF_W + 0.10, HALF_D, HALF_D + 0.10, WALL_H - 0.002, WALL_H + 0.03, 0.004))
    for side in (-1, 1):
        a, b = sorted((side * HALF_W, side * (HALF_W + 0.10)))
        parts.append(board("trim", a, b, -HALF_D, HALF_D, WALL_H - 0.002, WALL_H + 0.03, 0.004))
        parts.append(board("trim", a, b, -HALF_D - 0.02, -HALF_D, 0.0, WALL_H + 0.03, 0.004))
    return parts


def build_door_frames():
    """Lining and casing round each opening. The door itself moves, so the game draws it."""
    parts, wide = [], 0.07
    for side, y0, y1 in DOORS:
        def across(near, far):
            return sorted((side * (HALF_W + near), side * (HALF_W + far)))

        a, b = across(-0.018, 0)
        parts += [board("trim", a, b, y0 - wide, y0, 0, DOOR_H + wide, 0.004), board("trim", a, b, y1, y1 + wide, 0, DOOR_H + wide, 0.004),
                  board("trim", a, b, y0, y1, DOOR_H, DOOR_H + wide, 0.004)]
        a, b = across(-0.004, 0.10)
        parts += [board("trim", a, b, y0 - 0.012, y0 + 0.012, 0, DOOR_H, 0.003), board("trim", a, b, y1 - 0.012, y1 + 0.012, 0, DOOR_H, 0.003),
                  board("trim", a, b, y0, y1, DOOR_H - 0.012, DOOR_H + 0.012, 0.003), board("oak2", a, b, y0 + 0.012, y1 - 0.012, -0.02, 0.008, 0.003)]
    return parts


def build_skirting(right_end=2.29):
    parts = []
    for side, end in ((-1, 2.29), (1, right_end)):
        a, b = sorted((side * HALF_W, side * (HALF_W - 0.016)))
        for y0, y1 in beside_doors(side, -HALF_D, end):
            y0, y1 = y0 if y0 == -HALF_D else y0 + 0.07, y1 if y1 == end else y1 - 0.07
            parts.append(board("trim", a, b, y0, y1, 0, 0.11, 0.004))
    parts.append(board("trim", -HALF_W - 0.10, HALF_W + 0.10, -HALF_D - 0.02, -HALF_D, -0.14, 0.0, 0.004))
    return parts


PUFFS = ((-1.72, 1.78, 0.09), (-1.58, 1.81, 0.13), (-1.42, 1.78, 0.09), (-0.62, 1.86, 0.07), (-0.50, 1.88, 0.09))
TREES = ((-1.25, 1.57), (-1.12, 1.52), (-0.35, 1.50))


def build_outside(x0=-3.2, x1=1.2, puffs=PUFFS, trees=TREES):
    """What the windows show, from x0 to x1. Drawn without lighting, like a painted backdrop."""
    parts = [sheet("sky", [(x0, 3.7, 0.7), (x1, 3.7, 0.7), (x1, 3.7, 2.5), (x0, 3.7, 2.5)])]

    def hill(paint, y, base, height, start):
        top = [(x, y, base + height * math.sin(start + (x - x0) * 1.5)) for x in (x0 + (x1 - x0) * i / 32 for i in range(33))]
        return sheet(paint, [(x0, y, 0.7), (x1, y, 0.7)] + top[::-1])

    def disc(paint, x, y, z, rx, rz):
        return sheet(paint, [(x + rx * math.cos(a), y, z + rz * math.sin(a)) for a in (math.tau * i / 28 for i in range(28))])

    for i, (x, z, r) in enumerate(puffs):
        parts.append(disc("cloud", x, 3.68 + i % 5 * 0.004, z, r * 1.3, r * 0.75))
    parts.append(hill("hillFar", 3.62, 1.45, 0.11, 0.3))
    for x, z in trees:
        parts.append(sheet("soil", [(x - 0.012, 3.57, z - 0.2), (x + 0.012, 3.57, z - 0.2), (x + 0.012, 3.57, z), (x - 0.012, 3.57, z)]))
        parts.append(disc("leafDark", x, 3.56, z + 0.05, 0.075, 0.11))
    parts.append(hill("hillNear", 3.5, 1.27, 0.08, 2.1))
    return node("outside", parts)


def build_window(x0, x1, z0, z1):
    y0, y1 = HALF_D - 0.035, HALF_D + 0.09
    w = 0.06
    parts = [
        board("trim", x0 - 0.02, x0 + w, y0, y1, z0, z1 + 0.02, 0.005), board("trim", x1 - w, x1 + 0.02, y0, y1, z0, z1 + 0.02, 0.005),
        board("trim", x0 + w, x1 - w, y0, y1, z1 - w, z1 + 0.02, 0.005), board("trim", x0 + w, x1 - w, y0, y1, z0, z0 + w, 0.005),
        board("oak1", x0 - 0.05, x1 + 0.05, HALF_D - 0.13, y1, z0 - 0.012, z0 + 0.022, 0.006, 2),
    ]
    mid, bar = (x0 + x1) / 2, z0 + 0.72
    parts.append(board("trim", mid - 0.022, mid + 0.022, y0 + 0.03, y1 - 0.02, z0 + w, z1 - w, 0.004))
    for a, b in ((x0 + w, mid - 0.022), (mid + 0.022, x1 - w)):
        parts.append(board("trim", a, b, y0 + 0.035, y1 - 0.025, bar - 0.014, bar + 0.014, 0.004))
    # Linen roller blind, mostly up.
    parts.append(board("linen", x0 + 0.02, x1 - 0.02, HALF_D - 0.050, HALF_D - 0.046, z1 - 0.21, z1 + 0.02, 0))
    parts.append(board("sage", x0 + 0.02, x1 - 0.02, HALF_D - 0.052, HALF_D - 0.044, z1 - 0.185, z1 - 0.165, 0))
    parts.append(tube("oak2", [(x0 + 0.02, HALF_D - 0.048, z1 - 0.21), (x1 - 0.02, HALF_D - 0.048, z1 - 0.21)], 0.009, sides=2))
    parts.append(tube("linen", [(x0, HALF_D - 0.055, z1 + 0.02), (x1, HALF_D - 0.055, z1 + 0.02)], 0.024, sides=3))
    return parts


# --- things found in more than one room -------------------------------------------------------------

def framed(place, w, h, back, shape):
    """A picture: one round shape over a line. `place` puts its middle on a wall."""
    parts = [slab("oak2", w + 0.05, h + 0.05, 0.024, 0.006, 0.004, (0, 0, 0), segments=1, edge_segments=1),
             board(back, -w / 2, w / 2, -0.0135, -0.010, -h / 2, h / 2, 0),
             lathe(shape, [(w * 0.27, 0), (0, 0.0008)], Matrix.Translation((0, -0.0137, h * 0.06)) @ TO_FRONT, segments=30),
             board("ink", -w * 0.27, w * 0.27, -0.0145, -0.0137, -h * 0.30, -h * 0.285, 0)]
    for ob in parts:
        ob.data.transform(place)
    return parts


def on_side_wall(side, y, z):
    return Matrix.Translation((side * (HALF_W - 0.012), y, z)) @ Matrix.Rotation(side * math.pi / 2, 4, "Z").inverted()


def trailing_plant(x, y, z):
    parts = [pot("cream", [(0, 0), (0.050, 0), (0.068, 0.09), (0.072, 0.092), (0.072, 0.105), (0.062, 0.105), (0.060, 0.095), (0, 0.095)], x, y, z, 22)]
    for vine in range(7):
        a = math.radians(195 + vine * 25)
        reach, drop = 0.10 + 0.03 * (vine % 3), 0.10 + 0.13 * ((vine * 3) % 4) / 3
        for i in range(7):
            t = i / 6
            out = 0.03 + reach * math.sin(min(t * 2, 1) * math.pi / 2)
            leaf = pebble("leaf" if (i + vine) % 2 else "leafDark", (0.017, 0.026, 0.005), 1, rings=5, segments=8)
            at = (x + out * math.cos(a), min(y + out * math.sin(a) * 0.8, 2.27), z + 0.125 + 0.03 * math.sin(t * 3) - drop * max(0, t - 0.35) * 2.2)
            leaf.data.transform(Matrix.Translation(at) @ Matrix.Rotation(a + 1.57 + (0.6 if i % 2 else -0.6), 4, "Z") @ Matrix.Rotation(0.5 + t * 0.7, 4, "X"))
            parts.append(leaf)
    return parts


def big_leaf(paint, at, turn, size, droop):
    """Rounded leaf with a fold down the middle."""
    points, faces, steps = [], [], 9
    for i in range(steps + 1):
        t = i / steps
        half = size * 0.46 * math.sin(math.pi * min(t * 0.93 + 0.07, 1)) ** 0.8
        along, sag = t * size, -0.35 * size * t * t
        points += [(along, -half, sag + half * 0.28), (along, 0, sag), (along, half, sag + half * 0.28)]
    for i in range(steps):
        b = i * 3
        faces += [(b, b + 3, b + 4, b + 1), (b + 1, b + 4, b + 5, b + 2)]
    under = len(points)
    points += [(x, y, z - 0.002) for x, y, z in points]
    faces += [tuple(under + i for i in reversed(f)) for f in faces]
    mesh = bpy.data.meshes.new(paint)
    mesh.from_pydata(points, [], faces)
    mesh.materials.append(bpy.data.materials[paint])
    mesh.shade_smooth()
    mesh.transform(Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(droop - 0.5, 4, "Y") @ Matrix.Translation((-0.02, 0, 0)))
    ob = bpy.data.objects.new(paint, mesh)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def clock(paint, x, z):
    """Hangs on the back wall."""
    parts = []
    face = Matrix.Translation((x, 2.297, z)) @ TO_FRONT
    parts.append(lathe(paint, [(0.135, 0), (0.135, 0.022), (0.128, 0.030), (0.118, 0.030), (0.116, 0.014), (0, 0.014)], face, segments=36))
    parts.append(lathe("paper", [(0.117, 0.0145), (0, 0.0145)], face, segments=30))
    for i in range(12):
        a = i * math.pi / 6
        parts.append(lathe("ink", [(0.0065 if i % 3 == 0 else 0.0035, 0), (0, 0.001)], face @ Matrix.Translation((0.098 * math.sin(a), 0.098 * math.cos(a), 0.0148)), segments=10))
    for a, length in ((math.radians(300), 0.055), (math.radians(60), 0.082)):
        hand = board("ink", -0.004, 0.004, -0.010, length, 0.017, 0.019, 0)
        hand.data.transform(face @ Matrix.Rotation(-a, 4, "Z"))
        parts.append(hand)
    return parts


def furnish(parts):
    drop_hidden(node("furniture", parts))


def drop_hidden(ob):
    """Faces pressed against a wall or the floor are never seen, so they should not take up light image."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    hidden = []
    for f in bm.faces:
        c = f.calc_center_median()
        if (f.normal.y > 0.99 and c.y > 2.24 and c.z < WALL_H) or (f.normal.z < -0.99 and c.z < 0.012):
            hidden.append(f)
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()


# --- light and export ------------------------------------------------------------------------------

def named(*names):
    return [bpy.data.objects[name] for name in names]


def paint_uvs():
    for ob in named("floor", "walls", "outside", "furniture"):
        while ob.data.uv_layers:
            ob.data.uv_layers.remove(ob.data.uv_layers[0])
        layer = ob.data.uv_layers.new(name="palette")
        slots = [SLOT[m.name.split(".")[0]] for m in ob.data.materials]
        for poly in ob.data.polygons:
            for loop in poly.loop_indices:
                layer.uv[loop].vector = ((slots[poly.material_index] + 0.5) / len(PALETTE), 0.5)


def light_uvs():
    """Floor and walls are laid out flat by hand, so no seam crosses them. Furniture is unwrapped."""
    for ob in named("floor", "walls"):
        layer = ob.data.uv_layers.new(name="light")
        for poly in ob.data.polygons:
            for index in poly.loop_indices:
                x, y, z = ob.data.vertices[ob.data.loops[index].vertex_index].co
                if ob.name == "floor":
                    u, v = x + HALF_W, y + HALF_D
                elif poly.center.x < -HALF_W + 0.001:
                    u, v = 6.05 + z, y + HALF_D
                elif poly.center.x > HALF_W - 0.001:
                    u, v = 6.05 + z, 4.65 + y + HALF_D
                else:
                    u, v = x + HALF_W, 4.65 + z
                layer.uv[index].vector = ((u + 0.02) / MAP_SPAN, (v + 0.02) / MAP_SPAN)
        ob.data.uv_layers.active = layer
    ob = bpy.data.objects["furniture"]
    ob.data.uv_layers.active = ob.data.uv_layers.new(name="light")
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0012)
    bpy.ops.object.mode_set(mode="OBJECT")


def light_room():
    """Sky all round, plus the sun. Returns the sun. The doors are shut, so no sky comes in through them."""
    for side, y0, y1 in DOORS:
        a, b = sorted((side * (HALF_W + 0.05), side * (HALF_W + 0.09)))
        board("trim", a, b, y0, y1, 0, DOOR_H, 0)
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    sky = world.node_tree.nodes["Background"]
    sky.inputs[0].default_value = linear("#FFF3E0")
    sky.inputs[1].default_value = 0.62
    data = bpy.data.lights.new("sun", "SUN")
    data.energy, data.angle = 2.5, 0.05
    data.color = linear("#FFF1DF")[:3]
    sun = bpy.data.objects.new("sun", data)
    sun.rotation_euler = SUN.to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(sun)
    return sun


def smooth(light, reach=3):
    """Averages away speckle between similar neighbours, so edges between surfaces stay sharp."""
    total, weights = np.zeros_like(light), np.zeros(light.shape[:2] + (1,), dtype=np.float32)
    for dy in range(-reach, reach + 1):
        for dx in range(-reach, reach + 1):
            near = np.roll(light, (dy, dx), (0, 1))
            apart = ((near - light) ** 2).sum(-1, keepdims=True)
            weight = np.exp(-(dx * dx + dy * dy) / 8 - apart / 0.03)
            total += near * weight
            weights += weight
    return total / weights


def bake(names, size, samples, sun):
    """Light on each surface without its own colour: all of the sky, and the sun's bounces only."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 5
    scene.render.bake.margin = 4
    scene.render.bake.use_pass_color = False
    scene.render.bake.use_pass_indirect = True
    total = np.zeros(size * size * 4, dtype=np.float32)
    for name, from_sun in (("sky", False), ("bounce", True)):
        image = bpy.data.images.new(name, size, size, float_buffer=True, is_data=True)
        for mat in bpy.data.materials:
            nodes = mat.node_tree.nodes
            target = nodes.get("bake") or nodes.new("ShaderNodeTexImage")
            target.name = "bake"
            target.image = image
            nodes.active = target
            nodes["Principled BSDF"].inputs["Metallic"].default_value = 0
        sun.hide_render = not from_sun
        scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0 if from_sun else 0.62
        scene.render.bake.use_pass_direct = not from_sun
        # The front of the room and its walls are cut away for the player, so the sun passes through them.
        bpy.data.objects["walls"].visible_shadow = not from_sun
        for i, ob in enumerate(named(*names)):
            scene.render.bake.use_clear = i == 0
            bpy.ops.object.select_all(action="DESELECT")
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.bake(type="DIFFUSE")
        pixels = np.empty(size * size * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        total += pixels
    light = total.reshape(size, size, 4)[..., :3]
    print("LIGHT", names, "mean", light[light.sum(-1) > 0].mean(0).round(3), "99%", np.percentile(light, 99).round(3), "max", light.max().round(3))
    # The oak floor turns every bounce orange. Half of that keeps the room warm and the paints true.
    light = smooth(light)
    light = (light + (light @ (0.21, 0.72, 0.07))[..., None]) / 2 * 1.2
    light = np.clip(light / LIGHT_RANGE, 0, 1)
    encoded = np.where(light <= 0.0031308, light * 12.92, 1.055 * np.power(light, 1 / 2.4) - 0.055)
    out = bpy.data.images.new("out", size, size)
    out.colorspace_settings.name = "Non-Color"
    out.pixels.foreach_set(np.concatenate([encoded, np.ones((size, size, 1))], -1).astype(np.float32).ravel())
    out.filepath_raw = str(HERE / f"{NAME}-{'room' if 'floor' in names else 'furniture'}-light.png")
    out.file_format = "PNG"
    out.save()


def export(samples):
    paint_uvs()
    light_uvs()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=str(ROOT / f"public/assets/{NAME}.glb"), export_format="GLB", export_materials="NONE", export_yup=True)
    (ROOT / f"src/world/{NAME}-boxes.json").write_text("[\n" + ",\n".join("  " + json.dumps(b) for b in boxes) + "\n]\n", encoding="utf-8", newline="\n")
    for ob in named("floor", "walls", "outside", "furniture"):
        ob.data.calc_loop_triangles()
        print(NAME.upper(), ob.name, len(ob.data.loop_triangles), "triangles")
    if samples:
        sun = light_room()
        bake(["floor", "walls"], 1024, samples, sun)
        bake(["furniture"], 1024, samples, sun)


def picture(width, samples):
    sun = light_room()
    sun.data.energy = 2.5
    bpy.data.objects["walls"].visible_shadow = False
    scene = bpy.context.scene
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.location = (1.0, -6.4, 2.15)
    camera.rotation_euler = (Vector((0.0, 0.2, 1.0)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.angle = math.radians(56)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.render.resolution_x, scene.render.resolution_y = width, round(width * 9 / 16)
    scene.view_settings.view_transform = "Standard"
    scene.render.filepath = str(ROOT / f"art/concepts/{NAME}.png")
    bpy.ops.render.render(write_still=True)


def run(arguments=None):
    arguments = arguments or sys.argv[sys.argv.index("--") + 1:]
    if arguments[0] == "export":
        export(int(arguments[1]) if len(arguments) > 1 else 160)
    else:
        picture(int(arguments[1]) if len(arguments) > 1 else 1600, int(arguments[2]) if len(arguments) > 2 else 96)
