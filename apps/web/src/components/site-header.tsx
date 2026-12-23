import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SiteHeader({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex h-16 shrink-0 items-center gap-4 bg-cal px-[clamp(1.25rem,5vw,5rem)] xl:gap-8", className)}>
      <Link href="/" translate="no" className="display text-lg">InmobiTech</Link>
      <nav className="ml-auto flex items-center gap-4 xl:gap-8">
        {children ?? <Link href="/proyectos" className="py-2 underline-offset-4 hover:underline">Proyectos</Link>}
      </nav>
    </header>
  );
}
