"""Genera un GLB de una opción de construcción a partir de project.json.

Coordenadas de Blender = coordenadas del lote (x, y) y z = altura. El exportador glTF
convierte a (x, z, -y), la misma convención que usa el visor.

Nodos: "site" (exterior), "level-N" (un piso con su losa) y "roof".
"""
import json
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
EPS = 1e-6
WALL, SLAB = 0.15, 0.15
DOOR_H, SILL, WINDOW_H = 2.1, 1.0, 1.2

# nombre: (color sRGB, rugosidad, opacidad, textura, metros por repetición)
MATERIALS = {
    "wall": ("#f3eee4", 0.9, 1, None, 1),
    "facade": ("#e8ddc8", 0.9, 1, None, 1),
    "accent": ("#2f4a41", 0.8, 1, None, 1),
    "wood_floor": ("#ffffff", 0.6, 1, "wood", 1.6),
    "tiles": ("#d9d6cd", 0.3, 1, None, 1),
    "concrete": ("#bdbab2", 0.95, 1, None, 1),
    "grass": ("#ffffff", 1, 1, "grass", 1.5),
    "wood": ("#8a5a34", 0.6, 1, None, 1),
    "dark": ("#2b2f33", 0.5, 1, None, 1),
    "white": ("#fafafa", 0.3, 1, None, 1),
    "fabric": ("#426b5d", 1, 1, None, 1),
    "linen": ("#c8b79e", 1, 1, None, 1),
    "glass": ("#9cc7da", 0.05, 0.3, None, 1),
    "water": ("#2aa7d1", 0.08, 0.75, None, 1),
    "pool": ("#a8e0ee", 0.3, 1, None, 1),
    "car": ("#9b2f2f", 0.25, 1, None, 1),
    "plant": ("#3f7d3a", 0.9, 1, None, 1),
}

# (grupo, material) -> [vértices, caras, uvs]
meshes = {}


def box(group, material, x0, y0, z0, x1, y1, z1):
    if x1 - x0 < EPS or y1 - y0 < EPS or z1 - z0 < EPS:
        return
    verts, faces, uvs = meshes.setdefault((group, material), ([], [], []))
    scale = MATERIALS[material][4]
    p = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    # Caras con la normal hacia fuera y el eje que se ignora al proyectar la textura.
    for quad, axis in (((0, 3, 2, 1), 2), ((4, 5, 6, 7), 2), ((0, 1, 5, 4), 1),
                       ((2, 3, 7, 6), 1), ((1, 2, 6, 5), 0), ((3, 0, 4, 7), 0)):
        start = len(verts)
        for index in quad:
            point = p[index]
            verts.append(point)
            u, v = [c for i, c in enumerate(point) if i != axis]
            uvs.append((u / scale, v / scale))
        faces.append(tuple(range(start, start + 4)))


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


def walls(group, level, base, floor_height, footprint):
    fx0, fy0, fx1, fy1 = bounds(footprint)
    top = base + floor_height - SLAB
    for (axis, coord), spans in wall_lines(level).items():
        openings = openings_on(level, axis, coord)
        exterior = coord in ((fy0, fy1) if axis == 0 else (fx0, fx1))
        material = "facade" if exterior else "wall"
        for start, end in spans:
            # Fuera de la huella (cochera en el retiro) es un cerco, no un muro de piso completo.
            pieces = [(start, end, top)]
            if axis == 0 and coord < fy0 - EPS:
                pieces = [(start, end, base + 2.4)]
            elif axis == 1 and start < fy0 - EPS:
                pieces = [(start, min(end, fy0), base + 2.4)]
                if end > fy0:
                    pieces.append((fy0, end, top))
            for p0, p1, height in pieces:
                cursor = p0 - (WALL / 2 if abs(p0 - start) < EPS else 0)
                limit = p1 + (WALL / 2 if abs(p1 - end) < EPS else 0)
                for o0, o1, opening in openings:
                    if o1 <= p0 + EPS or o0 >= p1 - EPS:
                        continue
                    slab_box(group, material, axis, coord, cursor, o0, base, height)
                    low, high = max(o0, p0), min(o1, p1)
                    if opening["type"] == "ventana":
                        slab_box(group, material, axis, coord, low, high, base, base + SILL)
                        slab_box(group, material, axis, coord, low, high, base + SILL + WINDOW_H, height)
                        window(group, axis, coord, low, high, base + SILL)
                    elif not (axis == 0 and coord < fy0 - EPS):
                        slab_box(group, material, axis, coord, low, high, base + DOOR_H, height)
                        if opening["type"] == "puerta":
                            door(group, axis, coord, low, high, base, exterior, swing(level, axis, coord, (low + high) / 2))
                    cursor = o1
                slab_box(group, material, axis, coord, cursor, limit, base, height)


