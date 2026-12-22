import { area } from "@proptech/geometry-engine";
import type { Metadata } from "next";
import Link from "next/link";
import { squareMeters } from "@/lib/format";
import { getProjects } from "@/lib/projects";

export const metadata: Metadata = { title: "Proyectos" };

export default function Projects() {
  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-8">
      <h1 className="text-3xl font-semibold">Proyectos</h1>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {getProjects().map((project) => (
          <li key={project.id}>
            <Link
              href={`/proyectos/${project.id}`}
              className="block rounded-2xl border border-carbon/10 bg-white p-5 hover:border-verde"
            >
              <h2 className="text-lg font-semibold">{project.name}</h2>
              <p className="text-sm text-carbon/70">{project.location}</p>
              <p className="mt-3 text-2xl font-semibold text-verde">
                {squareMeters(area(project.vertices))}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
