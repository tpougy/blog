// Precisa do conteúdo de tests/fixtures: rode com `bun run test:content`.
import type { Page } from "@playwright/test";
import { blockExternal } from "./block-external.mjs";
import { expect, test } from "./test";

// Conteúdo sem componentes, plugins nem dependências (run.sh minimo).
const minimal = process.env.E2E_CONTENT === "minimo";

// Avisos do Svelte (hidratação que não bate, por exemplo) e erros no console.
// Recursos externos são bloqueados nos testes, e o navegador reclama deles.
function consoleProblems(page: Page) {
  const problems: string[] = [];
  page.on("console", (message) => {
    const { url } = message.location();
    if (url && !url.startsWith("http://localhost")) return;
    if (
      message.type() === "error" ||
      (message.type() === "warning" && /svelte|hydrat/i.test(message.text()))
    ) {
      problems.push(message.text());
    }
  });
  return problems;
}

// O corpo de todo JavaScript que a página baixar.
function scripts(page: Page) {
  const bodies: Promise<string>[] = [];
  page.on("response", (response) => {
    const type = response.headers()["content-type"] ?? "";
    if (type.includes("javascript")) bodies.push(response.text());
  });
  return async () => {
    await page.waitForLoadState("networkidle");
    return (await Promise.all(bodies)).join("\n");
  };
}

// Só depois de hidratado o post responde: o HTML do servidor é igual antes.
async function hydrated(page: Page) {
  await expect(page.locator("[data-live][data-hydrated]")).toBeVisible();
}

// Usa tudo que é interativo no post 03-vivo, a partir do estado inicial.
async function interact(page: Page, expensive: string) {
  const total = page.locator("article .total");
  await expect(total).toHaveText("1796");
  await page.locator(".taxa").fill("9");
  await expect(total).toHaveText("2813");
  await expect(page.locator("article")).toContainText(expensive);
  await page.click(".mais"); // Barra.svelte, com bind:
  await expect(total).toHaveText("3138");
  await page.click(".caixa"); // componente compartilhado, decrementa
  await expect(total).toHaveText("2813");
  // Componente com $state vindo de um pacote do conteúdo.
  const counter = page.locator(".contador");
  await expect(counter).toHaveText("cliques: 0");
  await counter.click();
  await expect(counter).toHaveText("cliques: 1");
}

