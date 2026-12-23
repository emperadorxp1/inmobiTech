"use client";

import {
  area,
  bounds,
  centroid,
  distance,
  edgeLengths,
  edges,
  outwardNormal,
  pathLength,
  roadStrips,
  walkingMinutes,
  type BuildingOption,
  type Point,
  type Project,
  type SiteContext,
} from "@proptech/geometry-engine";
import { Html, Line, OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { createContext, Suspense, use, useEffect, useMemo, useRef, type ComponentRef, type RefObject } from "react";
import { ExtrudeGeometry, Path, Shape } from "three";
import { meters } from "@/lib/format";
import { useViewerStore } from "./store";

// Convención: 1 unidad = 1 m y el punto [x, y] del lote es (x, altura, -y).
const toScene = ([x, y]: Point, height = 0): [number, number, number] => [x, height, -y];
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0];

const shapeOf = (polygon: readonly Point[]) => {
  const shape = new Shape();
  polygon.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return shape;
};

function Surface({ polygon, color, height, outline, hole }: {
  polygon: readonly Point[];
  color: string;
  height: number;
  outline: string;
  hole?: readonly Point[];
}) {
  const shape = useMemo(() => {
    const result = shapeOf(polygon);
    if (hole) result.holes.push(new Path(shapeOf(hole).getPoints()));
    return result;
  }, [polygon, hole]);
  return (
    <>
      <mesh rotation={FLAT} position-y={height}>
        <shapeGeometry args={[shape]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <Line
        points={[...polygon, polygon[0]!].map((p) => toScene(p, height + 0.02))}
        color={outline}
        lineWidth={2}
      />
    </>
  );
}

/**
 * Contenedor fijo de las etiquetas. Sin él, drei cambia de destino durante el
 * montaje y la primera etiqueta queda vacía.
 */
const LabelLayer = createContext<RefObject<HTMLDivElement> | undefined>(undefined);

function Label({ position, children, className }: {
  position: [number, number, number];
  children: string;
  className: string;
}) {
  const layer = use(LabelLayer);
  return (
    <Html portal={layer} position={position} center zIndexRange={[10, 0]} className="pointer-events-none">
      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${className}`}>
        {children}
      </span>
    </Html>
  );
}

const AREA_COLORS = { universidad: "#c3d3c4", colegio: "#dcd2bd" };
/** Altura esquemática por piso; sin dato de pisos se dibuja uno. */
const CONTEXT_FLOOR = 3;

/** Recorrido a pie: continuo si la vereda figura en el mapa, punteado si es supuesta. */
function Route({ route, labels }: { route: NonNullable<SiteContext["routes"]>[number]; labels: boolean }) {
  const path = route.segments.flatMap((segment) => segment.points);
  const middle = path[Math.floor(path.length / 2)]!;
  return (
    <>
      {route.segments.map(({ status, points }, i) => (
        <Line
          key={i}
          points={points.map((p) => toScene(p, 0.3))}
          color="#c2410c"
          lineWidth={4}
          dashed={status === "supuesto"}
          dashSize={3}
          gapSize={2}
        />
      ))}
      {labels && (
        <>
          <Label position={toScene(middle, 1)} className="bg-[#c2410c] text-white">
            {`≈ ${walkingMinutes(pathLength(path))} min a pie`}
          </Label>
          <Label position={toScene(path.at(-1)!, 1)} className="bg-[#c2410c] font-semibold text-white">
            {route.destination}
          </Label>
        </>
      )}
    </>
  );
}

/** Alrededores aproximados: por debajo del lote y sus vecinos, que mandan donde se crucen. */
function Context({ context, labels }: { context: SiteContext; labels: boolean }) {
  const roads = useMemo(() => context.roads.flatMap(roadStrips).map(shapeOf), [context]);
  const blocks = useMemo(() => {
    const byHeight = new Map<string, { named: boolean; height: number; shapes: Shape[] }>();
    for (const { name, floors = 1, points } of context.buildings) {
      const key = `${floors}-${Boolean(name)}`;
      const block = byHeight.get(key) ?? { named: Boolean(name), height: floors * CONTEXT_FLOOR, shapes: [] };
      block.shapes.push(shapeOf(points));
      byHeight.set(key, block);
    }
    return [...byHeight];
  }, [context]);
  // Una etiqueta por nombre: en la parte más grande del lugar y en el punto más céntrico de la vía.
  // Los edificios con nombre van en la lista; aquí se taparían entre sí.
  const names = useMemo(() => {
    const found = new Map<string, [number, number, number]>();
    for (const { name, points } of [...context.areas].sort((p, q) => area(q.points) - area(p.points))) {
      if (!found.has(name)) found.set(name, toScene(centroid(points), 4));
    }
    const { minX, maxX, minY, maxY } = bounds([...context.areas, ...context.roads].flatMap((item) => item.points));
    const middle: Point = [(minX + maxX) / 2, (minY + maxY) / 2];
    const nearest = new Map<string, Point>();
    for (const { name, points } of context.roads) {
      if (!name) continue;
      for (const point of points) {
        const current = nearest.get(name);
        if (!current || distance(point, middle) < distance(current, middle)) nearest.set(name, point);
      }
    }
    for (const [name, point] of nearest) found.set(name, toScene(point, 1));
    return [...found];
  }, [context]);

  return (
    <group>
      {context.areas.map((item, i) => (
        <mesh key={i} rotation={FLAT} position-y={-0.4}>
          <shapeGeometry args={[shapeOf(item.points)]} />
          <meshStandardMaterial color={AREA_COLORS[item.kind]} />
        </mesh>
      ))}
      <mesh rotation={FLAT} position-y={-0.2}>
        <shapeGeometry args={[roads]} />
        <meshStandardMaterial color="#a3a8ab" />
      </mesh>
      {blocks.map(([key, { named, height, shapes }]) => (
        <mesh key={key} rotation={FLAT} position-y={-0.2}>
          <extrudeGeometry args={[shapes, { depth: height, bevelEnabled: false }]} />
          <meshStandardMaterial color={named ? "#8fae9d" : "#cfd3cf"} />
        </mesh>
      ))}
      {context.routes?.map((route) => <Route key={route.name} route={route} labels={labels} />)}
      {labels &&
        names.map(([name, position]) => (
          <Label key={name} position={position} className="bg-white/90 shadow">
            {name}
          </Label>
        ))}
    </group>
  );
}

function Terrain({ project, hole }: { project: Project; hole?: readonly Point[] }) {
  const surroundings = useViewerStore((s) => s.surroundings);
  const { vertices, environment } = project;
  const lengths = edgeLengths(vertices);

  const [a, b] = edges(vertices)[environment.street.edge]!;
  const normal = outwardNormal(vertices, a, b);
  const length = distance(a, b);
  const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const extra = 10;
  const start: Point = [a[0] - along[0] * extra, a[1] - along[1] * extra];
  const end: Point = [b[0] + along[0] * extra, b[1] + along[1] * extra];
  const offset = ([x, y]: Point, d: number): Point => [x + normal[0] * d, y + normal[1] * d];
  const street = [start, end, offset(end, environment.street.width), offset(start, environment.street.width)];

  return (
    <group>
      <Surface polygon={street} color="#8d9296" outline="#7a8085" height={-0.02} />
      {environment.context && <Context context={environment.context} labels={surroundings} />}
      {surroundings && (
        <Label position={toScene(centroid(vertices), 25)} className="bg-carbon font-semibold text-white">
          Este lote
        </Label>
      )}
      {!surroundings && (
        <Label
          position={toScene(offset([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], environment.street.width * 0.45))}
          className="bg-carbon/70 text-white"
        >
          {environment.street.name}
        </Label>
      )}
      {environment.neighbors.map((neighbor) => (
        <group key={neighbor.label}>
          <Surface polygon={neighbor.vertices} color="#d3d6d0" outline="#aab0a8" height={-0.01} />
          {!surroundings && (
            <Label position={toScene(centroid(neighbor.vertices))} className="text-carbon/60">
              {neighbor.label}
            </Label>
          )}
        </group>
      ))}
      <Surface polygon={vertices} color="#d9c9a8" outline="#426b5d" height={0} hole={hole} />
      {!surroundings && edges(vertices).map(([from, to], i) => {
        const out = outwardNormal(vertices, from, to);
        const middle: Point = [(from[0] + to[0]) / 2 + out[0] * 0.8, (from[1] + to[1]) / 2 + out[1] * 0.8];
        return (
          <Label key={i} position={toScene(middle, 0.1)} className="bg-white font-semibold shadow">
            {meters(lengths[i]!)}
          </Label>
        );
      })}
    </group>
  );
}

const SLAB = 0.15;
const WALL = 0.15;

function Slab({ polygon, height, color }: { polygon: readonly Point[]; height: number; color: string }) {
  const geometry = useMemo(
    () => new ExtrudeGeometry(shapeOf(polygon), { depth: SLAB, bevelEnabled: false }),
    [polygon],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} rotation={FLAT} position-y={height}>
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

/** Muros por arista, con una franja de vidrio; así el último piso se ve sin techo. */
function Floor({ footprint, base, height }: { footprint: readonly Point[]; base: number; height: number }) {
  return (
    <group position-y={base}>
      <Slab polygon={footprint} height={0} color="#b9a98c" />
      {edges(footprint).map(([a, b], i) => {
        const length = distance(a, b);
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const center: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return (
          <group key={i} position={toScene(center)} rotation-y={angle}>
            <mesh position-y={SLAB + (height - SLAB) / 2}>
              <boxGeometry args={[length + WALL, height - SLAB, WALL]} />
              <meshStandardMaterial color="#f4efe6" />
            </mesh>
            <mesh position-y={SLAB + height * 0.45}>
              <boxGeometry args={[length * 0.7, height * 0.35, WALL + 0.04]} />
              <meshStandardMaterial color="#5d7d8c" />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function Building({ option }: { option: BuildingOption }) {
  const visibleFloors = useViewerStore((s) => s.visibleFloors);
  const showRoof = useViewerStore((s) => s.showRoof);
  const floors = Math.min(visibleFloors, option.floors);
  return (
    <group>
      {Array.from({ length: floors }, (_, i) => (
        <Floor key={i} footprint={option.footprint} base={i * option.floorHeight} height={option.floorHeight} />
      ))}
      {showRoof && floors === option.floors && (
        <Slab polygon={option.footprint} height={floors * option.floorHeight} color="#426b5d" />
      )}
    </group>
  );
}

/** Modelo de Blender con un nodo por piso ("level-N"), "roof" y "site". */
function Model({ url, floors }: { url: string; floors: number }) {
  // Sin Draco (se descargaría de una CDN); con Meshopt.
  const { scene } = useGLTF(url, false, true);
  const visibleFloors = useViewerStore((s) => s.visibleFloors);
  const showRoof = useViewerStore((s) => s.showRoof);
  // Copia: cada nodo se monta aquí sin alterar el modelo en caché.
  const nodes = useMemo(() => [...scene.clone().children], [scene]);
  const isVisible = (name: string) => {
    if (name.startsWith("level-")) return Number(name.slice(6)) < visibleFloors;
    if (name === "roof") return showRoof && visibleFloors >= floors;
    return true;
  };

  return nodes.map((node) => (
    <primitive key={node.uuid} object={node} visible={isVisible(node.name)} />
  ));
}

/** Encuadra el lote según el tamaño y la proporción de la pantalla. */
function CameraRig({ project, close, height }: {
  project: Project;
  close: boolean;
  /** Alto del edificio mostrado; 0 con el terreno vacío. */
  height: number;
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const resetCount = useViewerStore((s) => s.resetCount);
  const surroundings = useViewerStore((s) => s.surroundings);
  const portrait = size.width < size.height;

  const box = bounds(project.vertices);
  const radius = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2;
  const [cx, cy] = centroid(project.vertices);
  const context = project.environment.context;
  // Los lugares con nombre deben entrar en el encuadre de los alrededores.
  const far = useMemo(() => {
    const places = [...(context?.areas ?? []), ...(context?.buildings ?? []).filter((b) => b.name)];
    return bounds([...project.vertices, ...places.map((place) => centroid(place.points))]);
  }, [context, project.vertices]);

  useEffect(() => {
    const vertical = (40 * Math.PI) / 180;
    const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * (size.width / size.height));
    if (surroundings) {
      const [x, y] = [(far.minX + far.maxX) / 2, (far.minY + far.maxY) / 2];
      const farRadius = Math.hypot(far.maxX - far.minX, far.maxY - far.minY) / 2;
      const farReach = (farRadius * 1.1) / Math.sin(Math.min(vertical, horizontal) / 2);
      camera.position.set(x, farReach * 0.8, -y + farReach * 0.6);
      controls.current?.target.set(x, 0, -y);
      controls.current?.update();
      invalidate();
      return;
    }
    // Con un modelo detallado se acerca más; los vecinos pueden quedar cortados.
    const fit = Math.hypot(radius, height / 2);
    const reach = (fit * (close ? 1.1 : 1.25)) / Math.sin(Math.min(vertical, horizontal) / 2);
    // Vista desde la calle, elevada y ligeramente girada.
    camera.position.set(cx + reach * 0.3, height / 2 + reach * 0.7, -cy + reach * 0.65);
    controls.current?.target.set(cx, height / 2, -cy);
    controls.current?.update();
    invalidate();
    // Solo al cambiar la orientación o al pedir centrar: no al redimensionar un poco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portrait, resetCount, camera, invalidate, cx, cy, radius, close, height, surroundings, far]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={false}
      minDistance={radius}
      maxDistance={radius * (context ? 150 : 10)}
      maxPolarAngle={Math.PI / 2.1}
    />
  );
}

export default function Scene({ project, building }: { project: Project; building?: BuildingOption }) {
  const layer = useRef<HTMLDivElement>(null!);
  return (
    <div ref={layer} className="relative h-full overflow-hidden">
      <LabelLayer value={layer}>
        <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 40, near: 0.5, far: 3000 }}>
          <hemisphereLight args={["#ffffff", "#8a8f86", 1.6]} />
          <directionalLight position={[20, 30, 10]} intensity={1.4} />
          <Terrain project={project} hole={building?.model ? building.pool?.polygon : undefined} />
          {building &&
            (building.model ? (
              <Suspense key={building.id} fallback={<Building option={building} />}>
                <Model url={building.model} floors={building.floors} />
              </Suspense>
            ) : (
              <Building key={building.id} option={building} />
            ))}
          <CameraRig
          project={project}
          close={Boolean(building?.model)}
          height={building ? building.floors * building.floorHeight : 0}
        />
        </Canvas>
      </LabelLayer>
    </div>
  );
}