def window(group, axis, coord, start, end, z):
    frame = 0.05
    top = z + WINDOW_H
    for a, b, z0, z1 in ((start, end, z, z + frame), (start, end, top - frame, top),
                         (start, start + frame, z, top), (end - frame, end, z, top),
                         ((start + end) / 2 - 0.025, (start + end) / 2 + 0.025, z, top)):
        slab_box(group, "dark", axis, coord, a, b, z0, z1, 0.09)
    slab_box(group, "glass", axis, coord, start + frame, end - frame, z + frame, top - frame, 0.02)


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
            span(group, "concrete", x0, x1, stair_axis(level, room), -WALL / 2, landing, base - SLAB, base)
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
    """Coloca muebles apoyados en un lado del ambiente, evitando puertas y vanos."""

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

    def put(self, material, side, along, depth_from, length, depth, z0, z1):
        """`along`: posición del centro (0..1) sobre el lado; `depth_from`: distancia al muro."""
        half = length / 2
        if side[0] == "y":
            center = min(max(self.x0 + (self.x1 - self.x0) * along, self.x0 + WALL / 2 + half),
                         self.x1 - WALL / 2 - half)
            sign = 1 if side == "y0" else -1
            near = getattr(self, side) + sign * (WALL / 2 + depth_from)
            a, b = sorted((near, near + sign * depth))
            box(self.group, material, center - half, a, self.base + z0, center + half, b, self.base + z1)
        else:
            center = min(max(self.y0 + (self.y1 - self.y0) * along, self.y0 + WALL / 2 + half),
                         self.y1 - WALL / 2 - half)
            sign = 1 if side == "x0" else -1
            near = getattr(self, side) + sign * (WALL / 2 + depth_from)
            a, b = sorted((near, near + sign * depth))
            box(self.group, material, a, center - half, self.base + z0, b, center + half, self.base + z1)

    def free(self, material, cx, cy, w, d, z0, z1):
        box(self.group, material, cx - w / 2, cy - d / 2, self.base + z0,
            cx + w / 2, cy + d / 2, self.base + z1)

    def chair(self, cx, cy, back_x=0, back_y=0):
        self.free("wood", cx, cy, 0.42, 0.42, 0.42, 0.47)
        for dx in (-0.17, 0.17):
            for dy in (-0.17, 0.17):
                self.free("dark", cx + dx, cy + dy, 0.04, 0.04, 0.02, 0.42)
        self.free("wood", cx + back_x * 0.19, cy + back_y * 0.19,
                  0.04 if back_x else 0.42, 0.04 if back_y else 0.42, 0.47, 0.9)

    def plant(self, cx, cy):
        self.free("linen", cx, cy, 0.32, 0.32, 0.02, 0.4)
        for dz, size in ((0.4, 0.45), (0.7, 0.34), (0.95, 0.2)):
            self.free("plant", cx, cy, size, size, dz, dz + 0.3)


def bed(p, side, width):
    p.put("wood", side, 0.5, 0, width + 0.1, 0.08, 0.02, 1.0)
    p.put("wood", side, 0.5, 0.08, width, 2.0, 0.1, 0.32)
    p.put("white", side, 0.5, 0.08, width - 0.06, 1.98, 0.32, 0.5)
    p.put("fabric", side, 0.5, 0.75, width, 1.34, 0.45, 0.54)
    for offset in ((-0.23, 0.23) if width > 1.2 else (0,)):
        along = 0.5 + offset * width / p.length(side)
        p.put("linen", side, along, 0.16, min(width / 2, 0.65), 0.4, 0.5, 0.63)
    for offset in (-1, 1):
        along = 0.5 + offset * (width / 2 + 0.3) / p.length(side)
        p.put("wood", side, along, 0, 0.4, 0.4, 0.02, 0.5)


