import {
  bounds,
  centroid,
  edgeLengths,
  edges,
  outwardNormal,
  type BuildingOption,
  type Point,
  type Project,
} from "@proptech/geometry-engine";
import { meters } from "@/lib/format";

/** En SVG el eje y crece hacia abajo. */
const points = (polygon: readonly Point[]) => polygon.map(([x, y]) => `${x},${-y}`).join(" ");

export function Plan2D({ project, building }: { project: Project; building?: BuildingOption }) {
  const { vertices } = project;
  const box = bounds(vertices);
  const size = Math.max(box.maxX - box.minX, box.maxY - box.minY);
  const margin = size * 0.18;
  const font = size * 0.05;
  const lengths = edgeLengths(vertices);
  const center = centroid(vertices);

  return (
    <svg
      role="img"
      aria-label={`Plano del lote: lados de ${lengths.map(meters).join(", ")}`}
      className="h-full w-full"
      viewBox={`${box.minX - margin} ${-box.maxY - margin} ${box.maxX - box.minX + margin * 2} ${box.maxY - box.minY + margin * 2}`}
    >
      <polygon points={points(vertices)} fill="#e9e1d3" stroke="#426b5d" strokeWidth={size * 0.01} />
      {building && <polygon points={points(building.footprint)} fill="#426b5d" fillOpacity={0.45} />}
      {edges(vertices).map(([a, b], i) => {
        const normal = outwardNormal(vertices, a, b);
        const x = (a[0] + b[0]) / 2 + normal[0] * font * 1.4;
        const y = (a[1] + b[1]) / 2 + normal[1] * font * 1.4;
        return (
          <text key={i} x={x} y={-y} fontSize={font} textAnchor="middle" dominantBaseline="middle">
            {meters(lengths[i]!)}
          </text>
        );
      })}
      <text x={center[0]} y={-center[1]} fontSize={font} textAnchor="middle">
        {building ? "Volumen conceptual" : "Lote"}
      </text>
    </svg>
  );
}
