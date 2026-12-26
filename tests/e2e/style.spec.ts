import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";

const pagesOf = (lang: string) => [
  `/${lang}/`,
  `/${lang}/blog/`,
  `/${lang}/blog/01-getting-started/`,
  `/${lang}/projects/`,
  `/${lang}/projects/project-1/`,
  `/${lang}/search/`,
];
const routes = ["en", "pt"].flatMap(pagesOf);

const fonts = [`900 40px "Cooper*"`, `14px "Commit Mono"`];

for (const route of routes) {
  test(`${route} não pede nada ao Google Fonts`, async ({ page }) => {
    const google: string[] = [];
    page.on("request", (request) => {
      if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) {
        google.push(request.url());
      }
    });
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    expect(google).toEqual([]);
  });

  test(`${route} carrega as fontes do próprio site`, async ({ page }) => {
    await page.goto(route);
    for (const font of fonts) {
      // check() também diz true para uma fonte que não foi declarada: o que
      // prova é haver faces, e carregadas.
      const result = await page.evaluate(async (font) => {
        const faces = await document.fonts.load(font);
        return {
          statuses: faces.map((face) => face.status),
          check: document.fonts.check(font),
        };
      }, font);
      expect(result.statuses.length, font).toBeGreaterThan(0);
      expect(new Set(result.statuses), font).toEqual(new Set(["loaded"]));
      expect(result.check, font).toBe(true);
    }
  });

  test(`${route} não passa da largura da tela`, async ({ page }) => {
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      const size = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(size.scroll, `${width}px`).toBeLessThanOrEqual(size.inner);
    }
  });
}

test.describe("sem JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  // A menor opacidade entre o elemento e os ancestrais.
  const opacity = (locator: Locator) =>
    locator.evaluate((element) => {
      let min = 1;
      for (let e: Element | null = element; e; e = e.parentElement) {
        min = Math.min(min, Number(getComputedStyle(e).opacity));
      }
      return min;
    });

  for (const lang of ["en", "pt"]) {
    test(`${lang}: o texto da página inicial e do post aparece`, async ({
      page,
    }) => {
      for (const [route, text] of [
        [`/${lang}/`, "main p"],
        [`/${lang}/blog/01-getting-started/`, "article p"],
      ]) {
        await page.goto(route);
        expect(await opacity(page.locator(text).first()), route).toBe(1);
      }
    });
  }
});

// Nenhuma página usa .press ainda: o teste põe um elemento seu.
async function addPress(page: Page) {
  await page.goto("/pt/");
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.id = "press";
    link.className = "box press";
    link.href = "/nao-navega/";
    link.textContent = "toque aqui";
    link.addEventListener("click", (event) => event.preventDefault());
    document.querySelector("main")!.prepend(link);
  });
  return page.locator("#press");
}

const white = "rgb(255, 255, 255)";
const black = "rgb(0, 0, 0)";
const accent = "rgb(155, 123, 255)";

test.describe("com mouse", () => {
  test.use({ colorScheme: "light" });

  test(".press afunda com o mouse por cima", async ({ page }) => {
    const press = await addPress(page);
    await expect(press).toHaveCSS("background-color", white);
    await press.hover();
    await expect(press).toHaveCSS("background-color", accent);
    await expect(press).toHaveCSS("color", black);
    await expect(press).toHaveCSS("transform", "matrix(1, 0, 0, 1, 5, 5)");
  });
});

test.describe("com mouse, no tema escuro", () => {
  test.use({ colorScheme: "dark" });

  // O site tem cores que só valem no escuro, e elas não podem ganhar do preto.
  test(".press fica preto mesmo com cor própria do tema", async ({ page }) => {
    const press = await addPress(page);
    await press.evaluate((link) => {
      link.classList.add("dark:text-white", "hover:dark:text-white");
      link.innerHTML = `direto <span class="dark:text-white">no filho</span>`;
    });
    const child = press.locator("span");
    await expect(press).toHaveCSS("color", white);
    await expect(child).toHaveCSS("color", white);
    await press.hover();
    await expect(press).toHaveCSS("background-color", accent);
    await expect(press).toHaveCSS("color", black);
    await expect(child).toHaveCSS("color", black);
  });
});

test.describe("ao toque", () => {
  test.use({
    colorScheme: "light",
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 800 },
  });

  test(".press não fica preso depois do toque", async ({ page }) => {
    const press = await addPress(page);
    expect(await page.evaluate(() => matchMedia("(hover: none)").matches)).toBe(
      true,
    );
    await press.tap();
    // Sem a espera, a cor ainda não teria começado a mudar se ficasse presa.
    await page.waitForTimeout(500);
    await expect(press).toHaveCSS("background-color", white);
  });
});
