import { area, pathLength, perimeter, rentableRooms, type Project } from "@proptech/geometry-engine";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContactButton } from "@/components/contact-button";
import { IncomeCalculator } from "@/components/income-calculator";
import { LocationMap } from "@/components/location-map";
import { Offer } from "@/components/offer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { meters, money, squareMeters } from "@/lib/format";
import { getProject, getProjects } from "@/lib/projects";
import { Plan2D } from "@/viewer/plan-2d";
import { Stage } from "@/viewer/stage";
import "./venta.css";

export const dynamicParams = false;

export function generateStaticParams() {
  return getProjects().map(({ id }) => ({ id }));
}

export async function generateMetadata({ params }: PageProps<"/proyectos/[id]">): Promise<Metadata> {
  const project = getProject((await params).id);
  if (!project) return {};
  const price = project.sale ? ` por ${money(project.sale.amount, project.sale.currency)}` : "";
  return {
    title: project.name,
    description: `Terreno de ${squareMeters(area(project.vertices))}${price}. ${project.presentation?.address ?? project.location}.`,
  };
}

const STATUS = {
  plano: "Según plano",
  declarado: "Declarado por el propietario",
  supuesto: "Supuesto",
  pendiente: "Pendiente",
};

function Facts({ project }: { project: Project }) {
  return (
    <>
      <dl className="datos">
        {[
          { label: "Área estimada", value: squareMeters(area(project.vertices)), status: "Calculado" },
          { label: "Perímetro estimado", value: meters(perimeter(project.vertices)), status: "Calculado" },
          ...project.facts.map((fact) => ({ ...fact, status: STATUS[fact.status] })),
        ].map(({ label, value, status }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
            <dd className="estado">{status}</dd>
          </div>
        ))}
      </dl>
      <p className="nota">Fuente: {project.source}.</p>
    </>
  );
}

/** Lote sin imágenes: el plano 2D ocupa su lugar. */
function PlanIntro({ project }: { project: Project }) {
  return (
    <section className="sin-imagenes">
      <div>
        <h1>{project.name}</h1>
        {project.sale && <p className="precio">{money(project.sale.amount, project.sale.currency)}</p>}
        <p>{project.location}. {squareMeters(area(project.vertices))} de terreno.</p>
        <Button asChild variant="outline">
          <Link href={`/proyectos/${project.id}/explorar`}>Ver el terreno en 3D</Link>
        </Button>
      </div>
      <div className="plano"><Plan2D project={project} /></div>
    </section>
  );
}

function Place({ project }: { project: Project }) {
  const context = project.environment.context!;
  const place = project.presentation?.place;
  const route = context.routes?.[0];
  const length = route && pathLength(route.segments.flatMap(({ points }) => points));
  const legend = [
    { status: "mapa", text: "Vereda registrada en el mapa" },
    { status: "supuesto", text: "Tramo supuesto, por confirmar caminándolo" },
  ].filter(({ status }) => route?.segments.some((segment) => segment.status === status));
  return (
    <section className="lugar" id="lugar" aria-labelledby="lugar-titulo">
      <div className="texto">
        <h2 id="lugar-titulo">{place?.headline ?? "Qué hay alrededor"}</h2>
        {route && length !== undefined && (
          <p>{route.name}: unos {meters(Math.round(length / 10) * 10)}. {place?.text}</p>
        )}
        {legend.length > 0 && (
          <ul className="claves">
            {legend.map(({ status, text }) => (
              <li key={status}>
                <svg viewBox="0 0 48 8" aria-hidden="true">
                  {["ruta-borde", "ruta"].map((kind) => (
                    <path key={kind} className={`${kind} ${status === "supuesto" ? "supuesta" : ""}`} d="M3 4H45" />
                  ))}
                </svg>
                {text}
              </li>
            ))}
          </ul>
        )}
        {place?.note && <p className="nota">{place.note}</p>}
        <p className="nota">
          Ubicación aproximada. Mapa: © colaboradores de{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>.
        </p>
      </div>
      <LocationMap project={project} />
    </section>
  );
}

export default async function ProjectPage({ params }: PageProps<"/proyectos/[id]">) {
  const project = getProject((await params).id);
  if (!project) notFound();
  const { sale, presentation } = project;
  const rented = project.buildingOptions.find((o) => o.rental && rentableRooms(o.levels).length > 0);
  const declared = project.facts.filter(({ status }) => status === "declarado");
  const price = sale && money(sale.amount, sale.currency);
  const configured = Boolean(process.env.NEXT_PUBLIC_WHATSAPP_NUMBER);

  return (
    <>
      <SiteHeader className="fixed inset-x-0 top-0 z-10">
        <Link href={`/proyectos/${project.id}/explorar`} className="py-2 underline underline-offset-4">Explorar en 3D</Link>
        <Offer sale={sale} href="#visita" />
      </SiteHeader>
      <main id="contenido" className="venta">
        {presentation ? <Stage project={project} /> : <PlanIntro project={project} />}
        {rented && <IncomeCalculator levels={rented.levels!} footprint={rented.footprint} rental={rented.rental!} />}
        {project.environment.context && <Place project={project} />}

        <section className="comprar" id="visita" aria-labelledby="visita-titulo">
          <div>
            <h2 id="visita-titulo">Ven a verlo</h2>
            {price && <p className="precio">{price}</p>}
            <p>{presentation?.address ?? project.location}. {squareMeters(area(project.vertices))}.</p>
            {!configured && <p className="telefono">000 000 000</p>}
            <ContactButton projectName={project.name} className="min-h-14 px-7 text-lg" />
            {!configured && <p className="nota">Número de ejemplo. El botón se activará con el número real.</p>}
          </div>
          <div className="papeles">
            {declared.length > 0 && (
              <>
                <h3>Lo que declara el propietario</h3>
                <ul>{declared.map(({ label, value }) => <li key={label}>{value}</li>)}</ul>
              </>
            )}
            {presentation && (
              <>
                <h3>Lo que conviene revisar antes de comprar</h3>
                <ul>{presentation.checklist.map((item) => <li key={item}>{item}</li>)}</ul>
              </>
            )}
            <details open={!presentation}>
              <summary>Todos los datos y su estado</summary>
              <Facts project={project} />
            </details>
          </div>
        </section>
      </main>
      <footer className="pie-pagina">
        Las construcciones que se muestran son conceptuales. No forman parte de la venta.
      </footer>
    </>
  );
}
