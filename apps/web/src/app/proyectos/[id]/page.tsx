import { area, perimeter } from "@proptech/geometry-engine";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContactButton } from "@/components/contact-button";
import { Button } from "@/components/ui/button";
import { meters, squareMeters } from "@/lib/format";
import { getProject, getProjects } from "@/lib/projects";
import { Plan2D } from "@/viewer/plan-2d";

export const dynamicParams = false;

export function generateStaticParams() {
  return getProjects().map(({ id }) => ({ id }));
}

export async function generateMetadata({ params }: PageProps<"/proyectos/[id]">): Promise<Metadata> {
  return { title: getProject((await params).id)?.name };
}

const statusLabel = { plano: "Según plano", supuesto: "Supuesto", pendiente: "Pendiente" };
const statusStyle = {
  plano: "bg-verde/15 text-verde",
  supuesto: "bg-arena/40 text-carbon",
  pendiente: "bg-carbon/10 text-carbon",
};

export default async function ProjectPage({ params }: PageProps<"/proyectos/[id]">) {
  const project = getProject((await params).id);
  if (!project) notFound();

  return (
    <article className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 sm:px-8 md:grid-cols-2">
      <div>
        <h1 className="text-3xl font-semibold">{project.name}</h1>
        <p className="mt-1 text-carbon/70">{project.location}</p>

        <dl className="mt-6 flex gap-8">
          <div>
            <dt className="text-sm text-carbon/70">Área estimada</dt>
            <dd className="text-2xl font-semibold">{squareMeters(area(project.vertices))}</dd>
          </div>
          <div>
            <dt className="text-sm text-carbon/70">Perímetro estimado</dt>
            <dd className="text-2xl font-semibold">{meters(perimeter(project.vertices))}</dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={`/proyectos/${project.id}/explorar`}>Explorar en 3D</Link>
          </Button>
          <ContactButton projectName={project.name} />
        </div>
      </div>

      <div className="h-80 rounded-2xl border border-carbon/10 bg-white p-3">
        <Plan2D project={project} />
      </div>

      <section className="md:col-span-2">
        <h2 className="text-xl font-semibold">Qué sabemos y qué falta</h2>
        <ul className="mt-3 divide-y divide-carbon/10 rounded-2xl border border-carbon/10 bg-white">
          {project.facts.map((fact) => (
            <li key={fact.label} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span>
                <span className="text-carbon/70">{fact.label}: </span>
                {fact.value}
              </span>
              <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusStyle[fact.status]}`}>
                {statusLabel[fact.status]}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-carbon/70">Fuente: {project.source}.</p>
      </section>
    </article>
  );
}
