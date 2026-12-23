import { area } from "@proptech/geometry-engine";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { money, squareMeters } from "@/lib/format";
import { getProjects } from "@/lib/projects";

export const metadata: Metadata = { title: "Proyectos" };

export default function Projects() {
  return (
    <>
    <SiteHeader />
    <main id="contenido" className="flex-1 px-[clamp(1.25rem,5vw,5rem)] py-12">
      <h1 className="display text-[clamp(1.9rem,1.2rem+2.2vw,3.25rem)] leading-tight">Proyectos</h1>
      <ul className="mt-6 max-w-4xl">
        {getProjects().map((project) => (
          <li key={project.id}>
            <Link
              href={`/proyectos/${project.id}`}
              className="grid gap-x-8 gap-y-1 border-t border-linea py-6 hover:bg-cielo sm:grid-cols-[1fr_auto] sm:px-3"
            >
              <h2 className="display text-2xl">{project.name}</h2>
              <p className="text-gris sm:row-start-2">{project.location}</p>
              <p className="display text-2xl">
                {squareMeters(area(project.vertices))}
              </p>
              {project.sale && <p className="sm:text-right">{money(project.sale.amount, project.sale.currency)}</p>}
            </Link>
          </li>
        ))}
      </ul>
    </main>
    </>
  );
}
