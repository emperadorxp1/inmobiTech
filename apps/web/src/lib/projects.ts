import "server-only";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseProject, type Project } from "@proptech/geometry-engine";

const root = path.join(process.cwd(), "../..");

/** Cada carpeta con un project.json es un lote; añadir uno no requiere código. */
function readDirectory(directory: string): Project[] {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const file = path.join(directory, entry.name, "project.json");
      const project = parseProject(JSON.parse(readFileSync(file, "utf8")));
      if (project.id !== entry.name) {
        throw new Error(`El id "${project.id}" no coincide con la carpeta "${entry.name}"`);
      }
      return project;
    });
}

export function getProjects(): Project[] {
  const directories = [path.join(root, "data/projects")];
  // Solo para pruebas: lotes de ejemplo fuera del catálogo real.
  if (process.env.EXTRA_PROJECTS_DIR) {
    directories.push(path.resolve(process.env.EXTRA_PROJECTS_DIR));
  }
  return directories.flatMap(readDirectory);
}

export function getProject(id: string): Project | undefined {
  return getProjects().find((project) => project.id === id);
}
