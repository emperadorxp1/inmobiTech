import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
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
      <div className="flex items-center justify-between gap-3 px-4 py-2 sm:px-8">
        <h1 className="font-semibold">{project.name}</h1>
        <Link href={`/proyectos/${project.id}`} className="shrink-0 text-sm underline underline-offset-4">
          Ver ficha
        </Link>
      </div>
      <Viewer key={project.id} project={project} />
    </>
  );
}
