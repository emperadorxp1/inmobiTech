import tseslint from "typescript-eslint";

// Límites de arquitectura: ver AGENTS.md en la raíz.
const ui = ["react", "react-*", "next", "next/*", "three", "three/*", "@react-three/*"];
const restrict = (patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

export default tseslint.config(
  ...tseslint.configs.recommended,
  // El dominio no depende del renderizador ni de la UI, y se ejecuta también en el navegador.
  { rules: restrict([...ui, "node:*"]) },
  // Las pruebas sí pueden leer archivos.
  { files: ["**/*.test.ts"], rules: restrict(ui) },
);