def wardrobe(p, side, along, length):
    p.put("linen", side, along, 0, length, 0.6, 0.02, 2.2)
    p.put("dark", side, along, 0.6, 0.02, 0.02, 0.1, 2.1)


def student_room(group, level, room, base, footprint):
    """Cuarto de 4 x 4 con el baño en una esquina. u: desde la medianera; v: desde la ventana."""
    x0, y0, x1, y1 = bounds(room["polygon"])
    left = abs(x0 - footprint[0]) < EPS
    front = bool(openings_on(level, 0, y0)) and openings_on(level, 0, y0)[0][2]["type"] == "ventana"

    def put(material, u0, u1, v0, v1, z0, z1):
        xs = (x0 + u0, x0 + u1) if left else (x1 - u1, x1 - u0)
        ys = (y0 + v0, y0 + v1) if front else (y1 - v1, y1 - v0)
        box(group, material, xs[0], ys[0], base + z0, xs[1], ys[1], base + z1)

    # Cama junto al tabique, desde la ventana.
    put("wood", 2.82, 3.92, 0.1, 0.18, 0.02, 0.95)
    put("wood", 2.85, 3.9, 0.18, 2.1, 0.1, 0.32)
    put("white", 2.88, 3.87, 0.18, 2.07, 0.32, 0.48)
    put("fabric", 2.85, 3.9, 0.75, 2.1, 0.44, 0.52)
    put("linen", 3.05, 3.7, 0.24, 0.62, 0.48, 0.6)
    # Clóset en la medianera, antes del baño.
    put("linen", 0.08, 0.66, 0.15, 1.55, 0.02, 2.2)
    put("dark", 0.66, 0.68, 0.84, 0.86, 0.1, 2.1)
    # Escritorio bajo la ventana, con silla.
    put("wood", 1.15, 2.45, 0.1, 0.65, 0.72, 0.76)
    for u in (1.18, 2.38):
        put("dark", u, u + 0.04, 0.15, 0.6, 0.02, 0.72)
    put("dark", 1.55, 2.05, 0.2, 0.24, 0.76, 1.12)
    put("fabric", 1.57, 2.03, 0.72, 1.18, 0.42, 0.5)
    put("fabric", 1.57, 2.03, 1.14, 1.2, 0.5, 0.95)
    for u in (1.6, 1.96):
        put("dark", u, u + 0.04, 0.75, 1.15, 0.02, 0.42)


def student_bath(group, room, base, footprint):
    """Baño de 1,4 x 2: aparatos en la medianera y ducha al fondo, lejos de la puerta."""
    x0, y0, x1, y1 = bounds(room["polygon"])
    left = abs(x0 - footprint[0]) < EPS

    def put(material, u0, u1, v0, v1, z0, z1):
        xs = (x0 + u0, x0 + u1) if left else (x1 - u1, x1 - u0)
        box(group, material, xs[0], y0 + v0, base + z0, xs[1], y0 + v1, base + z1)

    put("wood", 0.08, 0.45, 0.1, 0.52, 0.45, 0.82)
    put("white", 0.1, 0.43, 0.12, 0.5, 0.82, 0.92)
    put("white", 0.08, 0.26, 0.62, 1.02, 0.42, 0.82)
    put("white", 0.08, 0.68, 0.64, 1.0, 0.02, 0.42)
    put("white", 0.08, 1.32, 1.1, 1.92, 0.02, 0.07)
    put("glass", 0.08, 0.7, 1.08, 1.1, 0.07, 1.95)


def study_room(p):
    """Mesa compartida junto a la ventana; deja libre el paso del pasillo al patio."""
    cx, cy = p.x1 - 1.3, p.y1 - 1.05
    p.free("wood", cx, cy, 1.8, 0.8, 0.72, 0.76)
    for dx in (-0.84, 0.84):
        for dy in (-0.34, 0.34):
            p.free("dark", cx + dx, cy + dy, 0.05, 0.05, 0.02, 0.72)
    for dx in (-0.55, 0, 0.55):
        p.chair(cx + dx, cy - 0.6, back_y=-1)
        p.chair(cx + dx, cy + 0.6, back_y=1)


