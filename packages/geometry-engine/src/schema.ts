import { z } from "zod";
import {
  containsPolygon,
  isRectilinear,
  rectilinearOverlap,
  rentableRooms,
  validatePolygon,
} from "./geometry";
import { RULES } from "./rules";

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
      /** Su ubicación o su nombre están por aclarar. */
      uncertain: z.boolean().optional(),
      points: polygon,
    }),
  ),
  /** Recorridos a pie desde el lote. */
  routes: z
    .array(
      z.object({
        name: z.string(),
        destination: z.string(),
        /** Cómo nombrar el destino en una frase: "a 3 minutos de la UPT". */
        place: z.string().optional(),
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
    neighbors: z.array(z.object({
        label: z.string(),
        vertices: polygon,
        /** La colindancia está por aclarar. */
        uncertain: z.boolean().optional(),
      })),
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
  /** Solo ventanas: altura del antepecho y alto del vidrio. Sin ellos, los de `RULES`. */
  sill: z.number().min(0).optional(),
  height: z.number().positive().optional(),
});

const level = z.object({
  rooms: z.array(room),
  openings: z.array(opening),
  /** Balcones con baranda; pueden volar sobre el retiro. */
  balconies: z.array(polygon.refine(isRectilinear, "Los balcones usan lados paralelos a los ejes")).optional(),
});

const currency = z.enum(["PEN", "USD"]);
/** Render publicado por tools/blender/render.py. */
const image = { src: z.string().regex(/^\/renders\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/), alt: z.string().min(1) };

/** Cámara común de las imágenes y del primer cuadro del 3D. Ángulos en grados. */
const framing = z.object({
  target: z.tuple([z.number(), z.number(), z.number()]),
  yaw: z.number(),
  pitch: z.number().gt(0).lt(90),
  distance: z.number().positive(),
  /** Ángulo horizontal. */
  fov: z.number().gt(0).lt(120),
  aspect: z.number().positive(),
  /** Desplazamiento del encuadre, en anchos de imagen: deja libre el lado del texto. */
  shift: z.tuple([z.number(), z.number()]),
});

/** Textos e imágenes de la página de venta. Las medidas no van aquí: se calculan. */
const presentation = z.object({
  address: z.string(),
  image: z.object(image),
  terrain: z.string(),
  terrainNote: z.string(),
  place: z
    .object({
      headline: z.string(),
      text: z.string().optional(),
      note: z.string().optional(),
      labels: z.array(
        z.object({ text: z.string(), at: point, angle: z.number().optional(), minor: z.boolean().optional() }),
      ),
    })
    .optional(),
  /** Lo que conviene revisar antes de comprar. */
  checklist: z.array(z.string()),
});

const optionPresentation = z.object({
  headline: z.string(),
  text: z.string(),
  /** Supuestos del diseño. */
  note: z.string(),
  /** La primera es el exterior; las demás muestran un piso cortado. */
  views: z
    .array(z.object({ ...image, label: z.string(), detail: z.string(), level: z.number().int().min(0).optional() }))
    .min(1),
});

const buildingOption = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  floors: z.number().int().min(1).max(10),
  floorHeight: z.number().positive(),
  footprint: polygon,
  use: z.enum(["vivienda", "colectiva"]).optional(),
  presentation: optionPresentation.optional(),
  /** Alquiler mensual por cuarto, con su origen y los límites de la calculadora. */
  rental: z
    .object({
      amount: z.number().positive(),
      currency,
      range: z.tuple([z.number().positive(), z.number().positive()]),
      source: z.string(),
    })
    .refine(({ amount, range }) => range[0] <= amount && amount <= range[1], "El alquiler queda fuera de sus límites")
    .optional(),
  /** Distribución por piso, de abajo hacia arriba. Sin ella solo se muestra el volumen. */
  levels: z.array(level).optional(),
  /** GLB generado por tools/blender a partir de estos mismos datos. */
  model: z.string().regex(/^\/models\/[a-z0-9-]+\.glb$/).optional(),
  pool: z.object({ polygon, depth: z.number().positive() }).optional(),
  /** Techo transitable: la escalera sube un tramo más. */
  terrace: z.boolean().optional(),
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
    sale: z.object({ amount: z.number().positive(), currency }).optional(),
    framing: framing.optional(),
    presentation: presentation.optional(),
    facts: z.array(
      z.object({
        label: z.string(),
        value: z.string(),
        /** "declarado": lo afirma el propietario y falta comprobarlo con un documento. */
        status: z.enum(["plano", "declarado", "supuesto", "pendiente"]),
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
    if (project.presentation && !project.framing) {
      ctx.addIssue({ code: "custom", path: ["framing"], message: "Las imágenes necesitan su encuadre" });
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
      if (option.presentation?.views.some(({ level: n }) => n !== undefined && n >= option.floors)) {
        fail(["presentation", "views"], "Una imagen muestra un piso que no existe");
      }
      if (option.rental && rentableRooms(option.levels).length === 0) {
        fail(["rental"], "No hay cuartos para alquilar");
      }
      if (option.terrace && !option.levels?.at(-1)?.rooms.some((r) => r.type === "escalera")) {
        fail(["terrace"], "La terraza necesita una escalera en el último piso");
      }
      if (!option.levels) return;
      if (!option.use) fail(["use"], "Falta el uso de un diseño con ambientes");
      if (option.levels.length !== option.floors) fail(["levels"], "Debe haber un nivel por piso");
      option.levels.forEach((floor, n) => {
        floor.balconies?.forEach((balcony, b) => {
          if (!containsPolygon(project.vertices, balcony)) fail(["levels", n, "balconies", b], "El balcón sale del lote");
          if (rectilinearOverlap(balcony, option.footprint)) {
            fail(["levels", n, "balconies", b], "El balcón invade la huella");
          }
        });
        floor.openings.forEach((current, o) => {
          const top = (current.sill ?? RULES.windowSill.value) + (current.height ?? RULES.windowHeight.value);
          if (current.type !== "ventana") {
            if (current.sill !== undefined || current.height !== undefined) {
              fail(["levels", n, "openings", o], "El antepecho y el alto son solo para ventanas");
            }
          } else if (top > option.floorHeight - RULES.slab.value + 1e-9) {
            fail(["levels", n, "openings", o], "La ventana no cabe en el piso");
          }
        });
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
export type Framing = z.infer<typeof framing>;
export type Currency = z.infer<typeof currency>;
export type SiteContext = z.infer<typeof context>;
export type ProjectEnvironment = Project["environment"];

export function parseProject(input: unknown): Project {
  return projectSchema.parse(input);
}
