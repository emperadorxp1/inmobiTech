"use client";

import {
  area,
  bounds,
  cameraPosition,
  centroid,
  distance,
  edgeLengths,
  edges,
  outwardNormal,
  pathLength,
  roadStrips,
  walkingMinutes,
  type BuildingOption,
  type Framing,
  type Point,
  type Project,
  type SiteContext,
} from "@proptech/geometry-engine";
import { Environment, Html, Lightformer, Line, OrbitControls, useGLTF, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { createContext, Suspense, use, useEffect, useMemo, useRef, type ComponentRef, type ReactNode, type RefObject } from "react";
import { ExtrudeGeometry, Mesh, NeutralToneMapping, Path, PerspectiveCamera, RepeatWrapping, Shape, Texture, type DirectionalLight } from "three";
import { meters, placeName, streetName } from "@/lib/format";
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

/** Tonos de maqueta: el entorno acompaña y el lote destaca. */
const CLAY = {
  sky: "#dce5e6", road: "#a3b1b4", parcel: "#d3d8d5", block: "#ccd4d1", named: "#adc2b7",
  universidad: "#bccdc1", colegio: "#cfc9b8", border: "#9aa8aa",
};
/** En la página de venta el texto va encima: tonos parejos y claros, como en las imágenes. */
const PALE: typeof CLAY = {
  sky: "#dce5e6", road: "#bccacb", parcel: "#dde2df", block: "#d5ddda", named: "#d5ddda",
  universidad: "#dce5e6", colegio: "#dce5e6", border: "#c3cecf",
};
/** Iguala la tierra a la de las imágenes de la página. */
const PALE_SOIL = "#b5bfcc";
const LOT_LINE = "#f2b705";

function Surface({ polygon, color, height, hole, children }: {
  polygon: readonly Point[];
  color: string;
  height: number;
  hole?: readonly Point[];
  /** Material propio; sin él se usa un color liso. */
  children?: ReactNode;
}) {
  const shape = useMemo(() => {
    const result = shapeOf(polygon);
    if (hole) result.holes.push(new Path(shapeOf(hole).getPoints()));
    return result;
  }, [polygon, hole]);
  return (
    <mesh rotation={FLAT} position-y={height} receiveShadow>
      <shapeGeometry args={[shape]} />
      {children ?? <meshStandardMaterial color={color} roughness={1} />}
    </mesh>
  );
}

/** Tierra del lote vacío; la textura cubre 4 m. */
function SoilMaterial({ tint }: { tint: string }) {
  const textures = useTexture({ map: "/textures/soil.jpg", normalMap: "/textures/soil_n.jpg" }, (loaded) => {
    for (const texture of Object.values(loaded as unknown as Record<string, Texture>)) {
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.repeat.set(1 / 4, 1 / 4);
      texture.anisotropy = 8;
    }
  });
  return <meshStandardMaterial {...textures} color={tint} roughness={1} />;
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
      <span className={`whitespace-nowrap rounded-[2px] px-2 py-0.5 text-xs ${className}`}>
        {children}
      </span>
    </Html>
  );
}

/** Altura esquemática por piso; sin dato de pisos se dibuja uno. */
const CONTEXT_FLOOR = 3;

/** Recorrido a pie: continuo si la vereda figura en el mapa, punteado si es supuesta. */
function Route({ route, labels }: { route: NonNullable<SiteContext["routes"]>[number]; labels: boolean }) {
  const path = route.segments.flatMap((segment) => segment.points);
  const middle = path[Math.floor(path.length / 2)]!;
  return (
    <>
      {route.segments.map(({ status, points }, i) => (
        <group key={i}>
          {/* Amarilla con borde oscuro, como en el mapa de la página. */}
          {([["#151d22", 7, 0.3], [LOT_LINE, 4, 0.34]] as const).map(([color, lineWidth, height]) => (
            <Line
              key={color}
              points={points.map((p) => toScene(p, height))}
              color={color}
              lineWidth={lineWidth}
              dashed={status === "supuesto"}
              dashSize={3}
              gapSize={2}
            />
          ))}
        </group>
      ))}
      {labels && (
        <>
          <Label position={toScene(middle, 1)} className="bg-carbon text-white">
            {`≈ ${walkingMinutes(pathLength(path))} min a pie`}
          </Label>
          <Label position={toScene(path.at(-1)!, 1)} className="bg-carbon font-semibold text-white">
            {route.destination}
          </Label>
        </>
      )}
    </>
  );
}

