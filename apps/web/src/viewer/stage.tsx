"use client";

import {
  area,
  centroid,
  distance,
  edges,
  outwardNormal,
  pathLength,
  projectToImage,
  walkingMinutes,
  type Point,
  type Project,
} from "@proptech/geometry-engine";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { meters, money, placeName, squareMeters, streetName } from "@/lib/format";
import { useViewerStore } from "./store";
import { TurnButtons } from "./turn-buttons";
import { useWebGL } from "./webgl";

// Three.js se descarga recién al pulsar "Girar en 3D".
const Scene = dynamic(() => import("./scene"), { ssr: false });

/** Si el modelo no carga o el navegador pierde el 3D, se vuelve a la imagen. */
class Fallback extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Option = Project["buildingOptions"][number];
type Presented = Option & { presentation: NonNullable<Option["presentation"]> };

/** Medidas y vecinos sobre la imagen, en % según la misma cámara. */
function Dimensions({ project }: { project: Project }) {
  const { vertices, environment, framing } = project;
  const sides = edges(vertices);
  const { edge, width, name } = environment.street;
  const place = (point: Point) => {
    const [left, top] = projectToImage(framing!, point);
    return { left: `${left.toFixed(2)}%`, top: `${top.toFixed(2)}%` };
  };
  const [a, b] = sides[edge]!;
  const out = outwardNormal(vertices, a, b);
  const length = distance(a, b);
  const street: Point = [
    b[0] + ((b[0] - a[0]) / length) * 1.5 + out[0] * width * 0.6,
    b[1] + ((b[1] - a[1]) / length) * 1.5 + out[1] * width * 0.6,
  ];
  // El frente y el lado que se ve desde la cámara.
  const shown = [sides[edge]!, sides.at(edge - 1)!];
  return (
    <div className="cotas">
      {shown.map(([from, to], i) => {
        const normal = outwardNormal(vertices, from, to);
        const gap = i === 0 ? 1.1 : 1.4;
        const middle: Point = [(from[0] + to[0]) / 2 + normal[0] * gap, (from[1] + to[1]) / 2 + normal[1] * gap];
        return <span key={i} className="cota" style={place(middle)}>{meters(distance(from, to))}</span>;
      })}
      {environment.neighbors.map(({ label, vertices: polygon, uncertain }) => (
        <span key={label} className="vecino" style={place(centroid(polygon))}>
          {placeName(label, uncertain)}
        </span>
      ))}
      <span className="vecino calle" style={place(street)}>{streetName(name)}</span>
    </div>
  );
}

/**
 * El lote no se mueve: al avanzar cambia lo que hay encima.
 * Abre con imágenes y, a pedido, pone el modelo 3D en el mismo encuadre.
 */
