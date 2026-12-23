"""Muebles y equipamiento. Cada pieza se dibuja en ejes locales (`Frame`): el muro queda en v = 0."""
import math

from shapes import Frame, blob, extrude_x, lathe, leaves

FLOOR = 0.02  # acabado de piso sobre la losa


def legs(f, material, u, v, top, radius=0.018, splay=0.0):
    """Cuatro patas centradas en el origen; `splay` las abre hacia el piso."""
    for a in (-1, 1):
        for b in (-1, 1):
            f.tube(material, (a * (u + splay), b * (v + splay), FLOOR), (a * u, b * v, top), radius * 0.8, radius)


def table_lamp(f, u, v, z):
    f.lathe("wood", u, v, [(0.05, z), (0.055, z + 0.02), (0.03, z + 0.07), (0.012, z + 0.2)], segments=12)
    f.lathe("lamp", u, v, [(0.11, z + 0.18), (0.08, z + 0.36)], segments=16)


def pendant(f, u, v, ceiling, z=1.75):
    f.tube("dark", (u, v, z + 0.2), (u, v, ceiling), 0.006, segments=5)
    f.lathe("dark", u, v, [(0.17, z), (0.15, z + 0.08), (0.05, z + 0.2), (0.02, z + 0.23)])
    f.lathe("lamp", u, v, [(0.15, z - 0.004), (0.15, z + 0.004)])


def plant(f, u, v, height=1.1, seed=1):
    f.lathe("sheet", u, v, [(0.12, FLOOR), (0.17, 0.3), (0.16, 0.34), (0.13, 0.34)])
    x, y, base = f.at(u, v)
    leaves(f.group, "leaf_dark", (x, y, base + 0.3), height * 0.36, height * 0.75, 11, seed)
    leaves(f.group, "leaf", (x, y, base + 0.32), height * 0.22, height * 0.95, 8, seed + 7)


def books(f, u, v, z, count, seed=0):
    colors = ("fabric", "linen", "dark", "sheet", "wood")
    for i in range(count):
        f.box(colors[(i * 3 + seed) % 5], u + i * 0.035, u + i * 0.035 + 0.03, v, v + 0.17, z, z + 0.2 + (i * 7 % 4) * 0.015)


def pillow(f, u, v, z, width=0.6, depth=0.4, material="sheet"):
    f.box(material, u - width / 2, u + width / 2, v, v + depth, z, z + 0.15, 0.07)


def bed(f, width, tables=True):
    half = width / 2
    f.box("linen", -half - 0.08, half + 0.08, 0.01, 0.1, 0.12, 1.1, 0.035)
    f.box("wood", -half - 0.04, half + 0.04, 0.1, 2.1, 0.14, 0.28, 0.02)
    for a in (-1, 1):
        for v in (0.25, 1.95):
            f.tube("dark", (a * (half - 0.1), v, FLOOR), (a * (half - 0.1), v, 0.15), 0.02)
    f.box("sheet", -half, half, 0.12, 2.06, 0.28, 0.5, 0.06)
    f.box("fabric", -half - 0.03, half + 0.03, 0.95, 2.1, 0.3, 0.55, 0.05)
    f.box("sheet", -half - 0.02, half + 0.02, 0.72, 1.0, 0.36, 0.57, 0.04)
    for u in ((-half / 2, half / 2) if width > 1.2 else (0,)):
        pillow(f, u, 0.16, 0.49, min(half * 0.92, 0.66) if width > 1.2 else 0.66)
    if width > 1.2:
        pillow(f, 0, 0.44, 0.5, 0.5, 0.26, "linen")
    if tables:
        for a in (-1, 1):
            u = a * (half + 0.34)
            f.box("wood", u - 0.22, u + 0.22, 0.02, 0.4, 0.2, 0.5, 0.012)
            f.box("dark", u - 0.03, u + 0.03, 0.4, 0.415, 0.38, 0.395)
            for b in (-0.18, 0.18):
                f.tube("dark", (u + b, 0.2, FLOOR), (u + b, 0.2, 0.2), 0.012)
            table_lamp(f, u, 0.2, 0.5)


