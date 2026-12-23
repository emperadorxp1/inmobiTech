"""Genera las imágenes de la página de venta a partir de los GLB del visor, sin modificarlos.

Uso: Blender --background --factory-startup --python-exit-code 1 --python render.py -- \
       <proyecto> [ancho] [muestras] [imagen ...]

La cámara es `framing` de project.json, la misma que usa el visor: así la imagen y el 3D coinciden.
Las imágenes quedan en apps/web/public/renders/<proyecto>/.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CUT = 1.5  # altura del corte sobre el piso, en metros
SKY, GROUND, ROAD, PARCEL, CLAY = "#dce5e6", "#dbe3e3", "#c6d0d1", "#e6eae8", "#dfe5e4"
SAND, LINE, SECTION = "#cbbfa8", "#f2b705", "#151d22"

args = sys.argv[sys.argv.index("--") + 1:]
project_id = args[0]
width = int(args[1]) if len(args) > 1 else 3000
samples = int(args[2]) if len(args) > 2 else 128
wanted = args[3:]
out = f"{ROOT}/apps/web/public/renders/{project_id}"
with open(f"{ROOT}/data/projects/{project_id}/project.json") as file:
    project = json.load(file)
lot, framing = project["vertices"], project["framing"]
environment = project["environment"]
context = environment.get("context", {})
xs, ys = [p[0] for p in lot], [p[1] for p in lot]
center = ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)


def linear(color):
    channels = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels] + [1]


def material(name, color, emission=0):
    item = bpy.data.materials.new(name)
    item.use_nodes = True
    shader = item.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = linear("#000000" if emission else color)
    shader.inputs["Specular IOR Level"].default_value = 0 if emission else 0.3
    shader.inputs["Roughness"].default_value = 0.95
    shader.inputs["Emission Color"].default_value = linear(color)
    shader.inputs["Emission Strength"].default_value = emission
    return item


def soil():
    """Tierra con variación suave, para que el lote vacío no parezca una placa."""
    item = material("soil", SAND)
    nodes, links = item.node_tree.nodes, item.node_tree.links
    noise, ramp, bump = [nodes.new(f"ShaderNode{kind}") for kind in ("TexNoise", "ValToRGB", "Bump")]
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.4, 12
    noise.inputs["Roughness"].default_value = 0.72
    links.new(nodes.new("ShaderNodeTexCoord").outputs["Object"], noise.inputs["Vector"])
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.3, 0.72
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = linear("#b3a285"), linear("#d8cdb8")
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    bump.inputs["Distance"].default_value = 0.25
    links.new(bump.outputs["Normal"], nodes["Principled BSDF"].inputs["Normal"])
    return item


def prism(name, points, z0, z1, mat):
    """Extruye un polígono; con z0 == z1 queda una sola cara."""
    mesh = bmesh.new()
    face = mesh.faces.new([mesh.verts.new((x, y, z0)) for x, y in points])
    if z1 > z0:
        moved = bmesh.ops.extrude_face_region(mesh, geom=[face])["geom"]
        bmesh.ops.translate(mesh, vec=(0, 0, z1 - z0), verts=[v for v in moved if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    if z1 == z0 and face.normal.z < 0:
        face.normal_flip()
    data = bpy.data.meshes.new(name)
    mesh.to_mesh(data)
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def strips(points, size):
    for a, b in zip(points, points[1:]):
        length = math.dist(a, b)
        if length < 1e-6:
            continue
        ux, uy = [(b[i] - a[i]) / length * size / 2 for i in (0, 1)]
        yield [(a[0] - ux + uy, a[1] - uy - ux), (b[0] + ux + uy, b[1] + uy - ux),
               (b[0] + ux - uy, b[1] + uy + ux), (a[0] - ux - uy, a[1] - uy + ux)]


def near(points):
    return min(math.dist(center, p) for p in points) < 260


def build_context():
    ground, road = material("ground", GROUND), material("road", ROAD)
    parcel, clay = material("parcel", PARCEL), material("clay", CLAY)
    prism("ground", [(-900, -900), (900, -900), (900, 900), (-900, 900)], -0.06, -0.06, ground)
    for i, item in enumerate(context.get("roads", [])):
        if near(item["points"]):
            for j, quad in enumerate(strips(item["points"], item["width"])):
                z = -0.055 + i * 3e-4 + j * 1e-5
                prism("road", quad, z, z, road)
    street = environment["street"]
    a, b = lot[street["edge"]], lot[(street["edge"] + 1) % len(lot)]
    # El pasaje corre a lo largo de los lotes vecinos.
    left = min(p[0] for n in environment["neighbors"] for p in n["vertices"] if p[1] < max(ys) - 1)
    right = max(p[0] for n in environment["neighbors"] for p in n["vertices"] if p[1] < max(ys) - 1)
    prism("street", [(left, a[1] - street["width"]), (right, a[1] - street["width"]), (right, a[1]), (left, b[1])],
          -0.03, -0.03, road)
    for item in environment["neighbors"]:
        if not item.get("uncertain"):
            prism("parcel", item["vertices"], -0.05, 0, parcel)
    for item in context.get("buildings", []):
        if near(item["points"]):
            prism("building", item["points"], -0.05, item.get("floors", 1) * 3, clay)


def build_outline():
    """Contorno del lote. Devuelve el tramo del fondo, que solo se ve con el lote vacío."""
    t, line = 0.16, material("line", LINE, 1)
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    for quad in ((x0 - t, y0 - t, x1 + t, y0), (x0 - t, y1 - t, x1 + t, y1), (x0 - t, y0, x0, y1), (x1, y0, x1 + t, y1)):
        qx0, qy0, qx1, qy1 = quad
        side = prism("outline", [(qx0, qy0), (qx1, qy0), (qx1, qy1), (qx0, qy1)], 0, 0.08, line)
        side.visible_diffuse = False
        if qy1 == y1 and qy0 > y0:
            back = side
    return back


def load_option(option):
    """Importa el GLB y aplica las transformaciones para poder cortar en metros."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{ROOT}/apps/web/public{option['model']}")
    bpy.context.view_layer.update()
    objects = [o for o in bpy.data.objects if o not in before]
    # Agua opaca: translúcida refleja el cielo claro y se ve blanca desde esta cámara.
    for item in bpy.data.materials:
        if item.name.split(".")[0] == "water":
            shader = item.node_tree.nodes["Principled BSDF"]
            shader.inputs["Base Color"].default_value = linear("#2f93ad")
            shader.inputs["Alpha"].default_value = 1
            shader.inputs["Roughness"].default_value = 0.4
    for obj in objects:
        if obj.type == "MESH":
            world = obj.matrix_world.copy()
            obj.parent = None
            obj.data.transform(world)
            obj.matrix_world.identity()
            if obj.name.startswith("site-water"):
                obj.data.transform(Matrix.Translation((0, 0, 0.06)))  # por encima del suelo de la escena
    return [o for o in objects if o.type == "MESH"]


