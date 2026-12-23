import { expect, test, type Page } from "@playwright/test";

const URL = "/proyectos/villa-jesus-c-03";
const errors: string[] = [];

test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
});
test.afterEach(() => expect(errors).toEqual([]));

const visibleImage = (page: Page) => page.locator(".lamina img:visible");
/** Durante la transición se ven dos; al terminar debe quedar solo la nueva. */
const expectImage = async (page: Page, alt: RegExp) => {
  await expect(visibleImage(page)).toHaveCount(1);
  await expect(page.locator(".lamina img:visible").and(page.getByAltText(alt))).toHaveCount(1);
};
const goTo = (page: Page, id: string) =>
  page.evaluate((target) => document.getElementById(target)!.scrollIntoView({ behavior: "instant" }), id);

test("la imagen sigue al recorrido y a los pisos", async ({ page }, info) => {
  await page.goto(URL);
  await expectImage(page, /Terreno vacío/);
  await goTo(page, "terreno");
  await expect(page.locator(".cota")).toHaveText(["8 m", "16 m"]);
  await goTo(page, "vivienda");
  await expectImage(page, /casa de dos pisos/);
  await page.getByRole("button", { name: "Piso 1" }).first().click();
  await expectImage(page, /primer piso/);
  await expect(page.locator(".cota")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("piso-1.png") });
});

test("el 3D se descarga y se activa solo a pedido", async ({ page }, info) => {
  const models: string[] = [];
  page.on("request", (request) => {
    if (/\.glb$|\/textures\//.test(request.url())) models.push(request.url());
  });
  await page.goto(URL);
  await goTo(page, "vivienda");
  await expectImage(page, /casa de dos pisos/);
  expect(models).toEqual([]);
  await expect(page.locator("canvas")).toHaveCount(0);

  await page.getByRole("button", { name: "Girar en 3D" }).click();
  await expect(page.getByText("Modelo conceptual. Arrastra para girarlo")).toBeVisible({ timeout: 15_000 });
  expect(models.some((url) => url.endsWith("vivienda.glb"))).toBe(true);
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("3d.png") });

  const canvas = page.locator("canvas");
  const before = await canvas.screenshot();
  await page.getByRole("button", { name: "Girar a la derecha" }).press("Enter");
  await page.waitForTimeout(300);
  expect((await canvas.screenshot()).equals(before)).toBe(false);

  await page.getByRole("button", { name: "Volver a la imagen" }).click();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByText("Imagen conceptual, no es una foto")).toBeVisible();
});

test("si el modelo no carga, sigue la imagen", async ({ page }) => {
  await page.route("**/*.glb", (route) => route.abort());
  await page.goto(URL);
  await goTo(page, "vivienda");
  await page.getByRole("button", { name: "Girar en 3D" }).click();
  await expect(page.getByText(/No se pudo abrir el 3D/)).toBeVisible({ timeout: 15_000 });
  await expect(visibleImage(page).first()).toBeVisible();
  errors.length = 0; // El fallo es provocado.
});

test("sin WebGL no se ofrece el 3D", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto(URL);
  await expect(page.getByText("Imagen conceptual, no es una foto")).toBeVisible();
  await expect(page.getByRole("button", { name: "Girar en 3D" })).toHaveCount(0);
});

test("calculadora con teclado y tocando cuartos", async ({ page }) => {
  await page.goto(URL);
  const total = page.locator(".total");
  const rooms = page.getByLabel("Cuartos alquilados");
  await expect(total).toHaveText("S/ 7,700");
  await rooms.press("End");
  await expect(total).toHaveText("S/ 9,800");
  await rooms.press("Home");
  await expect(total).toHaveText("S/ 0");
  await page.locator(".ambiente.cuarto").first().click();
  await expect(total).toHaveText("S/ 700");
  await page.getByRole("checkbox", { name: "Cuarto 102" }).press("Space");
  await expect(page.getByRole("checkbox", { name: "Cuarto 102" })).toBeChecked();
  await expect(total).toHaveText("S/ 1,400");
  await rooms.press("Home");
  await expect(page.getByText("Enciende un cuarto para calcular.")).toBeVisible();
  await rooms.press("ArrowRight");
  await page.getByLabel("Alquiler mensual por cuarto").press("ArrowRight");
  await expect(total).toHaveText("S/ 750");
});

test("con movimiento reducido la imagen cambia sin animación", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(URL);
  await goTo(page, "alquiler");
  await expectImage(page, /cuatro pisos/);
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
  expect(running).toBe(0);
});

test("un lote sin precio ni imágenes muestra su plano", async ({ page }, info) => {
  await page.goto("/proyectos/lote-demo");
  await expect(page.getByRole("img", { name: /Plano del lote/ })).toBeVisible();
  await expect(page.getByText(/US\$|S\/\s/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Girar en 3D" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Enciende los cuartos/ })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("demo.png") });
});

test("sin desborde horizontal", async ({ page }, info) => {
  test.skip(info.project.name !== "escritorio", "Recorre todos los anchos");
  for (const width of [320, 375, 768, 1024, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(URL);
    await page.waitForLoadState("load");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test("en el celular el 3D deja desplazar la página", async ({ page }, info) => {
  test.skip(info.project.name !== "movil", "Solo con pantalla táctil");
  await page.goto(URL);
  await goTo(page, "vivienda");
  await page.getByRole("button", { name: "Girar en 3D" }).click();
  await expect(page.getByRole("button", { name: "Girar a la derecha" })).toBeVisible({ timeout: 15_000 });
  const client = await page.context().newCDPSession(page);
  const swipe = async (x: number, y: number) => {
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) {
      await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 15 }] });
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const scroll = () => page.evaluate(() => window.scrollY);
  const start = await scroll();
  await swipe(180, 330);
  await expect.poll(scroll).toBeGreaterThan(start + 50);

  // Deslizar sobre un control tampoco cambia su valor.
  const rent = page.getByLabel("Alquiler mensual por cuarto");
  await rent.evaluate((input) => input.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = (await rent.boundingBox())!;
  await swipe(box.x + 30, box.y + box.height / 2);
  await expect(rent).toHaveValue("700");
});

test("el visor lleva a la visita", async ({ page }) => {
  await page.goto(`${URL}/explorar`);
  await expect(page.getByText("Compañía de Bomberos N.º 99 (por aclarar)")).toBeVisible();
  await page.getByRole("link", { name: "Agendar una visita" }).click();
  await expect(page.getByRole("heading", { name: "Ven a verlo" })).toBeInViewport();
});
