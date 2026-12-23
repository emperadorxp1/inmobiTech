import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rectilinearOverlap, type Point } from "./geometry";
import { checkDesign } from "./rules";
import { parseProject } from "./schema";

const load = () =>
  JSON.parse(
    readFileSync(
      new URL("../../../data/projects/villa-jesus-c-03/project.json", import.meta.url),
      "utf8",
    ),
  );
const project = parseProject(load());
const [house, rooms] = project.buildingOptions;

describe("diseños del piloto", () => {
  it.each(project.buildingOptions.map((o) => [o.id, o] as const))(
    "%s cumple las reglas",
    (_, option) => {
      expect(option.levels).toHaveLength(option.floors);
      expect(checkDesign(project.vertices, option)).toEqual([]);
    },
  );

  it("ofrece 14 cuartos para estudiantes", () => {
    const units = rooms!.levels!.flatMap((l) => l.rooms.filter((r) => r.type === "cuarto"));
    expect(units).toHaveLength(14);
  });
});

describe("las reglas detectan errores", () => {
  const messages = (change: (option: NonNullable<typeof house>) => void) => {
    const option = structuredClone(house!);
    change(option);
    return checkDesign(project.vertices, option).map((i) => i.message);
  };

  it("ventana en muro medianero", () => {
    expect(
      messages((o) => o.levels![0]!.openings.push({ type: "ventana", from: [8, 4], to: [8, 6] })),
    ).toContain("Ventana en muro medianero");
  });

  it("ventanal alto sin balcón", () => {
    expect(messages((o) => delete o.levels![1]!.balconies)).toContain("Ventana baja sin balcón");
  });

  it("dormitorio sin ventana", () => {
    expect(
      messages((o) => {
        o.levels![1]!.openings = o.levels![1]!.openings.filter((x) => x.type !== "ventana");
      }),
    ).toContain("Ventana insuficiente");
  });

  it("escalera sin espacio", () => {
    expect(messages((o) => (o.floorHeight = 3.6))).toContain("La escalera no cabe");
  });

  it("escalera sin descanso de llegada", () => {
    expect(
      messages((o) => {
        for (const level of o.levels!) {
          level.rooms.find((r) => r.type === "escalera")!.polygon = [[0, 5.1], [2, 5.1], [2, 8.1], [0, 8.1]];
        }
      }),
    ).toContain("La escalera no cabe");
  });

  it("patio sin acceso común", () => {
    const check = (change: (ground: NonNullable<typeof rooms>["levels"] & object) => void) => {
      const option = structuredClone(rooms!);
      change(option.levels!);
      return checkDesign(project.vertices, option).map((i) => i.message);
    };
    expect(
      check(([ground]) => {
        ground!.openings = ground!.openings.filter((o) => !(o.type === "puerta" && o.from[1] === 12.55));
      }),
    ).toContain("El patio no tiene acceso");
    expect(
      check(([ground]) => {
        ground!.rooms.find((r) => r.id === "sala-estudio")!.unit = "103";
      }),
    ).toContain("El patio no tiene acceso");
  });

  it("ambientes solapados", () => {
    const data = load();
    data.buildingOptions[0].levels[0].rooms[1].polygon = [[2, 3], [8, 3], [8, 7.2], [2, 7.2]];
    expect(() => parseProject(data)).toThrow(/solapa/);
  });

  it("compartir un muro no es solaparse", () => {
    const square = (x: number): Point[] => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1]];
    expect(rectilinearOverlap(square(0), square(1))).toBe(false);
    expect(rectilinearOverlap(square(0), square(0.5))).toBe(true);
  });
});
