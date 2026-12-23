(() => {
  const { encuadre, opciones, mapa } = window.DATOS;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  const soles = (value) => `S/\u00a0${value.toLocaleString("en-US")}`;

  const DETALLES = {
    vivienda: "Fachada con vigas de madera sobre la cochera y 3 metros libres al frente.",
    "vivienda-piso-1": "Cochera, sala, comedor, cocina y baño de visitas. Al fondo, el patio con piscina.",
    "vivienda-piso-2": "Tres dormitorios, un estudio y un baño.",
    alquiler: "El edificio ocupa el frente completo y deja un patio al fondo.",
    "alquiler-piso-1": "Dos cuartos, cocina común y sala de estudio con salida al patio.",
    "alquiler-piso-2": "Cuatro cuartos y una lavandería en cada piso.",
  };

  /* Escenario: la construcción se levanta desde el suelo, o se retira hacia él. */
  const imagenes = $$("#lamina img");
  let actual = imagenes[0];
  let animacion;
  function mostrar(nombre) {
    const nueva = imagenes.find((image) => image.dataset.imagen === nombre);
    if (!nueva || nueva === actual) return;
    animacion?.finish();
    const anterior = actual;
    actual = nueva;
    const sube = imagenes.indexOf(nueva) > imagenes.indexOf(anterior);
    const encima = sube ? nueva : anterior;
    for (const image of imagenes) {
      image.hidden = image !== nueva && image !== anterior;
      image.style.zIndex = image === encima ? 1 : 0;
    }
    const cuadros = [{ clipPath: "inset(88% 0 0 0)" }, { clipPath: "inset(8% 0 0 0)" }];
    animacion = encima.animate(sube ? cuadros : cuadros.reverse(), {
      duration: quieto.matches ? 0 : 900,
      easing: "cubic-bezier(.6, 0, .2, 1)",
    });
    animacion.onfinish = () => { anterior.hidden = true; };
  }

  const cotas = $("#cotas");
  const etiqueta = (texto, [x, y], clase) => {
    const item = document.createElement("span");
    item.className = clase;
    item.textContent = texto;
    item.style.left = `${x}%`;
    item.style.top = `${y}%`;
    cotas.append(item);
  };
  etiqueta("8 m", encuadre.frente, "cota");
  etiqueta("16 m", encuadre.fondo, "cota");
  for (const { nombre, punto } of encuadre.vecinos) etiqueta(nombre === "Bomberos" ? "Bomberos (por aclarar)" : nombre, punto, "vecino");
  etiqueta("Pasaje 02", encuadre.calle, "vecino calle");
  cotas.style.cssText = "position:absolute;inset:0;z-index:2";

  function elegir(capitulo) {
    const pulsado = $("[data-ver][aria-pressed=true]", capitulo);
    mostrar(pulsado ? pulsado.dataset.ver : capitulo.dataset.escena);
    cotas.hidden = !("cotas" in capitulo.dataset);
  }
  const capitulos = $$(".capitulo");
  let visible = capitulos[0];
  const observador = new IntersectionObserver((entradas) => {
    for (const entrada of entradas) {
      if (entrada.isIntersecting && entrada.target !== visible) elegir(visible = entrada.target);
    }
  }, { rootMargin: "-62% 0px -37% 0px" });
  capitulos.forEach((capitulo) => observador.observe(capitulo));

  for (const boton of $$("[data-ver]")) {
    boton.addEventListener("click", () => {
      const capitulo = boton.closest(".capitulo");
      for (const otro of $$("[data-ver]", capitulo)) otro.setAttribute("aria-pressed", String(otro === boton));
      $(".detalle", capitulo).textContent = DETALLES[boton.dataset.ver];
      visible = capitulo;
      elegir(capitulo);
    });
  }

  /* Dibujo */
  const svg = (tag, atributos = {}, padre) => {
    const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [clave, valor] of Object.entries(atributos)) item.setAttribute(clave, valor);
    padre?.append(item);
    return item;
  };
  const trazo = (puntos, cerrado) => `M${puntos.map((p) => p.map((v) => v.toFixed(2)).join(" ")).join("L")}${cerrado ? "Z" : ""}`;

  /* Edificio: misma orientación que las imágenes. Los pisos se alternan para que ninguno tape a otro. */
  const pisos = opciones.find(({ id }) => id === "alquiler").pisos;
  const lienzo = $("#edificio");
  const ver = ([x, y], z = 0) => [0.788 * x - 0.616 * y, -(0.616 * x + 0.788 * y) * 0.72 - z * 0.7];
  const encendidos = new Set();
  const cuartos = [];
  const numeros = [];
  const rotulos = [];
  const murosDibujados = [];
  const LOSA = [[0, 0], [8, 0], [8, 12.55], [0, 12.55]];
  pisos.forEach((ambientes, indice) => {
    const grupo = svg("g", { transform: `translate(${indice % 2 ? 23.4 : 7.9} ${29.6 - indice * 6.1})` }, lienzo);
    svg("path", { class: "losa", d: trazo([ver(LOSA[3]), ver(LOSA[3], -0.6), ver(LOSA[0], -0.6), ver(LOSA[1], -0.6), ver(LOSA[1]), ver(LOSA[2])], true) }, grupo);
    const nombre = svg("text", { class: "piso-nombre", x: 1.6, y: 1.5 }, grupo);
    nombre.textContent = `Piso ${indice + 1}`;
    const dibujar = (ambiente, padre) => svg("path", { class: "ambiente", d: trazo(ambiente.polygon.map((p) => ver(p)), true) }, padre);
    for (const ambiente of ambientes) {
      if (ambiente.type === "cuarto") {
        const numero = ambiente.id.split("-")[1];
        const cuarto = svg("g", { class: "cuarto", "data-cuarto": numero }, grupo);
        dibujar(ambiente, cuarto);
        const bano = ambientes.find(({ id }) => id === `bano-${numero}`);
        if (bano) dibujar(bano, cuarto);
        const xs = ambiente.polygon.map(([x]) => x);
        const ys = ambiente.polygon.map(([, y]) => y);
        const [cx, cy] = ver([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]);
        const texto = svg("text", { class: "numero", x: cx.toFixed(2), y: cy.toFixed(2) });
        rotulos.push(texto);
        numeros.push([numero, texto]);
        texto.textContent = numero;
        cuarto.addEventListener("click", () => {
          encendidos.has(numero) ? encendidos.delete(numero) : encendidos.add(numero);
          calcular();
        });
        cuartos.push([numero, cuarto]);
      } else if (!/^bano-\d+$/.test(ambiente.id)) {
        dibujar(ambiente, grupo);
      }
    }
    /* Muros bajos, de atrás hacia adelante; los de un cuarto encendido reciben su luz. */
    const muros = new Map();
    for (const { id, polygon } of ambientes) {
      polygon.forEach((a, i) => {
        const b = polygon[(i + 1) % polygon.length];
        const clave = [a, b].map(String).sort().join("|");
        const muro = muros.get(clave) ?? { a, b, cuartos: [] };
        muro.cuartos.push(id.split("-")[1]);
        muros.set(clave, muro);
      });
    }
    const fondo = ({ a, b }) => 0.616 * (a[0] + b[0]) + 0.788 * (a[1] + b[1]);
    for (const { a, b, cuartos: vecinos } of [...muros.values()].sort((m, n) => fondo(n) - fondo(m))) {
      murosDibujados.push([vecinos, svg("path", { class: "muro", d: trazo([ver(a), ver(b), ver(b, 1.3), ver(a, 1.3)], true) }, grupo)]);
    }
    grupo.append(...rotulos.splice(0));
  });
  lienzo.setAttribute("viewBox", "0 -1.6 30 33.6");

  const controlCuartos = $("#cuartos");
  const controlRenta = $("#renta");
  function calcular() {
    const cantidad = encendidos.size;
    const renta = Number(controlRenta.value);
    for (const [numero, cuarto] of cuartos) cuarto.classList.toggle("encendido", encendidos.has(numero));
    for (const [numero, texto] of numeros) texto.classList.toggle("encendido", encendidos.has(numero));
    for (const [vecinos, muro] of murosDibujados) muro.classList.toggle("encendido", vecinos.some((id) => encendidos.has(id)));
    controlCuartos.value = cantidad;
    controlCuartos.setAttribute("aria-valuetext", `${cantidad} de ${cuartos.length}`);
    controlRenta.setAttribute("aria-valuetext", soles(renta));
    $("#cuartos-valor").textContent = `${cantidad} de ${cuartos.length}`;
    $("#renta-valor").textContent = soles(renta);
    $("#total").textContent = soles(cantidad * renta);
    $("#operacion").textContent = cantidad === cuartos.length
      ? `Los ${cantidad} cuartos alquilados, a ${soles(renta)} cada uno.`
      : `Ejemplo con ${cantidad} ${cantidad === 1 ? "cuarto" : "cuartos"} a ${soles(renta)} cada uno. Con los ${cuartos.length} alquilados serían ${soles(cuartos.length * renta)}.`;
  }
  function ajustar(cantidad) {
    for (const [numero] of cuartos) if (encendidos.size < cantidad) encendidos.add(numero);
    for (const [numero] of [...cuartos].reverse()) if (encendidos.size > cantidad) encendidos.delete(numero);
    calcular();
  }
  controlCuartos.max = cuartos.length;
  controlCuartos.addEventListener("input", () => ajustar(Number(controlCuartos.value)));
  controlRenta.addEventListener("input", calcular);
  ajustar(11);

  /* Mapa: el eje y del lote crece hacia el fondo. */
  const plano = $("#mapa");
  plano.setAttribute("viewBox", "-65 -230 200 248");
  plano.setAttribute("preserveAspectRatio", "xMidYMid meet");
  const p = (puntos) => puntos.map(([x, y]) => [x, -y]);
  for (const { points, kind } of mapa.areas) svg("path", { class: `area ${kind ?? ""}`, d: trazo(p(points), true) }, plano);
  for (const { points, width } of mapa.vias) svg("path", { class: "via", "stroke-width": width, d: trazo(p(points)) }, plano);
  for (const { points, name = "" } of mapa.edificios) svg("path", { class: `construccion ${name.startsWith("UPT") ? "upt" : ""}`, d: trazo(p(points), true) }, plano);
  for (const clase of ["ruta-borde", "ruta"]) {
    for (const { points, status } of mapa.ruta.segments) svg("path", { class: `${clase} ${status === "supuesto" ? "supuesta" : ""}`, d: trazo(p(points)) }, plano);
  }
  svg("path", { class: "lote", d: trazo(p(mapa.lote), true) }, plano);
  const [ex, ey] = mapa.ruta.segments.at(-1).points.at(-1);
  svg("circle", { cx: ex, cy: -ey, r: 4.5 }, plano);
  const rotulo = (texto, x, y, clase = "", extra = {}) => { svg("text", { x, y, class: clase, ...extra }, plano).textContent = texto; };
  rotulo("Lote 3", 13, -3);
  rotulo("Entrada de la UPT", ex + 9, -ey + 3);
  rotulo("Universidad Privada de Tacna", 3, -77);
  rotulo("Bomberos", 31, -20, "menor");
  rotulo("Av. Jorge Basadre Grohmann", -31, -88, "menor", { transform: "rotate(-83 -31 -88)" });
})();
