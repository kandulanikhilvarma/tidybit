"""Builds the kitchen from nothing.

  blender -b --factory-startup -P art/blender/kitchen.py -- export [bake samples]
  blender -b --factory-startup -P art/blender/kitchen.py -- picture [width] [samples]

`export` writes public/assets/kitchen.glb, two light images next to this script, and
src/world/kitchen-boxes.json: the boxes Bit walks round and can touch.

The room is 6 m wide and 4.6 m deep, open at the front (-y, which becomes +z in the game). The counter
runs along the back wall. Direct sun is left out of the baked light because the game adds it live.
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shapes import TO_FRONT, arc, lathe, linear, loft, make_paint, node, pebble, slab, solid, tube  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
PALETTE = json.loads((ROOT / "src/world/kitchen-palette.json").read_text())
SLOT = {paint["name"]: i for i, paint in enumerate(PALETTE)}

HALF_W, HALF_D, WALL_H = 3.0, 2.3, 2.7
NAME = "kitchen"
FRONT = 1.68  # face of the cabinets
TOP = 0.90
WINDOW = (-1.8, -0.2, 1.1, 2.2)
STOVE = (0.95, 1.65)
SINK = (-1.36, -0.64, 1.80, 2.16)
DOORS = ((-1, -1.10, -0.10),)  # which side wall, and from where to where along it. DOORS in src/game/house.ts agrees.
DOOR_H = 2.05
SUN = Vector((-2.2, -3.0, 4.4))  # same direction as the light in src/world/Kitchen.tsx
MAP_SPAN = 9.3
LIGHT_RANGE = 1.6  # brightest light the 8-bit images can hold

boxes = []
dice = random.Random(7)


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


# --- the room --------------------------------------------------------------------------------------

def build_floor():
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


def build_walls():
    x0, x1, z0, z1 = WINDOW
    y = HALF_D

    def wall(a, b, low, high):
        return sheet("plaster", [(a, y, low), (b, y, low), (b, y, high), (a, y, high)])

    parts = [wall(-HALF_W, -2.2, 0, WALL_H), wall(-2.2, x0, 1.5, WALL_H), wall(x1, HALF_W, 1.5, WALL_H), wall(x0, x1, z1, WALL_H)]
    parts += side_walls()
    tiles = []
    for row in range(6):
        for column in range(52):
            u, v = -2.2 + column * 0.1, TOP + row * 0.1
            if x0 - 0.01 < u < x1 - 0.01 and v > z0 - 0.01:
                continue
            paint = "cobalt" if row == 5 else f"tile{dice.choice((1, 1, 2, 3))}"
            tiles.append((paint, u, u + 0.1, v, v + 0.1))
    parts += studs(tiles, lambda u, v, d: (u, y - 0.008 + d * 2, v), 0.0035)
    return node("walls", parts + capping())


def beside_doors(side, start, end):
    """The stretches of a side wall that no door takes up."""
    stretches = []
    for _, y0, y1 in sorted(door for door in DOORS if door[0] == side):
        stretches.append((start, y0))
        start = y1
    return stretches + [(start, end)]


def side_walls():
    parts = []
    for side in (-1, 1):
        x = side * HALF_W

        def wall(a, b, low, high):
            near, far = (a, b) if side < 0 else (b, a)
            parts.append(sheet("plaster", [(x, near, low), (x, far, low), (x, far, high), (x, near, high)]))

        for a, b in beside_doors(side, -HALF_D, HALF_D):
            wall(a, b, 0, WALL_H)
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


def build_outside():
    """What the window shows. Drawn without lighting, like a painted backdrop."""
    parts = [sheet("sky", [(-3.2, 3.7, 0.7), (1.2, 3.7, 0.7), (1.2, 3.7, 2.5), (-3.2, 3.7, 2.5)])]

    def hill(paint, y, base, height, start):
        top = [(x, y, base + height * math.sin(start + (x + 3.2) * 1.5)) for x in (-3.2 + 4.4 * i / 32 for i in range(33))]
        return sheet(paint, [(-3.2, y, 0.7), (1.2, y, 0.7)] + top[::-1])

    def disc(paint, x, y, z, rx, rz):
        return sheet(paint, [(x + rx * math.cos(a), y, z + rz * math.sin(a)) for a in (math.tau * i / 28 for i in range(28))])

    puffs = ((-1.72, 1.78, 0.09), (-1.58, 1.81, 0.13), (-1.42, 1.78, 0.09), (-0.62, 1.86, 0.07), (-0.50, 1.88, 0.09))
    for i, (x, z, r) in enumerate(puffs):
        parts.append(disc("cloud", x, 3.68 + i * 0.004, z, r * 1.3, r * 0.75))
    parts.append(hill("hillFar", 3.62, 1.45, 0.11, 0.3))
    for x, z in ((-1.25, 1.57), (-1.12, 1.52), (-0.35, 1.50)):
        parts.append(sheet("soil", [(x - 0.012, 3.57, z - 0.2), (x + 0.012, 3.57, z - 0.2), (x + 0.012, 3.57, z), (x - 0.012, 3.57, z)]))
        parts.append(disc("leafDark", x, 3.56, z + 0.05, 0.075, 0.11))
    parts.append(hill("hillNear", 3.5, 1.27, 0.08, 2.1))
    return node("outside", parts)


# --- cabinets --------------------------------------------------------------------------------------

def panel_front(x0, x1, z0, z1, rail=0.055):
    """A framed cabinet door."""
    y0, y1 = FRONT - 0.02, FRONT
    inner = board("sage", x0 + rail - 0.005, x1 - rail + 0.005, y0 + 0.009, y1, z0 + rail - 0.005, z1 - rail + 0.005, 0)
    return [
        inner,
        board("sage", x0, x0 + rail, y0, y1, z0, z1, 0.003),
        board("sage", x1 - rail, x1, y0, y1, z0, z1, 0.003),
        board("sage", x0 + rail, x1 - rail, y0, y1, z0, z0 + rail, 0.003),
        board("sage", x0 + rail, x1 - rail, y0, y1, z1 - rail, z1, 0.003),
    ]


def knob(x, z):
    return lathe("brass", [(0.007, 0), (0.006, 0.012), (0.014, 0.018), (0.016, 0.025), (0.012, 0.031), (0, 0.033)],
                 Matrix.Translation((x, FRONT - 0.02, z)) @ TO_FRONT, segments=16)


def pull(x, z, half=0.06, paint="brass", y=FRONT - 0.02):
    path = [(x - half, y, z), (x - half, y - 0.022, z), (x - half + 0.006, y - 0.028, z),
            (x + half - 0.006, y - 0.028, z), (x + half, y - 0.022, z), (x + half, y, z)]
    return tube(paint, path, 0.0055, sides=2)


def build_cabinets():
    gap = 0.0025
    parts = []

    def doors(x0, x1, count):
        w = (x1 - x0) / count
        for i in range(count):
            a, b = x0 + i * w + gap, x0 + (i + 1) * w - gap
            parts.extend(panel_front(a, b, 0.105, 0.855))
            left_handed = count == 2 and i == 0
            parts.append(knob(b - 0.028 if left_handed or count == 1 else a + 0.028, 0.76))

    def drawers(x0, x1):
        for z0, z1 in ((0.105, 0.375), (0.38, 0.65), (0.655, 0.855)):
            parts.extend(panel_front(x0 + gap, x1 - gap, z0, z1, 0.045))
            parts.append(pull((x0 + x1) / 2, (z0 + z1) / 2))

    for x0, x1 in ((-2.2, STOVE[0]), (STOVE[1], 2.98)):
        parts.append(board("sageDark", x0, x1, FRONT, 2.29, 0.10, 0.70, 0))
        parts.append(board("sageDark", x0, x1, FRONT, FRONT + 0.03, 0.70, 0.86, 0))
        parts.append(board("ink", x0, x1, FRONT + 0.06, FRONT + 0.08, 0.0, 0.10, 0))
    drawers(-2.2, -1.6)
    doors(-1.6, -0.4, 2)
    drawers(-0.4, 0.2)
    doors(0.2, STOVE[0], 2)
    drawers(STOVE[1], 2.32)
    doors(2.32, 2.98, 2)

    # Worktop: long staves, cut round the basin.
    depth = (HALF_D - (FRONT - 0.035)) / 5
    sx0, sx1, sy0, sy1 = SINK
    ys = [FRONT - 0.035 + i * depth for i in range(6)]
    for x0, x1 in ((-2.215, STOVE[0]), (STOVE[1], 2.99)):
        for i in range(5):
            y0, y1 = ys[i], ys[i + 1]
            cuts = [(x0, x1, y0, y1)]
            if x0 < sx0 and y1 > sy0 and y0 < sy1:
                cuts = [(x0, sx0, y0, y1), (sx1, x1, y0, y1)]
                if y0 < sy0:
                    cuts.append((sx0, sx1, y0, sy0))
                if y1 > sy1:
                    cuts.append((sx0, sx1, sy1, y1))
            paint = f"oak{(i * 2) % 3 + 1}"
            for a, b, c, d in cuts:
                parts.append(board(paint, a, b, c, d, 0.86, TOP, 0.0018))
    block(-2.215, STOVE[0], FRONT - 0.035, HALF_D, TOP)
    block(STOVE[1], HALF_W, FRONT - 0.035, HALF_D, TOP)
    return parts


def build_sink():
    x0, x1, y0, y1 = SINK
    low, lip = 0.70, TOP + 0.006
    parts = [
        board("cream", x0, x1, y0, y1, low - 0.012, low, 0),
        board("cream", x0 - 0.018, x0 + 0.008, y0 - 0.018, y1 + 0.018, low, lip, 0.004, 2),
        board("cream", x1 - 0.008, x1 + 0.018, y0 - 0.018, y1 + 0.018, low, lip, 0.004, 2),
        board("cream", x0, x1, y0 - 0.018, y0 + 0.008, low, lip, 0.004, 2),
        board("cream", x0, x1, y1 - 0.008, y1 + 0.018, low, lip, 0.004, 2),
    ]
    x = (x0 + x1) / 2
    parts.append(pot("steel", [(0.028, 0.0), (0.028, 0.003), (0.018, 0.004), (0, 0.001)], x, 1.98, low))
    neck = [(x, 2.225, TOP), (x, 2.225, TOP + 0.20)]
    neck += [(x, 2.225 - 0.085 + c, TOP + 0.20 + s) for c, s in arc((0, 0), 0.085, 0, 180, 12)]
    neck.append((x, 2.055, TOP + 0.16))
    parts.append(tube("brass", neck, 0.0115, sides=4))
    parts.append(pot("brass", [(0.026, 0), (0.026, 0.008), (0.016, 0.014), (0, 0.014)], x, 2.225, TOP))
    for side in (-1, 1):
        parts.append(pot("brass", [(0.020, 0), (0.020, 0.006), (0.010, 0.010), (0.010, 0.040), (0, 0.040)], x + side * 0.11, 2.225, TOP))
        parts.append(tube("cream", [(x + side * 0.11 - 0.035, 2.225, TOP + 0.046), (x + side * 0.11 + 0.035, 2.225, TOP + 0.046)], 0.009, sides=3))
    # Washing-up liquid, a brush in a mug, and a folded cloth over the edge.
    parts.append(pot("sageLight", [(0.028, 0), (0.030, 0.01), (0.030, 0.10), (0.012, 0.125), (0.012, 0.14), (0, 0.14)], -0.50, 2.18, TOP, 18))
    parts.append(pot("cream", [(0.014, 0.14), (0.014, 0.155), (0.006, 0.16), (0.006, 0.18), (0, 0.18)], -0.50, 2.18, TOP, 14))
    parts.append(board("linen", -1.52, -1.40, FRONT - 0.043, FRONT - 0.035, 0.70, 0.895, 0.003))
    parts.append(board("cobalt", -1.521, -1.399, FRONT - 0.044, FRONT - 0.034, 0.735, 0.75, 0.002))
    parts.append(board("linen", -1.52, -1.40, FRONT - 0.040, FRONT + 0.10, 0.90, 0.907, 0.003))
    return parts


def build_stove():
    x0, x1 = STOVE[0] + 0.004, STOVE[1] - 0.004
    mid, front = (x0 + x1) / 2, FRONT - 0.03
    parts = [
        slab("cobalt", x1 - x0, 0.80, 2.29 - front, 0.022, 0.012, (mid, (front + 2.29) / 2, 0.49), segments=4, edge_segments=3),
        board("steel", x0 - 0.002, x1 + 0.002, front - 0.012, 2.29, 0.885, 0.905, 0.005, 2),
        slab("steel", 0.56, 0.36, 0.012, 0.030, 0.004, (mid, front - 0.004, 0.45), segments=6, edge_segments=1),
        slab("glass", 0.50, 0.30, 0.012, 0.022, 0.003, (mid, front - 0.009, 0.45), segments=6, edge_segments=1),
        pull(mid, 0.69, 0.27, "steel", front),
        board("cobalt", x0 + 0.02, x1 - 0.02, front - 0.006, front + 0.01, 0.12, 0.22, 0.004),
        pull(mid, 0.185, 0.10, "steel", front - 0.006),
        board("steel", x0, x1, 2.255, 2.29, 0.90, 1.02, 0.006, 2),
    ]
    for leg in (x0 + 0.05, x1 - 0.05):
        parts.append(pot("ink", [(0.018, 0), (0.018, 0.1), (0, 0.1)], leg, front + 0.06, 0, 12))
    for i in range(5):
        x = x0 + 0.09 + i * (x1 - x0 - 0.18) / 4
        parts.append(lathe("cream", [(0.022, 0), (0.021, 0.020), (0.018, 0.024), (0, 0.024)],
                           Matrix.Translation((x, front, 0.81)) @ TO_FRONT, segments=18))
        parts.append(board("ink", x - 0.0022, x + 0.0022, front - 0.026, front - 0.022, 0.813, 0.829, 0))
    for x in (mid - 0.165, mid + 0.165):
        for y in (1.83, 2.10):
            parts.append(pot("ink", [(0.085, 0.0), (0.085, 0.004), (0.045, 0.006), (0.045, 0.016), (0.030, 0.020), (0, 0.020)], x, y, 0.905))
            for turn in range(4):
                a = math.pi / 4 + turn * math.pi / 2
                c, s = math.cos(a), math.sin(a)
                parts.append(tube("ink", [(x + 0.10 * c, y + 0.10 * s, 0.905), (x + 0.10 * c, y + 0.10 * s, 0.932), (x + 0.02 * c, y + 0.02 * s, 0.932)], 0.006, sides=1))
    block(STOVE[0], STOVE[1], front, HALF_D, 0.905)

    # Hood: a cream bell with an oak band.
    rings = [(1.72, 0.37, 0.24, 2.05), (1.80, 0.37, 0.24, 2.05), (1.90, 0.31, 0.20, 2.09), (2.05, 0.21, 0.15, 2.14),
             (2.25, 0.155, 0.12, 2.17), (WALL_H, 0.15, 0.12, 2.17)]
    parts.append(loft("trim", rings, 0.28, segments=36, place=Matrix.Translation((mid, 0, 0)), sharp=40))
    parts.append(loft("oak1", [(1.69, 0.382, 0.252, 2.05), (1.745, 0.382, 0.252, 2.05)], 0.24, segments=36, place=Matrix.Translation((mid, 0, 0))))
    block(mid - 0.37, mid + 0.37, 1.81, HALF_D, 2.0, 1.69, solid_box=False)

    # A butter-yellow kettle.
    kx, ky, kz = mid - 0.165, 1.83, 0.938
    parts.append(pot("butter", [(0, 0), (0.088, 0), (0.095, 0.012), (0.090, 0.060), (0.066, 0.108), (0.040, 0.124), (0, 0.128)], kx, ky, kz, 30))
    parts.append(pot("ink", [(0.008, 0.126), (0.008, 0.136), (0.015, 0.142), (0.014, 0.152), (0, 0.156)], kx, ky, kz, 14))
    parts.append(tube("butter", [(kx + 0.075, ky, kz + 0.045), (kx + 0.115, ky, kz + 0.075), (kx + 0.140, ky, kz + 0.115)], 0.013, sides=3))
    handle = [(kx + 0.085 * math.cos(a), ky, kz + 0.095 + 0.105 * math.sin(a)) for a in (math.radians(20 + 14 * i) for i in range(11))]
    parts.append(tube("oak2", handle, 0.0085, sides=3))
    return parts


def build_fridge():
    x0, x1, front = -2.94, -2.26, 1.62
    mid = (x0 + x1) / 2
    parts = [slab("cream", x1 - x0, 1.80, 2.28 - front, 0.10, 0.035, (mid, (front + 2.28) / 2 + 0.01, 0.95), segments=8, edge_segments=4)]
    for z0, z1 in ((0.075, 1.225), (1.24, 1.84)):
        parts.append(slab("cream", x1 - x0 - 0.012, z1 - z0, 0.06, 0.085 if z1 > 1.5 else 0.04, 0.022, (mid, front - 0.022, (z0 + z1) / 2), segments=7, edge_segments=4))
    for z0, z1 in ((0.88, 1.16), (1.30, 1.50)):
        x, y = x1 - 0.075, front - 0.052
        parts.append(tube("steel", [(x, y, z0), (x, y - 0.035, z0 + 0.02), (x, y - 0.035, z1 - 0.02), (x, y, z1)], 0.011, sides=3))
    parts.append(slab("brass", 0.13, 0.028, 0.008, 0.012, 0.002, (x0 + 0.13, front - 0.054, 1.74), segments=5, edge_segments=1))
    for x in (x0 + 0.08, x1 - 0.08):
        parts.append(pot("ink", [(0.022, 0), (0.022, 0.06), (0, 0.06)], x, front + 0.07, 0, 12))
    # June's notes.
    for paint, x, z, w, h, turn, magnet in (("paper", mid - 0.10, 1.02, 0.15, 0.19, 0.06, "cobalt"), ("butter", mid + 0.07, 0.86, 0.10, 0.10, -0.09, "ink")):
        place = Matrix.Translation((x, front - 0.0535, z)) @ Matrix.Rotation(turn, 4, "Y")
        note = sheet(paint, [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)])
        note.data.transform(place)
        parts.append(note)
        for i in range(int(h / 0.034) - 1):
            line = board("ink", -w * 0.36, w * (0.34 if i % 3 else 0.12), -0.0008, 0, h / 2 - 0.047 - i * 0.026, h / 2 - 0.044 - i * 0.026, 0)
            line.data.transform(place)
            parts.append(line)
        parts.append(lathe(magnet, [(0.013, 0), (0.013, 0.006), (0.010, 0.009), (0, 0.009)], place @ Matrix.Translation((0, 0, h / 2 - 0.016)) @ TO_FRONT, segments=16))
    # A basket on top.
    parts.append(pot("oak3", [(0, 0), (0.15, 0), (0.18, 0.10), (0.185, 0.115), (0.172, 0.115), (0.15, 0.02), (0, 0.02)], mid, 1.96, 1.85, 26))
    block(x0 - 0.06, x1 + 0.04, front - 0.06, HALF_D, 1.85)
    return parts


# --- things on walls and worktops ------------------------------------------------------------------

def build_window():
    x0, x1, z0, z1 = WINDOW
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


def build_herbs():
    parts = []
    for x, paint, leaves in ((-1.62, "cobalt", 13), (-0.42, "clay", 15)):
        parts += herb(x, 2.225, WINDOW[2] + 0.022, paint, leaves)
    return parts


def herb(x, y, z, paint, count):
    parts = [pot(paint, [(0, 0), (0.034, 0), (0.044, 0.068), (0.048, 0.070), (0.048, 0.084), (0.041, 0.084), (0.040, 0.074), (0, 0.074)], x, y, z, 20),
             pot("soil", [(0.040, 0.0745), (0, 0.078)], x, y, z, 14)]
    for i in range(count):
        a, r = i * 2.4, 0.014 + 0.036 * math.sqrt(i / count)
        parts.append(pebble("leaf" if i % 3 else "leafDark", (0.017, 0.021, 0.010), 1, rings=5, segments=8))
        parts[-1].data.transform(Matrix.Translation((x + r * math.cos(a), y + r * math.sin(a) * 0.8, z + 0.155 - r * 1.2 + 0.02 * dice.random())) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(0.7, 4, "X"))
    parts.append(pot("leafDark", [(0.018, 0.07), (0.034, 0.12), (0, 0.145)], x, y, z, 10))
    return parts


def bowl(paint, x, y, z, r, h):
    return pot(paint, [(0, 0), (r * 0.45, 0), (r * 0.5, h * 0.08), (r * 0.86, h * 0.55), (r, h), (r * 0.95, h), (r * 0.8, h * 0.55), (r * 0.4, h * 0.14), (0, h * 0.12)], x, y, z, 26)


def mug(paint, x, y, z, turn=0.0):
    ring = [(0.036 + 0.022 * math.cos(a), 0, 0.045 + 0.026 * math.sin(a)) for a in (math.radians(-100 + 20 * i) for i in range(11))]
    c, s = math.cos(turn), math.sin(turn)
    return [pot(paint, [(0, 0), (0.034, 0), (0.038, 0.006), (0.039, 0.085), (0.035, 0.086), (0.034, 0.012), (0, 0.010)], x, y, z, 22),
            tube(paint, [(x + px * c, y + px * s, z + pz) for px, _, pz in ring], 0.0055, sides=2)]


def jar(filling, x, y, z, r, h):
    return [pot(filling, [(0, 0), (r, 0), (r, h), (0, h)], x, y, z, 22),
            pot("oak1", [(r * 0.94, h), (r * 0.94, h + 0.018), (r * 0.86, h + 0.022), (0, h + 0.022)], x, y, z, 22),
            pot("paper", [(r + 0.0008, h * 0.3), (r + 0.0008, h * 0.62)], x, y, z, 22)]


def build_shelves():
    parts = []
    for z in (1.60, 1.96):
        parts.append(board("oak1", 1.86, 2.93, 2.06, 2.295, z - 0.028, z, 0.004))
        for x in (2.02, 2.77):
            parts.append(tube("brass", [(x, 2.285, z - 0.14), (x, 2.285, z - 0.034), (x, 2.10, z - 0.034)], 0.007, sides=2))
        block(1.86, 2.93, 2.06, 2.3, z, z - 0.03, solid_box=False)
    for i in range(4):
        parts.append(bowl(("cream", "sageLight", "cream", "cobalt")[i], 2.03, 2.17, 1.60 + i * 0.022, 0.085, 0.055))
    for i, paint in enumerate(("butter", "cream", "sageLight")):
        parts += mug(paint, 2.27 + i * 0.125, 2.16, 1.60, -1.1)
    for i in range(6):
        parts.append(pot("cream" if i % 2 else "tile2", [(0, 0), (0.05, 0), (0.095, 0.010), (0.095, 0.013), (0, 0.006)], 2.77, 2.17, 1.60 + i * 0.011, 28))
    for i, (filling, r, h) in enumerate((("oak3", 0.048, 0.15), ("linen", 0.055, 0.11), ("clay", 0.045, 0.17), ("leafDark", 0.05, 0.09))):
        parts += jar(filling, 1.97 + i * 0.145, 2.17, 1.96, r, h)
    parts += trailing_plant(2.72, 2.17, 1.96)
    return parts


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


def build_wall_things():
    parts = []
    # Rail of tools between the window and the hood.
    z, y = 1.72, 2.245
    parts.append(tube("brass", [(0.02, y, z), (0.76, y, z)], 0.0075, sides=3))
    for x in (0.05, 0.73):
        parts.append(tube("brass", [(x, y, z), (x, 2.298, z)], 0.006, sides=2))
    for x, paint, r in ((0.15, "ink", 0.075), (0.36, "cobalt", 0.090)):
        parts.append(lathe(paint, [(0, 0), (r * 0.85, 0), (r, 0.035), (r * 0.96, 0.036), (r * 0.8, 0.006), (0, 0.005)],
                           Matrix.Translation((x, y + 0.018, z - 0.20 - r)) @ TO_FRONT, segments=28))
        parts.append(board("oak2" if paint == "cobalt" else "ink", x - 0.009, x + 0.009, y - 0.006, y + 0.006, z - 0.205, z - 0.012, 0.003))
    for x, end in ((0.53, "steel"), (0.62, "oak3"), (0.69, "steel")):
        parts.append(tube(end, [(x, y, z - 0.012), (x, y, z - 0.24)], 0.005, sides=2))
        parts.append(pebble(end, (0.026, 0.010, 0.036), 0.9, (x, y, z - 0.265), rings=8, segments=14))
    # Clock.
    face = Matrix.Translation((-2.02, 2.297, 1.93)) @ TO_FRONT
    parts.append(lathe("cobalt", [(0.135, 0), (0.135, 0.022), (0.128, 0.030), (0.118, 0.030), (0.116, 0.014), (0, 0.014)], face, segments=36))
    parts.append(lathe("paper", [(0.117, 0.0145), (0, 0.0145)], face, segments=30))
    for i in range(12):
        a = i * math.pi / 6
        parts.append(lathe("ink", [(0.0065 if i % 3 == 0 else 0.0035, 0), (0, 0.001)], face @ Matrix.Translation((0.098 * math.sin(a), 0.098 * math.cos(a), 0.0148)), segments=10))
    for a, length in ((math.radians(300), 0.055), (math.radians(60), 0.082)):
        hand = board("ink", -0.004, 0.004, -0.010, length, 0.017, 0.019, 0)
        hand.data.transform(face @ Matrix.Rotation(-a, 4, "Z"))
        parts.append(hand)
    # Pictures on the side walls.
    for side, y0, z0, w, h, back, shape in ((1, 0.75, 1.42, 0.52, 0.66, "sageLight", "butter"), (1, 0.12, 1.55, 0.36, 0.44, "paper", "cobalt"), (-1, 0.55, 1.45, 0.50, 0.62, "paper", "sage")):
        place = Matrix.Translation((side * (HALF_W - 0.012), y0, z0 + h / 2)) @ Matrix.Rotation(side * math.pi / 2, 4, "Z").inverted()
        frame = [slab("oak2", w + 0.05, h + 0.05, 0.024, 0.006, 0.004, (0, 0, 0), segments=1, edge_segments=1),
                 board(back, -w / 2, w / 2, -0.0135, -0.010, -h / 2, h / 2, 0),
                 lathe(shape, [(w * 0.27, 0), (0, 0.0008)], Matrix.Translation((0, -0.0137, h * 0.06)) @ TO_FRONT, segments=30),
                 board("ink", -w * 0.27, w * 0.27, -0.0145, -0.0137, -h * 0.30, -h * 0.285, 0)]
        for ob in frame:
            ob.data.transform(place)
        parts += frame
    return parts


def build_worktop_things():
    parts = []
    # Toaster with two slices.
    x, y = 0.52, 2.06
    parts.append(slab("butter", 0.27, 0.165, 0.15, 0.045, 0.022, (x, y, TOP + 0.095), segments=7, edge_segments=4))
    parts.append(board("ink", x - 0.115, x + 0.115, y - 0.058, y + 0.058, TOP, TOP + 0.016, 0.003))
    for dy in (-0.032, 0.032):
        parts.append(board("ink", x - 0.095, x + 0.095, y + dy - 0.013, y + dy + 0.013, TOP + 0.172, TOP + 0.179, 0))
        parts.append(slab("oak3", 0.135, 0.12, 0.016, 0.028, 0.004, (x, y + dy, TOP + 0.165), segments=5, edge_segments=1))
    parts.append(board("ink", x + 0.133, x + 0.150, y - 0.016, y + 0.016, TOP + 0.11, TOP + 0.125, 0.003))
    # Boards leaning on the tiles.
    for bx, w, h, paint, lean in ((-0.02, 0.24, 0.34, "oak2", 0.17), (0.09, 0.19, 0.26, "plank3", 0.24)):
        piece = slab(paint, w, h, 0.018, 0.035, 0.005, (0, 0, h / 2), segments=5, edge_segments=2)
        piece.data.transform(Matrix.Translation((bx, 2.28 - math.sin(lean) * h - (0.02 if w < 0.2 else 0), TOP + 0.003)) @ Matrix.Rotation(-lean, 4, "X"))
        parts.append(piece)
    # Fruit bowl.
    parts.append(bowl("cream", 2.62, 2.0, TOP, 0.15, 0.085))
    for i, (fx, fy, fz, paint) in enumerate(((-0.05, -0.03, 0.075, "butter"), (0.05, -0.04, 0.078, "leaf"), (0.0, 0.05, 0.08, "butter"), (0.0, 0.0, 0.125, "leaf"))):
        parts.append(pebble(paint, (0.043, 0.043, 0.040), 1, (2.62 + fx, 2.0 + fy, TOP + fz), rings=10, segments=16))
    # Crock of wooden spoons.
    parts.append(pot("sageLight", [(0, 0), (0.052, 0), (0.056, 0.01), (0.056, 0.13), (0.050, 0.13), (0.050, 0.10), (0, 0.10)], 1.80, 2.13, TOP, 24))
    for i, (dx, dy, paint) in enumerate(((-0.05, 0.02, "oak1"), (0.045, 0.01, "oak3"), (0.0, 0.05, "plank3"), (0.01, -0.05, "oak2"))):
        tip = (1.80 + dx * 1.5, 2.13 + dy * 1.2, TOP + 0.27 + 0.015 * i)
        parts.append(tube(paint, [(1.80 - dx * 0.4, 2.13 - dy * 0.4, TOP + 0.10), tip], 0.0055, sides=2))
        parts.append(pebble(paint, (0.024, 0.008, 0.034), 1, tip, rings=7, segments=12))
    # Coffee pot and a mug by the sink.
    parts.append(pot("steel", [(0, 0), (0.052, 0), (0.040, 0.085), (0.038, 0.09), (0.050, 0.17), (0.036, 0.182), (0, 0.19)], -1.90, 2.08, TOP, 8))
    parts.append(pebble("ink", (0.010, 0.010, 0.012), 1, (-1.90, 2.08, TOP + 0.20), rings=6, segments=10))
    parts.append(tube("ink", [(-1.862, 2.08, TOP + 0.155), (-1.815, 2.08, TOP + 0.15), (-1.825, 2.08, TOP + 0.05)], 0.008, sides=2))
    parts += mug("cobalt", -2.04, 1.94, TOP, 2.4)
    return parts


# --- furniture on the floor ------------------------------------------------------------------------

TABLE = (1.95, -1.10)


def build_table():
    x, y = TABLE
    parts = [pot("oak1", [(0, 0.712), (0.44, 0.712), (0.50, 0.722), (0.515, 0.735), (0.512, 0.748), (0.50, 0.753), (0, 0.753)], x, y, 0, 56),
             pot("cream", [(0, 0), (0.26, 0), (0.27, 0.012), (0.24, 0.03), (0.075, 0.06), (0.048, 0.12), (0.042, 0.40), (0.055, 0.62), (0.15, 0.70), (0.16, 0.712), (0, 0.712)], x, y, 0, 36)]
    block(x - 0.42, x + 0.42, y - 0.42, y + 0.42, 0.753)
    block(x - 0.5, x + 0.5, y - 0.5, y + 0.5, 0.755, 0.71, solid_box=False)
    # Cloth runner, a vase with three stems, and June's cup.
    parts.append(board("linen", x - 0.13, x + 0.13, y - 0.485, y + 0.485, 0.753, 0.757, 0.001))
    for dy in (-0.44, 0.44):
        parts.append(board("sage", x - 0.13, x + 0.13, y + dy - 0.012, y + dy + 0.012, 0.7571, 0.7578, 0))
    parts.append(pot("cobalt", [(0, 0), (0.036, 0), (0.052, 0.04), (0.046, 0.09), (0.022, 0.125), (0.026, 0.15), (0.021, 0.15), (0.017, 0.125), (0, 0.10)], x, y + 0.06, 0.757, 26))
    for dx, dy, h, paint in ((-0.06, 0.01, 0.32, "butter"), (0.05, 0.03, 0.29, "paper"), (0.0, -0.045, 0.35, "butter")):
        top = (x + dx, y + 0.06 + dy, 0.757 + h)
        parts.append(tube("leafDark", [(x, y + 0.06, 0.88), (x + dx * 0.5, y + 0.06 + dy * 0.4, 0.757 + h * 0.6), top], 0.0035, sides=1))
        for petal in range(7):
            a = petal * math.tau / 7
            parts.append(pebble(paint, (0.013, 0.017, 0.006), 1, rings=5, segments=8))
            parts[-1].data.transform(Matrix.Translation(top) @ Matrix.Rotation(0.6, 4, "X") @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0, 0.020, 0)))
        parts.append(pebble("oak2", (0.011, 0.011, 0.009), 1, top, rings=5, segments=9))
    parts += mug("cream", x - 0.27, y - 0.14, 0.753, 3.6)
    for side, turn in ((-1, 0.0), (1, math.pi)):
        parts += chair(x + side * 0.66, y, turn)
    return parts


def chair(x, y, turn):
    """Bentwood chair. Faces +x before turning."""
    parts = [loft("sage", [(0.440, 0.185, 0.190, 0), (0.448, 0.205, 0.210, 0), (0.462, 0.205, 0.210, 0), (0.470, 0.190, 0.195, 0)], 0.75, segments=32)]
    for sx, sy in ((1, 1), (1, -1)):
        parts.append(tube("oak1", [(sx * 0.145, sy * 0.15, 0.445), (sx * 0.185, sy * 0.185, 0.0)], 0.0135, sides=3))
    hoop = []
    for i in range(17):
        a = math.pi * i / 16
        hoop.append((-0.20 - 0.075 * math.sin(a), 0.17 * math.cos(a), 0.60 + 0.24 * math.sin(a) ** 0.7))
    back = [(-0.215, 0.185, 0.0), (-0.165, 0.165, 0.44)] + hoop + [(-0.165, -0.165, 0.44), (-0.215, -0.185, 0.0)]
    parts.append(tube("oak1", back, 0.0135, sides=3))
    parts.append(tube("oak1", [(-0.245, 0.150, 0.70), (-0.265, 0.0, 0.70), (-0.245, -0.150, 0.70)], 0.011, sides=2))
    for sy in (-1, 1):
        parts.append(tube("oak1", [(0.166, sy * 0.169, 0.21), (-0.19, sy * 0.174, 0.21)], 0.0085, sides=2))
    place = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, "Z")
    for part in parts:
        part.data.transform(place)
    block(x - 0.20, x + 0.20, y - 0.20, y + 0.20, 0.47)
    return parts


def build_floor_things():
    parts = []
    # Striped runner in front of the sink.
    x0, x1, y0, y1 = -1.80, -0.20, 0.72, 1.36
    parts.append(board("linen", x0, x1, y0, y1, 0, 0.009, 0.003))
    for i, at in enumerate((0.10, 0.18, 0.26)):
        for x in (x0 + at, x1 - at):
            parts.append(board("sage" if i != 1 else "cobalt", x - 0.018, x + 0.018, y0 + 0.002, y1 - 0.002, 0.008, 0.0098, 0))
    for end in (x0, x1):
        for i in range(20):
            y = y0 + 0.016 + i * (y1 - y0 - 0.032) / 19
            reach = 0.032 if end == x1 else -0.032
            parts.append(tube("linen", [(end, y, 0.004), (end + reach, y + 0.004, 0.003)], 0.003, sides=1))
    # Big plant in the left front corner.
    x, y = -2.52, -1.72
    parts.append(pot("sageLight", [(0, 0), (0.15, 0), (0.165, 0.02), (0.20, 0.30), (0.205, 0.33), (0.185, 0.33), (0.18, 0.29), (0, 0.29)], x, y, 0.06, 36))
    parts.append(pot("soil", [(0.182, 0.292), (0, 0.30)], x, y, 0.06, 20))
    for a in (0.6, 2.2, 3.8, 5.3):
        parts.append(tube("oak2", [(x + 0.13 * math.cos(a), y + 0.13 * math.sin(a), 0.07), (x + 0.16 * math.cos(a), y + 0.16 * math.sin(a), 0.0)], 0.013, sides=2))
    for i in range(13):
        a = i * 2.4 + 0.4
        t = i / 12
        reach, height = 0.34 - 0.20 * t, 0.62 + 0.62 * t
        tip = Vector((x + reach * math.cos(a), y + reach * math.sin(a), height))
        parts.append(tube("leafDark", [(x, y, 0.33), (x + reach * 0.35 * math.cos(a), y + reach * 0.35 * math.sin(a), 0.33 + (height - 0.33) * 0.65), tip], 0.0065, sides=1))
        parts.append(big_leaf("leaf" if i % 3 else "leafDark", tip, a, 0.17 + 0.03 * (i % 2), 0.55 + 0.25 * (1 - t)))
    block(x - 0.20, x + 0.20, y - 0.20, y + 0.20, 1.1)
    # Crumb's bowls, on a mat by the left wall.
    parts.append(slab("sage", 0.30, 0.52, 0.008, 0.05, 0.002, (0, 0, 0), segments=6, edge_segments=1))
    parts[-1].data.transform(Matrix.Translation((-2.74, 0.42, 0.004)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    for by, paint, fill in ((0.30, "cobalt", "oak2"), (0.54, "cream", "sky")):
        parts.append(pot(paint, [(0, 0), (0.085, 0), (0.070, 0.045), (0.064, 0.045), (0.060, 0.03), (0, 0.03)], -2.74, by, 0.008, 28))
        parts.append(pot(fill, [(0.062, 0.034), (0, 0.037)], -2.74, by, 0.008, 20))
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


def start():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for paint in PALETTE:
        make_paint({**paint, "coat": 0})


def build():
    start()
    build_floor()
    build_walls()
    build_outside()
    parts = (build_cabinets() + build_sink() + build_stove() + build_fridge() + build_window() + build_herbs() + build_shelves()
             + build_wall_things() + build_door_frames() + build_skirting(1.70) + build_worktop_things() + build_table() + build_floor_things())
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


def run(arguments):
    if arguments[0] == "export":
        export(int(arguments[1]) if len(arguments) > 1 else 160)
    else:
        picture(int(arguments[1]) if len(arguments) > 1 else 1600, int(arguments[2]) if len(arguments) > 2 else 96)


if __name__ == "__main__":
    build()
    run(sys.argv[sys.argv.index("--") + 1:])
