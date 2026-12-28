import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";

const pagesOf = (lang: string) => [
  `/${lang}/`,
  `/${lang}/posts/`,
  `/${lang}/posts/01-getting-started/`,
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
        [`/${lang}/posts/01-getting-started/`, "article p"],
      ]) {
        await page.goto(route);
        expect(await opacity(page.locator(text).first()), route).toBe(1);
      }
    });
  }

  for (const [lang, message, loading] of [
    ["pt", "A busca precisa de JavaScript.", "Carregando"],
    ["en", "Search needs JavaScript.", "Loading"],
  ]) {
    test(`${lang}: a busca diz que precisa de JavaScript`, async ({ page }) => {
      await page.goto(`/${lang}/search/`);
      // O getByText não olha dentro de um <noscript>.
      const text = page.locator("main noscript p");
      await expect(text).toBeVisible();
      await expect(text).toHaveText(message);
      await expect(page.getByText(loading)).toHaveCount(1);
      await expect(page.getByText(loading)).toBeHidden();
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
  for (const path of ["posts/01-getting-started/", "projects/project-1/"]) {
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
    // Nome, idioma, busca, posts e projetos.
    expect(centres).toHaveLength(5);
    expect(Math.max(...centres) - Math.min(...centres)).toBeLessThanOrEqual(4);
  });
}

for (const route of ["/pt/", "/pt/posts/", "/en/projects/"]) {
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
  await page.goto("/pt/posts/01-getting-started/");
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
    // Nenhum arquivo do site usa estas utilitárias, e o Tailwind não as gera.
    // Um componente de post pode usar: aqui vão como ele as geraria, depois
    // das folhas do site.
    await page.addStyleTag({
      content: `
        .dark .dark\\:text-white { color: #fff }
        @media (hover: hover) {
          .dark .hover\\:dark\\:text-white:hover { color: #fff }
        }`,
    });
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

const shadow = `${accent} 5px 5px 0px 0px`;

for (const [lang, title, description] of [
  ["pt", "Busca", "Busque posts e projetos"],
  ["en", "Search", "Search posts and projects"],
]) {
  test.describe(`busca (${lang})`, () => {
    async function search(page: Page) {
      const ready = page.waitForResponse(`**/search/${lang}.json`);
      await page.goto(`/${lang}/search/`);
      await ready;
      await page.locator(".search-container input").fill("configuration");
      const result = page.locator(".search-container a[href]").first();
      await expect(result).toBeVisible();
      return result;
    }

    test("o título da aba e a descrição estão no idioma", async ({ page }) => {
      await page.goto(`/${lang}/search/`);
      await expect(page).toHaveTitle(`${title} | tpougy`);
      await expect(page.locator(`meta[name="description"]`)).toHaveAttribute(
        "content",
        description,
      );
    });

    test("o campo tem borda de 2px, sombra e letra de 16px", async ({
      page,
    }) => {
      await page.goto(`/${lang}/search/`);
      const input = page.locator(".search-container input");
      await expect(input).toHaveCSS("border-top-width", "2px");
      await expect(input).toHaveCSS("box-shadow", shadow);
      await expect(input).toHaveCSS("font-size", "16px");
    });

    test("o resultado é um cartão e o trecho achado fica marcado", async ({
      page,
    }) => {
      const result = await search(page);
      await expect(result).toHaveClass(/(^| )box( |$)/);
      await expect(result).toHaveClass(/(^| )press( |$)/);
      await expect(result).toHaveCSS("box-shadow", shadow);
      const mark = result.locator("mark").first();
      await expect(mark).toHaveCSS("background-color", accent);
      await expect(mark).toHaveCSS("color", black);
    });

    test("nada é escrito no console ao chegarem resultados", async ({
      page,
    }) => {
      const logs: string[] = [];
      page.on("console", (message) => {
        if (message.type() === "log") logs.push(message.text());
      });
      await search(page);
      expect(logs).toEqual([]);
    });
  });
}

const comment = (id: string, extra: object) => ({
  id,
  by_nickname: "Visitante",
  moderatorId: null,
  moderator: null,
  createdAt: "2026-01-01T10:00:00.000Z",
  parsedCreatedAt: "2026-01-01 10:00",
  parsedContent: "<p>Um comentário.</p>",
  replies: { data: [], pageCount: 0 },
  ...extra,
});

const long = "a".repeat(120);
const comments = [
  comment("c1", {
    replies: {
      data: [
        comment("c2", {
          moderatorId: "m1",
          moderator: { displayName: "Autor" },
        }),
      ],
      pageCount: 1,
    },
  }),
  comment("c3", {
    parsedContent: `<p>${long} <a href="https://example.com/${long}">https://example.com/${long}</a></p><pre><code>${long} ${long}</code></pre>`,
  }),
];

// Responde no lugar do Cusdis com dados do próprio teste. Nada é enviado.
async function openComments(page: Page, lang: string) {
  await page.route("https://cusdis.com/**", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          json: { data: { data: comments, pageCount: 1 } },
          headers: { "access-control-allow-origin": "*" },
        })
      : route.abort(),
  );
  await page.goto(`/${lang}/posts/01-getting-started/`);
  await expect(page.locator("footer").getByText("Autor")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const fields = (page: Page) => page.locator("footer :is(input, textarea)");

for (const [lang, title, nickname, email, reply, badge] of [
  ["pt", "Comentários", "Apelido", "Email (opcional)", "Responder", "MOD"],
  ["en", "Comments", "Nickname", "Email (optional)", "Reply", "MOD"],
]) {
  test.describe(`comentários (${lang})`, () => {
    test.use({ colorScheme: "light" });

    test("o título é um h2 na letra do texto", async ({ page }) => {
      await openComments(page, lang);
      const heading = page.getByRole("heading", { level: 2, name: title });
      await expect(heading).toHaveCSS("font-family", /^"?Commit Mono/);
      await expect(heading).toHaveCSS("font-weight", "700");
    });

    test("o formulário é uma caixa, com campos de 16px ou mais", async ({
      page,
    }) => {
      await openComments(page, lang);
      await expect(fields(page)).toHaveCount(3);
      for (const field of await fields(page).all()) {
        await expect(field).toHaveCSS("font-size", "16px");
        await expect(field).toHaveCSS("border-top-width", "2px");
        await expect(field).toHaveCSS("box-shadow", "none");
        await expect(
          field.locator("xpath=ancestor::*[contains(@class, 'box')]"),
        ).toHaveCount(1);
      }
    });

    test("apelido e email empilham no celular", async ({ page }) => {
      for (const [width, stacked] of [
        [390, true],
        [1280, false],
      ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await openComments(page, lang);
        const a = (await page.getByLabel(nickname).boundingBox())!;
        const b = (await page.getByLabel(email).boundingBox())!;
        if (stacked) {
          expect(b.y, `${width}px`).toBeGreaterThanOrEqual(a.y + a.height);
          expect(b.x, `${width}px`).toBe(a.x);
        } else {
          expect(b.y, `${width}px`).toBe(a.y);
          expect(b.x, `${width}px`).toBeGreaterThanOrEqual(a.x + a.width);
        }
      }
    });

    test("o selo de moderador é roxo com letra preta", async ({ page }) => {
      await openComments(page, lang);
      const mod = page.locator("footer").getByText(badge, { exact: true });
      await expect(mod).toHaveCSS("background-color", accent);
      await expect(mod).toHaveCSS("color", black);
    });

    test("o botão de responder abre um formulário com rótulos próprios", async ({
      page,
    }) => {
      await openComments(page, lang);
      const button = page.getByRole("button", { name: reply }).first();
      await expect(button).toHaveClass(/(^| )box( |$)/);
      await button.click();
      await expect(fields(page)).toHaveCount(6);
      await expect(page.getByLabel(nickname)).toHaveCount(2);
      await expect(page.getByLabel(email)).toHaveCount(2);
      const ids = await fields(page).evaluateAll((all) =>
        all.map((field) => ({
          id: field.id,
          labels: (field as HTMLInputElement).labels!.length,
        })),
      );
      expect(new Set(ids.map((f) => f.id)).size).toBe(6);
      expect(ids.map((f) => f.labels)).toEqual([1, 1, 1, 1, 1, 1]);
    });

    for (const [from, button, colour] of [
      ["light", "Dark theme", "rgb(14, 22, 22)"],
      ["dark", "Light theme", white],
    ] as const) {
      test.describe(`aberta no tema ${from}`, () => {
        test.use({ colorScheme: from });

        test("acompanha a troca de tema", async ({ page }) => {
          await openComments(page, lang);
          await page.getByRole("button", { name: button }).click();
          for (const field of await fields(page).all()) {
            await expect(field).toHaveCSS("background-color", colour);
          }
          expect(
            await page.evaluate(
              () => document.documentElement.style.colorScheme,
            ),
          ).toBe("");
        });
      });
    }

    test("um comentário enorme não alarga a página", async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openComments(page, lang);
      const size = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(size.scroll).toBeLessThanOrEqual(size.inner);
      // Quebra dentro da coluna, sem rolagem própria.
      const overflowing = await page
        .locator("footer :is(p, pre)")
        .evaluateAll((all) =>
          all.filter(
            (e) =>
              e.getBoundingClientRect().right > window.innerWidth - 20 ||
              e.scrollWidth > e.clientWidth + 1,
          ),
        );
      expect(overflowing).toHaveLength(0);
    });
  });
}

// Um índice controlado no lugar do de verdade.
const doc = (name: string, text: string, extra: object = {}) => ({
  url: `/pt/${name}/`,
  title: `Título ${name}`,
  description: `Descrição ${name}`,
  text,
  ...extra,
});
const DOCS = [
  doc("um", "abacate maduro com configuração e repositório"),
  doc("dois", "banana madura"),
];

async function mockIndex(page: Page, docs: object[] = DOCS, lang = "pt") {
  await page.route(`**/search/${lang}.json`, (route) =>
    route.fulfill({ json: docs }),
  );
}

// O índice que só chega quando o teste mandar.
async function holdIndex(page: Page) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/search/pt.json", async (route) => {
    await held;
    await route.fulfill({ json: DOCS });
  });
  return release;
}