/** Alrededores aproximados: por debajo del lote y sus vecinos, que mandan donde se crucen. */
function Context({ context, labels, routes, tones }: { context: SiteContext; labels: boolean; routes: boolean; tones: typeof CLAY }) {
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
          <meshStandardMaterial color={tones[item.kind]} roughness={1} />
        </mesh>
      ))}
      <mesh rotation={FLAT} position-y={-0.2}>
        <shapeGeometry args={[roads]} />
        <meshStandardMaterial color={tones.road} roughness={1} />
      </mesh>
      {blocks.map(([key, { named, height, shapes }]) => (
        <mesh key={key} rotation={FLAT} position-y={-0.2}>
          <extrudeGeometry args={[shapes, { depth: height, bevelEnabled: false }]} />
          <meshStandardMaterial color={named ? tones.named : tones.block} roughness={1} emissive={tones.block} emissiveIntensity={tones === PALE ? 0.3 : 0} />
        </mesh>
      ))}
      {routes && context.routes?.map((route) => <Route key={route.name} route={route} labels={labels} />)}
      {labels &&
        names.map(([name, position]) => (
          <Label key={name} position={position} className="bg-white/90 shadow">
            {name}
          </Label>
        ))}
    </group>
  );
}

function Terrain({ project, hole, plain, bare }: {
  project: Project;
  hole?: readonly Point[];
  /** En la página de venta: sin rutas, que tienen su propio mapa. */
  plain: boolean;
  /** Sin etiquetas, para que se vea la construcción. */
  bare: boolean;
}) {
  const surroundings = useViewerStore((s) => s.surroundings);
  const tones = plain ? PALE : CLAY;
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
      <Surface polygon={street} color={tones.road} height={-0.02} />
      {environment.context && <Context context={environment.context} labels={surroundings} routes={!plain} tones={tones} />}
      {surroundings && (
        <Label position={toScene(centroid(vertices), 25)} className="bg-carbon font-semibold text-white">
          Este lote
        </Label>
      )}
      {!surroundings && !bare && (
        <Label
          position={toScene(offset([b[0] - along[0] * 2.5, b[1] - along[1] * 2.5], environment.street.width * (plain ? 0.8 : 0.5)))}
          className="bg-carbon/70 text-white"
        >
          {streetName(environment.street.name)}
        </Label>
      )}
      {environment.neighbors.map((neighbor) => (
        <group key={neighbor.label}>
          <Surface polygon={neighbor.vertices} color={tones.parcel} height={-0.01} />
          <Line
            points={[...neighbor.vertices, neighbor.vertices[0]!].map((p) => toScene(p, 0.02))}
            color={tones.border}
            lineWidth={1.5}
          />
          {!surroundings && !bare && (
            <Label position={toScene(centroid(neighbor.vertices))} className="text-carbon/60">
              {placeName(neighbor.label, neighbor.uncertain)}
            </Label>
          )}
        </group>
      ))}
      <Suspense fallback={<Surface polygon={vertices} color="#cbbfa8" height={0} hole={hole} />}>
        <Surface polygon={vertices} color="#cbbfa8" height={0} hole={hole}>
          <SoilMaterial tint={tones === PALE ? PALE_SOIL : "#ffffff"} />
        </Surface>
      </Suspense>
      <Line points={[...vertices, vertices[0]!].map((p) => toScene(p, 0.06))} color={LOT_LINE} lineWidth={4} />
      {!surroundings && !bare && edges(vertices).map(([from, to], i) => {
        const out = outwardNormal(vertices, from, to);
        const middle: Point = [(from[0] + to[0]) / 2 + out[0] * 0.8, (from[1] + to[1]) / 2 + out[1] * 0.8];
        return (
          <Label key={i} position={toScene(middle, 0.1)} className="bg-carbon font-archivo text-base font-semibold text-cal">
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
    <mesh geometry={geometry} rotation={FLAT} position-y={height} castShadow receiveShadow>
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
            <mesh position-y={SLAB + (height - SLAB) / 2} castShadow receiveShadow>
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
  useShadowUpdate(`${option.id}-${floors}-${showRoof}`);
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
  const nodes = useMemo(() => {
    const copy = scene.clone();
    copy.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      // El vidrio y el agua dejan pasar la luz.
      object.castShadow = !object.material.transparent;
      object.receiveShadow = true;
    });
    return [...copy.children];
  }, [scene]);
  useShadowUpdate(`${url}-${visibleFloors}-${showRoof}`);
  const isVisible = (name: string) => {
    if (name.startsWith("level-")) return Number(name.slice(6)) < visibleFloors;
    if (name === "roof") return showRoof && visibleFloors >= floors;
    return true;
  };

  return nodes.map((node) => (
    <primitive key={node.uuid} object={node} visible={isVisible(node.name)} />
  ));
}

/** Las sombras solo se recalculan cuando cambia lo que se ve, no al girar la cámara. */
function useShadowUpdate(key: string) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { gl, invalidate } = get();
    gl.shadowMap.needsUpdate = true;
    invalidate();
    // El terreno queda sin sombra del edificio al desmontarlo.
    return () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
  }, [get, key]);
}

