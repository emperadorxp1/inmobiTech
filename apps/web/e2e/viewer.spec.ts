import { expect, test, type Page } from "@playwright/test";

const errors: string[] = [];

test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
});

test.afterEach(() => expect(errors).toEqual([]));

const noHorizontalScroll = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0);

test("ficha con medidas, supuestos y contacto", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Ver proyectos" }).click();
  await page.getByRole("link", { name: /Villa Jesús/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("128 m² a unos 3 minutos a pie de la UPT");
  await page.getByText("Todos los datos y su estado").click();
  await expect(page.getByText("48 m", { exact: true })).toBeVisible();
  await expect(page.getByText("Supuesto", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Declarado por el propietario").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Escribir por WhatsApp" })).toBeDisabled();
  await noHorizontalScroll(page);
});

test("visor 3D: cotas y cambio de escenario", async ({ page }, info) => {
  await page.goto("/proyectos/villa-jesus-c-03/explorar");
  await expect(page.locator("canvas")).toBeVisible();
  // La etiqueta puede quedar fuera del encuadre, pero debe tener su texto.
  await expect(page.getByText("Pasaje 02")).toBeAttached();
  await expect(page.getByText("8 m", { exact: true })).toHaveCount(2);
  await expect(page.getByText("16 m", { exact: true })).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("vacio.png"), animations: "disabled" });

  await page.getByRole("button", { name: "Cuartos para estudiantes" }).click();
  await expect(page.getByRole("status")).toContainText("conceptual");
  await page.screenshot({ path: info.outputPath("alquiler.png"), animations: "disabled" });

  await page.getByRole("button", { name: "Ocultar techo" }).click();
  await expect(page.getByRole("button", { name: "Mostrar techo" })).toBeVisible();
  await page.getByLabel("Pisos visibles").selectOption("1");
  await page.screenshot({ path: info.outputPath("un-piso.png"), animations: "disabled" });

  await page.getByRole("button", { name: "Vivienda familiar" }).click();
  await expect(page.getByLabel("Pisos visibles")).toHaveValue("2");
  await page.getByRole("button", { name: "Terreno vacío" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
  await noHorizontalScroll(page);
});

test("alrededores con distancias y atribución", async ({ page }, info) => {
  await page.goto("/proyectos/villa-jesus-c-03/explorar");
  await expect(page.getByRole("heading", { name: "Cerca del lote" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Universidad Privada de Tacna" })).toContainText("≈");
  await expect(page.getByRole("listitem").filter({ hasText: "Bomberos" })).toContainText("Colinda");
  await expect(page.getByRole("link", { name: /OpenStreetMap/ })).toBeVisible();

  await expect(page.getByText(/A pie hasta la entrada de la UPT: ≈ 240\sm, unos 3 min/)).toBeVisible();
  await expect(page.getByText(/El tramo punteado es supuesto/)).toBeVisible();

  await page.getByRole("button", { name: "Ver alrededores" }).click();
  await expect(page.getByText("≈ 3 min a pie")).toBeVisible();
  await expect(page.getByText("Entrada UPT", { exact: true })).toBeVisible();
  await expect(page.getByText("Este lote")).toBeVisible();
  // En la lista y como etiqueta del mapa.
  await expect(page.getByText("Universidad Privada de Tacna", { exact: true })).toHaveCount(2);
  await expect(page.getByText("Av. Jorge Basadre Grohmann", { exact: true })).toHaveCount(2);
  await expect(page.getByText("8 m", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("alrededores.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Volver al lote" }).click();
  await expect(page.getByText("8 m", { exact: true })).toHaveCount(2);
  await noHorizontalScroll(page);
});

test("alternativa 2D a pedido y sin WebGL", async ({ page }) => {
  await page.goto("/proyectos/villa-jesus-c-03/explorar");
  await page.getByRole("button", { name: "Ver plano 2D" }).click();
  await expect(page.getByRole("img", { name: /Plano del lote/ })).toBeVisible();

  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.reload();
  await expect(page.getByText("Tu dispositivo no admite 3D")).toBeVisible();
  await expect(page.getByRole("img", { name: /Plano del lote/ })).toBeVisible();
});

test("un segundo lote funciona solo con su JSON", async ({ page }, info) => {
  await page.goto("/proyectos/lote-demo/explorar");
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByText("Calle Demo")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ver alrededores" })).toHaveCount(0);
  await expect(page.getByText("14 m", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("demo.png"), animations: "disabled" });
});

test("plano por piso con ambientes", async ({ page }, info) => {
  await page.goto("/proyectos/villa-jesus-c-03/explorar");
  await page.getByRole("button", { name: "Ver plano 2D" }).click();

  for (const [option, floors, file] of [
    ["Vivienda familiar", 2, "vivienda"],
    ["Cuartos para estudiantes", 4, "cuartos"],
  ] as const) {
    await page.getByRole("button", { name: option }).click();
    for (let floor = 1; floor <= floors; floor++) {
      await page.getByRole("combobox").selectOption(String(floor));
      await expect(page.getByRole("heading", { name: `Ambientes del piso ${floor}` })).toBeVisible();
      const plan = page.getByRole("img", { name: `Plano del piso ${floor}` });
      await plan.screenshot({ path: info.outputPath(`${file}-piso-${floor}.png`) });
    }
  }
  // El patio de los cuartos se usa desde un ambiente común.
  await page.getByRole("combobox").selectOption("1");
  for (const name of ["Sala de estudio", "Baño común"]) {
    await expect(page.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  }
  await expect(page.getByText("Cuarto 103")).toHaveCount(0);
  await noHorizontalScroll(page);
});

test("vivienda con modelo 3D, piso por piso", async ({ page }, info) => {
  await page.goto("/proyectos/villa-jesus-c-03/explorar");
  const model = page.waitForResponse((r) => r.url().endsWith("vivienda.glb"));
  await page.getByRole("button", { name: "Vivienda familiar" }).click();
  expect((await model).ok()).toBe(true);
  await expect(page.getByRole("status")).toContainText("Diseño conceptual");

  const canvas = page.locator("canvas");
  const shot = async (name: string) => {
    // El modelo y sus texturas terminan de cargar después de la respuesta.
    await page.waitForTimeout(800);
    await canvas.screenshot({ path: info.outputPath(`${name}.png`) });
  };
  await shot("casa");
  await page.getByRole("button", { name: "Ocultar techo" }).click();
  await shot("casa-piso-2");
  await page.getByRole("combobox").selectOption("1");
  await expect(page.getByRole("heading", { name: "Ambientes del piso 1" })).toBeVisible();
  await shot("casa-piso-1");
});

test("edificio de cuartos con modelo 3D", async ({ page }, info) => {
  await page.goto("/proyectos/villa-jesus-c-03/explorar");
  const model = page.waitForResponse((r) => r.url().endsWith("alquiler.glb"));
  await page.getByRole("button", { name: "Cuartos para estudiantes" }).click();
  expect((await model).ok()).toBe(true);

  const canvas = page.locator("canvas");
  const shot = async (name: string) => {
    await page.waitForTimeout(800);
    await canvas.screenshot({ path: info.outputPath(`${name}.png`) });
  };
  await shot("edificio");
  await page.getByRole("button", { name: "Ocultar techo" }).click();
  for (const floor of [4, 3, 2, 1]) {
    await page.getByRole("combobox").selectOption(String(floor));
    await expect(page.getByRole("heading", { name: `Ambientes del piso ${floor}` })).toBeVisible();
    await shot(`piso-${floor}`);
  }
});
