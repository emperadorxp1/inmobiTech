"""Genera un GLB de una opción de construcción a partir de project.json.

Coordenadas de Blender = coordenadas del lote (x, y) y z = altura. El exportador glTF
convierte a (x, z, -y), la misma convención que usa el visor.

Nodos: "site" (exterior), "level-N" (un piso con su losa) y "roof" (techo o terraza).
"""
import json
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True

import furniture as kit  # noqa: E402
from shapes import EPS, Frame, box, emit, tube  # noqa: E402

WALL, SLAB = 0.15, 0.15
DOOR_H, SILL, WINDOW_H = 2.1, 1.0, 1.2
PARAPET = 1.1  # baranda de la terraza


def bounds(polygon):
    xs, ys = [p[0] for p in polygon], [p[1] for p in polygon]
    return min(xs), min(ys), max(xs), max(ys)


def inside(polygon, x, y):
    result = False
    for i, (ax, ay) in enumerate(polygon):
        bx, by = polygon[(i + 1) % len(polygon)]
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            result = not result
    return result


def cells(polygon, extra_x=(), extra_y=()):
    """Descompone un polígono rectilíneo en rectángulos."""
    x0, y0, x1, y1 = bounds(polygon)
    xs = sorted({p[0] for p in polygon} | {x for x in extra_x if x0 < x < x1})
    ys = sorted({p[1] for p in polygon} | {y for y in extra_y if y0 < y < y1})
    for ax, bx in zip(xs, xs[1:]):
        for ay, by in zip(ys, ys[1:]):
            if inside(polygon, (ax + bx) / 2, (ay + by) / 2):
                yield ax, ay, bx, by


# ---------------------------------------------------------------- muros y vanos

def wall_lines(level):
    """{(eje, coordenada): [(desde, hasta)]} con la unión de los bordes de los ambientes."""
    lines = {}
    for room in level["rooms"]:
        polygon = room["polygon"]
        for i, a in enumerate(polygon):
            b = polygon[(i + 1) % len(polygon)]
            axis = 0 if abs(a[1] - b[1]) < EPS else 1  # 0: muro a lo largo de x
            coord = a[1] if axis == 0 else a[0]
            lines.setdefault((axis, round(coord, 4)), []).append(tuple(sorted((a[axis], b[axis]))))
    for key, spans in lines.items():
        merged = []
        for start, end in sorted(spans):
            if merged and start <= merged[-1][1] + EPS:
                merged[-1][1] = max(merged[-1][1], end)
            else:
                merged.append([start, end])
        lines[key] = merged
    return lines


def openings_on(level, axis, coord):
    found = []
    for o in level["openings"]:
        a, b = o["from"], o["to"]
        if abs(a[1 - axis] - coord) < EPS and abs(b[1 - axis] - coord) < EPS:
            start, end = sorted((a[axis], b[axis]))
            found.append((start, end, o))
    return sorted(found, key=lambda item: item[0])


def slab_box(group, material, axis, coord, start, end, z0, z1, thickness=WALL):
    half = thickness / 2
    if axis == 0:
        box(group, material, start, coord - half, z0, end, coord + half, z1)
    else:
        box(group, material, coord - half, start, z0, coord + half, end, z1)


def trimmed(lines, axis, coord, start, end):
    """Tramos del muro sin invadir los que cruza: el muro a lo largo de x se queda con la esquina."""
    def touching(at):
        return [(a, b) for (other, c), spans in lines.items() if other != axis and abs(c - at) < EPS
                for a, b in spans if a - EPS <= coord <= b + EPS]

    if axis == 0:
        passes = [any(a + EPS < coord < b - EPS for a, b in touching(at)) for at in (start, end)]
        return [(start + (WALL / 2 if passes[0] else -WALL / 2), end + (-WALL / 2 if passes[1] else WALL / 2))]
    # Se corta donde otro muro pasa de largo, y en su propio extremo si allí hay esquina.
    stops = sorted(c for (other, c), spans in lines.items() if other == 0 and start - EPS <= c <= end + EPS
                   for a, b in spans if a + EPS < coord < b - EPS or (c in (start, end) and a - EPS <= coord <= b + EPS))
    edges = [start - WALL / 2 if start not in stops else None, *stops, end + WALL / 2 if end not in stops else None]
    points = [e for e in edges if e is not None]
    return [(a + (WALL / 2 if a in stops else 0), b - (WALL / 2 if b in stops else 0)) for a, b in zip(points, points[1:])]