// A consulta que está no endereço.
const askedIn = (page: Page) =>
  new URLSearchParams(new URL(page.url()).hash.slice(1)).get("q");

// Um navegador sem estas novidades.
const without = (page: Page, names: readonly string[]) =>
  page.addInitScript((missing) => {
    for (const name of missing) {
      const owner = name === "navigation" ? window : Document.prototype;
      delete (owner as unknown as Record<string, unknown>)[name];
    }
  }, names);

// Espera a troca de página do ClientRouter terminar.
const settled = (page: Page) =>
  expect(page.locator("html")).not.toHaveAttribute("data-astro-transition");

const searchInput = (page: Page) => page.locator(".search-container input");
const searchCards = (page: Page) => page.locator(".search-container a[href]");
const searchStatus = (page: Page) =>
  page.locator(`.search-container [role="status"]`);

// Guarda cada aviso que aparecer, com o que estava no campo na hora.
async function watchStatus(page: Page) {
  await searchStatus(page).evaluate((status) => {
    const w = window as unknown as { seen: [string, string][] };
    w.seen = [];
    const input = document.querySelector<HTMLInputElement>(
      ".search-container input",
    )!;
    new MutationObserver(() => {
      const text = status.textContent!.trim();
      if (text) w.seen.push([input.value, text]);
    }).observe(status, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { seen: [string, string][] }).seen,
    );
}

test.describe("busca, ao mudar a consulta", () => {
  async function open(page: Page, docs: object[] = DOCS) {
    await mockIndex(page, docs);
    const ready = page.waitForResponse("**/search/pt.json");
    await page.goto("/pt/search/");
    await ready;
  }

  async function expectCard(page: Page, name: string, text: string) {
    const card = searchCards(page);
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("href", `/pt/${name}/`);
    await expect(card.locator("b")).toHaveText(`Título ${name}`);
    await expect(card).toContainText(text);
  }

  test("o cartão passa a ser o da consulta nova", async ({ page }) => {
    await open(page);
    await searchInput(page).fill("abacate");
    await expectCard(page, "um", "abacate maduro");
    await searchInput(page).fill("banana");
    await expectCard(page, "dois", "banana madura");
    await expect(searchCards(page)).not.toContainText("abacate");
  });

  test("o cartão da mesma página é o mesmo, com o trecho novo", async ({
    page,
  }) => {
    await open(page);
    await searchInput(page).fill("aba");
    await searchCards(page).evaluate((card) => (card.dataset.mesmo = ""));
    await searchInput(page).fill("maduro");
    await expect(searchCards(page)).toHaveAttribute("data-mesmo", "");
    await expect(searchCards(page).locator("mark")).toHaveText("maduro");
  });

  test("os cartões mudam na hora, sem esperar o aviso", async ({ page }) => {
    await open(page);
    const now = await searchInput(page).evaluate(async (input) => {
      (input as HTMLInputElement).value = "banana";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await Promise.resolve();
      return [...document.querySelectorAll(".search-container a[href]")].map(
        (a) => a.getAttribute("href"),
      );
    });
    expect(now).toEqual(["/pt/dois/"]);
  });

  test("com o campo vazio não sobram cartões nem aviso", async ({ page }) => {
    await open(page);
    await searchInput(page).fill("abacate");
    await expect(searchStatus(page)).toHaveText("1 resultado");
    await searchInput(page).fill("");
    await expect(searchCards(page)).toHaveCount(0);
    await expect(searchStatus(page)).toHaveText("");
    await searchInput(page).fill("   ");
    await page.waitForTimeout(450);
    await expect(searchStatus(page)).toHaveText("");
  });

  test("o aviso espera a digitação parar", async ({ page }) => {
    await open(page);
    const seen = await watchStatus(page);
    await searchInput(page).pressSequentially("maduro", { delay: 40 });
    await expect(searchStatus(page)).toHaveText("1 resultado");
    expect(await seen()).toEqual([["maduro", "1 resultado"]]);
  });

  test("o aviso de uma consulta anterior nunca fica à vista", async ({
    page,
  }) => {
    await open(page);
    await searchInput(page).fill("xyzw");
    await expect(searchStatus(page)).toHaveText(
      "Nenhum resultado para “xyzw”.",
    );
    const seen = await watchStatus(page);
    await searchInput(page).press("k");
    await expect(searchStatus(page)).toHaveText("");
    await expect(searchStatus(page)).toHaveText(
      "Nenhum resultado para “xyzwk”.",
    );
    for (const [value, text] of await seen()) {
      expect(text).toContain(`“${value}”`);
    }
  });

  test("nada é pedido enquanto se digita", async ({ page }) => {
    await open(page);
    await page.waitForLoadState("networkidle");
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await searchInput(page).pressSequentially("configuração");
    await expect(searchStatus(page)).toHaveText("1 resultado");
    expect(requests).toEqual([]);
  });

  test("um texto com HTML no índice aparece como texto", async ({ page }) => {
    const html = `<img src=x onerror="window.ferido=1">`;
    await open(page, [
      doc("um", `antes ${html} depois`, { title: `Título ${html}` }),
    ]);
    await searchInput(page).fill("onerror");
    await expect(searchCards(page).locator("b")).toHaveText(`Título ${html}`);
    await expect(searchCards(page)).toContainText(`antes ${html} depois`);
    await expect(page.locator(".search-container img")).toHaveCount(0);
  });

  test("os termos são marcados sem partir a palavra", async ({ page }) => {
    await open(page);
    await searchInput(page).fill("config");
    await expect(searchCards(page).locator("mark")).toHaveText("configuração");
    await expect(searchCards(page)).toContainText(
      "abacate maduro com configuração e repositório",
    );
  });

  test("um termo no meio da palavra não ganha espaços", async ({ page }) => {
    await open(page, [doc("um", "chama readFile agora")]);
    await searchInput(page).fill("file");
    await expect(searchCards(page).locator("mark")).toHaveText("File");
    expect(await searchCards(page).locator("b").textContent()).toBe(
      "Título um",
    );
    expect(await searchCards(page).locator("b + span").textContent()).toBe(
      "chama readFile agora",
    );
  });
});

test.describe("busca, antes e depois de o índice chegar", () => {
  test("o que se digita antes é pesquisado quando ele chega", async ({
    page,
  }) => {
    const release = await holdIndex(page);
    await page.goto("/pt/search/");
    await searchInput(page).pressSequentially("banana");
    // Nada que engane: nem "nenhum resultado", nem contagem.
    await page.waitForTimeout(400);
    await expect(searchStatus(page)).toHaveText("");
    await expect(searchCards(page)).toHaveCount(0);
    release();
    await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
    await expect(searchStatus(page)).toHaveText("1 resultado");
  });

  for (const [lang, message] of [
    ["pt", "Carregando a busca..."],
    ["en", "Loading the search..."],
  ]) {
    test(`${lang}: uma demora de mais de um segundo é avisada`, async ({
      page,
    }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(`**/search/${lang}.json`, async (route) => {
        await held;
        await route.fulfill({ json: DOCS });
      });
      await page.goto(`/${lang}/search/`);
      await searchInput(page).fill("banana");
      await expect(searchStatus(page)).toHaveText(message);
      release();
      await expect(searchCards(page)).toHaveCount(1);
      await expect(searchStatus(page)).not.toHaveText(message);
    });
  }

  for (const [lang, message, retry] of [
    ["pt", "Não foi possível carregar a busca.", "Tentar de novo"],
    ["en", "Could not load the search.", "Try again"],
  ]) {
    for (const [case_, failure] of [
      ["resposta de erro", { status: 500, body: "erro" }],
      ["resposta que não é JSON", { status: 200, body: "<html>" }],
      ["rede caída", null],
    ] as const) {
      test(`${lang}: ${case_} mostra o aviso, e dá para tentar de novo`, async ({
        page,
      }) => {
        let fail = true;
        await page.route(`**/search/${lang}.json`, (route) => {
          if (!fail) return route.fulfill({ json: DOCS });
          return failure ? route.fulfill(failure) : route.abort();
        });
        await page.goto(`/${lang}/search/`);
        await expect(searchStatus(page)).toHaveText(message);
        await searchInput(page).fill("banana");
        await expect(searchStatus(page)).toHaveText(message);
        const button = page.getByRole("button", { name: retry });
        await expect(button).toHaveClass(/(^| )box( |$)/);
        fail = false;
        await button.click();
        await expect(searchCards(page)).toHaveCount(1);
        await expect(button).toHaveCount(0);
        await expect(searchInput(page)).toBeFocused();
      });
    }
  }
});

test.describe("busca, um índice que nunca chega", () => {
  for (const [lang, message, retry] of [
    ["pt", "Não foi possível carregar a busca.", "Tentar de novo"],
    ["en", "Could not load the search.", "Try again"],
  ]) {
    test(`${lang}: depois de 15 s dá para tentar de novo`, async ({ page }) => {
      await page.clock.install();
      let hang = true;
      await page.route(`**/search/${lang}.json`, (route) =>
        // Sem resposta, o pedido fica pendurado.
        hang ? undefined : route.fulfill({ json: DOCS }),
      );
      const asked = page.waitForRequest(`**/search/${lang}.json`);
      await page.goto(`/${lang}/search/`);
      await asked;
      await searchInput(page).fill("banana");
      const button = page.getByRole("button", { name: retry });
      await page.clock.runFor(13_000);
      await expect(button).toHaveCount(0);
      await page.clock.runFor(2_500);
      await expect(searchStatus(page)).toHaveText(message);
      hang = false;
      await button.click();
      await expect(searchCards(page)).toHaveCount(1);
      await expect(button).toHaveCount(0);
      // O limite do pedido que deu certo não volta depois.
      await page.clock.runFor(20_000);
      await expect(searchCards(page)).toHaveCount(1);
      await expect(button).toHaveCount(0);
    });
  }
});

test.describe("busca, antes de o script rodar", () => {
  for (const [lang, message] of [
    ["pt", "Carregando a busca..."],
    ["en", "Loading the search..."],
  ]) {
    test(`${lang}: a página avisa que carrega, e nada pula depois`, async ({
      page,
    }) => {
      await mockIndex(page, DOCS, lang);
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(/SearchField/, async (route) => {
        await held;
        await route.fallback();
      });
      await page.goto(`/${lang}/search/`, { waitUntil: "commit" });
      await expect(page.locator("main")).toContainText(message);
      await expect(searchInput(page)).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      const heights = () =>
        page.evaluate(() => [
          document.querySelector("astro-island")!.getBoundingClientRect()
            .height,
          document.querySelector("footer")!.getBoundingClientRect().top,
          document.documentElement.scrollHeight,
        ]);
      // A ilha é "display: contents": mede-se o bloco em volta.
      const before = await heights();
      const box = await page.getByText(message).boundingBox();
      release();
      await expect(searchInput(page)).toBeVisible();
      await expect(page.locator("main")).not.toContainText(message);
      expect(await heights()).toEqual(before);
      expect(await searchInput(page).boundingBox()).toEqual(box);
    });
  }
});

test.describe("busca, o aviso", () => {
  const many = Array.from({ length: 25 }, (_, i) =>
    doc(`p${String(i).padStart(2, "0")}`, "kiwi"),
  );

  for (const [lang, none, one, total, approximate] of [
    [
      "pt",
      (q: string) => `Nenhum resultado para “${q}”.`,
      "1 resultado",
      "25 resultados",
      (q: string) => `Nenhum resultado exato para “${q}”. Mostrando parecidos.`,
    ],
    [
      "en",
      (q: string) => `No results for “${q}”.`,
      "1 result",
      "25 results",
      (q: string) => `No exact results for “${q}”. Showing similar ones.`,
    ],
  ] as const) {
    test(`${lang}: nenhum, um, mais de vinte e aproximado`, async ({
      page,
    }) => {
      await mockIndex(page, [...many, ...DOCS], lang);
      await page.goto(`/${lang}/search/`);
      const status = searchStatus(page);
      // Uma região só, que existe desde o começo.
      await expect(status).toHaveCount(1);
      await expect(status).toHaveText("");
      await status.evaluate((e) => ((e as HTMLElement).dataset.mesma = ""));
      // O texto da consulta aparece como texto, nunca como HTML.
      await searchInput(page).fill("  <b>um</b> $&  ");
      await expect(status).toHaveText(none("<b>um</b> $&"));
      await expect(status.locator("b")).toHaveCount(0);
      await searchInput(page).fill("!!!");
      await expect(status).toHaveText(none("!!!"));
      await searchInput(page).fill("banana");
      await expect(status).toHaveText(one);
      await searchInput(page).fill("kiwi");
      await expect(status).toHaveText(total);
      await expect(searchCards(page)).toHaveCount(20);
      await searchInput(page).fill("bananna");
      await expect(status).toHaveText(approximate("bananna"));
      await expect(searchCards(page)).toHaveCount(1);
      await expect(status).toHaveAttribute("data-mesma", "");
    });
  }
});

test.describe("busca, a consulta no endereço", () => {
  const state = (page: Page) =>
    page.evaluate(() => ({
      length: history.length,
      state: history.state as { index: number; sequence: string },
    }));

  test("#q= preenche o campo e pesquisa", async ({ page }) => {
    await mockIndex(page);
    await page.goto("/pt/search/#q=banana+madura");
    await expect(searchInput(page)).toHaveValue("banana madura");
    await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
    await expect(searchStatus(page)).toHaveText("1 resultado");
  });

  test("segue a digitação, sem criar entradas no histórico", async ({
    page,
  }) => {
    await mockIndex(page);
    await page.goto("/pt/search/");
    await expect(searchInput(page)).toBeVisible();
    const before = await state(page);
    expect(before.state.index).toBeDefined();
    await searchInput(page).pressSequentially("ação & #1");
    await expect.poll(() => askedIn(page)).toBe("ação & #1");
    expect(new URL(page.url()).search).toBe("");
    const after = await state(page);
    expect(after.length).toBe(before.length);
    // O estado é o do roteador do Astro, que o voltar usa.
    expect(after.state.index).toBe(before.state.index);
    expect(after.state.sequence).toBe(before.state.sequence);
    await searchInput(page).fill("");
    await expect.poll(() => page.url()).toMatch(/\/pt\/search\/$/);
  });

  test("o endereço só muda quando a digitação para", async ({ page }) => {
    await mockIndex(page);
    await page.goto("/pt/search/");
    await expect(searchInput(page)).toBeVisible();
    await page.evaluate(() => {
      const w = window as unknown as { writes: number };
      w.writes = 0;
      const replace = history.replaceState.bind(history);
      history.replaceState = (...args) => {
        w.writes++;
        replace(...args);
      };
    });
    await searchInput(page).pressSequentially("configuração", { delay: 30 });
    await expect.poll(() => askedIn(page)).not.toBeNull();
    expect(
      await page.evaluate(
        () => (window as unknown as { writes: number }).writes,
      ),
    ).toBe(1);
  });

  test("um replaceState que falha não quebra a busca", async ({ page }) => {
    await mockIndex(page);
    await page.goto("/pt/search/");
    await expect(searchInput(page)).toBeVisible();
    await page.evaluate(() => {
      history.replaceState = () => {
        throw new DOMException("demais", "SecurityError");
      };
    });
    await searchInput(page).fill("abacate");
    await page.waitForTimeout(450);
    await searchInput(page).fill("banana");
    await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
    await expect(searchStatus(page)).toHaveText("1 resultado");
  });

  test("o link da busca no cabeçalho começa outra, e o voltar traz a anterior", async ({
    page,
  }) => {
    await mockIndex(page);
    await page.goto("/pt/search/");
    await searchInput(page).fill("banana");
    await page.locator(`header a[href="/pt/search/"]`).click();
    await expect(searchInput(page)).toHaveValue("");
    await expect.poll(() => new URL(page.url()).hash).toBe("");
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-astro-transition",
    );
    await page.goBack();
    await expect(searchInput(page)).toHaveValue("banana");
    await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
  });

  test("voltar antes da pausa não muda o endereço de destino", async ({
    page,
  }) => {
    await mockIndex(page);
    await page.goto("/pt/");
    await page.locator(`header a[href="/pt/search/"]`).click();
    await expect(searchInput(page)).toBeVisible();
    await searchInput(page).fill("banana");
    await page.goBack();
    await expect(searchInput(page)).toHaveCount(0);
    await page.waitForTimeout(450);
    await expect(page).toHaveURL(/\/pt\/$/);
  });

  for (const [hash, value] of [
    ["#q=%E0%A4%A", "\ufffd%A"],
    ["#q=%", "%"],
    ["#", ""],
    ["#outra-coisa", ""],
    ["#q", ""],
    ["#q=um&q=dois", "um"],
    ["#q=a+b%2Bc%26d%23e", "a b+c&d#e"],
    ["#q=%3Cimg%20src=x%20onerror=alert(1)%3E", "<img src=x onerror=alert(1)>"],
  ]) {
    test(`um endereço estranho não quebra: ${hash}`, async ({ page }) => {
      await mockIndex(page);
      await page.goto(`/pt/search/${hash}`);
      await expect(searchInput(page)).toHaveValue(value);
      await expect(page.locator(".search-container img")).toHaveCount(0);
      await page.waitForTimeout(450);
      await expect(searchInput(page)).toHaveValue(value);
      await searchInput(page).fill("banana");
      await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
      await expect.poll(() => new URL(page.url()).hash).toBe("#q=banana");
    });
  }

  // Sem a Navigation API, as entradas são as do estado do roteador.
  for (const [mode, missing] of [
    ["", []],
    [" (sem Navigation API)", ["navigation"]],
  ] as const) {
    test(`um # mudado à mão muda a busca, e o voltar e o avançar também${mode}`, async ({
      page,
    }) => {
      await without(page, missing);
      await mockIndex(page, [
        ...DOCS,
        doc("tres", "caqui", { url: "/pt/posts/01-getting-started/" }),
      ]);
      await page.goto("/pt/search/#q=banana");
      await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
      await page.evaluate(() => (location.hash = "q=abacate"));
      await expect(searchInput(page)).toHaveValue("abacate");
      await expect(searchCards(page)).toHaveAttribute("href", "/pt/um/");
      await page.goBack();
      await expect(searchInput(page)).toHaveValue("banana");
      await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
      await settled(page);
      await page.goForward();
      await expect(searchInput(page)).toHaveValue("abacate");
      await expect(searchCards(page)).toHaveAttribute("href", "/pt/um/");
      await settled(page);

      // Abrir um resultado e voltar a uma entrada criada à mão.
      await page.evaluate(() => (location.hash = "q=caqui"));
      await expect(searchCards(page)).toHaveCount(1);
      await searchCards(page).click();
      await expect(page).toHaveURL(/01-getting-started/);
      await expect(page.locator("article")).toBeVisible();
      await settled(page);
      await page.goBack();
      await expect(searchInput(page)).toHaveValue("caqui");
      await expect(searchCards(page)).toHaveCount(1);
    });

    test(`voltar e avançar entre duas buscas traz a de cada uma${mode}`, async ({
      page,
    }) => {
      await without(page, missing);
      await mockIndex(page);
      // Aberta por um link compartilhado, com a consulta no endereço.
      await page.goto("/pt/search/#q=banana");
      await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
      await page.locator(`header a[href="/pt/search/"]`).click();
      await expect(searchInput(page)).toHaveValue("");
      await settled(page);
      await searchInput(page).fill("abacate");
      await expect.poll(() => askedIn(page)).toBe("abacate");
      for (let i = 0; i < 2; i++) {
        await page.goBack();
        await expect(searchInput(page)).toHaveValue("banana");
        await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
        await settled(page);
        await page.goForward();
        await expect(searchInput(page)).toHaveValue("abacate");
        await expect(searchCards(page)).toHaveAttribute("href", "/pt/um/");
        await settled(page);
      }
      await page.waitForTimeout(450);
      expect(askedIn(page)).toBe("abacate");
    });

    test(`digitar durante um voltar demorado não muda a busca anterior${mode}`, async ({
      page,
    }) => {
      await without(page, missing);
      await mockIndex(page);
      await page.goto("/pt/search/");
      await searchInput(page).fill("banana");
      await expect.poll(() => askedIn(page)).toBe("banana");
      await page.locator(`header a[href="/pt/search/"]`).click();
      await expect(searchInput(page)).toHaveValue("");
      await settled(page);
      await searchInput(page).fill("abacate");
      await expect.poll(() => askedIn(page)).toBe("abacate");

      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/pt/search/", async (route) => {
        await held;
        await route.fallback();
      });
      await page.evaluate(() => history.back());
      await expect.poll(() => askedIn(page)).toBe("banana");
      await searchInput(page).pressSequentially(" maduro");
      await page.waitForTimeout(450);
      expect(askedIn(page)).toBe("banana");
      release();
      await expect(searchInput(page)).toHaveValue("banana");
      await expect(searchCards(page)).toHaveAttribute("href", "/pt/dois/");
      await settled(page);
      expect(askedIn(page)).toBe("banana");
      await page.goForward();
      await expect(searchInput(page)).toHaveValue("abacate");
    });
  }

  for (const [case_, fail] of [
    ["desistir de um voltar demorado", false],
    ["um voltar sem rede", true],
  ] as const) {
    test(`${case_} deixa o campo e o endereço de acordo`, async ({ page }) => {
      await mockIndex(page);
      await page.goto("/pt/search/#q=banana");
      await page.locator(`header a[href="/pt/search/"]`).click();
      await expect(searchInput(page)).toHaveValue("");
      await settled(page);
      await searchInput(page).fill("abacate");
      await expect.poll(() => askedIn(page)).toBe("abacate");
      // Sem resposta, ou com a rede caída.
      await page.route("**/pt/search/", (route) =>
        fail ? route.abort() : undefined,
      );
      await page.evaluate(() => history.back());
      await expect.poll(() => askedIn(page)).toBe("banana");
      if (!fail) await page.evaluate(() => history.forward());
      const shown = fail ? "banana" : "abacate";
      await expect.poll(() => askedIn(page)).toBe(shown);
      await expect(searchInput(page)).toHaveValue(shown);
      await searchInput(page).fill("maduro");
      await expect.poll(() => askedIn(page)).toBe("maduro");
      await expect(searchCards(page)).toHaveAttribute("href", "/pt/um/");
    });
  }

  test("o que se pesquisa não sai da página", async ({ page, context }) => {
    // No lugar do script de estatísticas, um que manda o que ele pode ler.
    const sent: string[] = [];
    await context.route("https://beampipe.io/**", (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname !== "/js/tracker.js") return route.abort();
      return route.fulfill({
        contentType: "text/javascript",
        body: `
          const send = () => fetch("https://beampipe.io/evento", {
            method: "POST",
            mode: "no-cors",
            body: JSON.stringify([
              location.pathname, location.search, document.referrer, document.title,
            ]),
          }).catch(() => {});
          send();
          for (const name of ["pushState", "replaceState"]) {
            const original = history[name].bind(history);
            history[name] = (...args) => { original(...args); send(); };
          }
          addEventListener("popstate", send);`,
      });
    });
    context.on("request", (request) =>
      sent.push(
        `${request.url()} ${request.postData() ?? ""} ${request.headers().referer ?? ""}`,
      ),
    );
    await mockIndex(page, [
      doc("um", "segredissimo", { url: "/pt/posts/01-getting-started/" }),
    ]);
    await page.goto("/pt/search/#q=segredissimo");
    await expect(searchCards(page)).toHaveCount(1);
    await searchInput(page).fill("");
    await searchInput(page).pressSequentially("segredissim", { delay: 20 });
    await expect.poll(() => askedIn(page)).toBe("segredissim");
    await searchCards(page).click();
    await expect(page).toHaveURL(/01-getting-started/);
    await settled(page);
    await page.goBack();
    await expect(searchCards(page)).toHaveCount(1);
    await settled(page);
    await page.reload();
    await expect(searchCards(page)).toHaveCount(1);
    expect(
      sent.filter((line) => line.includes("/evento")).length,
    ).toBeGreaterThan(2);
    expect(sent.filter((line) => /segred/i.test(line))).toEqual([]);
  });
});