def wardrobe(f, length, height=2.2):
    f.box("linen", -length / 2, length / 2, 0, 0.56, FLOOR, height)
    doors = max(2, round(length / 0.55))
    step = length / doors
    for i in range(doors):
        u = -length / 2 + i * step
        f.box("sheet", u + 0.006, u + step - 0.006, 0.56, 0.58, 0.08, height - 0.02, 0.006)
        handle = u + (step - 0.05 if i % 2 == 0 else 0.05)
        f.tube("dark", (handle, 0.6, 0.95), (handle, 0.6, 1.25), 0.008, segments=6)


def chair(f, material="fabric"):
    """Centrada en el origen; el respaldo queda en v negativo."""
    f.box(material, -0.22, 0.22, -0.2, 0.22, 0.43, 0.49, 0.025)
    f.box("wood", -0.21, 0.21, -0.25, -0.215, 0.6, 0.86, 0.015)
    for a in (-0.18, 0.18):
        f.tube("wood", (a * 1.08, -0.27, FLOOR), (a, -0.225, 0.84), 0.014, 0.012)
        f.tube("wood", (a * 1.12, 0.22, FLOOR), (a, 0.18, 0.44), 0.012, 0.016)


def office_chair(f):
    for i in range(5):
        a = 2 * math.pi * i / 5
        f.tube("dark", (0, 0, 0.12), (math.cos(a) * 0.27, math.sin(a) * 0.27, 0.06), 0.02, 0.014, 6)
    f.tube("metal", (0, 0, 0.1), (0, 0, 0.44), 0.022)
    f.box("fabric", -0.23, 0.23, -0.22, 0.23, 0.44, 0.52, 0.035)
    f.tube("dark", (0, 0.2, 0.46), (0, 0.27, 0.72), 0.018)
    f.box("fabric", -0.21, 0.21, 0.22, 0.28, 0.6, 1.0, 0.028)


def desk(f, length, depth=0.58, shelf=False):
    half = length / 2
    f.box("wood", -half, half, 0.01, depth, 0.72, 0.755, 0.01)
    for a in (-1, 1):
        for v in (0.06, depth - 0.05):
            f.tube("dark", (a * (half - 0.05), v, FLOOR), (a * (half - 0.05), v, 0.72), 0.014)
    # Portátil abierto.
    f.box("metal", -0.16, 0.16, 0.24, 0.46, 0.755, 0.772, 0.004)
    f.box("dark", -0.16, 0.16, 0.22, 0.235, 0.77, 0.99, 0.006)
    table_lamp(f, half - 0.16, 0.18, 0.755)
    books(f, -half + 0.08, 0.06, 0.755, 5, 2)
    if shelf:
        f.box("wood", -half, half, 0, 0.2, 1.4, 1.43)
        books(f, -half + 0.1, 0.02, 1.43, 8, 1)


def sofa(f, length=2.3):
    half = length / 2
    f.box("fabric", -half + 0.02, half - 0.02, 0.06, 0.88, 0.14, 0.34, 0.04)
    f.box("fabric", -half + 0.01, half - 0.01, 0.02, 0.2, 0.2, 0.78, 0.06)
    for a in (-1, 1):
        f.box("fabric", *sorted((a * half, a * (half - 0.18))), 0.04, 0.9, 0.19, 0.6, 0.06)
        u0, u1 = sorted((a * 0.005, a * (half - 0.185)))
        f.box("fabric", u0, u1, 0.2, 0.92, 0.33, 0.47, 0.05)
        f.box("fabric", u0, u1, 0.17, 0.36, 0.44, 0.84, 0.07)
        f.box("linen" if a > 0 else "sheet", *sorted((a * (half - 0.62), a * (half - 0.22))), 0.33, 0.47, 0.47, 0.83, 0.06)
        for v in (0.12, 0.82):
            f.tube("wood", (a * (half - 0.12), v, FLOOR), (a * (half - 0.1), v, 0.15), 0.014, 0.022)


