import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-4 py-16 sm:px-8">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        Recorre el terreno antes de visitarlo
      </h1>
      <p className="max-w-xl text-lg text-carbon/70">
        Mira su forma y sus medidas en 3D y compara ideas de construcción, con los datos
        confirmados separados de los supuestos.
      </p>
      <div>
        <Button asChild>
          <Link href="/proyectos">Ver proyectos</Link>
        </Button>
      </div>
    </section>
  );
}