test.describe("busca, a posição na lista", () => {
  // Trinta textos, todos com endereço de um post que existe.
  const LONG = Array.from({ length: 30 }, (_, i) =>
    doc(`n${i}`, `kiwi ${"palavra ".repeat(30)}`, {
      url: `/pt/posts/01-getting-started/?n=${i}`,
    }),
  );
  const top = (page: Page) => page.evaluate(() => Math.round(scrollY));

  // Pesquisa, rola até a posição e devolve onde parou.
  async function openAt(page: Page, y: number) {
    await page.goto("/pt/search/");
    await searchInput(page).fill("kiwi");
    await expect(searchCards(page)).toHaveCount(20);
    await expect.poll(() => askedIn(page)).toBe("kiwi");
    await page.evaluate((to) => scrollTo(0, to), y);
    await expect.poll(() => top(page)).toBe(y);
  }

  // O cartão que está à vista, sem rolar a página para clicar.
  async function openVisible(page: Page) {
    await searchCards(page).evaluateAll((cards) => {
      const seen = cards.find((card) => card.getBoundingClientRect().top > 100);
      (seen as HTMLElement).click();
    });
    await expect(page).toHaveURL(/01-getting-started/);
    await expect(page.locator("article")).toBeVisible();
    await settled(page);
  }

  // Um índice lento: a página volta curta e só depois cresce.
  const slowIndex = (page: Page) =>
    page.route("**/search/pt.json", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill({ json: LONG });
    });

  for (const [mode, missing] of [
    ["com transições", []],
    ["sem transições", ["startViewTransition"]],
    [
      "sem transições nem Navigation API",
      ["startViewTransition", "navigation"],
    ],
  ] as const) {
    test.describe(mode, () => {
      test.beforeEach(async ({ page }) => {
        await without(page, missing);
        await slowIndex(page);
      });

      test("voltar de um resultado recupera a posição", async ({ page }) => {
        await openAt(page, 900);
        await openVisible(page);
        await page.goBack();
        await expect(searchCards(page)).toHaveCount(20);
        await expect.poll(() => top(page)).toBe(900);
        await settled(page);
        await page.waitForTimeout(300);
        expect(await top(page)).toBe(900);
      });

      test("recarregar e voltar de outro site também", async ({ page }) => {
        await openAt(page, 900);
        await page.reload();
        await expect(searchCards(page)).toHaveCount(20);
        await expect.poll(() => top(page)).toBe(900);
        await page.goto("about:blank");
        await page.goBack();
        await expect(searchCards(page)).toHaveCount(20);
        await expect.poll(() => top(page)).toBe(900);
      });

      test("cada entrada tem a sua, também ao avançar", async ({ page }) => {
        await openAt(page, 900);
        await page.evaluate(() => scrollTo(0, 0));
        await page.locator(`header a[href="/pt/search/"]`).click();
        await expect(searchInput(page)).toHaveValue("");
        await settled(page);
        await expect.poll(() => top(page)).toBe(0);
        await searchInput(page).fill("palavra");
        await expect(searchCards(page)).toHaveCount(20);
        await expect.poll(() => askedIn(page)).toBe("palavra");
        await page.evaluate(() => scrollTo(0, 600));
        await expect.poll(() => top(page)).toBe(600);
        await page.waitForTimeout(100);
        await page.goBack();
        await expect(searchInput(page)).toHaveValue("kiwi");
        await expect(searchCards(page)).toHaveCount(20);
        await settled(page);
        await expect.poll(() => top(page)).toBe(0);
        await page.goForward();
        await expect(searchInput(page)).toHaveValue("palavra");
        await expect(searchCards(page)).toHaveCount(20);
        await expect.poll(() => top(page)).toBe(600);
      });
    });
  }

  test("sair antes de a lista voltar não perde a posição", async ({ page }) => {
    await mockIndex(page, LONG);
    await openAt(page, 900);
    await openVisible(page);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/search/pt.json", async (route) => {
      await held;
      await route.fulfill({ json: LONG });
    });
    await page.goBack();
    await expect(searchInput(page)).toHaveValue("kiwi");
    await settled(page);
    await page.goForward();
    await expect(page.locator("article")).toBeVisible();
    await settled(page);
    release();
    await page.goBack();
    await expect(searchCards(page)).toHaveCount(20);
    await expect.poll(() => top(page)).toBe(900);
  });

  for (const case_ of ["digitou", "rolou"]) {
    test(`quem já ${case_} não é levado para outro lugar`, async ({ page }) => {
      // Baixa, para a página ainda sem a lista poder rolar.
      await page.setViewportSize({ width: 800, height: 240 });
      await mockIndex(page, LONG);
      await openAt(page, 900);
      await openVisible(page);
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/search/pt.json", async (route) => {
        await held;
        await route.fulfill({ json: LONG });
      });
      await page.goBack();
      await expect(searchInput(page)).toHaveValue("kiwi");
      await settled(page);
      if (case_ === "digitou") await searchInput(page).pressSequentially(" ");
      else await page.evaluate(() => scrollTo(0, 40));
      await page.waitForTimeout(100);
      const place = await top(page);
      release();
      await expect(searchCards(page)).toHaveCount(20);
      await page.waitForTimeout(300);
      expect(place).toBeLessThan(300);
      expect(await top(page)).toBe(place);
    });
  }

  test("a posição volta uma vez só", async ({ page }) => {
    await mockIndex(page, LONG);
    await openAt(page, 900);
    await openVisible(page);
    await page.goBack();
    await expect.poll(() => top(page)).toBe(900);
    await settled(page);
    await page.evaluate(() => scrollTo(0, 100));
    await searchInput(page).evaluate((input) => {
      (input as HTMLInputElement).value = "palavra";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(searchCards(page).first().locator("mark").first()).toHaveText(
      "palavra",
    );
    await page.waitForTimeout(400);
    expect(await top(page)).toBe(100);
  });
});

