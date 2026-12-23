import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const archivo = localFont({
  src: "./fonts/archivo.woff2",
  variable: "--font-archivo-local",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});

export const metadata: Metadata = {
  title: { default: "InmobiTech", template: "%s · InmobiTech" },
  description: "Explora la forma, las medidas y el potencial de un terreno antes de visitarlo.",
};

export const viewport: Viewport = { themeColor: "#f7f8f6" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" data-scroll-behavior="smooth" className={`${GeistSans.variable} ${archivo.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <a
          href="#contenido"
          className="fixed -top-20 left-4 z-30 bg-carbon px-4 py-3 text-cal focus:top-2"
        >
          Ir al contenido
        </a>
        {children}
      </body>
    </html>
  );
}
