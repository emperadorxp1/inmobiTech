import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  area,
  centroid,
  containsPolygon,
  distanceFrom,
  edgeLengths,
  nearbyPlaces,
  outwardNormal,
  pathLength,
  perimeter,
  roadStrips,
  validatePolygon,
  walkingMinutes,
  type Point,
} from "./geometry";
import { parseProject, type BuildingOption } from "./schema";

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

describe("alrededores", () => {
  const square: Point[] = [[20, 0], [30, 0], [30, 10], [20, 10]];

  it("mide hasta el borde de un polígono o de una vía", () => {
    expect(distanceFrom(lot, { points: square })).toBe(12);
    expect(distanceFrom(lot, { points: [[-20, -50], [-20, 50]], width: 6 })).toBe(17);
    // La vía es abierta: no se une el último punto con el primero.
    expect(distanceFrom(lot, { points: [[-20, -20], [40, -20], [40, 60]], width: 4 })).toBe(18);
  });

  it("da 0 si se tocan o uno contiene al otro", () => {
    expect(distanceFrom(lot, { points: [[-5, 5], [20, 5]], width: 2 })).toBe(0);
    expect(distanceFrom(lot, { points: [[-9, -9], [99, -9], [99, 99], [-9, 99]] })).toBe(0);
    expect(distanceFrom(lot, { points: [[2, 2], [3, 2], [3, 3]] })).toBe(0);
  });

  it("agrupa por nombre y ordena por cercanía", () => {
    expect(
      nearbyPlaces(lot, [
        { name: "Campus", points: square.map(([x, y]): Point => [x + 50, y]) },
        { name: "Colegio", points: square.map(([x, y]): Point => [x + 5, y]) },
        { name: "Campus", points: square },
        { points: square },
      ]),
    ).toEqual([{ name: "Campus", distance: 12 }, { name: "Colegio", distance: 17 }]);
  });

  it("mide un recorrido abierto y su tiempo a pie", () => {
    expect(pathLength([[0, 0], [3, 4], [3, 14]])).toBe(15);
    expect(walkingMinutes(80)).toBe(1);
    expect(walkingMinutes(81)).toBe(2);
  });

  it("convierte una vía en franjas de su ancho", () => {
    const [strip, ...rest] = roadStrips({ points: [[0, 0], [10, 0]], width: 4 });
    expect(rest).toEqual([]);
    expect(area(strip!)).toBeCloseTo(14 * 4);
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

  it("rechaza un recorrido con tramos separados", () => {
    const data = structuredClone(pilot);
    data.environment.context.routes[0].segments[1].points[0] = [0, 0];
    expect(() => parseProject(data)).toThrow(/Cada tramo empieza/);
  });

  it.each([
    ["El balcón sale del lote", (o) => (o.levels![1]!.balconies = [[[3, -1], [8, -1], [8, 3], [3, 3]]])],
    ["El balcón invade la huella", (o) => (o.levels![1]!.balconies = [[[3, 2], [8, 2], [8, 4], [3, 4]]])],
    ["La ventana no cabe en el piso", (o) => (o.levels![0]!.openings.find((x) => x.type === "ventana")!.height = 2.7)],
    ["solo para ventanas", (o) => (o.levels![0]!.openings.find((x) => x.type === "puerta")!.sill = 0.5)],
    ["La terraza necesita una escalera", (o) => (o.levels![1]!.rooms = o.levels![1]!.rooms.filter((r) => r.type !== "escalera"))],
  ] as Array<[string, (house: BuildingOption) => void]>)("rechaza: %s", (message, change) => {
    const data = structuredClone(pilot);
    change(data.buildingOptions[0]);
    expect(() => parseProject(data)).toThrow(message);
  });

  it("rechaza geometría inválida y aristas inexistentes", () => {
    expect(() => parseProject({ ...pilot, vertices: [[0, 0], [1, 1]] })).toThrow();
    const street = { ...pilot.environment.street, edge: 9 };
    expect(() =>
      parseProject({ ...pilot, environment: { ...pilot.environment, street } }),
    ).toThrow();
  });
});