for (const lang of ["en", "pt"]) {
  test(`${lang}: os ícones do cabeçalho e do manifesto existem no tamanho declarado`, async ({
    page,
    request,
  }) => {
    await page.goto(`/${lang}/`);
    const linked = await page
      .locator(`head link[rel~="icon"], head link[rel="apple-touch-icon"]`)
      .evaluateAll((links) =>
        links.map((link) => ({
          src: link.getAttribute("href")!,
          sizes: link.getAttribute("sizes"),
        })),
      );
    const href = await page
      .locator(`head link[rel="manifest"]`)
      .getAttribute("href");
    const manifest: { icons: { src: string; sizes: string }[] } = await (
      await request.get(href!)
    ).json();
    expect(linked.length).toBeGreaterThan(0);
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const { src, sizes } of [...linked, ...manifest.icons]) {
      const response = await request.get(src);
      expect(response.status(), src).toBe(200);
      expect(response.headers()["content-type"], src).toMatch(/^image\//);
      if (/\.png(\?|$)/.test(src)) {
        // A largura e a altura são os bytes 16 a 23 de um PNG.
        const png = await response.body();
        expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(
          sizes,
        );
      }
    }
  });

  // Entre ícones que servem igualmente, o navegador fica com o último; e o
  // Chrome troca o SVG por um .ico que não diga o tamanho.
  test(`${lang}: o navegador prefere o ícone SVG`, async ({ page }) => {
    await page.goto(`/${lang}/`);
    const icons = page.locator(`head link[rel~="icon"]`);
    await expect(icons.last()).toHaveAttribute("type", "image/svg+xml");
    await expect(icons.last()).toHaveAttribute("sizes", "any");
    await expect(
      page.locator(`head link[rel~="icon"][href*=".ico"]`),
    ).toHaveAttribute("sizes", "32x32");
  });
}