def coffee_table(f, u, v):
    f.lathe("wood", u, v, [(0.42, 0.33), (0.43, 0.345), (0.42, 0.36)], segments=28)
    g = f.shift(u, v)
    legs(g, "dark", 0.2, 0.2, 0.33, 0.012, 0.06)
    g.lathe("sheet", 0.08, 0.05, [(0.05, 0.36), (0.08, 0.41), (0.065, 0.44)], segments=14)
    g.box("fabric", -0.25, -0.05, -0.12, 0.05, 0.36, 0.385)


def media_unit(f, length=1.8):
    half = length / 2
    f.box("wood", -half, half, 0.02, 0.42, 0.18, 0.5, 0.012)
    f.box("sheet", -half + 0.03, -0.01, 0.42, 0.432, 0.21, 0.47, 0.004)
    f.box("sheet", 0.01, half - 0.03, 0.42, 0.432, 0.21, 0.47, 0.004)
    for a in (-1, 1):
        f.tube("dark", (a * (half - 0.15), 0.22, FLOOR), (a * (half - 0.15), 0.22, 0.18), 0.014)
    f.box("dark", -0.65, 0.65, 0.02, 0.06, 0.78, 1.52, 0.012)
    books(f, half - 0.4, 0.1, 0.5, 6, 3)


def rug(f, u0, u1, v0, v1):
    f.box("linen", u0, u1, v0, v1, FLOOR, 0.036, 0.007)
    f.box("sheet", u0 + 0.1, u1 - 0.1, v0 + 0.1, v1 - 0.1, 0.03, 0.039)


def dining(f, ceiling, length=1.9, width=0.95, seats=3):
    """Mesa a lo largo de v, centrada en el origen."""
    f.box("wood", -width / 2, width / 2, -length / 2, length / 2, 0.71, 0.75, 0.018)
    legs(f, "wood", width / 2 - 0.12, length / 2 - 0.14, 0.72, 0.028, 0.03)
    f.lathe("sheet", 0, 0, [(0.05, 0.75), (0.07, 0.83), (0.03, 0.93), (0.04, 0.96)], segments=14)
    x, y, base = f.at(0, 0)
    leaves(f.group, "leaf", (x, y, base + 0.93), 0.16, 0.26, 7, 5, 0.04)
    step = length / seats
    for i in range(seats):
        v = -length / 2 + step * (i + 0.5)
        for a in (-1, 1):
            # Gira la silla para que mire a la mesa.
            spot = f.at(a * (width / 2 + 0.2), v)[:2]
            chair(Frame(f.group, spot, f.v, [-a * c for c in f.u], f.base))
    for v in (-length / 4, length / 4):
        pendant(f, 0, v, ceiling)


def tap(f, u, v, z):
    f.tube("metal", (u, v, z), (u, v, z + 0.2), 0.012)
    f.tube("metal", (u, v, z + 0.195), (u, v + 0.14, z + 0.185), 0.011)
    f.tube("metal", (u, v + 0.14, z + 0.19), (u, v + 0.14, z + 0.15), 0.01)


def fridge(f, u):
    f.box("metal", u - 0.34, u + 0.34, 0.02, 0.66, FLOOR, 1.85, 0.02)
    f.box("dark", u - 0.33, u + 0.33, 0.655, 0.663, 0.655, 0.665)
    for z0, z1 in ((0.75, 1.3), (0.35, 0.58)):
        f.tube("dark", (u - 0.27, 0.69, z0), (u - 0.27, 0.69, z1), 0.01, segments=6)


