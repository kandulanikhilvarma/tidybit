"""Builds the living room: June's sofa, books and records, and the trumpet nobody has touched for a while.

  blender -b --factory-startup -P art/blender/living.py -- export [bake samples]
  blender -b --factory-startup -P art/blender/living.py -- picture [width] [samples]

What those two write is in room.py. The sofa stands between the windows and not under one, so Bit can get at
the glass. The strip between the two doors stays empty. Toys, loose cushions and things that can fall off a
shelf are not here: they move, so the chores bring them.
"""

import math
import sys
from pathlib import Path

import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from room import (  # noqa: E402
    HALF_D, HALF_W, back_wall, begin, beside_doors, block, board, build_door_frames, build_outside, build_skirting, build_window,
    capping, clock, dice, framed, furnish, on_side_wall, plank_floor, pot, run, side_walls, studs, trailing_plant,
)
from shapes import TO_FRONT, TO_SIDE, arc, lathe, loft, node, solid, tube  # noqa: E402

DOORS = ((1, -1.10, -0.10), (-1, -1.10, -0.10))
WINDOWS = ((-1.85, -0.97, 0.98, 2.20), (0.97, 1.85, 0.98, 2.20))
PANEL = 0.86  # top of the painted boards on the walls
SPINES = ("cobalt", "clay", "butter", "sage", "teal", "cream", "plum", "sageDark", "linen", "tealDark")


def moved(parts, place):
    for ob in parts:
        ob.data.transform(place)
    return parts


# --- walls -----------------------------------------------------------------------------------------

def panelling():
    """Painted boards up to the rail. Their faces lie flush with the plaster above, and only the grooves go deeper."""
    def boards(start, end):
        count = round((end - start) / 0.12)
        wide = (end - start) / count
        return [("sageLight", start + i * wide, start + (i + 1) * wide, 0, PANEL) for i in range(count)]

    parts = studs(boards(-HALF_W, HALF_W), lambda u, v, d: (u, HALF_D + d, v), 0.004)
    for start, end in beside_doors(-1, -HALF_D, HALF_D):
        parts += studs(boards(start, end), lambda u, v, d: (-HALF_W - d, u, v), 0.004)
    # Counted from back to front, so that these face the room too.
    for start, end in beside_doors(1, -HALF_D, HALF_D):
        parts += studs(boards(-end, -start), lambda u, v, d: (HALF_W + d, -u, v), 0.004)
    return parts


def rails():
    low, high = PANEL - 0.03, PANEL + 0.012
    parts = [board("trim", -HALF_W, HALF_W, HALF_D - 0.022, HALF_D, low, high, 0.004),
             board("trim", -HALF_W, HALF_W, HALF_D - 0.016, HALF_D, 0, 0.11, 0.004)]
    for side in (-1, 1):
        a, b = sorted((side * HALF_W, side * (HALF_W - 0.022)))
        before, behind = beside_doors(side, -HALF_D, HALF_D - 0.022)
        parts += [board("trim", a, b, before[0], before[1] - 0.07, low, high, 0.004), board("trim", a, b, behind[0] + 0.07, behind[1], low, high, 0.004)]
    return parts


# --- sofa and rug ----------------------------------------------------------------------------------

def cushion(paint, half_w, half_d, thick):
    """Lies flat with its underside at 0."""
    rings = ((0, 0.90, 0.88), (0.10, 0.97, 0.96), (0.35, 1, 1), (0.65, 1, 1), (0.86, 0.96, 0.95), (0.96, 0.86, 0.84), (1, 0.62, 0.58))
    return loft(paint, [(z * thick, half_w * w, half_d * d, 0) for z, w, d in rings], 0.24, segments=40, sharp=80)