test("o manifesto usa a cor de fundo do site", async ({ request }) => {
  const manifest = await (
    await request.get("/favicon/site.webmanifest")
  ).json();
  expect(manifest).toMatchObject({
    theme_color: "#f9f3f3",
    background_color: "#f9f3f3",
  });
});

// .press anda 5px ao passar o mouse: a faixa que ele deixa continua sendo dele.
test.describe(".press nas bordas", () => {
  // Põe no início da página os .press do teste, que não navegam.
  async function addVariants(page: Page) {
    await page.goto("/pt/");
    await page.evaluate(() => {
      const style = document.createElement("style");
      style.textContent = `#proprio::before { content: "> "; }`;
      document.head.append(style);
      const holder = document.createElement("div");
      holder.style.cssText =
        "display: flex; flex-direction: column; gap: 20px; align-items: start; padding: 20px";
      holder.innerHTML = `
        <button id="botao" class="box press px-3 py-2"><span>um botão</span></button>
        <button id="estatico" class="box press static px-3 py-2">estático</button>
        <button id="proprio" class="box press px-3 py-2">com before</button>
        <p>texto <a id="em-linha" class="box press" href="/x/">em linha</a></p>
        <div style="display: flex; gap: 1px">
          <button id="vizinho" class="box press px-3 py-2">vizinho</button>
          <button id="direita" class="box press px-3 py-2">direita</button>
        </div>`;
      document.querySelector("main")!.prepend(holder);
    });
    await page.evaluate(() => document.fonts.ready);
  }

  // Uma mão nunca fica parada, e o Chromium sem tela só refaz a conta do que
  // está sob o mouse quando ele se mexe.
  async function tremble(page: Page, x: number, y: number) {
    for (let i = 0; i < 5; i++) {
      await page.mouse.move(x + (i % 2) * 0.4, y + (i % 2) * 0.4);
      await page.waitForTimeout(150);
    }
  }

  // Clica de verdade a 2px de cada borda, depois de o elemento já ter andado, e
  // diz em quais o clique chegou.
  async function edgeClicks(page: Page, target: Locator) {
    await target.scrollIntoViewIfNeeded();
    await target.evaluate((element) => {
      element.addEventListener("click", (event) => {
        event.preventDefault();
        const el = element as HTMLElement;
        el.dataset.clicks = String(Number(el.dataset.clicks ?? 0) + 1);
      });
    });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(150);
    const box = (await target.boundingBox())!;
    const points = {
      esquerda: [box.x + 2, box.y + box.height / 2],
      cima: [box.x + box.width / 2, box.y + 2],
      direita: [box.x + box.width - 2, box.y + box.height / 2],
      baixo: [box.x + box.width / 2, box.y + box.height - 2],
    };
    const hit: string[] = [];
    for (const [edge, [x, y]] of Object.entries(points)) {
      await page.mouse.move(0, 0);
      await page.waitForTimeout(150);
      const before = await target.evaluate((e) =>
        e.getAttribute("data-clicks"),
      );
      await tremble(page, x, y);
      await page.mouse.down();
      await page.mouse.up();
      const after = await target.evaluate((e) => e.getAttribute("data-clicks"));
      if (before !== after) hit.push(edge);
    }
    return hit;
  }

  const edges = ["esquerda", "cima", "direita", "baixo"];

  test("um cartão é clicável junto das quatro bordas", async ({ page }) => {
    await page.goto("/pt/posts/");
    await page.evaluate(() => document.fonts.ready);
    const card = page.locator("main li a.box").first();
    expect(await edgeClicks(page, card)).toEqual(edges);
  });

  for (const id of ["botao", "estatico", "proprio", "em-linha"]) {
    test(`#${id} é clicável junto das quatro bordas`, async ({ page }) => {
      await addVariants(page);
      expect(await edgeClicks(page, page.locator(`#${id}`))).toEqual(edges);
    });
  }

  test("o elemento não treme com o mouse parado na borda", async ({ page }) => {
    await addVariants(page);
    const button = page.locator("#botao");
    const box = (await button.boundingBox())!;
    await button.evaluate((element) => {
      element.addEventListener("mouseleave", () => {
        (element as HTMLElement).dataset.saiu = "";
      });
    });
    for (const [x, y] of [
      [box.x + 2, box.y + box.height / 2],
      [box.x + box.width / 2, box.y + 2],
    ]) {
      await tremble(page, x, y);
      await expect(button).not.toHaveAttribute("data-saiu");
      await expect(button).toHaveCSS("transform", "matrix(1, 0, 0, 1, 5, 5)");
      await page.mouse.move(0, 0);
      await page.waitForTimeout(150);
      await button.evaluate((e) => e.removeAttribute("data-saiu"));
    }
  });

  // O id do que receberia um clique no ponto.
  const at = (page: Page, x: number, y: number) =>
    page.evaluate(
      ([x, y]) => {
        const element = document.elementFromPoint(x, y);
        return element?.closest("[id]")?.id ?? element?.tagName;
      },
      [x, y] as const,
    );

  test("a faixa não toma o vizinho, nem cobre os filhos ou o ::before", async ({
    page,
  }) => {
    await addVariants(page);
    const right = (await page.locator("#direita").boundingBox())!;
    const y = right.y + right.height / 2;
    await page.mouse.move(right.x + 2, y);
    await page.waitForTimeout(250);
    expect(await at(page, right.x + 1, y)).toBe("direita");
    expect(await at(page, right.x - 2, y)).toBe("vizinho");

    const span = page.locator("#botao span");
    await span.hover();
    await page.waitForTimeout(250);
    const inner = (await span.boundingBox())!;
    expect(
      await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.tagName,
        [inner.x + inner.width / 2, inner.y + inner.height / 2] as const,
      ),
    ).toBe("SPAN");

    // Um .press em linha não se estende pela página.
    const inline = page.locator("#em-linha");
    await inline.hover();
    await page.waitForTimeout(250);
    const link = (await inline.boundingBox())!;
    expect(await at(page, link.x + 200, link.y + 2)).not.toBe("em-linha");

    const own = page.locator("#proprio");
    await own.hover();
    expect(
      await own.evaluate((e) => getComputedStyle(e, "::before").content),
    ).toBe("\"> \"");
  });
});