/**
 * Luz de estudio: sol bajo y reflejos generados aquí, sin descargar nada.
 * No representa la orientación real, que está por confirmar.
 */
function Light({ center: [x, y], radius, height, mapSize }: {
  center: Point;
  radius: number;
  height: number;
  mapSize: number;
}) {
  const sun = useRef<DirectionalLight>(null);
  const reach = radius + height;
  useEffect(() => {
    const light = sun.current!;
    light.target.position.set(x, 0, -y);
    light.target.updateMatrixWorld();
    light.shadow.camera.updateProjectionMatrix();
  }, [x, y, reach]);
  useShadowUpdate(`${reach}-${mapSize}`);
  return (
    <>
      <Environment resolution={128} frames={1} environmentIntensity={0.62}>
        <color attach="background" args={["#c9d6dc"]} />
        <Lightformer intensity={2.2} position={[0, 10, 0]} rotation-x={Math.PI / 2} scale={[14, 14, 1]} />
        <Lightformer intensity={3} color="#fff0d8" position={[-8, 4, 8]} scale={[8, 5, 1]} />
        <Lightformer intensity={1.2} color="#dbe8f2" position={[9, 3, 2]} scale={[6, 6, 1]} />
        <Lightformer intensity={0.6} color="#cbbfa8" position={[0, -6, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} />
      </Environment>
      <directionalLight
        ref={sun}
        castShadow
        color="#fff1dd"
        intensity={2.3}
        position={[x - reach * 1.45, reach * 1.48, -y + reach * 0.77]}
        shadow-mapSize={[mapSize, mapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={3}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={0.5}
        shadow-camera-far={reach * 4.5}
      />
    </>
  );
}

/** Gira la cámara alrededor del lote cuando se usan los botones. */
function useTurns(controls: RefObject<ComponentRef<typeof OrbitControls> | null>) {
  const turns = useViewerStore((s) => s.turns);
  const applied = useRef(turns);
  useEffect(() => {
    const steps = turns - applied.current;
    applied.current = turns;
    if (steps === 0 || !controls.current) return;
    controls.current.setAzimuthalAngle(controls.current.getAzimuthalAngle() + (steps * Math.PI) / 6);
  }, [turns, controls]);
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
  useTurns(controls);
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

/** Misma cámara que las imágenes: el primer cuadro del 3D coincide con ellas. */
function FramedCamera({ framing }: { framing: Framing }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const get = useThree((s) => s.get);
  useTurns(controls);
  useEffect(() => {
    const { camera, invalidate } = get();
    if (!(camera instanceof PerspectiveCamera)) return;
    const { target, distance: reach, fov, aspect, shift } = framing;
    const [x, y, height] = cameraPosition(framing);
    camera.fov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) / aspect) * 180) / Math.PI;
    camera.position.set(...toScene([x, y], height));
    camera.near = reach / 100;
    // Desplaza el encuadre sin girar la cámara, como la lente de Blender.
    camera.setViewOffset(aspect, 1, shift[0] * aspect, -shift[1] * aspect, aspect, 1);
    controls.current!.target.set(...toScene([target[0], target[1]], target[2]));
    controls.current!.update();
    invalidate();
  }, [get, framing]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={false}
      // La rueda sigue moviendo la página; en el celular se acerca con dos dedos.
      enableZoom={window.matchMedia("(pointer: coarse)").matches}
      enablePan={false}
      minDistance={framing.distance * 0.4}
      maxDistance={framing.distance * 1.2}
      maxPolarAngle={Math.PI / 2.1}
    />
  );
}

/** Avisa cuando ya se dibujó un cuadro completo. Va dentro del Suspense del contenido. */
function Ready({ onReady }: { onReady: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const frames = useRef(0);
  useFrame(() => {
    if (frames.current > 2) return;
    frames.current += 1;
    if (frames.current > 2) onReady();
    else invalidate();
  });
  return null;
}

export default function Scene({ project, building, framing, onReady }: {
  project: Project;
  building?: BuildingOption;
  /** Encuadre de las imágenes. Sin él, la cámara se ajusta al lote. */
  framing?: Framing;
  onReady?: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null!);
  // Pantallas táctiles: menos píxeles y sombras más ligeras.
  const light = useMemo(() => window.matchMedia("(pointer: coarse)").matches, []);
  const box = bounds(project.vertices);
  const height = building ? building.floors * building.floorHeight + (building.terrace ? 2.5 : 0) : 0;
  return (
    <div ref={layer} className="lienzo relative h-full overflow-hidden">
      <LabelLayer value={layer}>
        <Canvas
          frameloop="demand"
          shadows="percentage"
          dpr={[1, light ? 1.5 : 2]}
          camera={{ fov: 40, near: 0.5, far: 3000 }}
          gl={{ toneMapping: NeutralToneMapping }}
          onCreated={({ gl }) => {
            gl.shadowMap.autoUpdate = false;
            gl.shadowMap.needsUpdate = true;
          }}
        >
          <color attach="background" args={[CLAY.sky]} />
          <Light
            center={centroid(project.vertices)}
            radius={Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2}
            height={height}
            mapSize={light ? 1024 : 2048}
          />
          <Terrain
            project={project}
            hole={building?.model ? building.pool?.polygon : undefined}
            plain={Boolean(framing)}
            bare={Boolean(building)}
          />
          {building &&
            (building.model ? (
              <Suspense key={building.id} fallback={<Building option={building} />}>
                <Model url={building.model} floors={building.floors} />
                {onReady && <Ready onReady={onReady} />}
              </Suspense>
            ) : (
              <Building key={building.id} option={building} />
            ))}
          {onReady && !building?.model && <Ready key={building?.id ?? "lote"} onReady={onReady} />}
          {framing ? (
            <FramedCamera framing={framing} />
          ) : (
            <CameraRig project={project} close={Boolean(building?.model)} height={height} />
          )}
        </Canvas>
      </LabelLayer>
    </div>
  );
}