export function Stage({ project }: { project: Project }) {
  const presentation = project.presentation!;
  const options = project.buildingOptions.filter((o): o is Presented => Boolean(o.presentation));
  const images = [presentation.image, ...options.flatMap((o) => o.presentation.views)];
  const { vertices, environment } = project;

  /** 0 portada, 1 terreno y después una por opción. */
  const [chapter, setChapter] = useState(0);
  const [views, setViews] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<"imagen" | "cargando" | "3d" | "error">("imagen");
  const supported = useWebGL();
  const option = options[chapter - 2];
  const view = option?.presentation.views[views[option.id] ?? 0];
  const image = view ? images.indexOf(view) : 0;

  // El capítulo visible es el que cruza una línea a media pantalla.
  const chapters = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const items = [...chapters.current!.children];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setChapter(items.indexOf(entry.target));
      },
      { rootMargin: "-62% 0px -37% 0px" },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  // La construcción se levanta desde el suelo o se retira hacia él.
  const frame = useRef<HTMLDivElement>(null);
  const shown = useRef(0);
  useEffect(() => {
    const previous = shown.current;
    if (previous === image) return;
    shown.current = image;
    const layers = [...frame.current!.querySelectorAll("img")];
    const rises = image > previous;
    const top = rises ? image : previous;
    layers.forEach((layer, i) => {
      layer.hidden = i !== image && i !== previous;
      layer.style.zIndex = i === top ? "1" : "0";
    });
    const steps = [{ clipPath: "inset(88% 0 0 0)" }, { clipPath: "inset(0 0 0 0)" }];
    const animation = layers[top]!.animate(rises ? steps : steps.reverse(), {
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900,
      easing: "cubic-bezier(.6, 0, .2, 1)",
    });
    animation.onfinish = () => {
      layers[previous]!.hidden = true;
    };
    return () => animation.finish();
  }, [image]);

  const { selectBuilding, setVisibleFloors, setShowRoof, reset } = useViewerStore();
  const active = mode === "cargando" || mode === "3d";
  useEffect(() => {
    selectBuilding(option?.id ?? null, option?.floors ?? 1);
    if (view?.level !== undefined) {
      setVisibleFloors(view.level + 1);
      setShowRoof(false);
    }
  }, [option, view, selectBuilding, setVisibleFloors, setShowRoof]);
  useEffect(() => reset, [reset]);
  const ready = useCallback(() => setMode((current) => (current === "cargando" ? "3d" : current)), []);
  const failed = useCallback(() => setMode("error"), []);

  const route = environment.context?.routes?.[0];
  const minutes = route && walkingMinutes(pathLength(route.segments.flatMap(({ points }) => points)));
  const size = squareMeters(area(vertices));
  const street = edges(vertices)[environment.street.edge]!;
  const side = edges(vertices).at(environment.street.edge - 1)!;

  return (
    <div className="recorrido">
      <div className="escenario">
        <div className="lamina" ref={frame}>
          {images.map(({ src, alt }, i) => (
            <Image
              key={src}
              src={src}
              alt={alt}
              width={3000}
              height={1364}
              sizes="(max-width: 1199px) max(100vw, 93vh), max(100vw, 220vh)"
              hidden={i !== 0}
              {...(i === 0 ? { preload: true } : { loading: "eager", fetchPriority: "low" })}
            />
          ))}
          {chapter === 1 && !active && <Dimensions project={project} />}
          {active && (
            <div className="modelo" data-listo={mode === "3d"}>
              <Fallback onError={failed}>
                <Scene project={project} building={option} framing={project.framing} onReady={ready} />
              </Fallback>
            </div>
          )}
        </div>
        <div className="pie">
          <p role="status">
            {mode === "imagen" && "Imagen conceptual, no es una foto"}
            {mode === "cargando" && "Cargando el modelo 3D…"}
            {mode === "3d" && "Modelo conceptual. Arrastra para girarlo"}
            {mode === "error" && "No se pudo abrir el 3D. Sigue con las imágenes"}
          </p>
          {mode === "3d" && <TurnButtons />}
          {supported && (
            <Button variant="outline" onClick={() => setMode(active ? "imagen" : "cargando")}>
              {active ? "Volver a la imagen" : "Girar en 3D"}
            </Button>
          )}
        </div>
      </div>

      <div className="capitulos" ref={chapters}>
        <section className="capitulo portada" id="inicio">
          <div className="texto">
            <h1>
              {route?.place && minutes ? `${size} a unos ${minutes} minutos a pie de ${route.place}` : `${size} de terreno`}
            </h1>
            {project.sale && <p className="precio">{money(project.sale.amount, project.sale.currency)}</p>}
            <p>{presentation.address}. Baja para ver qué se puede construir aquí.</p>
          </div>
        </section>
        <section className="capitulo" id="terreno">
          <div className="texto">
            <h2>
              {vertices.length === 4
                ? `${meters(distance(...street))} de frente, ${meters(distance(...side))} de fondo`
                : `${size} de terreno`}
            </h2>
            <p>{presentation.terrain}</p>
            <p className="nota">{presentation.terrainNote}</p>
          </div>
        </section>
        {options.map(({ id, name, presentation: { headline, text, note, views: list } }, i) => {
          const selected = views[id] ?? 0;
          return (
            <section key={id} className="capitulo" id={id}>
              <div className="texto">
                <h2>{headline}</h2>
                <p>{text}</p>
                <div className="pisos" role="group" aria-label={`Partes de ${name}`}>
                  {list.map(({ label }, n) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={n === selected}
                      onClick={() => {
                        setViews((current) => ({ ...current, [id]: n }));
                        setChapter(i + 2);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="detalle" aria-live="polite">{list[selected]!.detail}</p>
                <p className="nota">{note}</p>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
