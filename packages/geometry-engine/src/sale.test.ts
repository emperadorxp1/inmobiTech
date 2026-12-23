import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { monthlyIncome, projectToImage, rentableRooms, type Point } from "./geometry";
import { parseProject, type Project } from "./schema";

const pilot = JSON.parse(
  readFileSync(new URL("../../../data/projects/villa-jesus-c-03/project.json", import.meta.url), "utf8"),
);
const project = parseProject(pilot);

describe("venta", () => {
  it("cuenta los cuartos desde los ambientes", () => {
    const [house, building] = project.buildingOptions;
    expect(rentableRooms(building!.levels)).toHaveLength(14);
    expect(rentableRooms(house!.levels)).toHaveLength(0);
    expect(rentableRooms()).toHaveLength(0);
  });

  it.each([[11, 7700], [14, 9800], [0, 0]])("%i cuartos a S/ 700 dan %i", (rooms, total) => {
    expect(monthlyIncome(rooms, 700)).toBe(total);
  });

  // Valores que da Blender con la misma cámara (world_to_camera_view).
  it.each([
    [[0, 0], [79.3, 87.99]],
    [[8, 0], [90.14, 74.89]],
    [[8, 16], [73.31, 47.6]],
    [[0, 16], [63.08, 57.34]],
  ] as Array<[Point, Point]>)("proyecta %j igual que la imagen", (point, expected) => {
    const [x, y] = projectToImage(project.framing!, point);
    expect(x).toBeCloseTo(expected[0], 1);
    expect(y).toBeCloseTo(expected[1], 1);
  });

  it.each([
    ["Las imágenes necesitan su encuadre", (p) => delete p.framing],
    ["un piso que no existe", (p) => (p.buildingOptions[0]!.presentation!.views[1]!.level = 7)],
    ["No hay cuartos para alquilar", (p) => (p.buildingOptions[0]!.rental = p.buildingOptions[1]!.rental)],
    ["fuera de sus límites", (p) => (p.buildingOptions[1]!.rental!.amount = 5000)],
  ] as Array<[string, (p: Project) => void]>)("rechaza: %s", (message, change) => {
    const data = structuredClone(pilot);
    change(data);
    expect(() => parseProject(data)).toThrow(message);
  });
});
