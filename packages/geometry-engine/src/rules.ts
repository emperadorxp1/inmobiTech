import { area, bounds, distance, edges, onBoundary, type Point } from "./geometry";
import type { BuildingOption, Level, Room } from "./schema";

/** "norma": leído en el texto publicado. "diseño": criterio propio, no es exigencia legal. */
type Rule = { value: number; source: string; status: "norma" | "diseño" };
const norm = (value: number, source: string): Rule => ({ value, source, status: "norma" });
const design = (value: number, source: string): Rule => ({ value, source, status: "diseño" });

export const RULES = {
  wall: design(0.15, "Muro de ladrillo tarrajeado"),
  slab: design(0.15, "Losa"),
  clearHeight: norm(2.3, "A.020 art. 9.1"),
  lodgingClearHeight: norm(2.4, "A.010 art. 18.1 (hospedaje)"),
  doorHeight: norm(2.1, "A.020 art. 12.2"),
  mainDoor: norm(0.9, "A.020 art. 12.2"),
  roomDoor: norm(0.8, "A.020 art. 12.2"),
  bathDoor: norm(0.7, "A.020 art. 12.2"),
  commonDoor: norm(1.2, "A.020 art. 12.2"),
  windowRatio: norm(0.1, "A.020 art. 12.4"),
  windowSill: norm(1.0, "A.020 art. 12.5"),
  windowHeight: design(1.2, "Ventana estándar"),
  homePassage: norm(0.9, "A.020 art. 13"),
  commonPassage: norm(1.2, "A.020 art. 13"),
  homeStairWidth: norm(0.9, "A.020 art. 15.1"),
  commonStairWidth: norm(1.2, "A.020 art. 15.2"),
  homeTread: norm(0.25, "A.010 art. 23.2"),
  lodgingTread: norm(0.28, "A.010 art. 23.2 (hospedaje)"),
  maxRiser: norm(0.18, "A.010 art. 23.2"),
  homeLightWell: norm(2.0, "A.020 art. 11.4"),
  commonLightWell: norm(2.1, "A.020 art. 11.4"),
  lightWellHeightRatio: norm(0.3, "A.020 art. 11.4, cuadro 4"),
  collectiveUnitArea: norm(16, "A.020 art. 8.1"),
  garageWidth: norm(2.7, "A.010 art. 54.1"),
  garageLength: norm(5.0, "A.010 art. 54.1"),
  bedroomArea: design(8, "Cama, velador y clóset"),
  bedroomSide: design(2.5, "Cama y paso"),
  bathArea: design(2.3, "Inodoro, lavatorio y ducha"),
  bathSide: design(1.2, "Ducha"),
  kitchenSide: design(1.8, "Mueble y paso"),
} as const satisfies Record<string, Rule>;

export type DesignIssue = { level: number; where: string; message: string };

const EPSILON = 1e-9;
const atLeast = (value: number, min: number) => value >= min - EPSILON;

/** Ambientes que deben tener ventana (A.020 art. 11: el resto admite ducto o luz artificial). */
const NEEDS_WINDOW = new Set<Room["type"]>([
  "dormitorio", "sala", "comedor", "cocina", "cocina-comun", "estudio", "cuarto",
]);

const sides = (room: Room) => {
  const box = bounds(room.polygon);
  return [box.maxX - box.minX, box.maxY - box.minY] as const;
};

const onRoom = (room: Room, opening: Level["openings"][number]) =>
  onBoundary(room.polygon, opening.from, opening.to);

