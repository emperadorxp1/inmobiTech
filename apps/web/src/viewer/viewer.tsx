"use client";

import { area, nearbyPlaces, pathLength, walkingMinutes, type Project } from "@proptech/geometry-engine";
import dynamic from "next/dynamic";
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { meters, squareMeters } from "@/lib/format";
import { FloorPlan, roomSize } from "./floor-plan";
import { Plan2D } from "./plan-2d";
import { useViewerStore } from "./store";

const Scene = dynamic(() => import("./scene"), {
  ssr: false,
  loading: () => <p className="p-6 text-center">Cargando vista 3D…</p>,
});

let webgl: boolean | undefined;
function hasWebGL() {
  if (webgl === undefined) {
    const context = document.createElement("canvas").getContext("webgl2");
    webgl = context !== null;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webgl;
}
const subscribe = () => () => {};

export function Viewer({ project }: { project: Project }) {
  const supported = useSyncExternalStore(subscribe, hasWebGL, () => null);
  const {
    buildingId, visibleFloors, showRoof, view, planLevel, setPlanLevel,
    selectBuilding, setVisibleFloors, toggleRoof, toggleView, resetCamera, reset,
    surroundings, toggleSurroundings,
  } = useViewerStore();
  // El estado es global: se limpia al salir del visor.
  useEffect(() => reset, [reset]);

  const building = project.buildingOptions.find((option) => option.id === buildingId);
  const show3d = supported === true && view === "3d";
  const plan = !show3d && building?.levels ? building.levels[planLevel] : undefined;
  // En 3D se listan los ambientes del piso más alto que se ve.
  const listedLevel = plan ? planLevel : visibleFloors - 1;
  const listed = building?.levels?.[listedLevel];
  const context = project.environment.context;
  const nearby = context
    ? nearbyPlaces(project.vertices, [...context.areas, ...context.roads, ...context.buildings])
    : [];
  const scenarios = [{ id: null, name: "Terreno vacío", floors: 1 }, ...project.buildingOptions];

  return (
    <div className="flex flex-1 flex-col">
      <div className={`relative flex-1 bg-[#e7ebe8] ${plan ? "min-h-[80dvh]" : "min-h-[68dvh]"}`}>
        <div className="absolute inset-0">
          {show3d && <Scene project={project} building={building} />}
          {supported !== null && !show3d && (
            <div className="h-full p-4">
              {plan ? (
                <FloorPlan project={project} building={building!} level={planLevel} />
              ) : (
                <Plan2D project={project} building={building} />
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-carbon/10 px-4 py-3 sm:px-8">
        <div role="group" aria-label="Escenario" className="flex flex-wrap gap-2">
          {scenarios.map((scenario) => (
            <Button
              key={scenario.id ?? "empty"}
              variant={scenario.id === buildingId ? "default" : "outline"}
              aria-pressed={scenario.id === buildingId}
              onClick={() => selectBuilding(scenario.id, scenario.floors)}
            >
              {scenario.name}
            </Button>
          ))}
        </div>

        {building && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              {plan ? "Plano del piso" : "Pisos visibles"}
              <select
                className="min-h-10 rounded-lg border border-carbon/20 bg-white px-3"
                value={plan ? planLevel + 1 : visibleFloors}
                onChange={(event) => {
                  const floor = Number(event.target.value);
                  if (plan) setPlanLevel(floor - 1);
                  else setVisibleFloors(floor);
                }}
              >
                {Array.from({ length: building.floors }, (_, i) => (
                  <option key={i} value={i + 1}>{i + 1}</option>
                ))}
              </select>
            </label>
            {show3d && visibleFloors === building.floors && (
              <Button variant="outline" aria-pressed={!showRoof} onClick={toggleRoof}>
                {showRoof ? "Ocultar techo" : "Mostrar techo"}
              </Button>
            )}
            <p className="basis-full text-carbon/70" role="status">
              <strong>{building.model ? "Diseño conceptual." : "Volumen conceptual."}</strong> {building.description} No es un anteproyecto ni
              una construcción autorizada.
            </p>
          </div>
        )}

        {listed && (
          <section className="text-sm">
            <h2 className="font-semibold">Ambientes del piso {listedLevel + 1}</h2>
            <ul className="mt-1 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {listed.rooms.map((room) => (
                <li key={room.id} className="flex justify-between gap-2 border-b border-carbon/10 py-1">
                  <span>{room.name}</span>
                  <span className="text-carbon/70">
                    {roomSize(room)} · {squareMeters(area(room.polygon))}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-carbon/70">Medidas a ejes de muro; el área útil es algo menor.</p>
          </section>
        )}

        <div className="flex flex-wrap items-center gap-3 text-sm">
          {supported && (
            <Button variant="outline" onClick={toggleView}>
              {view === "3d" ? "Ver plano 2D" : "Ver en 3D"}
            </Button>
          )}
          {show3d && context && (
            <Button variant="outline" aria-pressed={surroundings} onClick={toggleSurroundings}>
              {surroundings ? "Volver al lote" : "Ver alrededores"}
            </Button>
          )}
          {show3d && <Button variant="outline" onClick={resetCamera}>Centrar vista</Button>}
          <p className="text-carbon/70">
            {supported === false
              ? "Tu dispositivo no admite 3D: se muestra el plano."
              : "Entorno esquemático: calle y lotes vecinos sin medidas verificadas."}
          </p>
        </div>

        {context && (
          <section className="text-sm">
            <h2 className="font-semibold">Cerca del lote</h2>
            {context.routes?.map((route) => {
              const length = pathLength(route.segments.flatMap((segment) => segment.points));
              return (
                <div key={route.name} className="my-2 border-l-4 border-[#c2410c] pl-3">
                  <p className="font-semibold">
                    {route.name}: ≈ {meters(Math.round(length / 10) * 10)}, unos {walkingMinutes(length)} min
                  </p>
                  {route.segments.some((segment) => segment.status === "supuesto") && (
                    <p className="text-carbon/70">
                      El tramo punteado es supuesto: falta confirmar en el lugar la vereda, los cruces y que la
                      entrada esté abierta.
                    </p>
                  )}
                </div>
              );
            })}
            <ul className="mt-1 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {nearby.map((place) => (
                <li key={place.name} className="flex justify-between gap-2 border-b border-carbon/10 py-1">
                  <span>{place.name}</span>
                  {/* La ubicación es aproximada: no se muestran metros sueltos. */}
                  <span className="shrink-0 text-carbon/70">
                    {place.distance < 0.5
                      ? "Colinda"
                      : `≈ ${meters(Math.max(5, Math.round(place.distance / 5) * 5))}`}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-carbon/70">
              Las distancias de la lista son aproximadas y en línea recta. Alturas y anchos de vía esquemáticos. Datos ©{" "}
              <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                colaboradores de OpenStreetMap
              </a>
              .
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
