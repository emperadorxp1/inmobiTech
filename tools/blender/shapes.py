"""Piezas geométricas del generador: acumula mallas por (grupo, material) y las exporta.

Cada cara guarda sus propias UV. Las piezas curvas comparten vértices para verse suaves.
"""
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
EPS = 1e-6

# nombre: color sRGB, rugosidad y, si hace falta, opacidad, metal, emisión, textura, normal y metros por repetición
MATERIALS = {
    "wall": dict(color="#f3eee4", rough=0.9),
    "facade": dict(color="#ece5d6", rough=0.9),
    "plaster": dict(color="#f6f4ee", rough=0.85),
    "accent": dict(color="#2f4a41", rough=0.7),
    "wood_floor": dict(color="#ffffff", rough=0.55, texture="wood", scale=1.6),
    "tiles": dict(color="#d9d6cd", rough=0.3),
    "concrete": dict(color="#ffffff", rough=0.9, texture="concrete", normal="concrete", scale=2.5),
    "grass": dict(color="#ffffff", rough=1, texture="grass", normal="grass", scale=1.5),
    "wood": dict(color="#ffffff", rough=0.55, texture="timber", normal="timber", scale=1.0),
    "dark": dict(color="#25292c", rough=0.45),
    "metal": dict(color="#c4c8ca", rough=0.25, metal=1),
    "white": dict(color="#fafafa", rough=0.25),
    "linen": dict(color="#d6cab6", rough=1, normal="fabric", scale=0.5),
    "sheet": dict(color="#f5f3ee", rough=1),
    "fabric": dict(color="#49705f", rough=1, normal="fabric", scale=0.5),
    "lamp": dict(color="#fff1d6", rough=0.9, emission=0.9),
    "glass": dict(color="#b9d3da", rough=0.03, alpha=0.26),
    "mirror": dict(color="#dfe8ea", rough=0.05, metal=1),
    "water": dict(color="#2f9ab5", rough=0.06, alpha=0.86),
    "pool": dict(color="#8fd4e2", rough=0.4),
    "car": dict(color="#51646c", rough=0.25, metal=0.4),
    "car_glass": dict(color="#1d2529", rough=0.08),
    "leaf": dict(color="#4d7f43", rough=0.8),
    "leaf_dark": dict(color="#3a6638", rough=0.85),
    "bark": dict(color="#7b6250", rough=1),
}

# (grupo, material) -> [vértices, caras, uvs por esquina de cara]
meshes = {}


def _store(group, material):
    return meshes.setdefault((group, material), ([], [], []))


def _uv(point, normal, scale):
    axis = max(range(3), key=lambda i: abs(normal[i]))
    u, v = [c for i, c in enumerate(point) if i != axis]
    return u / scale, v / scale


def _add(group, material, bm, transform=None):
    """Pasa un bmesh al acumulador."""
    if transform is not None:
        bm.transform(transform)
        if transform.determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    verts, faces, uvs = _store(group, material)
    start = len(verts)
    scale = MATERIALS[material].get("scale", 1)
    bm.verts.index_update()
    bm.normal_update()
    verts.extend(tuple(v.co) for v in bm.verts)
    for face in bm.faces:
        faces.append(tuple(start + v.index for v in face.verts))
        uvs.extend(_uv(v.co, face.normal, scale) for v in face.verts)
    bm.free()


def box(group, material, x0, y0, z0, x1, y1, z1, radius=0):
    """Caja recta o, con `radius`, de bordes redondeados."""
    size = (x1 - x0, y1 - y0, z1 - z0)
    if min(size) < EPS:
        return
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bm.transform(Matrix.LocRotScale(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), None, size))
    radius = min(radius, min(size) * 0.49)
    if radius > 0.004:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=radius, segments=3 if radius > 0.03 else 1,
                        profile=0.5, affect="EDGES", clamp_overlap=True)
    else:
        bmesh.ops.split_edges(bm, edges=bm.edges)
    _add(group, material, bm)


def lathe(group, material, x, y, profile, sx=1, sy=1, segments=16):
    """Pieza de revolución de eje vertical. `profile`: [(radio, z)] de abajo hacia arriba."""
    bm = bmesh.new()
    rings = []
    for radius, z in profile:
        if radius < EPS:
            rings.append([bm.verts.new((x, y, z))])
        else:
            rings.append([bm.verts.new((x + math.cos(a) * radius * sx, y + math.sin(a) * radius * sy, z))
                          for a in (2 * math.pi * i / segments for i in range(segments))])
    for low, high in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            loop = [low[i % len(low)], low[j % len(low)], high[j % len(high)], high[i % len(high)]]
            loop = list(dict.fromkeys(loop))
            if len(loop) > 2:
                bm.faces.new(loop)
    if len(rings[0]) > 1:
        bm.faces.new(reversed(rings[0]))
    if len(rings[-1]) > 1:
        bm.faces.new(rings[-1])
    _add(group, material, bm)


def tube(group, material, start, end, radius, end_radius=None, segments=8):
    """Cilindro o cono entre dos puntos cualesquiera."""
    start, end = Vector(start), Vector(end)
    length = (end - start).length
    if length < EPS:
        return
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius,
                          radius2=radius if end_radius is None else end_radius, depth=length)
    turn = (end - start).to_track_quat("Z", "Y").to_matrix().to_4x4()
    _add(group, material, bm, Matrix.Translation((start + end) / 2) @ turn)


def blob(group, material, center, size, seed=0, rough=0.16, detail=2):
    """Masa irregular, para copas y arbustos."""
    noise = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    for vert in bm.verts:
        vert.co *= 1 + noise.uniform(-rough, rough)
        vert.co = Vector(center) + Vector(c * s for c, s in zip(vert.co, size))
    _add(group, material, bm)


