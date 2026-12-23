import { Button } from "@/components/ui/button";
import { money } from "@/lib/format";
import type { Project } from "@proptech/geometry-engine";

/** Precio y visita: en la barra superior o, en pantallas compactas, fijos abajo. */
export function Offer({ sale, href }: { sale: Project["sale"]; href: string }) {
  return (
    <div className="oferta">
      {sale && <span className="display whitespace-nowrap">{money(sale.amount, sale.currency)}</span>}
      <Button asChild><a href={href}>Agendar una visita</a></Button>
    </div>
  );
}
