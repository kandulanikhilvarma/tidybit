"""Builds the bathroom before June has unpacked it: tiles, light, and things in boxes and under a sheet.

  blender -b --factory-startup -P art/blender/bathroom.py -- export [bake samples]
  blender -b --factory-startup -P art/blender/bathroom.py -- picture [width] [samples]

What those two write is in room.py.
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
from room import (  # noqa: E402
    HALF_D, back_wall, begin, block, board, build_door_frames, build_outside, build_skirting, build_window, capping, dice, furnish,
    pot, run, side_walls, studs,
)
from shapes import node, tube  # noqa: E402

HALF_W = 2.2
WINDOW = (-0.75, 0.25, 1.40, 2.15)
DOORS = ((1, -1.10, -0.10),)
TILED = 8  # rows of 15 cm on the back wall


def tiled_wall():
    size = 0.15
    columns = round(2 * HALF_W / size)
    across = 2 * HALF_W / columns
    tiles = [("cobalt" if row == TILED - 1 else f"tile{dice.choice((1, 1, 2, 3))}",
              -HALF_W + i * across, -HALF_W + (i + 1) * across, row * size, (row + 1) * size) for row in range(TILED) for i in range(columns)]
    return back_wall([WINDOW], TILED * size) + studs(tiles, lambda u, v, d: (u, HALF_D - 0.008 + d * 2, v), 0.0035)


def tile_floor():
    w, d = HALF_W, HALF_D
    across, along = round(2 * w / 0.3), round(2 * d / 0.3)
    u, v = 2 * w / across, 2 * d / along
    tiles = [("sageLight" if (i + j) % 2 else f"tile{dice.choice((1, 2))}", -w + i * u, -w + (i + 1) * u, -d + j * v, -d + (j + 1) * v)
             for i in range(across) for j in range(along)]
    return node("floor", studs(tiles, lambda a, b, c: (a, b, -c), 0.003))


def carton(x, y, w, d, h, turn=0.0):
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
    place = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, "Z")
    for ob in parts:
        ob.data.transform(place)
    half_x = (abs(math.cos(turn)) * w + abs(math.sin(turn)) * d) / 2
    half_y = (abs(math.sin(turn)) * w + abs(math.cos(turn)) * d) / 2
    block(x - half_x, x + half_x, y - half_y, y + half_y, round(h, 3))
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


def build_things():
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


if __name__ == "__main__":
    begin("bathroom", DOORS, HALF_W)
    build_outside()
    tile_floor()
    node("walls", tiled_wall() + side_walls() + capping())
    furnish(build_things() + build_window(*WINDOW) + build_door_frames() + build_skirting())
    run()
