import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

type Gltf = {
  scenes: [{ nodes: number[] }];
  nodes: Array<{ name: string; children?: number[]; mesh?: number; translation?: number[]; scale?: number[] }>;
  meshes: Array<{ primitives: Array<{ attributes: { POSITION: number } }> }>;
  accessors: Array<{ min: number[]; max: number[]; normalized?: boolean; componentType: number }>;
};

/** Caja envolvente de cada nodo raíz, leída del bloque JSON del GLB. */
function boundsByNode(file: string) {
  const data = readFileSync(file);
  const gltf: Gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString("utf8"));
  return new Map(
    gltf.scenes[0].nodes.map((index) => {
      const root = gltf.nodes[index]!;
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (const child of root.children ?? []) {
        const node = gltf.nodes[child]!;
        for (const primitive of gltf.meshes[node.mesh!]!.primitives) {
          const accessor = gltf.accessors[primitive.attributes.POSITION]!;
          // KHR_mesh_quantization: enteros de 16 bits normalizados.
          const unit = accessor.normalized ? (accessor.componentType === 5122 ? 32767 : 65535) : 1;
          for (let axis = 0; axis < 3; axis++) {
            const place = (v: number) =>
              (v / unit) * (node.scale?.[axis] ?? 1) + (node.translation?.[axis] ?? 0);
            min[axis] = Math.min(min[axis]!, place(accessor.min[axis]!));
            max[axis] = Math.max(max[axis]!, place(accessor.max[axis]!));
          }
        }
      }
      return [root.name, { min, max }];
    }),
  );
}

test("las medidas del GLB coinciden con project.json", ({}, info) => {
  test.skip(info.project.name !== "escritorio", "No depende del navegador");
  const project = JSON.parse(
    readFileSync("../../data/projects/villa-jesus-c-03/project.json", "utf8"),
  );
  for (const option of project.buildingOptions.filter((o: { model?: string }) => o.model)) {
    const nodes = boundsByNode(`public${option.model}`);
    const [fx0, fy0] = option.footprint[0];
    const [fx1, fy1] = option.footprint[2];
    const roof = nodes.get("roof")!;
    // Eje x igual al del lote; el eje z del modelo es -y. Muros de 0,15 m.
    expect(roof.min[0]).toBeCloseTo(fx0 - 0.075, 2);
    expect(roof.max[0]).toBeCloseTo(fx1 + 0.075, 2);
    expect(-roof.min[2]!).toBeCloseTo(fy1 + 0.075, 2);
    // Con terraza, lo más alto es la cubierta de la escalera (2,4 m + 0,1 m).
    const crown = option.terrace ? 2.5 : 0.45;
    expect(roof.max[1]).toBeCloseTo(option.floors * option.floorHeight + crown, 2);
    expect(-nodes.get("site")!.min[2]!).toBeCloseTo(project.vertices[2][1], 2);
    expect(-nodes.get("level-0")!.max[2]!).toBeLessThanOrEqual(fy0);
    expect([...nodes.keys()].filter((n) => n.startsWith("level-"))).toHaveLength(option.floors);
  }
});