for (const lang of ["en", "pt"] as const) {
  const live = `/${lang}/blog/03-vivo/`;
  const expensive =
    lang === "pt" ? "Isso está muito caro." : "This is very expensive.";

  test.describe(`${lang}: post .svx interativo`, () => {
    test("os componentes reagem", async ({ page }) => {
      const problems = consoleProblems(page);
      await page.goto(live);
      await expect(page.locator("[data-live]")).toHaveAttribute(
        "data-live",
        `/content/posts/${lang}/03-vivo/article.svx`,
      );
      await expect(page.locator(".caixa")).toHaveCSS("color", "rgb(1, 2, 3)");
      await expect(page.locator(".caixa")).toHaveCSS("border-top-width", "4px");
      await hydrated(page);
      await interact(page, expensive);
      expect(problems).toEqual([]);
    });

    test("o conteúdo traz plugins e blocos", async ({ page }) => {
      const problems = consoleProblems(page);
      await page.goto(live);
      await hydrated(page);
      // ::toc vem de um plugin do npm, declarado só no package.json do conteúdo.
      const heading = lang === "pt" ? "juros" : "interest";
      await expect(
        page.locator(`article nav.toc a[href="#${heading}"]`),
      ).toBeVisible();
      // O atributo do título vem de um plugin do próprio conteúdo.
      await expect(page.locator(`article h2#${heading}`)).toHaveAttribute(
        "data-marca",
        "conteudo",
      );
      // :::nota é um componente do conteúdo.
      const note = page.locator("article .nota");
      await expect(note).toHaveCSS("border-top-color", "rgb(9, 9, 9)");
      await expect(note.locator(".fecha")).toHaveText("Oi");
      await expect(note).toContainText("taxa 5");
      await page.locator(".taxa").fill("9");
      await expect(note).toContainText("taxa 9");
      await note.locator(".fecha").click();
      await expect(note).not.toContainText("taxa 9");
      expect(problems).toEqual([]);
    });

    test("continuam reagindo com as transições de página", async ({ page }) => {
      const problems = consoleProblems(page);
      await page.goto(`/${lang}/blog/`);
      // Uma recarga completa apagaria a marca.
      await page.evaluate(() => Object.assign(window, { mesmaPagina: true }));
      await page.click(`a[href="${live}"]`);
      await page.waitForURL(live);
      await hydrated(page);
      await interact(page, expensive);
      await page.goBack();
      await page.waitForURL(`/${lang}/blog/`);
      await expect(page.locator(`a[href="${live}"]`)).toBeVisible();
      await page.goForward();
      await page.waitForURL(live);
      await hydrated(page);
      await interact(page, expensive);
      expect(await page.evaluate(() => "mesmaPagina" in window)).toBe(true);
      expect(problems).toEqual([]);
    });

    test("um astro:page-load repetido mantém o estado", async ({ page }) => {
      const problems = consoleProblems(page);
      await page.goto(live);
      await hydrated(page);
      await interact(page, expensive);
      // O roteador do Astro pode disparar o evento de novo na mesma página.
      await page.evaluate(async () => {
        document.dispatchEvent(new Event("astro:page-load"));
        // Tempo para uma segunda hidratação, que não deve acontecer.
        await new Promise((resolve) => setTimeout(resolve, 200));
      });
      await expect(page.locator("article .total")).toHaveText("2813");
      await expect(page.locator(".contador")).toHaveText("cliques: 1");
      expect(problems).toEqual([]);
    });

    test("sair antes de o código chegar não hidrata a página deixada", async ({
      page,
    }) => {
      const problems = consoleProblems(page);
      // O código do post: em dev, o .svx; no build, um article.<hash>.js.
      const chunk = /03-vivo\/article\.svx|\/_astro\/article\.[^/]+\.js/;
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(chunk, async (route) => {
        await held;
        await route.continue();
      });
      const link = page.locator(`a[href="${live}"]`);

      await page.goto(`/${lang}/blog/`);
      const requested = page.waitForRequest(chunk);
      await link.click();
      await page.waitForURL(live);
      await requested;
      const left = await page.locator("[data-live]").elementHandle();
      await page.goBack();
      await expect(link).toBeVisible();
      await link.click();
      await page.waitForURL(live);
      await expect(page.locator("[data-live]")).toBeVisible();
      release();

      await hydrated(page);
      expect(await left!.evaluate((el) => el.isConnected)).toBe(false);
      expect(await left!.getAttribute("data-hydrated")).toBeNull();
      const counter = page.locator(".contador");
      await counter.click();
      await expect(counter).toHaveText("cliques: 1");
      expect(problems).toEqual([]);
    });

    test("o post de texto não baixa o código do interativo", async ({
      page,
      context,
    }) => {
      // Marca que sobrevive à compilação de article.svx: o HTML do <output>.
      const code = /<output class=\\?"total/;
      const liveTab = await context.newPage();
      const liveScripts = scripts(liveTab);
      await liveTab.goto(live);
      await hydrated(liveTab);
      expect(await liveScripts()).toMatch(code);

      const textScripts = scripts(page);
      await page.goto(`/${lang}/blog/01-getting-started/`);
      const loaded = await textScripts();
      expect(loaded.length).toBeGreaterThan(0);
      expect(loaded).not.toMatch(code);
      expect(loaded).not.toContain("configuration of Nano");
      expect(loaded).not.toContain(`quokka${lang}`);
    });

    test("sem JavaScript o HTML já traz o conteúdo", async ({
      browser,
      baseURL,
    }) => {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        baseURL,
      });
      await blockExternal(context);
      const page = await context.newPage();
      await page.goto(live);
      await expect(page.locator("article .total")).toHaveText("1796");
      await expect(page.locator(".contador")).toHaveText("cliques: 0");
      await context.close();
    });
  });
}

