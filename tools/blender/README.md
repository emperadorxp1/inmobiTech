# Modelos 3D

Los GLB se generan desde `data/projects/<id>/project.json`. No se editan a mano.

```bash
pnpm models villa-jesus-c-03 vivienda
```

`generate.py` arma la arquitectura, `furniture.py` los muebles y `shapes.py` las piezas, los materiales y la exportación. Límite: 1.5 MB por modelo.

Requiere Blender 5.2 LTS en `/Applications` (o la variable `BLENDER` con la ruta del ejecutable).

## Imágenes de la página de venta

`render.py` usa esos mismos GLB, sin modificarlos. La cámara es `framing` de `project.json`, la misma del visor. Si cambias `framing`, los datos o un modelo, vuelve a generarlas.

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 \
  --python tools/blender/render.py -- villa-jesus-c-03
```

Quedan en `apps/web/public/renders/<id>/`. Opcional: ancho, muestras y nombres de imagen (`-- villa-jesus-c-03 1500 32 lote`).
