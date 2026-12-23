import { Button } from "@/components/ui/button";
import { useViewerStore } from "./store";

/** Alternativa al arrastre: para teclado y para quien no puede arrastrar. */
export function TurnButtons() {
  const turn = useViewerStore((s) => s.turn);
  return (
    <span className="flex">
      <Button variant="outline" className="px-3" aria-label="Girar a la izquierda" onClick={() => turn(-1)}>
        <span aria-hidden="true">↺</span>
      </Button>
      <Button variant="outline" className="-ml-px px-3" aria-label="Girar a la derecha" onClick={() => turn(1)}>
        <span aria-hidden="true">↻</span>
      </Button>
    </span>
  );
}