def walls(group, level, base, floor_height, footprint, lot):
    fx0, fy0, fx1, fy1 = bounds(footprint)
    lines = wall_lines(level)
    for (axis, coord), spans in lines.items():
        openings = openings_on(level, axis, coord)
        exterior = coord in ((fy0, fy1) if axis == 0 else (fx0, fx1))
        material = "facade" if exterior else "wall"
        # El muro exterior tapa el canto de la losa siguiente.
        top = base + floor_height - (0 if exterior else SLAB)
        for start, end in (piece for span in spans for piece in trimmed(lines, axis, coord, *span)):
            pieces = [(start, end, top)]
            if axis == 0 and coord < fy0 - EPS:
                continue  # frente de la cochera: queda abierto
            if axis == 1 and start < fy0 - WALL:
                # En el retiro solo hay cerco, y solo en el lindero.
                pieces = [(start, min(end, fy0 - WALL / 2), base + 2.4)] if coord in (lot[0], lot[2]) else []
                if end > fy0:
                    pieces.append((fy0 - WALL / 2, end, top))
            for p0, p1, height in pieces:
                cursor = p0
                for o0, o1, opening in openings:
                    if o1 <= p0 + EPS or o0 >= p1 - EPS:
                        continue
                    low, high = max(o0, p0), min(o1, p1)
                    slab_box(group, material, axis, coord, cursor, low, base, height)
                    if opening["type"] == "ventana":
                        sill = base + opening.get("sill", SILL)
                        head = sill + opening.get("height", WINDOW_H)
                        slab_box(group, material, axis, coord, low, high, base, sill)
                        slab_box(group, material, axis, coord, low, high, head, height)
                        window(group, axis, coord, low, high, sill, head)
                    else:
                        slab_box(group, material, axis, coord, low, high, base + DOOR_H, height)
                        if opening["type"] == "puerta":
                            door(group, axis, coord, low, high, base, exterior, swing(level, axis, coord, (low + high) / 2))
                    cursor = high
                slab_box(group, material, axis, coord, cursor, p1, base, height)


def window(group, axis, coord, start, end, z, top):
    """Marco y hojas; las hojas se reparten cada metro y medio, más o menos."""
    frame = 0.045
    slab_box(group, "dark", axis, coord, start, end, z, z + frame, 0.09)
    slab_box(group, "dark", axis, coord, start, end, top - frame, top, 0.09)
    leafs = max(2, round((end - start) / 1.5))
    for i in range(leafs + 1):
        at = min(max(start + (end - start) * i / leafs, start + frame / 2), end - frame / 2)
        slab_box(group, "dark", axis, coord, at - frame / 2, at + frame / 2, z + frame, top - frame, 0.08)
    slab_box(group, "glass", axis, coord, start + frame, end - frame, z + frame, top - frame, 0.016)


def swing(level, axis, coord, middle):
    """Hacia dónde abre la hoja: al ambiente, no al pasillo ni a la escalera."""
    point = (middle, coord + 0.3) if axis == 0 else (coord + 0.3, middle)
    for room in level["rooms"]:
        if inside(room["polygon"], *point):
            return -1 if room["type"] in ("hall", "escalera") else 1
    return -1


def door(group, axis, coord, start, end, base, exterior, side):
    for a, b in ((start, start + 0.04), (end - 0.04, end)):
        slab_box(group, "dark", axis, coord, a, b, base, base + DOOR_H, 0.17)
    if exterior:  # cerrada, con manija
        slab_box(group, "wood", axis, coord, start + 0.04, end - 0.04, base, base + DOOR_H - 0.02, 0.06)
        slab_box(group, "white", axis, coord, end - 0.18, end - 0.12, base + 1.0, base + 1.05, 0.14)
    else:  # abierta a 90 grados
        low, high = sorted((coord, coord + side * (end - start - 0.08)))
        if axis == 0:
            box(group, "wood", start + 0.04, low, base, start + 0.08, high, base + DOOR_H - 0.02)
        else:
            box(group, "wood", low, start + 0.04, base, high, start + 0.08, base + DOOR_H - 0.02)


# ---------------------------------------------------------------- pisos y escalera

FLOOR = {"bano": "tiles", "cocina": "tiles", "cocina-comun": "tiles", "lavanderia": "tiles",
         "residuos": "concrete", "cochera": "concrete", "escalera": "concrete"}


