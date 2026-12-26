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
      const ready = page.waitForResponse(/\/pagefind\/pagefind\..*\.pf_meta/);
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
  await page.goto(`/${lang}/blog/01-getting-started/`);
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

// Um Pagefind de mentira: o teste decide quando cada consulta, e os dados de
// cada resultado, respondem.
const fakePagefind = `
  const pending = {};
  const slow = {};
  export async function init() {}
  export function debouncedSearch(query) {
    return new Promise((resolve) => (pending[query] = resolve));
  }
  const result = ({ id, name, wait }) => {
    const data = {
      url: "/pt/" + name + "/",
      meta: { title: "Título " + name },
      excerpt: "Trecho " + name,
    };
    return {
      id,
      data: () =>
        wait
          ? new Promise((resolve) => (slow[name] = () => resolve(data)))
          : Promise.resolve(data),
    };
  };
  window.fake = {
    asked: (query) => query in pending,
    answer: (query, cards) =>
      pending[query](cards && { results: cards.map(result) }),
    release: (name) => slow[name](),
  };
`;

type FakeCard = { id: string; name: string; wait?: boolean };
type Fake = {
  asked(query: string): boolean;
  answer(query: string, cards: FakeCard[] | null): void;
  release(name: string): void;
};

test.describe("busca, ao mudar a consulta", () => {
  const input = (page: Page) => page.locator(".search-container input");
  const cards = (page: Page) => page.locator(".search-container a");

  test.beforeEach(async ({ page }) => {
    await page.route(/\/pagefind\/pagefind\.js/, (route) =>
      route.fulfill({ contentType: "text/javascript", body: fakePagefind }),
    );
    await page.goto("/pt/search/");
    await page.waitForFunction(() => "fake" in window);
  });

  async function ask(page: Page, query: string) {
    await input(page).fill(query);
    await page.waitForFunction(
      (query) => (window as unknown as { fake: Fake }).fake.asked(query),
      query,
    );
  }

  // A espera dá tempo de a página mudar, se for mudar.
  const answer = (page: Page, query: string, result: FakeCard[] | null) =>
    page.evaluate(
      async ([query, result]) => {
        (window as unknown as { fake: Fake }).fake.answer(query, result);
        await new Promise((done) => setTimeout(done, 50));
      },
      [query, result] as const,
    );

  async function expectCard(page: Page, name: string) {
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toHaveAttribute("href", `/pt/${name}/`);
    await expect(cards(page).locator("b")).toHaveText(`Título ${name}`);
    await expect(cards(page)).toContainText(`Trecho ${name}`);
  }

  for (const [case_, id] of [
    ["de outra página", "b"],
    ["da mesma página", "a"],
  ]) {
    test(`o cartão passa a ser o da consulta nova, ${case_}`, async ({
      page,
    }) => {
      await ask(page, "um");
      await answer(page, "um", [{ id: "a", name: "um" }]);
      await expectCard(page, "um");
      await ask(page, "dois");
      await answer(page, "dois", [{ id, name: "dois" }]);
      await expectCard(page, "dois");
    });
  }

  for (const [case_, late] of [
    ["substituída (null)", null],
    ["atrasada", [{ id: "a", name: "um" }]],
  ] as const) {
    test(`uma resposta ${case_} não mexe nos resultados novos`, async ({
      page,
    }) => {
      await ask(page, "um");
      await ask(page, "dois");
      await answer(page, "dois", [{ id: "b", name: "dois" }]);
      await expectCard(page, "dois");
      await answer(page, "um", late && [...late]);
      await expectCard(page, "dois");
    });
  }

  test("uma resposta que chega com o campo vazio é ignorada", async ({
    page,
  }) => {
    await ask(page, "um");
    await answer(page, "um", [{ id: "a", name: "um" }]);
    await ask(page, "dois");
    await input(page).fill("");
    await expect(cards(page)).toHaveCount(0);
    await answer(page, "dois", [{ id: "b", name: "dois" }]);
    await expect(cards(page)).toHaveCount(0);
  });

  test("dados atrasados da consulta velha não voltam ao cartão", async ({
    page,
  }) => {
    await ask(page, "um");
    await answer(page, "um", [{ id: "a", name: "um", wait: true }]);
    await ask(page, "dois");
    await answer(page, "dois", [{ id: "a", name: "dois" }]);
    await expectCard(page, "dois");
    await page.evaluate(async () => {
      (window as unknown as { fake: Fake }).fake.release("um");
      await new Promise((done) => setTimeout(done, 50));
    });
    await expectCard(page, "dois");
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
      if (src.endsWith(".png")) {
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
      page.locator(`head link[rel~="icon"][href$=".ico"]`),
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
      const before = await target.evaluate((e) => e.getAttribute("data-clicks"));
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
    await page.goto("/pt/blog/");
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
  await page.goto("/pt/blog/01-getting-started/");
  await page.locator("article").evaluate((article) => {
    const link = document.createElement("a");
    link.className = "box press";
    link.href = "/x/";
    link.textContent = "botão no texto";
    article.prepend(link);
  });
  await expect(
    page.getByRole("link", { name: "botão no texto" }),
  ).toHaveCSS("text-decoration-line", "none");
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

test.describe("busca sem resultados", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/pagefind\/pagefind\.js/, (route) =>
      route.fulfill({ contentType: "text/javascript", body: fakePagefind }),
    );
  });

  for (const [lang, message] of [
    ["pt", (q: string) => `Nenhum resultado para “${q}”.`],
    ["en", (q: string) => `No results for “${q}”.`],
  ] as const) {
    test(`${lang}: o aviso só aparece quando a busca termina vazia`, async ({
      page,
    }) => {
      await page.goto(`/${lang}/search/`);
      await page.waitForFunction(() => "fake" in window);
      const input = page.locator(".search-container input");
      const status = page.locator(`.search-container [role="status"]`);
      const ask = async (query: string) => {
        await input.fill(query);
        await page.waitForFunction(
          (q) => (window as unknown as { fake: Fake }).fake.asked(q),
          query,
        );
      };
      const answer = (query: string, result: FakeCard[] | null) =>
        page.evaluate(
          async ([query, result]) => {
            (window as unknown as { fake: Fake }).fake.answer(query, result);
            await new Promise((done) => setTimeout(done, 50));
          },
          [query, result] as const,
        );

      await expect(status).toHaveCount(1);
      await expect(status).toHaveText("");
      // Carregando: ainda nada.
      await ask("<b>um</b> $&");
      await expect(status).toHaveText("");
      await answer("<b>um</b> $&", []);
      // O texto da consulta aparece como texto, nunca como HTML.
      await expect(status).toHaveText(message("<b>um</b> $&"));
      await expect(status.locator("b")).toHaveCount(0);
      // Ao digitar de novo, o aviso sai antes de a resposta chegar.
      await input.fill("dois");
      await expect(status).toHaveText("");
      await ask("dois");
      await answer("dois", [{ id: "b", name: "dois" }]);
      await expect(page.locator(".search-container a")).toHaveCount(1);
      await expect(status).toHaveText("");
      // Uma resposta substituída não conta como vazia.
      await ask("três");
      await answer("três", null);
      await expect(status).toHaveText("");
      await ask("quatro");
      await answer("quatro", []);
      await expect(status).toHaveText(message("quatro"));
      await input.fill("");
      await expect(status).toHaveText("");
    });
  }
});
