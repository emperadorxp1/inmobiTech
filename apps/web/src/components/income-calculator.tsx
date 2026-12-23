"use client";

import { bounds, monthlyIncome, type BuildingOption, type Point } from "@proptech/geometry-engine";
import { useRef, useState, type KeyboardEvent } from "react";
import { money } from "@/lib/format";

type Level = NonNullable<BuildingOption["levels"]>[number];

/** Vista desde la calle, girada como las imágenes. */
const see = ([x, y]: Point, z = 0): Point => [0.788 * x - 0.616 * y, -(0.616 * x + 0.788 * y) * 0.72 - z * 0.7];
const depth = ([x, y]: Point) => 0.616 * x + 0.788 * y;
const path = (points: readonly Point[]) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;
const LOW_WALL = 1.3;

/** Muros sin repetir, de atrás hacia adelante, con los cuartos que tocan. */
function lowWalls({ rooms }: Level) {
  const walls = new Map<string, { a: Point; b: Point; units: string[] }>();
  for (const { unit, polygon } of rooms) {
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length]!;
      const key = [a, b].map(String).sort().join("|");
      const wall = walls.get(key) ?? { a, b, units: [] };
      if (unit) wall.units.push(unit);
      walls.set(key, wall);
    });
  }
  return [...walls.values()].sort((p, q) => depth(q.a) + depth(q.b) - depth(p.a) - depth(p.b));
}

/** Al desplazar la página con el dedo encima, el navegador cancela el gesto: se recupera el valor. */
function Slider({ id, min, max, step, value, text, onValue }: {
  id: string;
  min: number;
  max: number;
  step: number;
  value: number;
  text: string;
  onValue: (value: number) => void;
}) {
  const before = useRef(value);
  return (
    <input
      type="range" id={id} name={id} min={min} max={max} step={step} value={value} aria-valuetext={text}
      onPointerDown={() => (before.current = value)}
      onPointerCancel={() => onValue(before.current)}
      onChange={(event) => onValue(Number(event.target.value))}
    />
  );
}

