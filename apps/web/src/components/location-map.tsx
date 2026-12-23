import { bounds, distance, centroid, type Point, type Project } from "@proptech/geometry-engine";

/** En SVG el eje y crece hacia abajo. */
const line = (points: readonly Point[]) => `M${points.map(([x, y]) => `${x} ${-y}`).join("L")}`;
const REACH = 260;

/** Mapa del lote y la ruta a pie. Ubicación aproximada: sin norte ni escala. */
export function LocationMap({ project }: { project: Project }) {
  const { vertices, presentation, environment } = project;
  const context = environment.context!;
  const route = context.routes?.[0];
  const path = route?.segments.flatMap(({ points }) => points) ?? [];
  const box = bounds([...vertices, ...path]);
  const middle: Point = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2];
  const height = box.maxY - box.minY + 40;
  const width = height * 0.8;
  const near = ({ points }: { points: readonly Point[] }) => points.some((point) => distance(point, middle) < REACH);
  const [lotX, lotY] = [bounds(vertices).maxX + 5, centroid(vertices)[1] - 5];
  const end = path.at(-1);

  return (
    <svg
      className="mapa"
      role="img"
      aria-label={route ? `Mapa del lote y ${route.name.toLowerCase()}` : "Mapa de los alrededores del lote"}
      viewBox={`${(middle[0] + 30 - width / 2).toFixed(1)} ${(-middle[1] - height / 2).toFixed(1)} ${width.toFixed(1)} ${height.toFixed(1)}`}
    >
      {context.areas.filter(near).map(({ kind, points }, i) => (
        <path key={i} className={`area ${kind}`} d={`${line(points)}Z`} />
      ))}
      {context.roads.filter(near).map((road, i) => (
        <path key={i} className="via" strokeWidth={road.width} d={line(road.points)} />
      ))}
      {context.buildings.filter(near).map(({ name, uncertain, points }, i) => (
        <path key={i} className={name && !uncertain ? "construccion nombre" : "construccion"} d={`${line(points)}Z`} />
      ))}
      {["ruta-borde", "ruta"].map((kind) =>
        route?.segments.map(({ status, points }, i) => (
          <path key={kind + i} className={`${kind} ${status === "supuesto" ? "supuesta" : ""}`} d={line(points)} />
        )),
      )}
      <path className="lote" d={`${line(vertices)}Z`} />
      <text x={lotX} y={-lotY}>Este lote</text>
      {route && end && (
        <>
          <circle cx={end[0]} cy={-end[1]} r={4.5} />
          <text x={end[0] + 9} y={-end[1] + 3}>{route.destination}</text>
        </>
      )}
      {presentation?.place?.labels.map(({ text, at: [x, y], angle, minor }) => (
        <text key={text} x={x} y={-y} className={minor ? "menor" : undefined} transform={angle ? `rotate(${angle} ${x} ${-y})` : undefined}>
          {text.split("\n").map((part, i) => <tspan key={i} x={x} dy={i ? "1.1em" : 0}>{part}</tspan>)}
        </text>
      ))}
    </svg>
  );
}