def kitchen_run(f, length, sink=-0.22, hob=0.22):
    half = length / 2
    f.box("dark", -half, half, 0.02, 0.52, FLOOR, 0.1)
    f.box("linen", -half, half, 0, 0.57, 0.1, 0.86)
    modules = max(2, round(length / 0.6))
    step = length / modules
    for i in range(modules):
        u = -half + i * step
        f.box("sheet", u + 0.005, u + step - 0.005, 0.57, 0.59, 0.12, 0.84, 0.005)
        f.box("dark", u + 0.06, u + step - 0.06, 0.59, 0.602, 0.79, 0.802)
    f.box("concrete", -half - 0.01, half + 0.01, 0, 0.62, 0.86, 0.9, 0.006)
    u = sink * length
    f.box("metal", u - 0.27, u + 0.27, 0.12, 0.5, 0.898, 0.904)
    f.box("dark", u - 0.23, u + 0.23, 0.16, 0.46, 0.903, 0.906)
    tap(f, u, 0.09, 0.9)
    u = hob * length
    f.box("dark", u - 0.29, u + 0.29, 0.07, 0.55, 0.9, 0.908, 0.003)
    for a in (-0.14, 0.14):
        for v in (0.19, 0.42):
            f.lathe("metal", u + a, v, [(0.075, 0.908), (0.075, 0.915)], segments=14)


def toilet(f, u):
    f.box("white", u - 0.19, u + 0.19, 0.01, 0.18, 0.38, 0.78, 0.03)
    f.lathe("white", u, 0.4, [(0.12, FLOOR), (0.12, 0.12), (0.19, 0.36), (0.2, 0.4)], 0.92, 1.25, 20)
    f.lathe("sheet", u, 0.4, [(0.2, 0.4), (0.205, 0.42), (0.18, 0.435)], 0.92, 1.25, 20)
    f.box("metal", u - 0.03, u + 0.03, 0.08, 0.12, 0.78, 0.787)


def vanity(f, u, width=0.6):
    half = width / 2
    f.box("wood", u - half, u + half, 0.01, 0.44, 0.42, 0.78, 0.01)
    f.box("sheet", u - half - 0.01, u + half + 0.01, 0, 0.46, 0.78, 0.81, 0.006)
    size = min(0.19, half - 0.03)
    f.lathe("white", u, 0.25, [(size * 0.6, 0.81), (size, 0.9), (size, 0.915), (size * 0.85, 0.915), (size * 0.55, 0.84), (0, 0.835)], 1, 0.85, 20)
    tap(f, u, 0.05, 0.81)
    f.box("mirror", u - half + 0.02, u + half - 0.02, 0.005, 0.025, 1.15, 1.9)


def shower(f, u0, u1, v0, v1):
    f.box("white", u0, u1, v0, v1, FLOOR, 0.07, 0.015)
    u, v = (u0 + u1) / 2, (v0 + v1) / 2
    f.lathe("metal", u, v, [(0.05, 0.07), (0.05, 0.074)], segments=12)
    f.tube("metal", (u0 + 0.05, v, 1.0), (u0 + 0.05, v, 2.1), 0.01)
    f.tube("metal", (u0 + 0.05, v, 2.1), (u0 + 0.35, v, 2.12), 0.01)
    f.lathe("metal", u0 + 0.35, v, [(0.1, 2.09), (0.1, 2.1), (0.02, 2.12)])


def washer(f, u):
    f.box("white", u - 0.3, u + 0.3, 0.02, 0.6, FLOOR, 0.86, 0.02)
    f.tube("metal", (u, 0.59, 0.44), (u, 0.62, 0.44), 0.19, segments=24)
    f.tube("car_glass", (u, 0.61, 0.44), (u, 0.632, 0.44), 0.15, segments=24)
    f.box("dark", u - 0.1, u + 0.26, 0.6, 0.606, 0.74, 0.81)


def waste_bin(f, u, material):
    f.lathe(material, u, 0.32, [(0.2, FLOOR), (0.24, 0.75)], segments=20)
    f.lathe("dark", u, 0.32, [(0.25, 0.75), (0.25, 0.79), (0.18, 0.86), (0, 0.88)], segments=20)


