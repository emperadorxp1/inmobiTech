import { z } from "zod";
import {
  containsPolygon,
  isRectilinear,
  rectilinearOverlap,
  validatePolygon,
} from "./geometry";

const point = z.tuple([z.number(), z.number()]);

const polygon = z.array(point).superRefine((vertices, ctx) => {
  for (const issue of validatePolygon(vertices)) {
    ctx.addIssue({ code: "custom", message: issue });
  }
});

/** Alrededores aproximados, en las mismas coordenadas del lote. */
const context = z.object({
  /** Origen de los datos y cómo se ubicaron respecto al lote. */
  source: z.string(),
  areas: z.array(
    z.object({ name: z.string(), kind: z.enum(["universidad", "colegio"]), points: polygon }),
  ),
  /** Eje de cada vía; el ancho es esquemático. */
  roads: z.array(
    z.object({ name: z.string().optional(), width: z.number().positive(), points: z.array(point).min(2) }),
  ),
  buildings: z.array(
    z.object({
      name: z.string().optional(),
      /** Solo si la fuente lo indica. */
      floors: z.number().int().positive().optional(),
      points: polygon,
    }),
  ),
  /** Recorridos a pie desde el lote. */
  routes: z
    .array(
      z.object({
        name: z.string(),
        destination: z.string(),
        segments: z
          .array(
            z.object({
              /** "mapa": la vereda figura en la fuente. "supuesto": falta confirmarla en el lugar. */
              status: z.enum(["mapa", "supuesto"]),
              points: z.array(point).min(2),
            }),
          )
          .min(1)
          .refine(
            (segments) =>
              segments.slice(1).every(({ points }, i) => {
                const end = segments[i]!.points.at(-1)!;
                return points[0]![0] === end[0] && points[0]![1] === end[1];
              }),
            "Cada tramo empieza donde termina el anterior",
          ),
      }),
    )
    .optional(),
});

const environment = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("procedural"),
    street: z.object({
      name: z.string(),
      /** Arista del lote que da a la calle. */
      edge: z.number().int().min(0),
      /** Ancho esquemático, no verificado. */
      width: z.number().positive(),
    }),
    neighbors: z.array(z.object({ label: z.string(), vertices: polygon })),
    context: context.optional(),
  }),
]);

const room = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum([
    "dormitorio", "sala", "comedor", "cocina", "bano", "estudio", "hall", "escalera",
    "cochera", "cuarto", "cocina-comun", "lavanderia", "residuos",
  ]),
  polygon: polygon.refine(isRectilinear, "Los ambientes usan lados paralelos a los ejes"),
  /** Agrupa los ambientes de un cuarto de alquiler. */
  unit: z.string().optional(),
});

/** Puerta, ventana o paso libre ("vano") sobre un muro, de `from` a `to`. */
const opening = z.object({
  type: z.enum(["puerta", "ventana", "vano"]),
  from: point,
  to: point,
  use: z.enum(["principal", "comun", "ambiente", "bano"]).optional(),
});

const level = z.object({ rooms: z.array(room), openings: z.array(opening) });

const buildingOption = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  floors: z.number().int().min(1).max(10),
  floorHeight: z.number().positive(),
  footprint: polygon,
  use: z.enum(["vivienda", "colectiva"]).optional(),
  /** Distribución por piso, de abajo hacia arriba. Sin ella solo se muestra el volumen. */
  levels: z.array(level).optional(),
  /** GLB generado por tools/blender a partir de estos mismos datos. */
  model: z.string().regex(/^\/models\/[a-z0-9-]+\.glb$/).optional(),
  pool: z.object({ polygon, depth: z.number().positive() }).optional(),
});

export const projectSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    name: z.string(),
    location: z.string(),
    source: z.string(),
    version: z.number().int().positive(),
    unit: z.literal("m"),
    vertices: polygon,
    assumedRectangular: z.boolean(),
    flatTerrainAssumed: z.boolean(),
    georeference: z.null(),
    crs: z.string().nullable(),
    north: z.number().nullable(),
    facts: z.array(
      z.object({
        label: z.string(),
        value: z.string(),
        status: z.enum(["plano", "supuesto", "pendiente"]),
      }),
    ),
    environment,
    buildingOptions: z.array(buildingOption),
  })
  .superRefine((project, ctx) => {
    if (project.environment.street.edge >= project.vertices.length) {
      ctx.addIssue({
        code: "custom",
        path: ["environment", "street", "edge"],
        message: "La arista no existe",
      });
    }
    project.buildingOptions.forEach((option, i) => {
      if (!containsPolygon(project.vertices, option.footprint)) {
        ctx.addIssue({
          code: "custom",
          path: ["buildingOptions", i, "footprint"],
          message: "La huella sale del lote",
        });
      }
      const fail = (path: Array<string | number>, message: string) =>
        ctx.addIssue({ code: "custom", path: ["buildingOptions", i, ...path], message });
      if (option.pool && !containsPolygon(project.vertices, option.pool.polygon)) {
        fail(["pool"], "La piscina sale del lote");
      }
      if (!option.levels) return;
      if (!option.use) fail(["use"], "Falta el uso de un diseño con ambientes");
      if (option.levels.length !== option.floors) fail(["levels"], "Debe haber un nivel por piso");
      option.levels.forEach((floor, n) => {
        floor.rooms.forEach((current, r) => {
          // La cochera puede ocupar el retiro; lo demás queda dentro de la huella.
          const outline = current.type === "cochera" ? project.vertices : option.footprint;
          if (!containsPolygon(outline, current.polygon)) {
            fail(["levels", n, "rooms", r], `${current.name} sale de la huella`);
          }
          for (const other of floor.rooms.slice(r + 1)) {
            if (rectilinearOverlap(current.polygon, other.polygon)) {
              fail(["levels", n, "rooms", r], `${current.name} se solapa con ${other.name}`);
            }
          }
        });
      });
    });
  });

export type Project = z.infer<typeof projectSchema>;
export type BuildingOption = Project["buildingOptions"][number];
export type Level = NonNullable<BuildingOption["levels"]>[number];
export type Room = Level["rooms"][number];
export type Opening = Level["openings"][number];
export type SiteContext = z.infer<typeof context>;
export type ProjectEnvironment = Project["environment"];

export function parseProject(input: unknown): Project {
  return projectSchema.parse(input);
}
