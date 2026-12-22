import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Límites de arquitectura: ver AGENTS.md en la raíz.
const rendering = ["three", "three/*", "@react-three/*", "zustand", "zustand/*"];

/** En configuración plana el último bloque sustituye al anterior: cada zona lleva su lista completa. */
const zone = (folder, patterns, relative) => ({
  files: [`src/${folder}/**/*.{ts,tsx}`],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          { group: patterns, message: `src/${folder} no puede importar esto (ver AGENTS.md).` },
          // Entre zonas se usa "@/…", para que las reglas puedan verlo.
          {
            regex: `^(\\.\\./)+(${relative})(/|$)`,
            message: "No cruces zonas con rutas relativas (ver AGENTS.md).",
          },
        ],
      },
    ],
  },
});

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  zone("app", ["node:*", ...rendering, "@/viewer/scene", "@/viewer/store"], "viewer|components|lib"),
  zone("viewer", ["node:*", "@/lib/projects", "@/app"], "app|lib"),
  zone(
    "components",
    ["node:*", ...rendering, "@/viewer", "@/app", "@/lib/projects"],
    "viewer|app|lib",
  ),
  zone("lib", [...rendering, "@/viewer", "@/app", "@/components"], "viewer|app|components"),
  globalIgnores([".next/**", "next-env.d.ts", "test-results/**", "playwright-report/**"]),
]);
