---
name: InmobiTech
description: Del terreno al ingreso, sobre un mismo lote que no se mueve
colors:
  cielo: "#dce5e6"
  cal: "#f7f8f6"
  carbon: "#151d22"
  gris: "#46535a"
  verde: "#2f4a41"
  amarillo: "#f2b705"
typography:
  display:
    fontFamily: "Archivo, sans-serif"
    fontSize: "clamp(2.35rem, 1.3rem + 3.6vw, 4.5rem)"
    fontWeight: 640
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontVariation: "'wdth' 118"
  heading:
    fontFamily: "Archivo, sans-serif"
    fontSize: "clamp(1.9rem, 1.2rem + 2.2vw, 3.25rem)"
    fontWeight: 640
    lineHeight: 1.05
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 118"
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  sm: "2px"
components:
  button-primary:
    backgroundColor: "{colors.amarillo}"
    textColor: "{colors.carbon}"
    rounded: "{rounded.sm}"
    padding: "0 1.25rem"
    height: "2.75rem"
  segmented-selected:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.cal}"
    height: "2.75rem"
---

# Design System: InmobiTech

Estado: en uso en `apps/web`. `design/propuesta/` conserva la maqueta aprobada; sus imágenes muestran la primera versión de la casa.

## Overview
El lote es el protagonista y no se mueve. La cámara es siempre la misma; lo que cambia es lo que hay encima: tierra, casa, edificio. El contorno amarillo de 8 × 16 m es el hilo de la historia.

La referencia es la maqueta de estudio: entorno de cartón claro, el proyecto a todo color y muros cortados en negro para ver el interior.

## Colors
- **Cielo** y **cal**: fondos. El entorno 3D usa la misma familia para que la página y la maqueta sean un solo espacio.
- **Carbón**: textos y muros cortados. Es fondo solo en la sección de ingresos, porque allí se encienden luces.
- **Gris**: textos secundarios.
- **Verde**: el de los modelos. En el mapa identifica a la UPT.
- **Amarillo**: el único acento. Significa "este lote y lo que puedes hacer con él": contorno, ruta, cuartos encendidos y acción principal. No se usa para decorar ni como texto sobre fondo claro.

## Typography
Archivo ensanchada para títulos y cifras; recuerda a un letrero de obra. Geist para lo demás. Las cifras llevan números tabulares. Sin rótulos en mayúsculas ni palabras sueltas resaltadas en un título. Mínimo 14 px para textos y 13 px para etiquetas sobre la imagen.

## Layout
- **Computadora:** la imagen ocupa toda la pantalla, el texto va a la izquierda y el lote a la derecha.
- **Móvil (menos de 1200 px):** la imagen queda fija arriba y el texto pasa debajo; precio y visita, en una barra inferior. El total de la calculadora queda fijo mientras se usa.
- Orden: portada, terreno, casa, cuartos, ingresos, lugar, compra.

## Elevation & Depth
La profundidad está en los renders. La interfaz no lleva sombras, degradados ni vidrio.

## Shapes
Esquinas de 2 px. Los bloques se separan con espacio y color, no con tarjetas.

## Components
- **Escenario:** imágenes con cámara idéntica. Al avanzar, la construcción sube desde el suelo en 900 ms; al retroceder, baja.
- **Girar en 3D:** pone el modelo en el mismo encuadre que la imagen (`framing` en `project.json`). Three.js se descarga al pulsarlo.
- **Selector de pisos:** botones unidos con `aria-pressed`. El corte se hace a 1.5 m del piso.
- **Calculadora:** dos controles deslizantes y los cuartos del plano, que también se tocan. Cada cuarto alquilado se enciende.
- **Mapa:** ruta amarilla con borde oscuro; el tramo supuesto va punteado.

## Do's and Don'ts
- Sí: mostrar junto a cada cifra qué incluye y de dónde sale.
- Sí: escribir "Imagen conceptual, no es una foto" siempre que haya un render en pantalla.
- Sí: con `prefers-reduced-motion`, cambiar las imágenes sin animación.
- No: mover la cámara entre capítulos.
- No: añadir un segundo color de acento.
- No: animar la entrada de los textos.
- No: indicar el norte ni un asoleamiento real mientras la orientación esté por confirmar.