def ribbon(paint, path, y0, y1, thick):
    """Cloth laid over a shape. The path is its underside, as (x, z)."""
    bm, rows = bmesh.new(), []
    for i, (x, z) in enumerate(path):
        along = (Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(i - 1, 0)])).normalized()
        ox, oz = x - along.y * thick, z + along.x * thick
        rows.append([bm.verts.new(p) for p in ((x, y0, z), (ox, y0, oz), (ox, y1, oz), (x, y1, z))])
    for low, high in zip(rows, rows[1:]):
        for i in range(4):
            bm.faces.new((low[i], low[(i + 1) % 4], high[(i + 1) % 4], high[i]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    return solid(bm, paint, sharp=60)


def build_sofa():
    half, front, back = 0.92, 1.36, 2.24
    parts = [board("teal", -half + 0.05, half - 0.05, front + 0.04, back - 0.04, 0.13, 0.31, 0.02, 3),
             board("teal", -half + 0.10, half - 0.10, back - 0.24, back, 0.14, 0.82, 0.07, 5)]
    upright = Matrix.Rotation(math.radians(78), 4, "X")
    for side in (-1, 1):
        a, b = sorted((side * half, side * (half - 0.17)))
        parts.append(board("teal", a, b, front, back - 0.02, 0.13, 0.62, 0.06, 5))
        for y in (front + 0.09, back - 0.09):
            parts.append(pot("oak2", [(0, 0), (0.016, 0), (0.026, 0.13), (0, 0.13)], side * (half - 0.10), y, 0, 14))
        x = side * 0.374
        parts += moved([cushion("teal", 0.372, 0.345, 0.17)], Matrix.Translation((x, front + 0.33, 0.30)))
        parts += moved([cushion("teal", 0.365, 0.235, 0.17)], Matrix.Translation((x, back - 0.20, 0.655)) @ upright)
        parts += moved([lathe("tealDark", [(0.016, 0), (0.012, 0.006), (0, 0.008)], segments=12)], Matrix.Translation((x, back - 0.366, 0.690)) @ upright)
    # A blanket over the right arm.
    a, b, top = half - 0.17, half, 0.62
    path = [(a - 0.004, 0.485), (a - 0.004, top - 0.05), *[(a + 0.055 + x, top - 0.055 + z) for x, z in arc((0, 0), 0.060, 170, 90, 5)],
            *[(b - 0.055 + x, top - 0.055 + z) for x, z in arc((0, 0), 0.060, 90, 10, 5)], (b + 0.006, top - 0.08), (b + 0.012, 0.36), (b + 0.016, 0.24)]
    stripes = ((1.46, 1.49, "linen"), (1.49, 1.53, "butter"), (1.53, 1.56, "linen"), (1.56, 1.76, "butter"), (1.76, 1.79, "linen"), (1.79, 1.83, "butter"), (1.83, 1.86, "linen"))
    parts += [ribbon(paint, path, y0, y1, 0.012) for y0, y1, paint in stripes]
    block(-half, half, front, back, 0.82)
    return parts


def build_rug():
    x0, x1, y0, y1 = -1.35, 1.35, -0.28, 1.16
    bands = (("sage", 0, 0.10), ("linen", 0.10, 0.16), ("cobalt", 0.16, 0.19), ("linen", 0.19, 0.81), ("cobalt", 0.81, 0.84), ("linen", 0.84, 0.90), ("sage", 0.90, 1))
    parts = [board(paint, x0 + a * (x1 - x0), x0 + b * (x1 - x0), y0, y1, 0, 0.008, 0) for paint, a, b in bands]
    # Three woven diamonds, each a smaller one on a larger one.
    for x in (-0.52, 0, 0.52):
        for paint, r, z in (("sage", 0.23, 0.0086), ("linen", 0.16, 0.0092), ("butter", 0.09, 0.0098)):
            parts.append(lathe(paint, [(r, 0), (0, 0)], Matrix.Translation((x, (y0 + y1) / 2, z)) @ Matrix.Diagonal((0.92, 1.9, 1, 1)), segments=4))
    for end, reach in ((x0, -0.04), (x1, 0.04)):
        for i in range(36):
            y = y0 + 0.018 + i * (y1 - y0 - 0.036) / 35
            parts.append(tube("linen", [(end, y, 0.004), (end + reach, y + 0.005 * math.sin(i * 2.1), 0.003)], 0.0032, sides=1))
    return parts


def build_pouffe(x, y):
    r, h = 0.25, 0.34
    parts = [pot("butter", [(0, 0), (r * 0.80, 0), (r * 0.94, 0.03), (r, 0.10), (r, 0.22), (r * 0.94, 0.30), (r * 0.80, h - 0.008), (r * 0.4, h), (0, h - 0.004)], x, y, 0.001, 36)]
    seam = ((0.03, h - 0.001), (r * 0.42, h + 0.001), (r * 0.80, h - 0.006), (r * 0.945, 0.302), (r + 0.001, 0.22), (r + 0.001, 0.10), (r * 0.945, 0.03))
    for i in range(8):
        a = i * math.tau / 8
        parts.append(tube("linen", [(x + s * math.cos(a), y + s * math.sin(a), z) for s, z in seam], 0.0035, sides=1))
    parts.append(pot("linen", [(0.026, h - 0.003), (0.020, h + 0.008), (0, h + 0.010)], x, y, 0, 16))
    block(x - 0.21, x + 0.21, y - 0.21, y + 0.21, h)
    return parts


# --- books and toys --------------------------------------------------------------------------------

def book(paint, wide, tall, deep):
    """Stands with its spine to the front and its left corner at 0."""
    parts = [board(paint, 0, wide, 0, deep, 0, tall, 0.002),
             board("paper", 0.003, wide - 0.003, 0.006, deep - 0.004, tall - 0.002, tall + 0.0004, 0)]
    if wide > 0.026:
        band = "butter" if paint in ("cobalt", "plum", "teal", "tealDark", "sageDark") else "ink"
        parts += [board(band, 0.003, wide - 0.003, -0.0007, 0, tall * at, tall * at + 0.010, 0) for at in (0.18, 0.74)]
    return parts


def book_row(x, end, front, z, tallest):
    """Books side by side from x to `end`, and one more that leans on them."""
    parts, last = [], None
    while x + (wide := dice.uniform(0.020, 0.046)) < end:
        last = dice.choice([paint for paint in SPINES if paint != last])
        parts += moved(book(last, wide, tallest * dice.uniform(0.70, 1), dice.uniform(0.15, 0.20)), Matrix.Translation((x, front + dice.uniform(0.005, 0.02), z)))
        x += wide + 0.001
    lean, tall = 0.20, tallest * 0.82
    leaning = book("cobalt" if last == "plum" else "plum", 0.030, tall, 0.17)
    return parts + moved(leaning, Matrix.Translation((x + math.sin(lean) * tall + 0.002, front + 0.01, z)) @ Matrix.Rotation(-lean, 4, "Y"))


def book_pile(x, y, z, books):
    parts = []
    for i, (paint, wide, deep, thick) in enumerate(books):
        flat = Matrix.Translation((-wide / 2, -deep / 2, thick)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
        parts += moved(book(paint, thick, wide, deep), Matrix.Translation((x, y, z)) @ Matrix.Rotation(0.10 * (-1) ** i, 4, "Z") @ flat)
        z += thick
    return parts


def build_bookcase():
    x0, x1, y0, y1, top = -2.94, -1.98, 1.97, 2.28, 1.98
    parts = [board("oak1", x0, x0 + 0.028, y0, y1, 0, top, 0.004), board("oak1", x1 - 0.028, x1, y0, y1, 0, top, 0.004),
             board("oak1", x0 - 0.012, x1 + 0.012, y0 - 0.014, y1, top, top + 0.030, 0.005, 2),
             board("sage", x0 + 0.02, x1 - 0.02, y1 - 0.016, y1 - 0.006, 0.05, top, 0), board("oak2", x0 + 0.028, x1 - 0.028, y0 + 0.02, y0 + 0.036, 0, 0.07, 0.002)]
    levels = (0.095, 0.500, 0.885, 1.250, 1.610)
    for z in levels:
        parts.append(board("oak1", x0 + 0.026, x1 - 0.026, y0 + 0.006, y1 - 0.01, z - 0.024, z, 0.003))
    # Every shelf has room left: books come home here, and small things will stand here to be dusted.
    left, right, front = x0 + 0.032, x1 - 0.032, y0 + 0.03
    parts += book_row(left, left + 0.42, front, levels[0], 0.32)
    parts += book_row(left, left + 0.30, front, levels[1], 0.29)
    parts += book_pile(right - 0.17, 2.12, levels[1], (("cobalt", 0.25, 0.18, 0.036), ("linen", 0.23, 0.17, 0.028), ("clay", 0.20, 0.15, 0.032)))
    parts += book_row(left + 0.46, right - 0.10, front, levels[2], 0.27)
    parts += book_row(left, left + 0.36, front, levels[3], 0.26)
    parts += book_pile(left + 0.16, 2.12, levels[4], (("sageDark", 0.24, 0.18, 0.034), ("butter", 0.21, 0.16, 0.030)))
    parts += book_row(left + 0.52, right - 0.10, front, levels[4], 0.25)
    parts += trailing_plant(x1 - 0.22, 2.13, top + 0.030)
    block(x0, x1, y0, HALF_D, top)
    return parts


def build_toy_box():
    """Where the toys go. Empty, and open at the top."""
    x0, x1, y0, y1, low, high = -2.92, -2.36, 0.46, 1.16, 0.045, 0.42
    parts = [board("oak3", x0 + 0.01, x1 - 0.01, y0 + 0.01, y1 - 0.01, low, low + 0.018, 0)]
    for i, paint in enumerate(("butter", "cream", "butter")):
        a = low + i * 0.125
        b = a + 0.117
        parts += [board(paint, x0, x0 + 0.018, y0, y1, a, b, 0.004), board(paint, x1 - 0.018, x1, y0, y1, a, b, 0.004),
                  board(paint, x0 + 0.018, x1 - 0.018, y0, y0 + 0.018, a, b, 0.004), board(paint, x0 + 0.018, x1 - 0.018, y1 - 0.018, y1, a, b, 0.004)]
    for x in (x0 + 0.034, x1 - 0.034):
        for y in (y0 + 0.034, y1 - 0.034):
            parts.append(board("oak2", x - 0.016, x + 0.016, y - 0.016, y + 0.016, low, high - 0.012, 0.002))
            parts.append(lathe("ink", [(0, -0.012), (0.020, -0.012), (0.022, 0), (0.020, 0.012), (0, 0.012)], Matrix.Translation((x, y, 0.0225)) @ TO_SIDE, segments=16))
    mid = (y0 + y1) / 2
    parts.append(tube("linen", [(x1 + out, mid + along, z) for out, along, z in ((0, -0.09, 0.335), (0.022, -0.06, 0.305), (0.028, 0, 0.292), (0.022, 0.06, 0.305), (0, 0.09, 0.335))], 0.009, sides=2))
    block(x0, x1, y0, y1, high)
    return parts


# --- June's corner ---------------------------------------------------------------------------------

def build_cabinet():
    """Records below; the player and the trumpet on top."""
    x0, x1, y0, y1, low, top, mid = 1.98, 2.94, 1.86, 2.28, 0.15, 0.66, 2.46
    parts = [board("oak1", x0, x1, y0, y1, top - 0.026, top, 0.005, 2), board("oak1", x0, x1, y0 + 0.004, y1, low, low + 0.024, 0.004),
             board("oak1", x0, x0 + 0.026, y0 + 0.004, y1, low, top, 0.004), board("oak1", x1 - 0.026, x1, y0 + 0.004, y1, low, top, 0.004),
             board("oak1", mid - 0.012, mid + 0.012, y0 + 0.008, y1, low, top - 0.02, 0.003), board("oak3", x0 + 0.02, x1 - 0.02, y1 - 0.02, y1 - 0.01, low, top, 0),
             board("sage", mid + 0.016, x1 - 0.030, y0 + 0.006, y0 + 0.024, low + 0.028, top - 0.030, 0.004),
             lathe("brass", [(0.007, 0), (0.006, 0.012), (0.014, 0.018), (0.016, 0.025), (0.012, 0.031), (0, 0.033)], Matrix.Translation((mid + 0.055, y0 + 0.006, 0.42)) @ TO_FRONT, segments=16)]
    for x in (x0 + 0.07, x1 - 0.07):
        for y in (y0 + 0.07, y1 - 0.07):
            parts.append(pot("oak2", [(0, 0), (0.012, 0), (0.021, low), (0, low)], x, y, 0, 12))
    # Records, a few of them pulled out a little.
    x = x0 + 0.032
    while x < mid - 0.075:
        wide, out = dice.uniform(0.007, 0.013), dice.choice((0, 0, 0.004, 0.018))
        parts.append(board(dice.choice((*SPINES, "ink", "oak3")), x, x + wide, y0 + 0.045 - out, y0 + 0.345 - out, low + 0.024, low + 0.336, 0.0015))
        x += wide + 0.0012
    block(x0, x1, y0, HALF_D, top)
    return parts + record_player(2.68, 2.05, top) + trumpet(2.17, 2.05, top)


def record_player(x, y, z):
    parts = [board("cream", x - 0.21, x + 0.21, y - 0.165, y + 0.165, z + 0.012, z + 0.085, 0.012, 3),
             board("oak2", x - 0.211, x + 0.211, y - 0.166, y + 0.166, z + 0.026, z + 0.042, 0.002)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(pot("ink", [(0, 0), (0.016, 0), (0.016, 0.013), (0, 0.013)], x + sx * 0.17, y + sy * 0.125, z, 12))
    px = x - 0.045
    parts += [pot("steel", [(0.146, 0.085), (0.148, 0.095), (0.144, 0.099), (0, 0.099)], px, y, z, 48),
              pot("ink", [(0.142, 0.0992), (0.143, 0.1015), (0.140, 0.1022), (0.052, 0.1022)], px, y, z, 48),
              pot("butter", [(0.052, 0.1022), (0.050, 0.1026), (0, 0.1026)], px, y, z, 30),
              pot("steel", [(0.0035, 0.102), (0.0035, 0.110), (0, 0.1115)], px, y, z, 10)]
    ax, ay = x + 0.165, y + 0.110
    parts += [pot("steel", [(0.026, 0.085), (0.026, 0.092), (0.013, 0.096), (0.012, 0.118), (0, 0.120)], ax, ay, z, 20),
              tube("steel", [(ax, ay + 0.028, z + 0.113), (ax, ay - 0.02, z + 0.113), (ax - 0.004, ay - 0.155, z + 0.112), (ax - 0.030, ay - 0.195, z + 0.109)], 0.0042, sides=2),
              board("ink", ax - 0.045, ax - 0.022, ay - 0.222, ay - 0.190, z + 0.1035, z + 0.114, 0.003),
              pot("brass", [(0.015, 0.085), (0.014, 0.097), (0, 0.098)], x + 0.165, y - 0.130, z, 16)]
    return parts


def trumpet(x, y, z):
    """Stands on its bell, over a peg. The long tubes go up and the valves lie across them."""
    lower, side = 0.088, -0.030
    r = lower / 2
    bell = ((0.0665, 0.002), (0.0675, 0), (0.0685, 0.002), (0.066, 0.005), (0.052, 0.016), (0.039, 0.036), (0.0285, 0.068), (0.0205, 0.112), (0.0145, 0.170), (0.0105, 0.250), (0.0085, 0.340))
    bow = [(r + px, 0, 0.420 + pz) for px, pz in arc((0, 0), r, 180, 0, 14)]
    slide = [(r + px, side, 0.112 + pz) for px, pz in arc((0, 0), r, 180, 360, 14)]
    parts = [lathe("brass", bell, segments=40, sharp=60), tube("brass", [(0, 0, 0.335), *bow, (lower, 0, 0.300)], 0.0082, sides=4),
             tube("brass", [(0, side, 0.500), *slide, (lower, side, 0.215)], 0.0072, sides=4)]
    for ring in ((0, side, 0.150), (lower, side, 0.150), (0, side, 0.455), (0, 0, 0.330), (lower, 0, 0.400)):
        parts.append(lathe("steel", [(0.0085, -0.007), (0.0108, -0.004), (0.0108, 0.004), (0.0085, 0.007)], Matrix.Translation(ring), segments=16))
    for i in range(3):
        at = Matrix.Translation((0, side / 2, 0.222 + i * 0.041)) @ TO_SIDE
        parts += [lathe("brass", [(0, -0.030), (0.015, -0.030), (0.019, -0.026), (0.019, -0.016), (0.0172, -0.014), (0.0172, 0.104), (0.019, 0.106), (0.019, 0.116), (0.014, 0.121), (0, 0.122)], at, segments=22),
                  lathe("steel", [(0.0045, -0.058), (0.0045, -0.028)], at, segments=10),
                  lathe("cream", [(0, -0.066), (0.010, -0.066), (0.0125, -0.063), (0.0125, -0.058), (0, -0.057)], at, segments=16)]
    # The short slides on the first and third valve, and two braces.
    for near, far in ((0.316, 0.362), (0.210, 0.138)):
        tip = far + math.copysign(0.011, far - near)
        parts.append(tube("brass", [(sx, side / 2, sz) for sx, sz in ((0.030, near), (0.030, far), (0.041, tip), (0.052, far), (0.052, near))], 0.0062, sides=3))
    parts += [tube("brass", [(0, 0, brace), (0, side, brace)], 0.004, sides=2) for brace in (0.385, 0.175)]
    parts.append(lathe("steel", [(0.0060, 0.480), (0.0068, 0.540), (0.0125, 0.556), (0.0145, 0.572), (0.0135, 0.577), (0.0100, 0.575), (0, 0.562)], Matrix.Translation((0, side, 0)), segments=22))
    moved(parts, Matrix.Translation((x, y, z + 0.030)) @ Matrix.Rotation(math.radians(-22), 4, "Z") @ Matrix.Diagonal((1.12, 1.12, 1.12, 1)))
    return parts + [
        pot("ink", [(0, 0), (0.100, 0), (0.104, 0.006), (0.100, 0.014), (0.060, 0.022), (0.044, 0.050), (0.016, 0.075), (0.010, 0.130), (0, 0.134)], x, y, z, 32),
        pot("brass", [(0.1045, 0.005), (0.1055, 0.007), (0.1045, 0.009)], x, y, z, 32)]


def build_music_stand(x, y, turn):
    """The tune that was up there when June stopped playing."""
    parts = []
    for i in range(3):
        a = i * math.tau / 3 + 0.5
        parts.append(tube("ink", [(out * math.cos(a), out * math.sin(a), z) for out, z in ((0, 0.26), (0.10, 0.16), (0.23, 0.010))], 0.0075, sides=2))
    parts += [tube("ink", [(0, 0, 0.12), (0, 0, 0.74)], 0.012, sides=3), tube("steel", [(0, 0, 0.72), (0, 0, 1.10)], 0.0075, sides=3),
              lathe("ink", [(0.012, 0.715), (0.019, 0.722), (0.019, 0.748), (0.012, 0.755)], segments=16)]
    desk = [board("ink", -0.25, 0.25, 0, 0.012, 0, 0.33, 0.004), board("ink", -0.25, 0.25, -0.050, 0.004, -0.010, 0.002, 0.003)]
    for sx, tilt in ((-0.112, 0.02), (0.112, -0.015)):
        page = [board("paper", -0.104, 0.104, -0.003, 0, 0.004, 0.296, 0)]
        for line in range(6):
            z = 0.045 + line * 0.040
            page.append(board("ink", -0.086, 0.086, -0.0036, -0.003, z, z + 0.0022, 0))
            for note in range(4):
                at = (-0.066 + note * 0.040 + 0.008 * ((note * 3 + line) % 3), -0.0034, z + 0.004 + 0.005 * ((note + line * 2) % 3))
                page.append(lathe("ink", [(0.0062, 0), (0, 0.0008)], Matrix.Translation(at) @ TO_FRONT, segments=8))
        desk += moved(page, Matrix.Translation((sx, 0, 0)) @ Matrix.Rotation(tilt, 4, "Y"))
    parts += moved(desk, Matrix.Translation((0, -0.02, 1.06)) @ Matrix.Rotation(math.radians(-20), 4, "X"))
    block(x - 0.16, x + 0.16, y - 0.16, y + 0.16, 1.36)
    return moved(parts, Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, "Z"))


def build_lamp(x, y):
    block(x - 0.15, x + 0.15, y - 0.15, y + 0.15, 1.72)
    return [pot("ink", [(0, 0), (0.15, 0), (0.15, 0.012), (0.13, 0.022), (0.012, 0.03), (0, 0.03)], x, y, 0.001, 32),
            tube("brass", [(x, y, 0.02), (x, y, 1.52)], 0.009, sides=3), pot("cream", [(0, 1.44), (0.030, 1.45), (0.042, 1.48), (0.030, 1.52), (0, 1.53)], x, y, 0, 18),
            pot("butter", [(0.196, 1.402), (0.200, 1.40), (0.145, 1.72), (0.141, 1.72), (0.196, 1.402)], x, y, 0, 40)]


def build_pictures():
    middle = Matrix.Translation((0, HALF_D - 0.012, 1.62))
    parts = framed(middle, 0.98, 0.74, "cobalt", "butter")
    # Its round shape grows into a record.
    for paint, r, out in (("ink", 0.225, 0.0148), ("butter", 0.085, 0.0156), ("cobalt", 0.018, 0.0164)):
        parts += moved([lathe(paint, [(r, 0), (0, 0.0006)], Matrix.Translation((0, -out, 0.74 * 0.06)) @ TO_FRONT, segments=36)], middle)
    for side, y, z, w, h, back, shape in ((-1, 0.58, 1.50, 0.40, 0.52, "paper", "teal"), (-1, 1.14, 1.62, 0.34, 0.42, "sageLight", "cream"),
                                          (1, 0.66, 1.60, 0.46, 0.58, "ink", "brass"), (1, 1.20, 1.46, 0.30, 0.38, "paper", "plum")):
        parts += framed(on_side_wall(side, y, z), w, h, back, shape)
    return parts + clock("teal", 2.46, 1.72)


def build():
    begin("living", DOORS)
    plank_floor()
    node("walls", back_wall(WINDOWS, PANEL) + side_walls(PANEL) + panelling() + capping())
    build_outside(-3.4, 3.4, puffs=((-1.72, 1.80, 0.09), (-1.58, 1.83, 0.13), (-1.42, 1.80, 0.09), (1.10, 1.92, 0.08), (1.24, 1.95, 0.11), (1.39, 1.92, 0.08)),
                  trees=((-1.60, 1.52), (1.62, 1.55), (1.76, 1.50)))
    parts = build_sofa() + build_rug() + build_pouffe(1.66, 0.62) + build_bookcase() + build_toy_box() + build_cabinet()
    parts += build_music_stand(2.56, 0.62, math.radians(-48)) + build_lamp(2.74, 1.60) + build_pictures()
    for window in WINDOWS:
        parts += build_window(*window)
    furnish(parts + build_door_frames() + build_skirting(2.284) + rails())


if __name__ == "__main__":
    build()
    run()
