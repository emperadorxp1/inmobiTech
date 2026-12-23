/** Punto en el plano del lote, en metros. */
export type Point = readonly [number, number];
export type Polygon = readonly Point[];

export type PolygonIssue =
  | "TOO_FEW_VERTICES"
  | "DUPLICATE_VERTEX"
  | "SELF_INTERSECTION"
  | "ZERO_AREA";

const EPS = 1e-9;

/** Aristas consecutivas, incluida la que cierra el polígono. */
export function edges(polygon: Polygon): Array<[Point, Point]> {
  return polygon.map((a, i) => [a, polygon[(i + 1) % polygon.length]!]);
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function edgeLengths(polygon: Polygon): number[] {
  return edges(polygon).map(([a, b]) => distance(a, b));
}

export function perimeter(polygon: Polygon): number {
  return edgeLengths(polygon).reduce((sum, length) => sum + length, 0);
}

/** Positiva si los vértices van en sentido antihorario. */
export function signedArea(polygon: Polygon): number {
  return edges(polygon).reduce((sum, [a, b]) => sum + a[0] * b[1] - b[0] * a[1], 0) / 2;
}

export function area(polygon: Polygon): number {
  return Math.abs(signedArea(polygon));
}

export function centroid(polygon: Polygon): Point {
  const signed = signedArea(polygon);
  if (Math.abs(signed) < EPS) throw new Error("Polígono sin área: no tiene centroide");
  let x = 0;
  let y = 0;
  for (const [a, b] of edges(polygon)) {
    const cross = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * cross;
    y += (a[1] + b[1]) * cross;
  }
  return [x / (6 * signed), y / (6 * signed)];
}

export function bounds(polygon: Polygon) {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/** Normal unitaria hacia fuera de la arista a→b del polígono dado. */
export function outwardNormal(polygon: Polygon, a: Point, b: Point): Point {
  const length = distance(a, b);
  const sign = signedArea(polygon) >= 0 ? 1 : -1;
  return [(sign * (b[1] - a[1])) / length, (-sign * (b[0] - a[0])) / length];
}

const orientation = (a: Point, b: Point, c: Point) => {
  const value = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return Math.abs(value) < EPS ? 0 : Math.sign(value);
};

const onSegment = (p: Point, a: Point, b: Point) =>
  orientation(a, b, p) === 0 &&
  p[0] >= Math.min(a[0], b[0]) - EPS &&
  p[0] <= Math.max(a[0], b[0]) + EPS &&
  p[1] >= Math.min(a[1], b[1]) - EPS &&
  p[1] <= Math.max(a[1], b[1]) + EPS;

const crosses = (a: Point, b: Point, c: Point, d: Point) =>
  orientation(a, b, c) * orientation(a, b, d) < 0 &&
  orientation(c, d, a) * orientation(c, d, b) < 0;

const touches = (a: Point, b: Point, c: Point, d: Point) =>
  crosses(a, b, c, d) ||
  onSegment(c, a, b) ||
  onSegment(d, a, b) ||
  onSegment(a, c, d) ||
  onSegment(b, c, d);

export function validatePolygon(polygon: Polygon): PolygonIssue[] {
  if (polygon.length < 3) return ["TOO_FEW_VERTICES"];

  const sides = edges(polygon);
  if (sides.some(([a, b]) => distance(a, b) < EPS)) return ["DUPLICATE_VERTEX"];

  const issues: PolygonIssue[] = [];
  const n = sides.length;
  const intersects = sides.some(([a, b], i) =>
    sides.some(([c, d], j) => {
      if (j <= i) return false;
      // Las aristas vecinas comparten un vértice: solo fallan si se solapan.
      if (j === i + 1) return onSegment(d, a, b) || onSegment(a, c, d);
      if (i === 0 && j === n - 1) return onSegment(c, a, b) || onSegment(b, c, d);
      return touches(a, b, c, d);
    }),
  );
  if (intersects) issues.push("SELF_INTERSECTION");
  if (area(polygon) < EPS) issues.push("ZERO_AREA");
  return issues;
}

/** El borde cuenta como interior. */
export function containsPoint(polygon: Polygon, point: Point): boolean {
  if (edges(polygon).some(([a, b]) => onSegment(point, a, b))) return true;
  let inside = false;
  for (const [a, b] of edges(polygon)) {
    if (a[1] > point[1] !== b[1] > point[1]) {
      const x = a[0] + ((point[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (point[0] < x) inside = !inside;
    }
  }
  return inside;
}

export function containsPolygon(outer: Polygon, inner: Polygon): boolean {
  return edges(inner).every(([a, b]) => {
    const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return (
      containsPoint(outer, a) &&
      containsPoint(outer, middle) &&
      !edges(outer).some(([c, d]) => crosses(a, b, c, d))
    );
  });
}

export function isRectilinear(polygon: Polygon): boolean {
  return edges(polygon).every(([a, b]) => a[0] === b[0] || a[1] === b[1]);
}

/** Celdas de la rejilla formada por las coordenadas dadas que quedan dentro del polígono. */
function cells(polygon: Polygon, xs: number[], ys: number[]) {
  const inside: Array<{ center: Point; width: number; height: number }> = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < ys.length; j++) {
      const center: Point = [(xs[i]! + xs[i + 1]!) / 2, (ys[j]! + ys[j + 1]!) / 2];
      if (containsPoint(polygon, center)) {
        inside.push({ center, width: xs[i + 1]! - xs[i]!, height: ys[j + 1]! - ys[j]! });
      }
    }
  }
  return inside;
}

const sorted = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

/** Solo para polígonos rectilíneos. Compartir un borde no es solaparse. */
export function rectilinearOverlap(a: Polygon, b: Polygon): boolean {
  const xs = sorted([...a, ...b].map(([x]) => x));
  const ys = sorted([...a, ...b].map(([, y]) => y));
  return cells(a, xs, ys).some(({ center }) => containsPoint(b, center));
}

/** Punto interior para rotular: el centro de la celda más grande (sirve en formas en L). */
export function labelPoint(polygon: Polygon): Point {
  const found = cells(polygon, sorted(polygon.map(([x]) => x)), sorted(polygon.map(([, y]) => y)));
  found.sort((a, b) => b.width * b.height - a.width * a.height);
  return found[0]?.center ?? centroid(polygon);
}

/** El segmento [from, to] está contenido en alguna arista del polígono. */
export function onBoundary(polygon: Polygon, from: Point, to: Point): boolean {
  return edges(polygon).some(([a, b]) =>
    [from, to].every(
      (p) =>
        Math.abs(distance(a, p) + distance(p, b) - distance(a, b)) < 1e-9,
    ),
  );
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const squared = dx * dx + dy * dy;
  if (squared < EPS) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / squared));
  return distance(p, [a[0] + t * dx, a[1] + t * dy]);
}

const pathEdges = (path: readonly Point[]): Array<[Point, Point]> =>
  path.slice(1).map((point, i) => [path[i]!, point]);

export function pathLength(path: readonly Point[]): number {
  return pathEdges(path).reduce((sum, [a, b]) => sum + distance(a, b), 0);
}

/** Paso tranquilo (4,8 km/h): criterio propio, no cuenta esperas en los cruces. */
const WALKING_METERS_PER_MINUTE = 80;

export function walkingMinutes(meters: number): number {
  return Math.ceil(meters / WALKING_METERS_PER_MINUTE);
}

/** Distancia mínima entre un polígono y otro, o una vía dada por su eje y su ancho. */
export function distanceFrom(polygon: Polygon, target: { points: readonly Point[]; width?: number }): number {
  const isRoad = target.width !== undefined;
  const sides = isRoad ? pathEdges(target.points) : edges(target.points);
  const overlaps =
    containsPoint(polygon, target.points[0]!) ||
    (!isRoad && containsPoint(target.points, polygon[0]!));
  if (overlaps) return 0;
  let nearest = Infinity;
  for (const [a, b] of edges(polygon)) {
    for (const [c, d] of sides) {
      if (touches(a, b, c, d)) return 0;
      nearest = Math.min(
        nearest,
        distanceToSegment(a, c, d),
        distanceToSegment(b, c, d),
        distanceToSegment(c, a, b),
        distanceToSegment(d, a, b),
      );
    }
  }
  return Math.max(0, nearest - (target.width ?? 0) / 2);
}

/** Un rectángulo por tramo de vía; se alargan medio ancho para cubrir los quiebres. */
export function roadStrips({ points, width }: { points: readonly Point[]; width: number }): Point[][] {
  return pathEdges(points)
    .filter(([a, b]) => distance(a, b) > EPS)
    .map(([a, b]) => {
      const scale = width / 2 / distance(a, b);
      const [ux, uy] = [(b[0] - a[0]) * scale, (b[1] - a[1]) * scale];
      return [
        [a[0] - ux + uy, a[1] - uy - ux],
        [b[0] + ux + uy, b[1] + uy - ux],
        [b[0] + ux - uy, b[1] + uy + ux],
        [a[0] - ux - uy, a[1] - uy + ux],
      ];
    });
}

/** Lugares con nombre, del más cercano al más lejano; si uno tiene varias partes, cuenta la más próxima. */
export function nearbyPlaces(
  polygon: Polygon,
  places: ReadonlyArray<{ name?: string | undefined; points: readonly Point[]; width?: number }>,
): Array<{ name: string; distance: number }> {
  const nearest = new Map<string, number>();
  for (const place of places) {
    if (!place.name) continue;
    nearest.set(place.name, Math.min(nearest.get(place.name) ?? Infinity, distanceFrom(polygon, place)));
  }
  return [...nearest]
    .map(([name, value]) => ({ name, distance: value }))
    .sort((a, b) => a.distance - b.distance);
}

/** Cámara de las imágenes; ver `framing` en el esquema. */
type Camera = {
  target: readonly [number, number, number];
  yaw: number;
  pitch: number;
  distance: number;
  fov: number;
  aspect: number;
  shift: readonly [number, number];
};

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Posición de la cámara en metros del lote: [x, y, altura]. */
export function cameraPosition({ target, yaw, pitch, distance }: Camera): [number, number, number] {
  const flat = distance * Math.cos(radians(pitch));
  return [
    target[0] + flat * Math.cos(radians(yaw)),
    target[1] + flat * Math.sin(radians(yaw)),
    target[2] + distance * Math.sin(radians(pitch)),
  ];
}

/** Dónde cae un punto del lote en la imagen, en % desde la esquina superior izquierda. */
export function projectToImage(camera: Camera, [x, y]: Point, height = 0): Point {
  const position = cameraPosition(camera);
  const offset = [x - position[0], y - position[1], height - position[2]] as const;
  const [yaw, pitch] = [radians(camera.yaw), radians(camera.pitch)];
  // Ejes de la cámara, que mira hacia el objetivo.
  const forward = [-Math.cos(yaw) * Math.cos(pitch), -Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch)] as const;
  const right = [-Math.sin(yaw), Math.cos(yaw), 0] as const;
  const up = [-Math.cos(yaw) * Math.sin(pitch), -Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch)] as const;
  const along = (axis: readonly [number, number, number]) =>
    offset[0] * axis[0] + offset[1] * axis[1] + offset[2] * axis[2];
  const scale = 1 / (2 * Math.tan(radians(camera.fov) / 2) * along(forward));
  return [
    (0.5 + along(right) * scale - camera.shift[0]) * 100,
    (0.5 - (along(up) * scale - camera.shift[1]) * camera.aspect) * 100,
  ];
}

/** Cuartos que se alquilan, de abajo hacia arriba. */
export function rentableRooms<R extends { type: string }>(levels: ReadonlyArray<{ rooms: readonly R[] }> = []): R[] {
  return levels.flatMap(({ rooms }) => rooms.filter(({ type }) => type === "cuarto"));
}

/** Ingreso bruto mensual: sin gastos, impuestos ni meses vacíos. */
export function monthlyIncome(rooms: number, rent: number): number {
  return rooms * rent;
}