def islands(mesh):
    """Grupos de vértices unidos: en estos GLB, cada uno es una cara plana de una caja."""
    pending = set(mesh.verts)
    while pending:
        stack, group = [pending.pop()], []
        while stack:
            vert = stack.pop()
            group.append(vert)
            for edge in vert.link_edges:
                other = edge.other_vert(vert)
                if other in pending:
                    pending.remove(other)
                    stack.append(other)
        yield group


def section_caps(mesh, z):
    """Rectángulos que deja cada caja al cortarla: sus cuatro caras verticales cruzan z."""
    along_x, along_y = set(), set()
    for group in islands(mesh):
        x, y, h = [[round(v.co[i], 3) for v in group] for i in range(3)]
        if not min(h) < z < max(h):
            continue
        if max(y) - min(y) < 2e-3 and max(x) > min(x):
            along_x.add((min(x), max(x), y[0]))
        elif max(x) - min(x) < 2e-3 and max(y) > min(y):
            along_y.add((min(y), max(y), x[0]))
    for x0, x1, y0 in along_x:
        for a, b, y1 in along_x:
            if (a, b) == (x0, x1) and y1 > y0 and {(y0, y1, x0), (y0, y1, x1)} <= along_y:
                yield [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def round_caps(mesh, z):
    """Contornos cerrados que dejan las piezas curvas o biseladas al cortarlas."""
    cut = [e for e in mesh.edges if all(abs(v.co.z - z) < 1e-5 for v in e.verts)]
    links = {}
    for edge in cut:
        a, b = [(round(v.co.x, 3), round(v.co.y, 3)) for v in edge.verts]
        if a != b:
            links.setdefault(a, set()).add(b)
            links.setdefault(b, set()).add(a)
    pending = set(links)
    while pending:
        loop, previous = [pending.pop()], None
        while True:
            onward = [p for p in links[loop[-1]] if p != previous]
            previous = loop[-1]
            if len(links[loop[-1]]) != 2 or not onward or onward[0] == loop[0] or onward[0] not in pending:
                break
            pending.discard(onward[0])
            loop.append(onward[0])
        if len(loop) > 4 and loop[0] in links[loop[-1]]:
            yield loop


def prepare(obj, z, section):
    """Corta en z y tapa los cortes: los muros en negro y lo demás con su propio material."""
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    kind = obj.name.split(".")[0].split("-", 2)[-1]
    mat = section if kind in ("wall", "facade", "plaster") else obj.data.materials[0]
    caps = list(section_caps(mesh, z))
    bmesh.ops.bisect_plane(mesh, geom=mesh.verts[:] + mesh.edges[:] + mesh.faces[:],
                           plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_outer=True)
    for i, points in enumerate(caps + list(round_caps(mesh, z))):
        top = z + 0.001 + i * 2e-5 + (0.004 if mat is section else 0)
        prism("cap", points, top, top, mat)
    mesh.to_mesh(obj.data)


def set_camera(scene):
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    target = Vector(framing["target"])
    yaw, pitch, far = math.radians(framing["yaw"]), math.radians(framing["pitch"]), framing["distance"]
    camera.location = target + far * Vector((math.cos(yaw) * math.cos(pitch), math.sin(yaw) * math.cos(pitch), math.sin(pitch)))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.angle = math.radians(framing["fov"])
    camera.data.shift_x, camera.data.shift_y = framing["shift"]


def scene_setup():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    preferences = bpy.context.preferences.addons["cycles"].preferences
    if sys.platform == "darwin":
        preferences.compute_device_type = "METAL"
        preferences.get_devices()
        for device in preferences.devices:
            device.use = device.type == "METAL"
        scene.cycles.device = "GPU"
    scene.render.resolution_x, scene.render.resolution_y = width, round(width / framing["aspect"])
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 84
    scene.world = bpy.data.worlds.new("world")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = linear(SKY)
    background.inputs["Strength"].default_value = 0.62
    # Luz de estudio: no representa la orientación real, que está por confirmar.
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.data.color = 2.3, math.radians(3), (1, 0.95, 0.87)
    sun.rotation_euler = (math.radians(48), 0, math.radians(-62))
    scene.collection.objects.link(sun)
    return scene


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="cycles")
os.makedirs(out, exist_ok=True)
scene = scene_setup()
set_camera(scene)
build_context()
back_line = build_outline()
base = set(bpy.data.objects)
section = material("section", SECTION)

shots = [("lote", None, None)]
for option in project["buildingOptions"]:
    shots.append((option["id"], option, None))
    levels = {v["level"] for v in option.get("presentation", {}).get("views", []) if "level" in v}
    shots += [(f"{option['id']}-piso-{level + 1}", option, level) for level in sorted(levels)]

for name, option, level in shots:
    if wanted and name not in wanted:
        continue
    for obj in [o for o in bpy.data.objects if o not in base]:
        bpy.data.objects.remove(obj, do_unlink=True)
    back_line.hide_render = option is not None
    if option is None:
        prism("soil", lot, 0, 0.02, soil())
    else:
        for obj in load_option(option):
            group = obj.name.split(".")[0]
            if level is not None and (group.startswith("roof") or (group.startswith("level-") and int(group.split("-")[1]) > level)):
                obj.hide_render = True
                continue
            if level is not None and group.startswith(f"level-{level}"):
                prepare(obj, level * option["floorHeight"] + CUT, section)
    scene.render.filepath = f"{out}/{name}.webp"
    bpy.ops.render.render(write_still=True)
