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

for (const route of routes) {
  test(`${route} tem um só h1, em Cooper*`, async ({ page }) => {
    await page.goto(route);
    const h1 = page.locator("h1");
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveCSS("font-family", /^"?Cooper\*/);
  });

  // A seção é o segundo trecho do endereço; o início não é uma delas.
  const [, lang, section] = route.split("/");
  test(`${route} marca a seção atual no cabeçalho`, async ({ page }) => {
    await page.goto(route);
    const current = page.locator(`header a[aria-current="page"]`);
    if (!section) {
      await expect(current).toHaveCount(0);
      return;
    }
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute("href", `/${lang}/${section}/`);
    await expect(current).toHaveCSS("text-decoration-line", "underline");
  });
}

// Um HTML velho, guardado em cache, apontaria para uma folha que não existe mais.
for (const lang of ["en", "pt"]) {
  test(`${lang}: as folhas de estilo dos projetos existem`, async ({
    page,
    request,
  }) => {
    await page.goto(`/${lang}/projects/`);
    const projects = await page
      .locator(`main a[href^="/${lang}/projects/"]`)
      .evaluateAll((links) => links.map((a) => a.getAttribute("href")!));
    expect(projects.length).toBeGreaterThan(0);
    for (const project of projects) {
      await page.goto(project);
      const sheets = await page
        .locator(`link[rel="stylesheet"]`)
        .evaluateAll((links) => links.map((l) => l.getAttribute("href")!));
      expect(sheets.length, project).toBeGreaterThan(0);
      for (const sheet of sheets) {
        const response = await request.get(sheet);
        expect(response.status(), `${project} ${sheet}`).toBe(200);
      }
    }
  });
}

test("o título da página inicial é a saudação", async ({ page }) => {
  await page.goto("/pt/");
  await expect(page.locator("h1")).toHaveText("Bem vindo ao meu Blog!");
});

for (const [lang, back, top] of [
  ["pt", "Voltar", "Voltar ao topo"],
  ["en", "Back", "Back to top"],
]) {
  for (const path of ["blog/01-getting-started/", "projects/project-1/"]) {
    test(`/${lang}/${path} tem os botões no próprio idioma`, async ({
      page,
    }) => {
      await page.goto(`/${lang}/${path}`);
      await expect(
        page.getByRole("link", { name: back, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: top, exact: true }),
      ).toHaveCount(1);
    });
  }

  test(`${lang}: o cabeçalho cabe em uma linha a 360px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`/${lang}/`);
    await page.evaluate(() => document.fonts.ready);
    const centres = await page.locator("header a").evaluateAll((links) =>
      links.map((link) => {
        const box = link.getBoundingClientRect();
        return box.top + box.height / 2;
      }),
    );
    // Nome, idioma, busca, blog e projetos.
    expect(centres).toHaveLength(5);
    expect(Math.max(...centres) - Math.min(...centres)).toBeLessThanOrEqual(4);
  });
}

for (const route of ["/pt/", "/pt/blog/", "/en/projects/"]) {
  test(`${route}: uma palavra enorme no cartão não alarga a página`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    const title = page.locator("main li a.box b").first();
    await title.evaluate((b) => (b.textContent = "a".repeat(80)));
    const size = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    expect(size.scroll).toBeLessThanOrEqual(size.inner);
  });
}

// Os comentários ficam no <footer>: só a barra final tem fundo liso.
test("o quadriculado passa por trás dos comentários", async ({ page }) => {
  await page.goto("/pt/blog/01-getting-started/");
  const clear = "rgba(0, 0, 0, 0)";
  await expect(page.locator("footer")).toHaveCSS("background-color", clear);
  const bar = page.locator("footer > div", {
    has: page.getByRole("button", { name: "Light theme" }),
  });
  await expect(bar).not.toHaveCSS("background-color", clear);
  await expect(bar).toHaveCSS("border-top-width", "2px");
});

// O teste põe um .press seu, que não navega.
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

test.describe("com mouse, nas utilitárias hover:", () => {
  test.use({ colorScheme: "light" });

  test("o botão de tema se preenche", async ({ page }) => {
    await page.goto("/pt/");
    const button = page.getByRole("button", { name: "Light theme" });
    await button.hover();
    await expect(button).toHaveCSS("background-color", accent);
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

  // Sem isso, o preenchimento do hover: ficaria no botão tocado.
  test("um hover: não fica preso depois do toque", async ({ page }) => {
    await page.goto("/pt/");
    const button = page.getByRole("button", { name: "Light theme" });
    await button.tap();
    await page.waitForTimeout(500);
    await expect(button).not.toHaveCSS("background-color", accent);
  });
});
