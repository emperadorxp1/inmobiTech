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