test("um .press dentro do texto não tem o sublinhado dos links", async ({
  page,
}) => {
  await page.goto("/pt/posts/01-getting-started/");
  await page.locator("article").evaluate((article) => {
    const link = document.createElement("a");
    link.className = "box press";
    link.href = "/x/";
    link.textContent = "botão no texto";
    article.prepend(link);
  });
  await expect(page.getByRole("link", { name: "botão no texto" })).toHaveCSS(
    "text-decoration-line",
    "none",
  );
});

for (const [lang, title] of [
  ["pt", "Busca"],
  ["en", "Search"],
]) {
  test(`${lang}: o campo de busca tem nome`, async ({ page }) => {
    await page.goto(`/${lang}/search/`);
    await expect(
      page.getByRole("textbox", { name: title, exact: true }),
    ).toBeVisible();
  });
}

for (const [lang, comment_, reply, replyField, send, nickname, sent] of [
  [
    "pt",
    "Comentário",
    "Responder",
    "Responder...",
    "Postar comentário",
    "Apelido",
    "Seu comentário foi enviado. Por favor aguarde pela aprovação.",
  ],
  [
    "en",
    "Comment",
    "Reply",
    "Reply...",
    "Comment",
    "Nickname",
    "Your comment has been sent. Please wait for approval.",
  ],
]) {
  test(`${lang}: o campo principal e o de resposta têm rótulos próprios`, async ({
    page,
  }) => {
    await openComments(page, lang);
    const field = (name: string) =>
      page.getByRole("textbox", { name, exact: true });
    await expect(field(comment_)).toHaveCount(1);
    await expect(field(replyField)).toHaveCount(0);
    await page.getByRole("button", { name: reply }).first().click();
    await expect(field(comment_)).toHaveCount(1);
    await expect(field(replyField)).toHaveCount(1);
  });

  test(`${lang}: o aviso de comentário enviado é anunciado`, async ({
    page,
  }) => {
    await openComments(page, lang);
    // O envio também é respondido aqui: nada chega ao Cusdis.
    let posted = 0;
    await page.route("https://cusdis.com/**", (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      posted++;
      return route.fulfill({
        json: {},
        headers: { "access-control-allow-origin": "*" },
      });
    });
    // A região existe, vazia e sem caixa à vista, antes de o texto chegar.
    const status = page.locator(`footer [role="status"]`);
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText("");
    expect((await status.boundingBox())?.height ?? 0).toBe(0);
    await expect(status).toHaveCSS("border-top-width", "0px");
    await status.evaluate((e) => ((e as HTMLElement).dataset.mesma = ""));

    await page.getByRole("textbox", { name: nickname }).fill("teste");
    await page.getByRole("textbox", { name: comment_, exact: true }).fill("oi");
    await page.locator("footer button", { hasText: send }).last().click();
    await expect(status).toHaveText(sent);
    await expect(status).toHaveAttribute("data-mesma", "");
    await expect(status).toHaveCSS("border-top-width", "2px");
    expect(posted).toBe(1);
  });
}

// Os navegadores guardam o ícone à parte e demoram a trocar: a versão no
// endereço muda junto com o desenho.
test("os ícones têm versão no endereço, e há um na raiz", async ({
  page,
  request,
}) => {
  await page.goto("/pt/");
  const hrefs = await page
    .locator("link[rel=\"icon\"], link[rel=\"apple-touch-icon\"]")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(hrefs).toHaveLength(4);
  for (const href of hrefs) expect(href).toMatch(/\?v=\d+$/);

  const root = await request.get("/favicon.ico");
  expect(root.status()).toBe(200);
  const linked = await request.get("/favicon/favicon.ico");
  expect(await root.body()).toEqual(await linked.body());
});