def car(group, cx, cy, base):
    """Hatchback de 4 m con el frente hacia la calle (y mínima)."""
    f = Frame(group, (cx, cy), (1, 0), (0, 1), base)
    body = [(cy - 1.98, base + 0.3), (cy - 2.02, base + 0.55), (cy - 1.9, base + 0.72), (cy - 0.95, base + 0.88),
            (cy + 1.8, base + 0.92), (cy + 1.98, base + 0.75), (cy + 1.98, base + 0.32), (cy + 1.8, base + 0.24), (cy - 1.8, base + 0.24)]
    cabin = [(cy - 1.02, base + 0.84), (cy - 0.3, base + 1.38), (cy + 1.1, base + 1.42), (cy + 1.86, base + 0.88)]
    roof = [(cy - 0.34, base + 1.37), (cy - 0.28, base + 1.42), (cy + 1.1, base + 1.46), (cy + 1.2, base + 1.4)]
    extrude_x(group, "car", body, cx - 0.86, cx + 0.86, 0.06, 0.07)
    extrude_x(group, "car_glass", cabin, cx - 0.8, cx + 0.8, 0.24, 0.03)
    extrude_x(group, "car", roof, cx - 0.67, cx + 0.67, 0, 0.02)
    for a in (-1, 1):
        for v in (-1.25, 1.25):
            f.tube("dark", (a * 0.68, v, 0.31), (a * 0.88, v, 0.31), 0.31, segments=24)
            f.tube("metal", (a * 0.87, v, 0.31), (a * 0.89, v, 0.31), 0.19, segments=16)
        f.box("lamp", *sorted((a * 0.5, a * 0.76)), -2.02, -1.93, 0.56, 0.67, 0.02)
        f.box("dark", *sorted((a * 0.84, a * 0.98)), -0.85, -0.72, 0.9, 1.0, 0.03)
    f.box("dark", -0.4, 0.4, -2.03, -1.95, 0.36, 0.48, 0.015)


def tree(group, x, y, height, seed=0):
    f = Frame(group, (x, y), (1, 0), (0, 1), 0)
    crown = height * 0.62
    f.tube("bark", (0, 0, 0), (0.04, 0.02, crown), 0.055, 0.03)
    for i, (dx, dy, dz, r) in enumerate(((0, 0, 0.15, 0.6), (0.38, 0.12, -0.1, 0.42), (-0.34, 0.2, -0.05, 0.44),
                                         (0.05, -0.36, -0.12, 0.42), (0.05, 0.05, 0.55, 0.42))):
        s = height / 3
        f.tube("bark", (0.03, 0.015, crown * 0.8), (dx * s, dy * s, crown + dz * s), 0.022, 0.01, 5)
        blob(group, "leaf" if i % 2 else "leaf_dark", (x + dx * s, y + dy * s, crown + (dz + 0.1) * s),
             (r * s, r * s, r * s * 0.8), seed + i)


def shrub(group, x, y, z, size, seed=0):
    blob(group, "leaf" if seed % 2 else "leaf_dark", (x, y, z + size * 0.75), (size, size, size * 0.85), seed, 0.2)


def grass_tuft(group, x, y, z, seed=0):
    leaves(group, "leaf", (x, y, z), 0.22, 0.5, 14, seed, 0.025)


def lounge(f):
    """Juego de terraza: dos sillones y mesa baja."""
    for a in (-1, 1):
        spot = f.at(a * 1.05, 0)[:2]
        g = Frame(f.group, spot, f.v, [-a * c for c in f.u], f.base)
        g.box("wood", -0.75, 0.75, -0.42, 0.4, 0.16, 0.24, 0.015)
        for u in (-0.68, 0.68):
            for v in (-0.36, 0.34):
                g.tube("wood", (u, v, 0), (u, v, 0.18), 0.025)
        g.box("sheet", -0.72, 0.72, -0.25, 0.4, 0.24, 0.4, 0.05)
        for u in (-0.37, 0.37):
            g.box("sheet", u - 0.34, u + 0.34, -0.42, -0.24, 0.36, 0.74, 0.06)
        g.box("fabric", -0.68, -0.3, -0.26, -0.13, 0.4, 0.72, 0.055)
    f.lathe("concrete", 0, 0, [(0.26, 0), (0.3, 0.28), (0.4, 0.3), (0.4, 0.34)], segments=24)
