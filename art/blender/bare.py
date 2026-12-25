"""Builds a room that June has not moved into yet: walls, light, and things still packed.

  blender -b --factory-startup -P art/blender/bare.py -- living export [bake samples]
  blender -b --factory-startup -P art/blender/bare.py -- bathroom picture [width] [samples]

Each room gets a script of its own when it is furnished, and leaves this one.
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitchen as house  # noqa: E402
from kitchen import block, board, pot, sheet, studs  # noqa: E402
from shapes import TO_FRONT, lathe, node, slab, tube  # noqa: E402


def back_wall(tiled=0):
    """The wall with the window, tiled up to `tiled` rows of 15 cm."""
    x0, x1, z0, z1 = house.WINDOW
    w, y, h = house.HALF_W, house.HALF_D, house.WALL_H

    def wall(a, b, low, high):
        return sheet("plaster", [(a, y, low), (b, y, low), (b, y, high), (a, y, high)])

    size = 0.15
    top = tiled * size
    parts = [wall(-w, x0, top, h), wall(x1, w, top, h), wall(x0, x1, z1, h)]
    if z0 > top:
        parts.append(wall(x0, x1, top, z0))
    columns = round(2 * w / size)
    size_u = 2 * w / columns
    tiles = [("cobalt" if row == tiled - 1 else f"tile{house.dice.choice((1, 1, 2, 3))}",
              -w + i * size_u, -w + (i + 1) * size_u, row * size, (row + 1) * size) for row in range(tiled) for i in range(columns)]
    return parts + studs(tiles, lambda u, v, d: (u, y - 0.008 + d * 2, v), 0.0035)


def tile_floor():
    w, d = house.HALF_W, house.HALF_D
    across, along = round(2 * w / 0.3), round(2 * d / 0.3)
    u, v = 2 * w / across, 2 * d / along
    tiles = [("sageLight" if (i + j) % 2 else f"tile{house.dice.choice((1, 2))}", -w + i * u, -w + (i + 1) * u, -d + j * v, -d + (j + 1) * v)
             for i in range(across) for j in range(along)]
    return node("floor", studs(tiles, lambda a, b, c: (a, b, -c), 0.003))


def carton(x, y, w, d, h, turn=0.0, z=0.0, solid=True):
    """A moving box: taped shut, with a label."""
    parts = [
        board("plank3", -w / 2, w / 2, -d / 2, d / 2, 0.001, h, 0.006, 2),
        board("oak2", -w / 2 + 0.01, w / 2 - 0.01, -0.003, 0.003, h - 0.001, h + 0.0012, 0),
        board("linen", -0.03, 0.03, -d / 2 - 0.0012, d / 2 + 0.0012, h - 0.09, h + 0.0022, 0),
        board("paper", -w * 0.36, -w * 0.10, -d / 2 - 0.0015, -d / 2, h * 0.30, h * 0.58, 0),
    ]
    for i, long in enumerate((0.20, 0.14)):
        level = h * (0.50 - i * 0.09)
        parts.append(board("ink", -w * 0.33, -w * (0.33 - long), -d / 2 - 0.0022, -d / 2 - 0.0015, level, level + 0.012, 0))
    place = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z")
    for ob in parts:
        ob.data.transform(place)
    if solid:
        half_x = (abs(math.cos(turn)) * w + abs(math.sin(turn)) * d) / 2
        half_y = (abs(math.sin(turn)) * w + abs(math.cos(turn)) * d) / 2
        block(x - half_x, x + half_x, y - half_y, y + half_y, round(z + h, 3))
    return parts


def dust_sheet(x, y, half_w, half_d, height, steps=(72, 40)):
    """Linen over something with a shape. `height(u, v)` is that shape, in metres from its middle."""
    nx, ny = steps
    spread = 0.12
    us, vs = np.linspace(-half_w - spread, half_w + spread, nx), np.linspace(-half_d - spread, half_d + spread, ny)
    tall = np.array([[height(u, v) if abs(u) < half_w and abs(v) < half_d else 0.0 for u in us] for v in vs])
    # Cloth hangs over an edge in a curve, and never sinks below what it lies on.
    for _ in range(5):
        pad = np.pad(tall, 1, mode="edge")
        tall = np.maximum(tall * 0.72, (pad[1:-1, :-2] + pad[1:-1, 2:] + pad[:-2, 1:-1] + pad[2:, 1:-1] + 2 * pad[1:-1, 1:-1]) / 6)
    points = []
    for j, v in enumerate(vs):
        for i, u in enumerate(us):
            z = tall[j, i]
            hang = min(max((abs(u) - half_w + 0.05) / 0.17, (abs(v) - half_d + 0.05) / 0.17, 0), 1)
            fold = 0.022 * hang * math.sin(u * 23 + v * 19 + 1.3 * math.sin(u * 7))
            crease = 0.004 * math.sin(u * 9 + v * 13) * math.sin(v * 7 - u * 3)
            out = 1 + fold
            points.append((x + u * out, y + v * out, max(z + crease * (1 - hang), 0.006 + 0.004 * math.sin(u * 31 + v * 17))))
    faces = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)]
    mesh = bpy.data.meshes.new("linen")
    mesh.from_pydata(points, [], faces)
    mesh.materials.append(bpy.data.materials["linen"])
    mesh.shade_smooth()
    ob = bpy.data.objects.new("linen", mesh)
    bpy.context.scene.collection.objects.link(ob)
    block(round(x - half_w, 3), round(x + half_w, 3), round(y - half_d, 3), round(y + half_d, 3), round(float(tall.max()), 3))
    return [ob]


def rolled_rug(x0, x1, y, r):
    parts = []
    turn = Matrix.Rotation(math.pi / 2, 4, "Y")
    bands = [("sage", 0, 0.10), ("linen", 0.10, 0.16), ("cobalt", 0.16, 0.20), ("linen", 0.20, 0.80), ("cobalt", 0.80, 0.84), ("linen", 0.84, 0.90), ("sage", 0.90, 1)]
    for paint, a, b in bands:
        low, high = (x1 - x0) * a, (x1 - x0) * b
        profile = [(r, low), (r, high)]
        if a == 0:
            profile = [(0, 0.004), (r - 0.012, 0), *profile]
        if b == 1:
            profile = [*profile, (r - 0.012, high), (0, high - 0.004)]
        parts.append(lathe(paint, profile, Matrix.Translation((x0, y, r)) @ turn, segments=28, sharp=60))
    for end, out in ((x0, -0.001), (x1, 0.001)):
        path = [(end + out, y + (0.02 + (r - 0.03) * i / 40) * math.cos(i * 0.47), r + (0.02 + (r - 0.03) * i / 40) * math.sin(i * 0.47)) for i in range(41)]
        parts.append(tube("sageDark", path, 0.003, sides=1))
    for at in (0.3, 0.7):
        x = x0 + (x1 - x0) * at
        parts.append(lathe("oak2", [(r + 0.001, -0.008), (r + 0.005, 0), (r + 0.001, 0.008)], Matrix.Translation((x, y, r)) @ turn, segments=28))
    block(x0, x1, y - r, y + r, 2 * r)
    return parts


def floor_lamp(x, y):
    block(x - 0.15, x + 0.15, y - 0.15, y + 0.15, 1.6)
    return [
        pot("ink", [(0, 0), (0.15, 0), (0.15, 0.012), (0.13, 0.022), (0.012, 0.03), (0, 0.03)], x, y, 0.001, 32),
        tube("brass", [(x, y, 0.02), (x, y, 1.40)], 0.009, sides=3),
        pot("butter", [(0.20, 1.30), (0.145, 1.60), (0.141, 1.60), (0.196, 1.30)], x, y, 0, 36),
    ]


def leaning_picture(x, z_foot, w, h, shape):
    lean = Matrix.Translation((x, house.HALF_D - 0.13, z_foot + h / 2 + 0.03)) @ Matrix.Rotation(-0.13, 4, "X")
    parts = [slab("oak2", w + 0.05, h + 0.05, 0.024, 0.006, 0.004, (0, 0, 0), segments=1, edge_segments=1),
             board("paper", -w / 2, w / 2, -0.0135, -0.010, -h / 2, h / 2, 0),
             lathe(shape, [(w * 0.27, 0), (0, 0.0008)], Matrix.Translation((0, -0.0137, h * 0.06)) @ TO_FRONT, segments=30),
             board("ink", -w * 0.27, w * 0.27, -0.0145, -0.0137, -h * 0.30, -h * 0.285, 0)]
    for ob in parts:
        ob.data.transform(lean)
    return parts


def living():
    house.build_floor()
    node("walls", back_wall() + house.side_walls() + house.capping())

    def sofa(u, v):
        if abs(u) > 0.84:
            return 0.62
        return 0.86 if v > 0.18 else 0.45

    return (dust_sheet(1.05, 1.72, 1.05, 0.44, sofa) + rolled_rug(-1.95, -0.30, 2.10, 0.11) + floor_lamp(2.62, 1.75)
            + leaning_picture(-2.42, 0, 0.62, 0.78, "cobalt")
            + carton(-2.35, 0.92, 0.56, 0.44, 0.40, 0.12) + carton(-2.38, 0.94, 0.42, 0.34, 0.28, -0.22, 0.401, False)
            + carton(-1.62, 1.18, 0.44, 0.40, 0.34, -0.35))


def bathroom():
    tile_floor()
    node("walls", back_wall(8) + house.side_walls() + house.capping())

    def tub(u, v):
        rim = (u / 0.84) ** 4 + (v / 0.40) ** 4
        return 0.0 if rim > 1 else 0.58 if rim > 0.55 else 0.50

    parts = dust_sheet(-1.15, 1.72, 0.86, 0.42, tub)
    # Three towels, folded.
    parts += carton(1.55, 1.66, 0.52, 0.44, 0.42, -0.08)
    for i, paint in enumerate(("cobalt", "linen", "sageLight")):
        parts.append(board(paint, 1.38 + i * 0.012, 1.72 - i * 0.010, 1.54, 1.78, 0.424 + i * 0.052, 0.474 + i * 0.052, 0.020, 3))
    x, y = 0.62, 1.86
    parts += [pot("steel", [(0, 0), (0.105, 0), (0.14, 0.24), (0.146, 0.246), (0.134, 0.24), (0.10, 0.012), (0, 0.012)], x, y, 0.001, 32),
              tube("oak2", [(x - 0.05, y - 0.02, 0.05), (x + 0.10, y + 0.34, 1.18)], 0.011, sides=3)]
    block(x - 0.14, x + 0.14, y - 0.14, y + 0.14, 0.25)
    return parts + carton(-1.72, -1.55, 0.46, 0.40, 0.36, 0.25)


ROOMS = {
    "living": {"build": living, "HALF_W": 3.0, "WINDOW": (-1.9, -0.1, 0.9, 2.2), "DOORS": ((1, -1.10, -0.10), (-1, -1.10, -0.10))},
    "bathroom": {"build": bathroom, "HALF_W": 2.2, "WINDOW": (-0.75, 0.25, 1.40, 2.15), "DOORS": ((1, -1.10, -0.10),)},
}

arguments = sys.argv[sys.argv.index("--") + 1:]
room = ROOMS[arguments[0]]
house.NAME, house.HALF_W, house.WINDOW, house.DOORS = arguments[0], room["HALF_W"], room["WINDOW"], room["DOORS"]
house.start()
house.build_outside()
things = room["build"]()
house.drop_hidden(node("furniture", things + house.build_window() + house.build_door_frames() + house.build_skirting()))
house.run(arguments[1:])
