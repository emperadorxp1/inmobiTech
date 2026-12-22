import { z } from "zod";
import { containsPolygon, validatePolygon } from "./geometry";

const point = z.tuple([z.number(), z.number()]);

const polygon = z.array(point).superRefine((vertices, ctx) => {
  for (const issue of validatePolygon(vertices)) {
    ctx.addIssue({ code: "custom", message: issue });
  }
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
  }),
]);

const buildingOption = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  floors: z.number().int().min(1).max(10),
  floorHeight: z.number().positive(),
  footprint: polygon,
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
    });
  });

export type Project = z.infer<typeof projectSchema>;
export type BuildingOption = Project["buildingOptions"][number];
export type ProjectEnvironment = Project["environment"];

export function parseProject(input: unknown): Project {
  return projectSchema.parse(input);
}
