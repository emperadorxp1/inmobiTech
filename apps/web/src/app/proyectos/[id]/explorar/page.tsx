import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Offer } from "@/components/offer";
import { SiteHeader } from "@/components/site-header";
import { getProject, getProjects } from "@/lib/projects";
import { Viewer } from "@/viewer/viewer";

export const dynamicParams = false;

export function generateStaticParams() {
  return getProjects().map(({ id }) => ({ id }));
}

export async function generateMetadata({
  params,
}: PageProps<"/proyectos/[id]/explorar">): Promise<Metadata> {
  return { title: `Explorar ${getProject((await params).id)?.name ?? ""}` };
}

export default async function ExplorePage({ params }: PageProps<"/proyectos/[id]/explorar">) {
  const project = getProject((await params).id);
  if (!project) notFound();

  return (
    <>
      <SiteHeader>
        <Link href={`/proyectos/${project.id}`} className="py-2 underline underline-offset-4">Ver ficha</Link>
        <Offer sale={project.sale} href={`/proyectos/${project.id}#visita`} />
      </SiteHeader>
      <main id="contenido" className="con-oferta flex flex-1 flex-col">
        <h1 className="display px-[clamp(1.25rem,5vw,5rem)] pb-3 text-xl">{project.name}</h1>
        <Viewer key={project.id} project={project} />
      </main>
    </>
  );
}
