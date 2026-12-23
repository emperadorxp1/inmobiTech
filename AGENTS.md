# propTech

Visor web 3D de terrenos. Monorepo pnpm, Node 24.

## Arquitectura

Monolito modular. Hoy no hay backend: el lote piloto se lee de `project.json`.
Flujo en un solo sentido: fuente de datos → validación → geometría → visor.

| Zona | Responsabilidad | No importa |
|---|---|---|
| `packages/geometry-engine` | Esquema Zod y cálculos puros | React, Next, Three.js, `node:*` |
| `tools/blender` | Generar GLB desde `project.json` | No aplica (Python de Blender) |
| `apps/web/src/viewer` | Dibujar un `Project` ya validado | `node:*`, `@/lib/projects`, `@/app` |
| `apps/web/src/app` | Rutas; cargan datos y los pasan al visor | `node:*`, Three.js, Zustand, `@/viewer/scene`, `@/viewer/store` |
| `apps/web/src/components` | UI genérica | `node:*`, Three.js, Zustand, `@/viewer`, `@/app`, `@/lib/projects` |
| `apps/web/src/lib` | Utilidades y carga de datos | Three.js, Zustand, `@/viewer`, `@/app`, `@/components` |

Por qué: la geometría se prueba sin navegador, Three.js se descarga solo al abrir el visor y el renderizador se puede cambiar sin tocar los datos.

### Datos y backend

- **Al incorporar el segundo lote real se integra un backend.** No lo agregues como otro `project.json`: primero planifica el backend y propón la tecnología para que se apruebe.
- Hasta entonces no construyas backend, API ni base de datos por adelantado.
- `apps/web/src/lib/projects.ts` es el único punto de acceso a los datos. Páginas, componentes y visor no leen archivos ni llaman a APIs: así el cambio de fuente queda en un solo sitio.
- Venga de donde venga, todo lote pasa por `parseProject` antes de usarse.
- Ningún comportamiento depende del `id` de un lote; las diferencias se expresan en el esquema.
- Con el backend, `getProjects` y `getProject` serán asíncronas y habrá que revisar `dynamicParams = false` en las rutas, que hoy exige recompilar para publicar un lote.

### Al cambiar código

- Los campos nuevos se definen y validan en `schema.ts`; los cálculos van en `geometry.ts`, con prueba.
- Los GLB de `apps/web/public/models` se regeneran con `pnpm models <proyecto> <opción>` tras cambiar los datos; no se editan a mano.
- ESLint verifica los imports de la tabla. Si una regla estorba, explica el caso y pregunta antes de cambiarla o desactivarla.
- Pregunta antes de añadir un paquete, una app o un servicio externo, o de subir versiones de dependencias.

## Reglas de geometría

- 1 unidad = 1 metro. El punto `[x, y]` del lote es `(x, altura, -y)` en la escena.
- Las medidas se calculan desde los vértices; no se escriben a mano.
- No inventar georreferencia, norte ni medidas. Lo no verificado se marca como supuesto o pendiente.
- Los volúmenes son conceptuales y la interfaz debe decirlo.

## Diseño y skills

InmobiTech presenta propiedades reales para venderlas. El estándar es el de un estudio de diseño y visualización arquitectónica, no el de una plantilla.

Las skills viven en `.agents/skills` (Codex y OpenCode) y se enlazan en `.claude/skills`. Impeccable tiene además copia propia para Claude Code y OpenCode. No se editan a mano.

### Orden de uso

| Paso | Skill | Responsabilidad | No hace |
|---|---|---|---|
| 1 | `ui-ux-pro-max` | Público, estructura de navegación y sistema de diseño | Decidir la dirección artística |
| 2 | `frontend-design` | Dirección artística e implementación de la interfaz | Escena 3D |
| 3 | `threejs-react-three-fiber` | Escena e interacción 3D, solo en `apps/web/src/viewer` | UI fuera del visor |
| 4 | `impeccable` | Crítica, composición, animación y acabado de lo ya construido | Empezar un diseño nuevo (`shape`, `new-work`) salvo que se pida |
| 5 | `web-design-guidelines` | Auditoría final de accesibilidad, usabilidad y responsive | Rediseñar |

Usa solo los pasos que la tarea necesite; un arreglo puntual no pasa por los cinco. Si la auditoría obliga a cambiar algo, se corrige y se repite el paso 5.

### Si se contradicen

1. Manda lo que pida el usuario; después este archivo, luego `DESIGN.md` y por último las skills, cada una en su responsabilidad.
2. Accesibilidad, rendimiento y veracidad de los datos pesan más que la estética.
3. El sistema de diseño tiene una sola fuente: `PRODUCT.md` y `DESIGN.md` en la raíz, cuando se creen. No generes `design-system/` con `--persist`.
4. Las paletas, estilos y fuentes que devuelve `ui-ux-pro-max` son sugerencias. Para inmobiliaria propone vidrio esmerilado, azul y dorado: contrástalo con los principios de abajo.
5. Que una skill sugiera GSAP u otra librería no autoriza a instalarla.
6. En el visor se mantienen `useGLTF` sin Draco y `frameloop="demand"`. No uses recursos de CDN, como `<Environment preset>`.
7. Impeccable se instaló sin hooks; no los actives sin preguntar. Al reinstalarlo usa `CI=1 npx impeccable install --no-hooks`: sin `CI=1` registra un acceso a los navegadores del equipo.

### Principios visuales

- Arquitectura contemporánea: espacio, proporción, luz y materiales reales.
- El modelo 3D es el protagonista; la interfaz lo acompaña.
- La propiedad se descubre por etapas: lugar, terreno, posibilidades, interior, contacto.
- El movimiento explica o guía, es fluido y respeta `prefers-reduced-motion`.
- Jerarquía tipográfica clara, y fotografías y renders de calidad. No presentes un render como foto.
- Igual de usable en móvil que en computadora, con alternativa 2D. Referencia inicial: 30 FPS en móvil y 10 MB de escena.
- Información verificable: los supuestos se ven como supuestos, y nada de cifras, testimonios o urgencia inventados.
- Cada pantalla lleva a un siguiente paso claro: explorar, consultar o visitar.

Evita degradados genéricos, tarjetas muy redondeadas, animaciones sin función, saturación visual y cualquier recurso que delate una plantilla.

## Antes de dar por terminado

`pnpm lint`, `pnpm typecheck` y `pnpm test`; si cambiaste `apps/web`, también `pnpm build` y `pnpm e2e`.

## Privacidad

`plan_prpyecto/` contiene documentos fuente privados: no se versiona ni se publica.