export function IncomeCalculator({ levels, footprint, rental }: {
  levels: Level[];
  footprint: readonly Point[];
  rental: NonNullable<BuildingOption["rental"]>;
}) {
  const floors = levels.map((level) => ({
    level,
    walls: lowWalls(level),
    rooms: level.rooms.filter(({ type }) => type === "cuarto"),
  }));
  const units = floors.flatMap(({ rooms }) => rooms.map((room) => room.unit ?? room.id));
  // De entrada no se muestran todos alquilados: sería el mejor caso.
  const [lit, setLit] = useState(() => new Set(units.slice(0, Math.round(units.length * 0.8))));
  const [rent, setRent] = useState(rental.amount);
  const show = (amount: number) => money(amount, rental.currency);

  const adjust = (count: number) => {
    const next = new Set(lit);
    for (const unit of units) if (next.size < count) next.add(unit);
    for (const unit of [...units].reverse()) if (next.size > count) next.delete(unit);
    setLit(next);
  };
  const toggle = (unit: string) => {
    const next = new Set(lit);
    if (!next.delete(unit)) next.add(unit);
    setLit(next);
  };

  const count = lit.size;
  const total = show(monthlyIncome(count, rent));
  // Los pisos se alternan a los lados para que ninguno tape a otro.
  const box = bounds(footprint.map((point) => see(point)));
  const [width, height] = [box.maxX - box.minX, box.maxY - box.minY];
  const [column, step] = [width * 1.1, height * 0.57];
  const top = (levels.length - 1) * step;

  return (
    <section className="ingresos" id="ingresos" aria-labelledby="ingresos-titulo">
      <div className="cuenta">
        <h2 id="ingresos-titulo">Enciende los cuartos que alquilarías</h2>
        <output className="resultado" htmlFor="cuartos renta">
          <span className="total">{total}</span> <span className="unidad">al mes, bruto estimado</span>
        </output>
        <p className="operacion">
          {count === 0
            ? "Enciende un cuarto para calcular."
            : count === units.length
            ? `Los ${count} cuartos alquilados, a ${show(rent)} cada uno.`
            : `Ejemplo con ${count} ${count === 1 ? "cuarto" : "cuartos"} a ${show(rent)} cada uno. Con los ${units.length} alquilados serían ${show(monthlyIncome(units.length, rent))}.`}
        </p>
        <div className="control">
          <label htmlFor="cuartos">Cuartos alquilados</label>
          <span className="valor">{count} de {units.length}</span>
          <Slider id="cuartos" min={0} max={units.length} step={1} value={count} text={`${count} de ${units.length}`} onValue={adjust} />
        </div>
        <div className="control">
          <label htmlFor="renta">Alquiler mensual por cuarto</label>
          <span className="valor">{show(rent)}</span>
          <Slider id="renta" min={rental.range[0]} max={rental.range[1]} step={50} value={rent} text={show(rent)} onValue={setRent} />
        </div>
        <p className="aviso">
          <strong>Es un ingreso bruto estimado.</strong> No incluye el costo de construir, gastos, impuestos ni meses
          vacíos. El alquiler de {show(rental.amount)} es {rental.source}. El edificio es una idea conceptual y requiere
          aprobación municipal.
        </p>
      </div>
      <div className="edificio">
        <svg
          role="group"
          aria-label="Cuartos por piso"
          viewBox={`${box.minX - 0.5} ${(box.minY - top - 1.8).toFixed(2)} ${(width + column + 1).toFixed(2)} ${(height + top + 4.4).toFixed(2)}`}
        >
          {floors.map(({ level, walls, rooms }, index) => (
            <g key={index} transform={`translate(${index % 2 ? column.toFixed(2) : 0} ${(-index * step).toFixed(2)})`}>
              <path className="losa" d={path(footprint.map((point) => see(point, -0.6)))} />
              <text className="piso-nombre" x={1.6} y={1.5}>Piso {index + 1}</text>
              {level.rooms.map((room) => {
                const unit = room.unit ?? (room.type === "cuarto" ? room.id : undefined);
                return (
                  <path
                    key={room.id}
                    className={unit ? `ambiente cuarto ${lit.has(unit) ? "encendido" : ""}` : "ambiente"}
                    d={path(room.polygon.map((point) => see(point)))}
                    {...(unit && room.type === "cuarto" && {
                      role: "checkbox",
                      tabIndex: 0,
                      "aria-checked": lit.has(unit),
                      "aria-label": room.name,
                      onKeyDown: (event: KeyboardEvent) => {
                        if (event.key !== " " && event.key !== "Enter") return;
                        event.preventDefault();
                        toggle(unit);
                      },
                    })}
                    onClick={unit ? () => toggle(unit) : undefined}
                  />
                );
              })}
              {walls.map(({ a, b, units: near }, i) => (
                <path
                  key={i}
                  className={`muro ${near.some((unit) => lit.has(unit)) ? "encendido" : ""}`}
                  d={path([see(a), see(b), see(b, LOW_WALL), see(a, LOW_WALL)])}
                />
              ))}
              {rooms.map((room) => {
                const { minX, maxX, minY, maxY } = bounds(room.polygon);
                const [x, y] = see([(minX + maxX) / 2, (minY + maxY) / 2]);
                return (
                  <text key={room.id} aria-hidden="true" className={`numero ${lit.has(room.unit ?? room.id) ? "encendido" : ""}`} x={x.toFixed(2)} y={y.toFixed(2)}>
                    {room.name.replace(/^\D+/, "")}
                  </text>
                );
              })}
            </g>
          ))}
        </svg>
        <p>Toca un cuarto para encenderlo o apagarlo.</p>
      </div>
    </section>
  );
}
