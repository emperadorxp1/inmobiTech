import { create } from "zustand";

type ViewerState = {
  /** null = lote vacío */
  buildingId: string | null;
  visibleFloors: number;
  showRoof: boolean;
  view: "3d" | "2d";
  /** Cambia para volver a encuadrar la cámara. */
  resetCount: number;
  selectBuilding: (id: string | null, floors: number) => void;
  setVisibleFloors: (floors: number) => void;
  toggleRoof: () => void;
  toggleView: () => void;
  resetCamera: () => void;
  reset: () => void;
};

const initial = {
  buildingId: null,
  visibleFloors: 1,
  showRoof: true,
  view: "3d" as const,
  resetCount: 0,
};

export const useViewerStore = create<ViewerState>((set) => ({
  ...initial,
  selectBuilding: (buildingId, floors) =>
    set({ buildingId, visibleFloors: floors, showRoof: true }),
  setVisibleFloors: (visibleFloors) => set({ visibleFloors }),
  toggleRoof: () => set((s) => ({ showRoof: !s.showRoof })),
  toggleView: () => set((s) => ({ view: s.view === "3d" ? "2d" : "3d" })),
  resetCamera: () => set((s) => ({ resetCount: s.resetCount + 1 })),
  reset: () => set(initial),
}));