def leaves(group, material, center, reach, height, count, seed=0, width=0.09):
    """Hojas arqueadas que nacen de un punto."""
    noise = random.Random(seed)
    bm = bmesh.new()
    for n in range(count):
        angle = 2 * math.pi * n / count + noise.uniform(-0.3, 0.3)
        out = reach * noise.uniform(0.7, 1.1)
        up = height * noise.uniform(0.7, 1.1)
        ax, ay = math.cos(angle), math.sin(angle)
        rows = []
        for t in (0, 0.3, 0.6, 0.85, 1):
            half = width * math.sin(math.pi * (0.12 + 0.86 * t)) * 0.7
            r, z = out * t, up * math.sin(t * 2.1) * 1.1
            rows.append([bm.verts.new((center[0] + ax * r + side * -ay * half, center[1] + ay * r + side * ax * half,
                                       center[2] + z)) for side in (-1, 1)])
        for low, high in zip(rows, rows[1:]):
            bm.faces.new((low[0], low[1], high[1], high[0]))
    _add(group, material, bm)


def extrude_x(group, material, outline, x0, x1, taper=0, radius=0.03):
    """Perfil lateral [(y, z)] extruido a lo ancho; `taper` estrecha cada lado por metro de altura."""
    base = min(z for _, z in outline)
    bm = bmesh.new()
    left = [bm.verts.new((x0 + taper * (z - base), y, z)) for y, z in outline]
    right = [bm.verts.new((x1 - taper * (z - base), y, z)) for y, z in outline]
    bm.faces.new(left)
    bm.faces.new(reversed(right))
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        bm.faces.new((left[j], left[i], right[i], right[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if radius:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=radius, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    _add(group, material, bm)


class Frame:
    """Ejes locales de un mueble: u a lo largo del muro, v hacia el ambiente y z desde el piso."""

    def __init__(self, group, origin, u, v, base):
        self.group, self.origin, self.u, self.v, self.base = group, origin, u, v, base

    def at(self, u, v, z=0):
        return (self.origin[0] + self.u[0] * u + self.v[0] * v,
                self.origin[1] + self.u[1] * u + self.v[1] * v, self.base + z)

    def shift(self, u, v):
        return Frame(self.group, self.at(u, v)[:2], self.u, self.v, self.base)

    def turned(self, u=0, v=0):
        """Mismo punto, mirando al lado contrario."""
        return Frame(self.group, self.at(u, v)[:2], [-c for c in self.u], [-c for c in self.v], self.base)

    def box(self, material, u0, u1, v0, v1, z0, z1, radius=0):
        a, b = self.at(u0, v0), self.at(u1, v1)
        box(self.group, material, min(a[0], b[0]), min(a[1], b[1]), self.base + z0,
            max(a[0], b[0]), max(a[1], b[1]), self.base + z1, radius)

    def lathe(self, material, u, v, profile, su=1, sv=1, segments=16):
        x, y, _ = self.at(u, v)
        sx, sy = (su, sv) if abs(self.u[0]) > 0.5 else (sv, su)
        lathe(self.group, material, x, y, [(r, self.base + z) for r, z in profile], sx, sy, segments)

    def tube(self, material, start, end, radius, end_radius=None, segments=8):
        tube(self.group, material, self.at(*start), self.at(*end), radius, end_radius, segments)


# ---------------------------------------------------------------- exportación

def _linear(value):
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def _image(name, data=False):
    image = bpy.data.images.load(os.path.join(HERE, "textures", f"{name}.jpg"), check_existing=True)
    if data:
        image.colorspace_settings.name = "Non-Color"
    return image


def _material(name):
    spec = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    rgb = [_linear(int(spec["color"][i:i + 2], 16) / 255) for i in (1, 3, 5)]
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = spec["rough"]
    shader.inputs["Metallic"].default_value = spec.get("metal", 0)
    if "emission" in spec:
        shader.inputs["Emission Color"].default_value = (*rgb, 1)
        shader.inputs["Emission Strength"].default_value = spec["emission"]
    if "texture" in spec:
        node = nodes.new("ShaderNodeTexImage")
        node.image = _image(spec["texture"])
        links.new(node.outputs["Color"], shader.inputs["Base Color"])
    if "normal" in spec:
        node, bump = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeNormalMap")
        node.image = _image(f"{spec['normal']}_n", data=True)
        bump.inputs["Strength"].default_value = 0.6
        links.new(node.outputs["Color"], bump.inputs["Color"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    if spec.get("alpha", 1) < 1:
        shader.inputs["Alpha"].default_value = spec["alpha"]
        mat.surface_render_method = "BLENDED"
    mat.use_backface_culling = not name.startswith("leaf")
    return mat


def emit():
    """Crea un nodo por grupo y una malla por material."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials = {name: _material(name) for name in {m for _, m in meshes}}
    groups = {}
    for group in sorted({g for g, _ in meshes}):
        groups[group] = bpy.data.objects.new(group, None)
        bpy.context.scene.collection.objects.link(groups[group])
    for (group, name), (verts, faces, uvs) in sorted(meshes.items()):
        mesh = bpy.data.meshes.new(f"{group}-{name}")
        mesh.from_pydata(verts, [], faces)
        mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
        if not name.startswith("leaf"):
            mesh.set_sharp_from_angle(angle=math.radians(40))
        if {"texture", "normal"} & MATERIALS[name].keys():
            layer = mesh.uv_layers.new()
            layer.data.foreach_set("uv", [c for uv in uvs for c in uv])
        mesh.materials.append(materials[name])
        obj = bpy.data.objects.new(mesh.name, mesh)
        obj.parent = groups[group]
        bpy.context.scene.collection.objects.link(obj)