def floors(group, level, base, is_ground, floor_height, collective):
    for room in level["rooms"]:
        if room["type"] == "escalera" and not is_ground:
            # Solo el descanso de llegada; el resto queda abierto sobre la escalera.
            x0, _, x1, _ = bounds(room["polygon"])
            landing = stair_shape(floor_height, collective)[3]
            span(group, "concrete", x0 + WALL / 2, x1, stair_axis(level, room), -WALL / 2, landing, base - SLAB, base)
            continue
        for x0, y0, x1, y1 in cells(room["polygon"]):
            box(group, FLOOR.get(room["type"], "wood_floor"), x0, y0, base - SLAB, x1, y1, base + 0.02)


def stair_shape(floor_height, collective):
    """(contrapasos por tramo, alto del contrapaso, paso, largo del descanso)."""
    half = math.ceil(math.ceil(floor_height / 0.18 - EPS) / 2)
    return half, floor_height / (half * 2), 0.28 if collective else 0.25, 1.2 if collective else 0.9


def stair_axis(level, room):
    """Devuelve u -> y, con u medido desde el extremo por el que se entra (según el vano)."""
    x0, y0, x1, y1 = bounds(room["polygon"])
    entries = [(a + b) / 2 for a, b, o in openings_on(level, 1, x1) if y0 <= (a + b) / 2 <= y1]
    low = bool(entries) and entries[0] < (y0 + y1) / 2
    return (lambda u: y0 + WALL / 2 + u) if low else (lambda u: y1 - WALL / 2 - u)


def span(group, material, x0, x1, at, u0, u1, z0, z1):
    a, b = sorted((at(u0), at(u1)))
    box(group, material, x0, a, z0, x1, b, z1)


def stairs(group, level, room, base, floor_height, collective):
    x0, _, x1, _ = bounds(room["polygon"])
    half, riser, tread, landing = stair_shape(floor_height, collective)
    flight = (x1 - x0 - WALL) / 2
    at = stair_axis(level, room)
    turn = landing + (half - 1) * tread
    middle = base + half * riser
    span(group, "wood", x0 + WALL / 2, x1 - WALL / 2, at, turn, turn + landing, middle - 0.12, middle)
    for i in range(half - 1):
        # Primer tramo, junto a la entrada: sube hacia el descanso intermedio.
        u = landing + i * tread
        span(group, "wood", x1 - WALL / 2 - flight, x1 - WALL / 2, at, u, u + tread, base, base + (i + 1) * riser)
        # Segundo tramo: vuelve hacia el descanso de llegada del piso siguiente.
        u = turn - (i + 1) * tread
        z = middle + (i + 1) * riser
        span(group, "wood", x0 + WALL / 2, x0 + WALL / 2 + flight, at, u, u + tread, z - 0.18, z)


# ---------------------------------------------------------------- muebles

class Placer:
    """Elige el lado libre de un ambiente y da los ejes locales de cada mueble."""

    def __init__(self, group, level, room, base):
        self.group, self.level, self.base = group, level, base
        self.x0, self.y0, self.x1, self.y1 = bounds(room["polygon"])

    def sides(self, windows_ok=False):
        """Lados ordenados del más libre al más ocupado."""
        def busy(side):
            axis = 0 if side[0] == "y" else 1
            lo, hi = (self.x0, self.x1) if axis == 0 else (self.y0, self.y1)
            total = 0
            for o0, o1, o in openings_on(self.level, axis, getattr(self, side)):
                overlap = max(0, min(o1, hi) - max(o0, lo))
                total += overlap * (1 if o["type"] != "ventana" else (0.2 if windows_ok else 0.8))
            return total - (hi - lo) * 0.05
        return sorted(("x0", "x1", "y1", "y0"), key=busy)

    def length(self, side):
        return (self.x1 - self.x0) if side[0] == "y" else (self.y1 - self.y0)

    def wall(self, side, along, length):
        """Ejes con origen en el muro; `along` (0..1) es el centro y se corrige para que quepa."""
        sign = 1 if side[1] == "0" else -1
        near = getattr(self, side) + sign * WALL / 2
        lo, hi = (self.x0, self.x1) if side[0] == "y" else (self.y0, self.y1)
        at = min(max(lo + (hi - lo) * along, lo + WALL / 2 + length / 2), hi - WALL / 2 - length / 2)
        if side[0] == "y":
            return Frame(self.group, (at, near), (1, 0), (0, sign), self.base)
        return Frame(self.group, (near, at), (0, 1), (sign, 0), self.base)

    def center(self, x=None, y=None):
        spot = ((self.x0 + self.x1) / 2 if x is None else x, (self.y0 + self.y1) / 2 if y is None else y)
        return Frame(self.group, spot, (1, 0), (0, 1), self.base)