for (const lang of ["en", "pt"] as const) {
  const post = `/${lang}/blog/02-texto/`;

  test.describe(`${lang}: post .svx de texto`, () => {
    test("a sintaxe do mdsvex vira HTML", async ({ page }) => {
      const response = await page.goto(post);
      expect(response?.status()).toBe(200);
      const article = page.locator("article");
      await expect(article.locator("strong").first()).toHaveText("negrito");
      await expect(article.locator("em").first()).toHaveText("itálico");
      await expect(article).toContainText("{1, 2}");
      await expect(article).toContainText("Bloco fechado.");
      await expect(article).toContainText("Um item.");
      await expect(article).toContainText(`${lang.toUpperCase()} Text with`);
      await expect(article.locator("td").first()).toHaveText("cell one");
      await expect(article.locator("sup a")).toHaveAttribute("href", /^#/);
      await expect(article).toContainText("Footnote text.");
      await expect(article.locator("pre")).toContainText(
        "const obj = { a: 1 };",
      );
      await expect(article.getByText("tailwind")).toHaveCSS(
        "text-underline-offset",
        "7px",
      );
    });

    test("um post só de texto não é hidratado", async ({ page }) => {
      await page.goto(`/${lang}/blog/01-getting-started/`);
      await expect(page.locator("article")).toContainText(
        "configuration of Nano",
      );
      await expect(page.locator("[data-live]")).toHaveCount(0);
    });

    test("os blocos e elementos do conteúdo valem sem <script>", async ({
      page,
    }) => {
      test.skip(minimal, "o conteúdo mínimo não tem a pasta mdsvex/");
      const problems = consoleProblems(page);
      await page.goto(post);
      const note = page.locator("article .nota");
      const text =
        lang === "pt" ? "Nota sem script." : "A note without script.";
      await expect(note).toContainText(text);
      // O bloco basta para o post ser hidratado, e o botão dele responde.
      await hydrated(page);
      await note.locator(".fecha").click();
      await expect(note).not.toContainText(text);
      // O blockquote do conteúdo entra no lugar do HTML puro; as imagens
      // continuam com o componente do blog (testes abaixo).
      await expect(page.locator("article blockquote")).toHaveClass("citacao");
      expect(problems).toEqual([]);
    });

    test("sem a pasta mdsvex/ o elemento é o HTML puro", async ({ page }) => {
      test.skip(!minimal, "só no conteúdo mínimo");
      await page.goto(post);
      await expect(page.locator("article blockquote")).not.toHaveClass(
        "citacao",
      );
    });

    test("a imagem relativa é otimizada e carrega", async ({ page }) => {
      await page.goto(post);
      // 800px cabe menos que 2x na coluna de texto: vai o arquivo inteiro.
      const chart = page.locator("article picture img[alt=Chart]");
      await chart.scrollIntoViewIfNeeded();
      await expect(chart).toHaveJSProperty("naturalWidth", 800);
      // 1600px sobra: telas 1x recebem a versão de 800px, que o navegador conta
      // como 800px nas duas telas.
      const wide = page.locator("article picture img[alt=Wide]");
      await wide.scrollIntoViewIfNeeded();
      await expect(wide).toHaveJSProperty("naturalWidth", 800);
      await expect(
        page.locator("article picture source").last(),
      ).toHaveAttribute("srcset", / 1x, .* 2x$/);
    });

    for (const [theme, hidden] of [
      ["light", "dark"],
      ["dark", "light"],
    ] as const) {
      test(`no tema ${theme} só a imagem ${theme} aparece`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(post);
        const shown = page.locator(`article img.theme-img-${theme}`);
        await shown.scrollIntoViewIfNeeded();
        await expect(shown).toBeVisible();
        await expect(shown).toHaveJSProperty("naturalWidth", 120);
        await expect(
          page.locator(`article img.theme-img-${hidden}`),
        ).toBeHidden();
      });
    }

    test("a busca encontra o post", async ({ page }) => {
      test.skip(
        process.env.E2E_SERVER === "dev",
        "o índice do Pagefind só existe no build",
      );
      const ready = page.waitForResponse(/\/pagefind\/pagefind\..*\.pf_meta/);
      await page.goto(`/${lang}/search/`);
      await ready;
      await page.locator(".search-container input").fill(`quokka${lang}`);
      await expect(
        page.locator(`.search-container a[href="${post}"]`),
      ).toBeVisible();
    });
  });
}
