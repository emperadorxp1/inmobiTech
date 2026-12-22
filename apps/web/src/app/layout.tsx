import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Terrenos en 3D", template: "%s · Terrenos en 3D" },
  description: "Explora la forma, las medidas y el potencial de un terreno antes de visitarlo.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={GeistSans.variable}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <header className="flex items-center justify-between border-b border-carbon/10 px-4 py-3 sm:px-8">
          <Link href="/" className="font-semibold">Terrenos en 3D</Link>
          <nav className="text-sm">
            <Link href="/proyectos" className="underline-offset-4 hover:underline">Proyectos</Link>
          </nav>
        </header>
        <main className="flex flex-1 flex-col">{children}</main>
      </body>
    </html>
  );
}
