import { create } from "zustand";

type ViewerState = {
  /** null = lote vacío */
  buildingId: string | null;
  visibleFloors: number;
  showRoof: boolean;
  /** Piso que se muestra en el plano 2D. */
  planLevel: number;
  view: "3d" | "2d";
  /** Encuadra el entorno completo en vez del lote. */
  surroundings: boolean;
  /** Cambia para volver a encuadrar la cámara. */
  resetCount: number;
  /** Giros pedidos con los botones, en pasos de 30°. */
  turns: number;
  turn: (steps: number) => void;
  selectBuilding: (id: string | null, floors: number) => void;
  setVisibleFloors: (floors: number) => void;
  toggleRoof: () => void;
  setShowRoof: (showRoof: boolean) => void;
  setPlanLevel: (level: number) => void;
  toggleView: () => void;
  toggleSurroundings: () => void;
  resetCamera: () => void;
  reset: () => void;
};

const initial = {
  buildingId: null,
  visibleFloors: 1,
  showRoof: true,
  planLevel: 0,
  view: "3d" as const,
  surroundings: false,
  resetCount: 0,
  turns: 0,
};

export const useViewerStore = create<ViewerState>((set) => ({
  ...initial,
  turn: (steps) => set((s) => ({ turns: s.turns + steps })),
  selectBuilding: (buildingId, floors) =>
    set({ buildingId, visibleFloors: floors, showRoof: true, planLevel: 0 }),
  setVisibleFloors: (visibleFloors) => set({ visibleFloors }),
  toggleRoof: () => set((s) => ({ showRoof: !s.showRoof })),
  setShowRoof: (showRoof) => set({ showRoof }),
  setPlanLevel: (planLevel) => set({ planLevel }),
  toggleView: () => set((s) => ({ view: s.view === "3d" ? "2d" : "3d" })),
  toggleSurroundings: () => set((s) => ({ surroundings: !s.surroundings })),
  resetCamera: () => set((s) => ({ resetCount: s.resetCount + 1 })),
  reset: () => set(initial),
}));