def student_room(group, level, room, base, footprint):
    """Cuarto de 4 x 4 con el baño en una esquina. u: desde la medianera; v: desde la ventana."""
    x0, y0, x1, y1 = bounds(room["polygon"])
    left = abs(x0 - footprint[0]) < EPS
    front = any(o["type"] == "ventana" and a < x1 and b > x0 for a, b, o in openings_on(level, 0, y0))
    f = Frame(group, (x0 if left else x1, y0 if front else y1), (1 if left else -1, 0), (0, 1 if front else -1), base)
    kit.bed(f.shift(3.36, 0.09), 1.0, tables=False)
    # Clóset en la medianera, antes del baño.
    kit.wardrobe(Frame(group, f.at(0.08, 0.9)[:2], f.v, f.u, base), 1.4)
    kit.desk(f.shift(1.75, 0.09), 1.3)
    kit.office_chair(f.shift(1.75, 0.95))
    kit.rug(f, 1.3, 2.6, 1.7, 2.7)


def student_bath(group, room, base, footprint):
    """Baño de 1,4 x 2: aparatos en la medianera y ducha al fondo, lejos de la puerta."""
    x0, y0, x1, y1 = bounds(room["polygon"])
    left = abs(x0 - footprint[0]) < EPS
    f = Frame(group, (x0 + 0.08 if left else x1 - 0.08, y0), (0, 1), (1 if left else -1, 0), base)
    kit.vanity(f, 0.31, 0.42)
    kit.toilet(f, 0.82)
    f.box("white", 1.1, 1.92, 0, 1.24, 0.02, 0.07, 0.015)
    f.tube("metal", (1.5, 0.04, 1.0), (1.5, 0.04, 2.1), 0.01)
    f.lathe("metal", 1.5, 0.2, [(0.09, 2.08), (0.09, 2.09), (0.02, 2.11)])
    f.box("glass", 1.08, 1.095, 0, 0.62, 0.07, 1.95)


def study_room(p):
    """Mesa compartida junto a la ventana; deja libre el paso del pasillo al patio."""
    f = Frame(p.group, (p.x1 - 1.3, p.y1 - 1.05), (0, 1), (1, 0), p.base)
    kit.dining(f, 2.65, 1.8, 0.8)


