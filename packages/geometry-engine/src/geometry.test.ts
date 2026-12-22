import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  area,
  centroid,
  containsPolygon,
  edgeLengths,
  outwardNormal,
  perimeter,
  validatePolygon,
  type Point,
} from "./geometry";
import { parseProject } from "./schema";

const lot: Point[] = [[0, 0], [8, 0], [8, 16], [0, 16]];
const lShape: Point[] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];
const pilot = JSON.parse(
  readFileSync(
    new URL("../../../data/projects/villa-jesus-c-03/project.json", import.meta.url),
    "utf8",
  ),
);

describe("medidas", () => {
  it("calcula el lote piloto", () => {
    expect(area(lot)).toBe(128);
    expect(perimeter(lot)).toBe(48);
    expect(edgeLengths(lot)).toEqual([8, 16, 8, 16]);
    expect(centroid(lot)).toEqual([4, 8]);
  });

  it("admite polígonos irregulares en cualquier sentido", () => {
    expect(area(lShape)).toBe(64);
    expect(area([...lShape].reverse())).toBe(64);
    expect(validatePolygon(lShape)).toEqual([]);
  });

  it("apunta la normal hacia fuera en cualquier sentido", () => {
    for (const [polygon, a, b] of [
      [lot, lot[0]!, lot[1]!],
      [[...lot].reverse(), lot[1]!, lot[0]!],
    ] as const) {
      const [x, y] = outwardNormal(polygon, a, b);
      expect(x).toBeCloseTo(0);
      expect(y).toBeCloseTo(-1);
    }
  });
});

describe("validación", () => {
  it.each([
    ["TOO_FEW_VERTICES", [[0, 0], [1, 0]]],
    ["DUPLICATE_VERTEX", [[0, 0], [0, 0], [1, 1]]],
    ["SELF_INTERSECTION", [[0, 0], [4, 4], [4, 0], [0, 4]]],
    ["SELF_INTERSECTION", [[0, 0], [8, 0], [4, 0], [4, 4]]],
    ["ZERO_AREA", [[0, 0], [1, 0], [2, 0]]],
  ] as Array<[string, Point[]]>)("detecta %s", (issue, polygon) => {
    expect(validatePolygon(polygon)).toContain(issue);
  });

  it("detecta una huella fuera del lote", () => {
    expect(containsPolygon(lot, [[0, 2], [8, 2], [8, 14], [0, 14]])).toBe(true);
    expect(containsPolygon(lot, [[0, 2], [9, 2], [9, 14], [0, 14]])).toBe(false);
    // Vértices dentro, pero una arista cruza el hueco de la L.
    expect(containsPolygon(lShape, [[1, 9], [9, 1], [1, 1]])).toBe(false);
  });
});

describe("contrato del proyecto", () => {
  it("acepta el proyecto piloto", () => {
    expect(parseProject(pilot).id).toBe("villa-jesus-c-03");
  });

  it("rechaza geometría inválida y aristas inexistentes", () => {
    expect(() => parseProject({ ...pilot, vertices: [[0, 0], [1, 1]] })).toThrow();
    const street = { ...pilot.environment.street, edge: 9 };
    expect(() =>
      parseProject({ ...pilot, environment: { ...pilot.environment, street } }),
    ).toThrow();
  });
});
