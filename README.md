# propTech: visor 3D de terrenos

Piloto: Villa Jesús, manzana C, lote 3.

## Requisitos

Node 24 (`nvm use`) y pnpm 12 (`npm i -g pnpm@12.30.1`).

## Uso

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

Para el botón de WhatsApp, copia `apps/web/.env.example` a `apps/web/.env.local`.

## Comprobaciones

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm --filter web exec playwright install chromium   # solo la primera vez
pnpm e2e
```

## Modelos 3D

Requiere Blender 5.2 LTS. Ver `tools/blender/README.md`.

```bash
pnpm models villa-jesus-c-03 vivienda
```

## Añadir un lote

El segundo lote real no se añade como otro JSON: antes se integra un backend (ver `AGENTS.md`).