def furnish(group, level, room, base, footprint, collective):
    if room["type"] == "cuarto":
        return student_room(group, level, room, base, footprint)
    if room["type"] == "bano" and "unit" in room:
        return student_bath(group, room, base, footprint)
    p = Placer(group, level, room, base)
    cx, cy = (p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2
    kind = room["type"]
    if kind == "dormitorio":
        head = [s for s in p.sides() if s[0] == "x"][0]
        main = "principal" in room["name"]
        width = 1.6 if main else 1.05
        f = p.wall(head, 0.5, width + 1.2)
        kit.rug(f, -width / 2 - 0.5, width / 2 + 0.5, 1.2, 2.5)
        kit.bed(f, width)
        other = next(s for s in p.sides() if s != head)
        length = min(1.6, p.length(other) - 1.4)
        kit.wardrobe(p.wall(other, 0.85, length), length)
    elif kind == "sala":
        side = p.sides()[0]
        f = p.wall(side, 0.5, 2.3)
        kit.rug(f, -1.25, 1.25, 0.75, 2.6)
        kit.sofa(f)
        kit.coffee_table(f, 0, 1.6)
        opposite = {"x0": "x1", "x1": "x0", "y0": "y1", "y1": "y0"}[side]
        kit.media_unit(p.wall(opposite, 0.5, 1.8))
        kit.plant(p.center(), p.x1 - 0.42 - cx, p.y1 - 0.42 - cy, 1.3)
    elif kind == "comedor":
        kit.dining(p.center(), 2.65)
        kit.plant(p.center(), p.x1 - 0.42 - cx, p.y0 + 0.42 - cy, 1.2, 4)
    elif kind in ("cocina", "cocina-comun"):
        main = p.sides(windows_ok=True)[0]
        # La cocina común deja libre la esquina del ingreso.
        common = kind == "cocina-comun"
        total, cold = p.length(main), 0.74
        length = total - WALL - cold - (0.7 if common else 0)
        kit.kitchen_run(p.wall(main, (total - WALL / 2 - cold - length / 2) / total, length), length)
        kit.fridge(p.wall(main, 1.0, 0.7), 0)
        if common:
            kit.dining(Frame(group, (cx, cy), (0, 1), (1, 0), base), 2.65, 1.4, 0.75, 2)
    elif kind == "bano":
        a, b = p.sides()[:2]
        f = p.wall(a, 0.5, p.length(a) - WALL)
        half = p.length(a) / 2 - WALL / 2
        kit.toilet(f, -half + 0.32)
        kit.vanity(f, half - 0.42, 0.6)
        if min(p.x1 - p.x0, p.y1 - p.y0) >= 1.8:
            g = p.wall(b, 1.0, 0.9)
            kit.shower(g, -0.45, 0.45, 0, 0.9)
            g.box("glass", -0.45, 0.45, 0.9, 0.915, 0.07, 1.95)
    elif kind == "estudio" and collective:
        study_room(p)
    elif kind == "estudio":
        f = p.wall(p.sides(windows_ok=True)[0], 0.5, 1.4)
        kit.desk(f, 1.4, 0.6)
        kit.office_chair(f.shift(0, 0.95))
        kit.plant(p.center(), p.x0 + 0.4 - cx, p.y1 - 0.4 - cy, 1.0, 3)
    elif kind == "lavanderia":
        f = p.wall(p.sides()[0], 0.45, 1.4)
        for u in (-0.36, 0.36):
            kit.washer(f, u)
    elif kind == "residuos":
        f = p.wall(p.sides()[0], 0.5, 1.8)
        for u, mat in ((-0.6, "fabric"), (0, "linen"), (0.6, "car")):
            kit.waste_bin(f, u, mat)
    elif kind == "cochera":
        kit.car(group, cx, cy - 0.1, base)


# ---------------------------------------------------------------- exterior y techo

def site(project, option):
    lx0, ly0, lx1, ly1 = bounds(project["vertices"])
    fx0, fy0, fx1, fy1 = bounds(option["footprint"])
    pool = option.get("pool")
    front_yard(option, lx0, ly0, lx1, fy0)
    # Patio: césped alrededor de la piscina.
    holes = []
    if pool:
        # El césped termina bajo el borde de la piscina, sin tocar sus paredes.
        a0, b0, a1, b1 = bounds(pool["polygon"])
        holes = [[a0 - 0.1, b0 - 0.1], [a1 + 0.1, b0 - 0.1], [a1 + 0.1, b1 + 0.1], [a0 - 0.1, b1 + 0.1]]
    patio = [[lx0, fy1], [lx1, fy1], [lx1, ly1], [lx0, ly1]]
    for x0, y0, x1, y1 in cells(patio, [p[0] for p in holes], [p[1] for p in holes]):
        if not (holes and inside(holes, (x0 + x1) / 2, (y0 + y1) / 2)):
            box("site", "grass", x0, y0, -0.1, x1, y1, 0.01)
    if pool:
        px0, py0, px1, py1 = a0, b0, a1, b1
        depth = pool["depth"]
        box("site", "pool", px0, py0, -depth - 0.1, px1, py1, -depth)
        rim = 0.25
        for x0, y0, x1, y1 in ((px0 - rim, py0 - rim, px1 + rim, py0), (px0 - rim, py1, px1 + rim, py1 + rim),
                               (px0 - rim, py0, px0, py1), (px1, py0, px1 + rim, py1)):
            box("site", "concrete", x0, y0, 0.0, x1, y1, 0.05)
        for x0, y0, x1, y1 in ((px0 - 0.05, py0, px0, py1), (px1, py0, px1 + 0.05, py1),
                               (px0, py0 - 0.05, px1, py0), (px0, py1, px1, py1 + 0.05)):
            box("site", "pool", x0, y0, -depth, x1, y1, -0.001)
        box("site", "water", px0 + 0.002, py0 + 0.002, -0.06, px1 - 0.002, py1 - 0.002, -0.03)
    # Cercos medianeros del patio, sin tocar el muro posterior.
    back = fy1 + WALL / 2
    for x0, y0, x1, y1 in ((lx0, back, lx0 + 0.12, ly1), (lx1 - 0.12, back, lx1, ly1),
                           (lx0 + 0.12, ly1 - 0.12, lx1 - 0.12, ly1)):
        box("site", "facade", x0, y0, 0.01, x1, y1, 2.1)
    kit.tree("site", lx0 + 1.1, ly1 - 0.95, 2.9, 11)
    for i in range(3):
        kit.shrub("site", lx0 + 2.0 + i * 0.5, ly1 - 0.42, 0, 0.2 + 0.03 * (i % 2), 21 + i)
    kit.grass_tuft("site", lx0 + 0.45, ly1 - 2.0, 0, 31)


def front_yard(option, lx0, ly0, lx1, fy0):
    """Retiro frontal: cochera, sendero hasta la puerta y jardín frente a la sala."""
    if fy0 - ly0 < 0.5:
        return
    edge = fy0 - WALL / 2
    door = next(o for o in option["levels"][0]["openings"] if o["type"] == "puerta" and o["from"][1] == fy0 == o["to"][1])
    d0, d1 = sorted((door["from"][0], door["to"][0]))
    garden = d1 + 0.25
    if not any(room["type"] == "cochera" for room in option["levels"][0]["rooms"]):
        box("site", "concrete", lx0, ly0, -0.05, d0 - 0.2, fy0, 0.012)
    box("site", "grass", d0 - 0.2, ly0, -0.05, lx1, fy0, 0.006)
    y = ly0 + 0.08
    while y + 0.5 < edge:
        box("site", "concrete", d0 - 0.1, y, 0, d1 + 0.1, y + 0.5, 0.03, 0.008)
        y += 0.57
    # Jardinera baja junto al ventanal y árbol en la esquina.
    box("site", "plaster", garden + 0.15, edge - 0.55, 0, lx1 - 0.05, edge - 0.02, 0.3, 0.01)
    for i in range(6):
        x = garden + 0.45 + i * (lx1 - garden - 0.8) / 5
        (kit.shrub if i % 2 else lambda g, a, b, c, _, seed: kit.grass_tuft(g, a, b, c, seed))("site", x, edge - 0.28, 0.26, 0.2, 41 + i)
    kit.tree("site", lx1 - 0.85, ly0 + 0.8, 2.7, 3)


def pergola(group, material, x0, y0, x1, y1, z, step=0.32):
    """Dos vigas a lo largo de y y correas entre ellas."""
    for x in (x0, x1 - 0.1):
        box(group, material, x, y0, z - 0.16, x + 0.1, y1, z)
    count = max(2, round((y1 - y0) / step))
    for i in range(count + 1):
        y = y0 + (y1 - y0 - 0.05) * i / count
        box(group, material, x0 - 0.05, y, z + 0.001, x1 + 0.05, y + 0.05, z + 0.12)


def roof(project, option):
    fx0, fy0, fx1, fy1 = bounds(option["footprint"])
    top = option["floors"] * option["floorHeight"]
    half = WALL / 2
    if option.get("terrace"):
        return terrace(option, fx0, fy0, fx1, fy1, top)
    # La losa queda dentro de los muros, que suben hasta su cara superior.
    box("roof", "concrete", fx0 + half, fy0 + half, top - SLAB, fx1 - half, fy1 - half, top + 0.01)
    parapet("roof", "accent", fx0, fy0, fx1, fy1, top, 0.45)


def parapet(group, material, fx0, fy0, fx1, fy1, z, height):
    half = WALL / 2
    for x0, y0, x1, y1 in ((fx0 - half, fy0 - half, fx1 + half, fy0 + half),
                           (fx0 - half, fy1 - half, fx1 + half, fy1 + half),
                           (fx0 - half, fy0 + half, fx0 + half, fy1 - half),
                           (fx1 - half, fy0 + half, fx1 + half, fy1 - half)):
        box(group, material, x0, y0, z, x1, y1, z + height)


def terrace(option, fx0, fy0, fx1, fy1, top):
    """Techo transitable: la escalera llega a una caja con puerta y el resto es terraza."""
    half = WALL / 2
    level = option["levels"][-1]
    room = next(r for r in level["rooms"] if r["type"] == "escalera")
    sx0, sy0, sx1, sy1 = bounds(room["polygon"])
    outline = [[fx0 + half, fy0 + half], [fx1 - half, fy0 + half], [fx1 - half, fy1 - half], [fx0 + half, fy1 - half]]
    for x0, y0, x1, y1 in cells(outline, (sx1,), (sy0, sy1)):
        if not inside(room["polygon"], (x0 + x1) / 2, (y0 + y1) / 2):
            box("roof", "concrete", x0, y0, top - SLAB, x1, y1, top + 0.02)
    landing = stair_shape(option["floorHeight"], False)[3]
    span("roof", "concrete", sx0 + half, sx1, stair_axis(level, room), 0, landing, top - SLAB, top + 0.02)
    # Barandas: muro en los linderos y al fondo, vidrio hacia la calle.
    for x0, y0, x1, y1 in ((fx0 - half, fy0 - half, fx0 + half, fy1 + half), (fx1 - half, fy0 - half, fx1 + half, fy1 + half),
                           (fx0 + half, fy1 - half, fx1 - half, fy1 + half)):
        box("roof", "plaster", x0, y0, top, x1, y1, top + PARAPET)
    box("roof", "plaster", fx0 + half, fy0 - half, top, fx1 - half, fy0 + half, top + 0.12)
    railing("roof", fx0 + half, fx1 - half, fy0, top + 0.12, PARAPET - 0.12)
    # Caja de escalera.
    door = [o for a, b, o in openings_on(level, 1, sx1) if sy0 <= (a + b) / 2 <= sy1][0]
    d0, d1 = sorted((door["from"][1], door["to"][1]))
    high = top + 2.4
    for x0, y0, x1, y1, z0 in ((sx0 + half, sy0 - half, sx1 + half, sy0 + half, top), (sx0 + half, sy1 - half, sx1 + half, sy1 + half, top),
                               (sx1 - half, sy0 + half, sx1 + half, d0, top), (sx1 - half, d0, sx1 + half, d1, top + DOOR_H)):
        box("roof", "wood" if x1 - x0 < 0.2 else "plaster", x0, y0, z0, x1, y1, high)
    box("roof", "plaster", sx0 - half, sy0 + half, top + PARAPET, sx0 + half, sy1 - half, high)
    box("roof", "wood", sx1 - 0.03, d0 + 0.02, top + 0.02, sx1 + 0.02, d1 - 0.02, top + DOOR_H)
    box("roof", "dark", sx0 - half, sy0 - 0.12, high, sx1 + 0.12, sy1 + 0.12, high + 0.1)
    # Zona de estar con piso de madera, pérgola y plantas.
    px0, px1, py0, py1 = sx1 + 1.5, fx1 - 0.35, fy0 + 0.6, fy0 + 4.3
    deck = px0 - 0.3
    while deck + 0.13 < fx1 - half:
        box("roof", "wood", deck, py0 - 0.25, top + 0.02, deck + 0.13, py1 + 0.2, top + 0.05)
        deck += 0.137
    for x in (px0 + 0.05, px1 - 0.05):
        for y in (py0 + 0.06, py1 - 0.06):
            box("roof", "dark", x - 0.05, y - 0.05, top + 0.05, x + 0.05, y + 0.05, top + 2.19)
    pergola("roof", "wood", px0, py0, px1, py1, top + 2.35)
    kit.lounge(Frame("roof", ((px0 + px1) / 2, (py0 + py1) / 2), (1, 0), (0, 1), top + 0.05))
    # Parrilla y mesón al fondo.
    grill = Frame("roof", (fx1 - 1.6, fy1 - half), (1, 0), (0, -1), top)
    grill.box("plaster", -1.3, 1.3, 0, 0.6, 0.02, 0.86)
    grill.box("concrete", -1.33, 1.33, 0, 0.64, 0.86, 0.91, 0.006)
    grill.box("dark", 0.35, 1.05, 0.08, 0.56, 0.91, 1.0, 0.02)
    grill.box("metal", -0.8, -0.3, 0.12, 0.5, 0.908, 0.914)
    for i, y in enumerate((fy1 - 0.5, fy1 - 1.3)):
        box("roof", "sheet", sx1 + 0.35 + i * 0.6, fy1 - 0.52, top + 0.02, sx1 + 0.8 + i * 0.6, fy1 - 0.12, top + 0.42, 0.02)
        kit.shrub("roof", sx1 + 0.575 + i * 0.6, fy1 - 0.32, top + 0.38, 0.25, 61 + i)
    for i in range(3):
        box("roof", "sheet", fx0 + 0.25 + i * 0.75, fy0 + 0.2, top + 0.02, fx0 + 0.85 + i * 0.75, fy0 + 0.52, top + 0.4, 0.02)
        kit.grass_tuft("roof", fx0 + 0.55 + i * 0.75, fy0 + 0.36, top + 0.38, 71 + i)


def railing(group, x0, x1, y, z, height):
    """Baranda de vidrio con pasamanos."""
    count = max(1, round((x1 - x0) / 1.4))
    for i in range(count):
        a, b = [x0 + (x1 - x0) * n / count for n in (i, i + 1)]
        box(group, "glass", a + 0.02, y - 0.008, z, b - 0.02, y + 0.008, z + height - 0.05)
    tube(group, "dark", (x0, y, z + height - 0.03), (x1, y, z + height - 0.03), 0.022)


def slats(group, x0, x1, y, z0, z1, step=0.11, width=0.055, depth=0.05):
    """Listones verticales de madera delante de la cara `y`."""
    count = int((x1 - x0) / step)
    gap = ((x1 - x0) - count * step + (step - width)) / 2
    for i in range(count):
        x = x0 + gap + i * step
        box(group, "wood", x, y - depth, z0, x + width, y, z1)


def facade_details(option, ground):
    """Marco blanco que vuela y forma el balcón, listones en el resto y pérgola en la cochera."""
    fx0, fy0, fx1, fy1 = bounds(option["footprint"])
    h, face = option["floorHeight"], fy0 - WALL / 2
    top = option["floors"] * h
    for index, level in enumerate(option["levels"]):
        for polygon in level.get("balconies", []):
            x0, y0, x1, y1 = bounds(polygon)
            group, base = f"level-{index}", index * h
            left, right = x0 - WALL / 2, x1 + WALL / 2
            box(group, "plaster", left, y0, base - 0.25, right, face, base)
            box(group, "wood", left + 0.18, y0 + 0.02, base, right - 0.18, face, base + 0.03)
            for a, b in ((left, left + 0.18), (right - 0.18, right)):
                box(group, "plaster", a, y0, base, b, face, top - 0.1)
            box("roof", "plaster", left, y0, top - 0.1, right, face, top + 0.12)
            box("roof", "wood", left + 0.18, y0 + 0.05, top - 0.125, right - 0.18, face, top - 0.1)
            railing(group, left + 0.18, right - 0.18, y0 + 0.08, base + 0.03, 1.05)
            # A la izquierda del balcón, listones alrededor de la ventana.
            windows = [(a, b, o) for a, b, o in openings_on(level, 0, fy0) if b <= left]
            for a, b, o in windows:
                sill = base + o.get("sill", SILL)
                head = sill + o.get("height", WINDOW_H)
                for x_0, x_1, z0, z1 in ((fx0 - WALL / 2, a, base - 0.12, top), (b, left, base - 0.12, top),
                                         (a, b, base - 0.12, sill), (a, b, head, top)):
                    slats(group, x_0, x_1, face, z0, z1)
    for room in ground["rooms"]:
        if room["type"] != "cochera":
            continue
        x0, y0, x1, _ = bounds(room["polygon"])
        pergola("level-0", "dark", x0 + 0.08, y0 + 0.15, x1 - 0.05, face - 0.05, 2.45, 0.36)
        box("level-0", "dark", x1 - 0.15, y0 + 0.15, 0.012, x1 - 0.05, y0 + 0.25, 2.29)


def building_facade(option, ground):
    """Franjas por piso y listones entre ventanas, casi al ras: el frente da a la vereda."""
    fx0, fy0, fx1, _ = bounds(option["footprint"])
    h = option["floorHeight"]
    face = fy0 - WALL / 2
    for n in range(option["floors"]):
        group = f"level-{n}"
        if n:
            box(group, "accent", fx0, face - 0.025, n * h - SLAB, fx1, face, n * h + 0.04)
        x = 3.45
        while x < 4.55:
            box(group, "wood", x, face - 0.025, n * h + 0.1, x + 0.08, face, (n + 1) * h - 0.25)
            x += 0.17
    # Marco del ingreso.
    for a, b, z0, z1 in ((0.25, 0.4, 0, 2.15), (1.6, 1.75, 0, 2.15), (0.25, 1.75, 2.15, 2.4)):
        box("level-0", "accent", a, face - 0.03, z0, b, face, z1)


def main():
    source, option_id, out = sys.argv[sys.argv.index("--") + 1:]
    with open(source, encoding="utf-8") as file:
        project = json.load(file)
    option = next(o for o in project["buildingOptions"] if o["id"] == option_id)
    height = option["floorHeight"]
    collective = option["use"] == "colectiva"
    for index, level in enumerate(option["levels"]):
        group, base = f"level-{index}", index * height
        floors(group, level, base, index == 0, height, collective)
        walls(group, level, base, height, option["footprint"], bounds(project["vertices"]))
        for room in level["rooms"]:
            furnish(group, level, room, base, bounds(option["footprint"]), collective)
            if room["type"] == "escalera" and (index + 1 < option["floors"] or option.get("terrace")):
                stairs(group, level, room, base, height, collective)
    if collective:
        building_facade(option, option["levels"][0])
    else:
        facade_details(option, option["levels"][0])
    site(project, option)
    roof(project, option)
    emit()
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True)


main()