/** Comprueba un diseño con ambientes. Sin `levels` no hay nada que revisar. */
export function checkDesign(lot: ReadonlyArray<Point>, option: BuildingOption): DesignIssue[] {
  if (!option.levels || !option.use) return [];
  const collective = option.use === "colectiva";
  const issues: DesignIssue[] = [];
  const add = (level: number, where: string, message: string) =>
    issues.push({ level, where, message });

  const clear = option.floorHeight - RULES.slab.value;
  const minClear = (collective ? RULES.lodgingClearHeight : RULES.clearHeight).value;
  if (!atLeast(clear, minClear)) add(0, option.id, "Altura libre insuficiente");

  // Fondo libre: las ventanas posteriores necesitan patio o pozo.
  const rear = bounds(lot).maxY - bounds(option.footprint).maxY;
  const wallHeight = option.floors * option.floorHeight + 1.1 - RULES.windowSill.value;
  const minRear = collective
    ? Math.max(RULES.commonLightWell.value, RULES.lightWellHeightRatio.value * wallHeight)
    : RULES.homeLightWell.value;
  if (!atLeast(rear, minRear)) add(0, "patio", `El patio mide ${rear} m y se piden ${minRear.toFixed(2)} m`);

  // Al patio se debe poder salir; en uso colectivo, sin pasar por un cuarto privado.
  const rearY = bounds(option.footprint).maxY;
  const ground = option.levels[0]!;
  const reachesPatio = ground.openings.some(
    (o) =>
      o.type !== "ventana" && o.from[1] === rearY && o.to[1] === rearY &&
      ground.rooms.some((room) => onRoom(room, o) && !(collective && room.unit)),
  );
  if (rear > EPSILON && !reachesPatio) add(0, "patio", "El patio no tiene acceso");

  // Linderos que no dan a la calle: medianeras, sin ventanas. Se asume la calle en y mínima.
  const streetY = bounds(lot).minY;
  const partyWalls = edges(lot).filter(([a, b]) => !(a[1] === streetY && b[1] === streetY));

  option.levels.forEach((level, index) => {
    for (const opening of level.openings) {
      const width = distance(opening.from, opening.to);
      if (!level.rooms.some((room) => onRoom(room, opening))) {
        add(index, opening.type, "Vano fuera de un muro");
      }
      if (opening.type === "ventana" && partyWalls.some(([a, b]) => onBoundary([a, b], opening.from, opening.to))) {
        add(index, opening.type, "Ventana en muro medianero");
      }
      // Un ventanal en un piso alto necesita una baranda delante.
      if (index > 0 && opening.type === "ventana" &&
          !atLeast(opening.sill ?? RULES.windowSill.value, RULES.windowSill.value) &&
          !level.balconies?.some((balcony) => onBoundary(balcony, opening.from, opening.to))) {
        add(index, opening.type, "Ventana baja sin balcón");
      }
      if (opening.type === "puerta") {
        const min = {
          principal: RULES.mainDoor, comun: RULES.commonDoor,
          ambiente: RULES.roomDoor, bano: RULES.bathDoor,
        }[opening.use ?? "ambiente"].value;
        if (!atLeast(width, min)) add(index, "puerta", `Puerta de ${width.toFixed(2)} m; mínimo ${min} m`);
      }
    }

    const units = new Map<string, number>();
    for (const room of level.rooms) {
      const [w, d] = sides(room);
      const size = area(room.polygon);
      if (room.unit) units.set(room.unit, (units.get(room.unit) ?? 0) + size);

      if (!level.openings.some((o) => o.type !== "ventana" && onRoom(room, o))) {
        add(index, room.id, "Ambiente sin acceso");
      }
      if (NEEDS_WINDOW.has(room.type)) {
        const glass = level.openings
          .filter((o) => o.type === "ventana" && onRoom(room, o))
          .reduce((sum, o) => sum + distance(o.from, o.to) * (o.height ?? RULES.windowHeight.value), 0);
        if (!atLeast(glass, size * RULES.windowRatio.value)) add(index, room.id, "Ventana insuficiente");
      }
      if ((room.type === "dormitorio" || room.type === "cuarto") &&
          (!atLeast(size, RULES.bedroomArea.value) || !atLeast(Math.min(w, d), RULES.bedroomSide.value))) {
        add(index, room.id, "Dormitorio pequeño");
      }
      if (room.type === "bano" &&
          (!atLeast(size, RULES.bathArea.value) || !atLeast(Math.min(w, d), RULES.bathSide.value))) {
        add(index, room.id, "Baño pequeño");
      }
      if (room.type === "cocina" && !atLeast(Math.min(w, d), RULES.kitchenSide.value)) {
        add(index, room.id, "Cocina angosta");
      }
      if (room.type === "cochera" &&
          (!atLeast(Math.min(w, d) - RULES.wall.value, RULES.garageWidth.value) ||
            !atLeast(Math.max(w, d) - RULES.wall.value / 2, RULES.garageLength.value))) {
        add(index, room.id, "Cochera menor que el cajón mínimo");
      }
      if (room.type === "escalera") {
        // Escalera en U: descanso de llegada, tramo y descanso intermedio. `w` ancho, `d` largo.
        const flight = (collective ? RULES.commonStairWidth : RULES.homeStairWidth).value;
        const tread = (collective ? RULES.lodgingTread : RULES.homeTread).value;
        const risers = Math.ceil(option.floorHeight / RULES.maxRiser.value - EPSILON);
        const length = (Math.ceil(risers / 2) - 1) * tread + 2 * flight + RULES.wall.value;
        if (!atLeast(w, 2 * flight + RULES.wall.value) || !atLeast(d, length)) {
          add(index, room.id, "La escalera no cabe");
        }
      }
    }
    if (collective) {
      for (const [unit, size] of units) {
        if (!atLeast(size, RULES.collectiveUnitArea.value)) {
          add(index, unit, `Cuarto de ${size.toFixed(2)} m²; mínimo 16 m²`);
        }
      }
    }
  });
  return issues;
}
