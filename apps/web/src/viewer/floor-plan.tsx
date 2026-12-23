import {
  area,
  bounds,
  labelPoint,
  RULES,
  type BuildingOption,
  type Point,
  type Project,
  type Room,
} from "@proptech/geometry-engine";
import { squareMeters, streetName } from "@/lib/format";

/** En SVG el eje y crece hacia abajo. */
const points = (polygon: readonly Point[]) => polygon.map(([x, y]) => `${x},${-y}`).join(" ");
const decimal = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });

const FILL: Record<Room["type"], string> = {
  dormitorio: "#efe4d0", cuarto: "#efe4d0", sala: "#e3ebe4", comedor: "#e3ebe4",
  estudio: "#e3ebe4", cocina: "#f4ead2", "cocina-comun": "#f4ead2", bano: "#d7e6ee",
  lavanderia: "#d7e6ee", hall: "#ffffff", escalera: "#e2e2e2", cochera: "#d9d9d6",
  residuos: "#d9d9d6",
};

export function roomSize(room: Room) {
  const box = bounds(room.polygon);
  const size = `${decimal.format(box.maxX - box.minX)} × ${decimal.format(box.maxY - box.minY)}`;
  // En formas en L, el ancho × largo es el del rectángulo que las contiene.
  return room.polygon.length === 4 ? `${size} m` : "forma en L";
}

export function FloorPlan({ project, building, level }: {
  project: Project;
  building: BuildingOption;
  level: number;
}) {
  const floor = building.levels![level]!;
  const box = bounds(project.vertices);
  const line = (a: Point, b: Point) => ({ x1: a[0], y1: -a[1], x2: b[0], y2: -b[1] });

  return (
    <svg
      role="img"
      aria-label={`Plano del piso ${level + 1} de ${building.name}`}
      className="h-full w-full"
      viewBox={`${box.minX - 0.4} ${-box.maxY - 0.4} ${box.maxX - box.minX + 0.8} ${box.maxY - box.minY + 1.3}`}
    >
      <polygon points={points(project.vertices)} fill="#f3efe4" stroke="#f2b705" strokeWidth={0.06} />
      {level === 0 && building.pool && (
        <polygon points={points(building.pool.polygon)} fill="#7cc4e0" />
      )}
      {floor.balconies?.map((balcony, i) => (
        <polygon key={i} points={points(balcony)} fill="#ffffff" stroke="#46535a" strokeWidth={0.06} />
      ))}
      {floor.rooms.map((room) => (
        <polygon
          key={room.id}
          points={points(room.polygon)}
          fill={FILL[room.type]}
          stroke="#151d22"
          strokeWidth={RULES.wall.value}
        />
      ))}
      {floor.openings.map((opening, i) => (
        <g key={i}>
          <line {...line(opening.from, opening.to)} stroke="#ffffff" strokeWidth={0.19} />
          {opening.type === "ventana" && (
            <line {...line(opening.from, opening.to)} stroke="#2f86b7" strokeWidth={0.1} />
          )}
          {opening.type === "puerta" && (
            <line {...line(opening.from, opening.to)} stroke="#a0682f" strokeWidth={0.07} />
          )}
        </g>
      ))}
      {floor.rooms.map((room, i) => {
        const [x, y] = labelPoint(room.polygon);
        return (
          <g key={room.id} textAnchor="middle" fill="#151d22">
            <text x={x} y={-y - 0.08} fontSize={0.23} className="hidden sm:block">
              {room.name}
              <tspan x={x} dy={0.28} fontSize={0.2}>{squareMeters(area(room.polygon))}</tspan>
            </text>
            {/* En el celular el nombre no se leería: va el número de la lista. */}
            <text x={x} y={-y + 0.15} fontSize={0.42} fontWeight={600} className="sm:hidden">{i + 1}</text>
          </g>
        );
      })}
      <text x={(box.minX + box.maxX) / 2} y={-box.minY + 0.6} fontSize={0.32} textAnchor="middle">
        {streetName(project.environment.street.name)} (calle)
      </text>
    </svg>
  );
}
