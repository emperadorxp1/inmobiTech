import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <>
    <SiteHeader />
    <main id="contenido" className="flex flex-1 flex-col justify-center gap-6 bg-cielo px-[clamp(1.25rem,5vw,5rem)] py-16">
      <h1 className="display max-w-3xl text-[clamp(2.35rem,1.3rem+3.6vw,4.5rem)] leading-none">
        Recorre el terreno antes de visitarlo
      </h1>
      <p className="max-w-xl text-lg">
        Mira su forma y sus medidas en 3D y compara ideas de construcción, con los datos
        confirmados separados de los supuestos.
      </p>
      <div>
        <Button asChild>
          <Link href="/proyectos">Ver proyectos</Link>
        </Button>
      </div>
    </main>
    </>
  );
}
