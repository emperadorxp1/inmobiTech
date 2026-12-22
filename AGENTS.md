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

## Antes de dar por terminado

`pnpm lint`, `pnpm typecheck` y `pnpm test`; si cambiaste `apps/web`, también `pnpm build` y `pnpm e2e`.

## Privacidad

`plan_prpyecto/` contiene documentos fuente privados: no se versiona ni se publica.