def furnish(group, level, room, base, footprint, collective):
    if room["type"] == "cuarto":
        return student_room(group, level, room, base, footprint)
    if room["type"] == "bano" and "unit" in room:
        return student_bath(group, room, base, footprint)
    p = Placer(group, level, room, base)
    cx, cy = (p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2
    kind = room["type"]
    if kind == "dormitorio":
        lateral = [s for s in p.sides() if s[0] == "x"]
        head = lateral[0]
        bed(p, head, 1.6 if "principal" in room["name"] else 1.05)
        other = next(s for s in p.sides() if s != head)
        wardrobe(p, other, 0.85, min(1.6, p.length(other) - 1.4))
        p.free("linen", cx, cy, 1.4, 1.0, 0.02, 0.03)
    elif kind == "sala":
        sofa = p.sides()[0]
        p.put("fabric", sofa, 0.5, 0.05, 2.3, 0.9, 0.08, 0.42)
        p.put("fabric", sofa, 0.5, 0.05, 2.3, 0.22, 0.42, 0.85)
        for along in (0.5 - 1.05 / p.length(sofa), 0.5 + 1.05 / p.length(sofa)):
            p.put("fabric", sofa, along, 0.27, 0.2, 0.68, 0.42, 0.62)
        p.put("linen", sofa, 0.5, 1.2, 2.2, 1.5, 0.02, 0.035)
        p.put("wood", sofa, 0.5, 1.5, 1.1, 0.6, 0.3, 0.38)
        p.put("dark", sofa, 0.5, 1.55, 1.0, 0.5, 0.02, 0.3)
        opposite = {"x0": "x1", "x1": "x0", "y0": "y1", "y1": "y0"}[sofa]
        p.put("wood", opposite, 0.5, 0, 1.8, 0.4, 0.1, 0.5)
        p.put("dark", opposite, 0.5, 0.05, 1.4, 0.06, 0.75, 1.55)
        p.plant(p.x1 - 0.45, p.y1 - 0.45)
    elif kind == "comedor":
        p.free("wood", cx, cy, 1.0, 1.9, 0.72, 0.78)
        for dx in (-0.42, 0.42):
            for dy in (-0.85, 0.85):
                p.free("dark", cx + dx, cy + dy, 0.06, 0.06, 0.02, 0.72)
        for dy in (-0.55, 0.1, 0.65):
            p.chair(cx - 0.72, cy + dy, back_x=-1)
            p.chair(cx + 0.72, cy + dy, back_x=1)
        p.plant(p.x1 - 0.45, p.y0 + 0.45)
    elif kind in ("cocina", "cocina-comun"):
        main, second = p.sides(windows_ok=True)[:2]
        # La cocina común deja libre la esquina del ingreso.
        common = kind == "cocina-comun"
        length = p.length(main) - (1.6 if common else 0.9)
        along = 0.6 if common else 0.42
        p.put("linen", main, along, 0, length, 0.6, 0.02, 0.86)
        p.put("dark", main, along, 0, length, 0.62, 0.86, 0.9)
        p.put("white", main, 0.25, 0.1, 0.55, 0.4, 0.9, 0.915)
        p.put("dark", main, 0.6, 0.08, 0.6, 0.45, 0.9, 0.93)
        p.put("white", main, 1.0, 0, 0.7, 0.68, 0.02, 1.85)
        if kind == "cocina-comun":
            p.free("wood", cx, cy, 1.4, 0.8, 0.72, 0.78)
            p.free("dark", cx, cy, 0.1, 0.1, 0.02, 0.72)
            for dx in (-0.4, 0.4):
                p.chair(cx + dx, cy - 0.6, back_y=-1)
                p.chair(cx + dx, cy + 0.6, back_y=1)
    elif kind == "bano":
        a, b = p.sides()[:2]
        p.put("white", a, 0.2, 0, 0.4, 0.62, 0.02, 0.42)
        p.put("white", a, 0.2, 0, 0.44, 0.18, 0.42, 0.82)
        p.put("wood", a, 0.75, 0, 0.6, 0.42, 0.45, 0.82)
        p.put("white", a, 0.75, 0.04, 0.5, 0.36, 0.82, 0.92)
        p.put("glass", a, 0.75, 0, 0.55, 0.02, 1.15, 1.85)
        if min(p.x1 - p.x0, p.y1 - p.y0) >= 1.8:
            p.put("white", b, 1.0, 0, 0.9, 0.9, 0.02, 0.07)
            p.put("glass", b, 1.0, 0.9, 0.9, 0.02, 0.07, 1.95)
    elif kind == "estudio" and collective:
        study_room(p)
    elif kind == "estudio":
        side = p.sides(windows_ok=True)[0]
        p.put("wood", side, 0.5, 0, 1.4, 0.6, 0.72, 0.76)
        for along in (0.5 - 0.65 / p.length(side), 0.5 + 0.65 / p.length(side)):
            p.put("dark", side, along, 0, 0.05, 0.55, 0.02, 0.72)
        p.put("dark", side, 0.5, 0.1, 0.55, 0.04, 0.9, 1.25)
        p.put("fabric", side, 0.5, 0.7, 0.48, 0.48, 0.4, 0.5)
        p.put("fabric", side, 0.5, 1.15, 0.48, 0.06, 0.5, 1.0)
    elif kind == "lavanderia":
        side = p.sides()[0]
        for along in (0.3, 0.6):
            p.put("white", side, along, 0, 0.65, 0.65, 0.02, 0.9)
            p.put("dark", side, along, 0.65, 0.4, 0.02, 0.25, 0.7)
    elif kind == "residuos":
        side = p.sides()[0]
        for along, material in ((0.25, "fabric"), (0.5, "dark"), (0.75, "car")):
            p.put(material, side, along, 0, 0.5, 0.5, 0.02, 0.9)
    elif kind == "cochera":
        car(p, cx, cy)


def car(p, cx, cy):
    p.free("car", cx, cy, 1.75, 4.1, 0.35, 0.85)
    p.free("glass", cx, cy + 0.2, 1.6, 2.1, 0.85, 1.35)
    p.free("car", cx, cy + 0.3, 1.6, 1.5, 1.35, 1.45)
    for dx in (-0.82, 0.82):
        for dy in (-1.35, 1.35):
            p.free("dark", cx + dx, cy + dy, 0.22, 0.66, 0.02, 0.66)
    for dx in (-0.6, 0.6):
        p.free("white", cx + dx, cy - 2.06, 0.35, 0.04, 0.6, 0.72)


# ---------------------------------------------------------------- exterior y techo

def site(project, option):
    lx0, ly0, lx1, ly1 = bounds(project["vertices"])
    fx0, fy0, fx1, fy1 = bounds(option["footprint"])
    pool = option.get("pool")
    # Retiro frontal pavimentado.
    box("site", "concrete", lx0, ly0, -0.05, lx1, fy0, 0.01)
    # Patio: césped alrededor de la piscina.
    holes = pool["polygon"] if pool else []
    patio = [[lx0, fy1], [lx1, fy1], [lx1, ly1], [lx0, ly1]]
    for x0, y0, x1, y1 in cells(patio, [p[0] for p in holes], [p[1] for p in holes]):
        if not (holes and inside(holes, (x0 + x1) / 2, (y0 + y1) / 2)):
            box("site", "grass", x0, y0, -0.1, x1, y1, 0.01)
    if pool:
        px0, py0, px1, py1 = bounds(holes)
        depth = pool["depth"]
        box("site", "pool", px0, py0, -depth - 0.1, px1, py1, -depth)
        rim = 0.2
        for x0, y0, x1, y1 in ((px0 - rim, py0 - rim, px1 + rim, py0), (px0 - rim, py1, px1 + rim, py1 + rim),
                               (px0 - rim, py0, px0, py1), (px1, py0, px1 + rim, py1)):
            box("site", "white", x0, y0, 0.0, x1, y1, 0.06)
        for x0, y0, x1, y1 in ((px0 - 0.05, py0, px0, py1), (px1, py0, px1 + 0.05, py1),
                               (px0, py0 - 0.05, px1, py0), (px0, py1, px1, py1 + 0.05)):
            box("site", "pool", x0, y0, -depth, x1, y1, 0.0)
        box("site", "water", px0, py0, -0.1, px1, py1, -0.08)
    # Cercos medianeros del patio.
    for x0, y0, x1, y1 in ((lx0, fy1, lx0 + 0.12, ly1), (lx1 - 0.12, fy1, lx1, ly1),
                           (lx0, ly1 - 0.12, lx1, ly1)):
        box("site", "facade", x0, y0, 0, x1, y1, 2.1)
    for x in (lx0 + 0.6, lx0 + 1.6):
        Placer("site", {"openings": []}, {"polygon": patio}, 0).plant(x, ly1 - 0.55)


def roof(project, option):
    fx0, fy0, fx1, fy1 = bounds(option["footprint"])
    top = option["floors"] * option["floorHeight"]
    half = WALL / 2
    box("roof", "concrete", fx0 - half, fy0 - half, top - SLAB, fx1 + half, fy1 + half, top)
    for x0, y0, x1, y1 in ((fx0 - half, fy0 - half, fx1 + half, fy0 + half),
                           (fx0 - half, fy1 - half, fx1 + half, fy1 + half),
                           (fx0 - half, fy0 + half, fx0 + half, fy1 - half),
                           (fx1 - half, fy0 + half, fx1 + half, fy1 - half)):
        box("roof", "accent", x0, y0, top, x1, y1, top + 0.45)
    # Alero sobre la fachada, solo si hay retiro.
    if fy0 - bounds(project["vertices"])[1] > 0.5:
        box("roof", "accent", fx0, fy0 - 0.45, top - SLAB, fx1, fy0 - half, top)


def facade_details(option, ground):
    """Listones en el segundo piso, alero del ingreso y pérgola de la cochera."""
    fx0, fy0, fx1, fy1 = bounds(option["footprint"])
    h = option["floorHeight"]
    if option["floors"] > 1:
        x = fx1 - 0.95
        while x < fx1 - 0.1:
            box("level-1", "wood", x, fy0 - 0.14, h + 0.05, x + 0.07, fy0 - WALL / 2, 2 * h - 0.2)
            x += 0.16
        box("level-1", "accent", fx0, fy0 - 0.11, h - SLAB, fx1, fy0 - WALL / 2, h + 0.04)
    for room in ground["rooms"]:
        if room["type"] != "cochera":
            continue
        x0, y0, x1, y1 = bounds(room["polygon"])
        y = y0 + 0.2
        while y < fy0:
            box("level-0", "wood", x0, y, 2.4, x1, y + 0.1, 2.52)
            y += 0.45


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
    for a, b, z0, z1 in ((0.25, 0.4, 0, 2.3), (1.6, 1.75, 0, 2.3), (0.25, 1.75, 2.15, 2.4)):
        box("level-0", "accent", a, face - 0.03, z0, b, face, z1)


# ---------------------------------------------------------------- escena y exportación

def linear(value):
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def material(name):
    color, roughness, alpha, texture, _ = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    shader = nodes["Principled BSDF"]
    rgb = [linear(int(color[i:i + 2], 16) / 255) for i in (1, 3, 5)]
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = roughness
    if texture:
        node = nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(os.path.join(HERE, "textures", f"{texture}.jpg"), check_existing=True)
        mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    if alpha < 1:
        shader.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    return mat


def emit():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials = {name: material(name) for name in {m for _, m in meshes}}
    groups = {}
    for group in sorted({g for g, _ in meshes}):
        groups[group] = bpy.data.objects.new(group, None)
        bpy.context.scene.collection.objects.link(groups[group])
    for (group, name), (verts, faces, uvs) in sorted(meshes.items()):
        mesh = bpy.data.meshes.new(f"{group}-{name}")
        mesh.from_pydata(verts, [], faces)
        layer = mesh.uv_layers.new()
        for loop, uv in zip(layer.data, uvs):
            loop.uv = uv
        mesh.materials.append(materials[name])
        obj = bpy.data.objects.new(mesh.name, mesh)
        obj.parent = groups[group]
        bpy.context.scene.collection.objects.link(obj)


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
        walls(group, level, base, height, option["footprint"])
        for room in level["rooms"]:
            furnish(group, level, room, base, bounds(option["footprint"]), collective)
            if room["type"] == "escalera" and index + 1 < option["floors"]:
                stairs(group, level, room, base, height, collective)
    (building_facade if collective else facade_details)(option, option["levels"][0])
    site(project, option)
    roof(project, option)
    emit()
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True)


main()
