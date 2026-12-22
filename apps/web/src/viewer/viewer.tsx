"use client";

import type { Project } from "@proptech/geometry-engine";
import dynamic from "next/dynamic";
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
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
    buildingId, visibleFloors, showRoof, view,
    selectBuilding, setVisibleFloors, toggleRoof, toggleView, resetCamera, reset,
  } = useViewerStore();
  // El estado es global: se limpia al salir del visor.
  useEffect(() => reset, [reset]);

  const building = project.buildingOptions.find((option) => option.id === buildingId);
  const show3d = supported === true && view === "3d";
  const scenarios = [{ id: null, name: "Terreno vacío", floors: 1 }, ...project.buildingOptions];

  return (
    <div className="flex flex-1 flex-col">
      <div className="relative min-h-[55dvh] flex-1 bg-[#e7ebe8]">
        <div className="absolute inset-0">
          {show3d && <Scene project={project} building={building} />}
          {supported !== null && !show3d && (
            <div className="h-full p-4">
              <Plan2D project={project} building={building} />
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
              Pisos visibles
              <select
                className="min-h-10 rounded-lg border border-carbon/20 bg-white px-3"
                value={visibleFloors}
                onChange={(event) => setVisibleFloors(Number(event.target.value))}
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
              <strong>Volumen conceptual.</strong> {building.description} No es un anteproyecto ni
              una construcción autorizada.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 text-sm">
          {supported && (
            <Button variant="outline" onClick={toggleView}>
              {view === "3d" ? "Ver plano 2D" : "Ver en 3D"}
            </Button>
          )}
          {show3d && <Button variant="outline" onClick={resetCamera}>Centrar vista</Button>}
          <p className="text-carbon/70">
            {supported === false
              ? "Tu dispositivo no admite 3D: se muestra el plano."
              : "Entorno esquemático: calle y lotes vecinos sin medidas verificadas."}
          </p>
        </div>
      </div>
    </div>
  );
}
