// Precisa do conteúdo de tests/fixtures: rode com `bun run test:content`.
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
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

// Todo bloco de código tem o seu botão, e só um.
async function oneButtonPerBlock(page: Page) {
  const blocks = page.locator("article pre.twinkleplop");
  await expect(blocks.first().locator("button.copy-code")).toBeVisible();
  const count = await blocks.count();
  await expect(page.locator("article button.copy-code")).toHaveCount(count);
  await expect(
    page.locator("article pre.twinkleplop:has(> button.copy-code)"),
  ).toHaveCount(count);
}

// Carrega outra cópia do script dos posts, como faz uma aba aberta durante um
// deploy: a página passa a ter o script velho e o novo.
async function secondScript(page: Page) {
  await page.evaluate(async (dev) => {
    if (dev) {
      const path = "/src/mdsvex/activate.ts?copia";
      const copy = await import(/* @vite-ignore */ path);
      document.addEventListener("astro:page-load", copy.activatePost);
    } else {
      const script = "script[src*=PostBody]";
      const { src } = document.querySelector<HTMLScriptElement>(script)!;
      await import(/* @vite-ignore */ `${src}?copia`);
    }
  }, process.env.E2E_SERVER === "dev");
}

// O código do post: em dev, o .svx; no build, um article.<hash>.js.
const postCode = (slug: string) =>
  new RegExp(`${slug}/article\\.svx|/_astro/article\\.[^/]+\\.js`);

const labels = {
  en: { copy: "Copy code", copied: "Copied" },
  pt: { copy: "Copiar código", copied: "Copiado" },
};

const themes = [
  {
    theme: "light",
    ink: "rgb(28, 26, 26)",
    soft: "rgb(95, 88, 88)",
    link: "rgb(90, 47, 214)",
  },
  {
    theme: "dark",
    ink: "rgb(212, 214, 214)",
    soft: "rgb(152, 160, 160)",
    link: "rgb(185, 163, 255)",
  },
] as const;
const accent = "rgb(155, 123, 255)";
const black = "rgb(0, 0, 0)";

// Clica no botão do bloco e devolve o que foi para a área de transferência.
async function copy(page: Page, block: Locator, lang: "en" | "pt") {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await block.getByRole("button", { name: labels[lang].copy }).click();
  await expect(block.getByRole("status")).toHaveText(labels[lang].copied);
  return page.evaluate(() => navigator.clipboard.readText());
}

// Um bloco de código do post de texto, por um trecho dele.
function blockOf(page: Page, text: string) {
  return page.locator("article pre.twinkleplop", { hasText: text });
}

// Valores de estilo de um elemento ou de um pseudo-elemento dele.
function style(locator: Locator, property: string, pseudo?: string) {
  return locator.evaluate(
    (el, [property, pseudo]) =>
      getComputedStyle(el, pseudo).getPropertyValue(property!),
    [property, pseudo] as const,
  );
}

// Quantas partes do botão caem sobre o título ou sobre uma linha do código.
function covered(block: Locator) {
  return block.evaluate((pre) => {
    const button = pre
      .querySelector(":scope > .copy-code")!
      .getBoundingClientRect();
    const figure = pre.closest("figure");
    const range = document.createRange();
    const title = figure?.querySelector(".twinkleplop-title");
    if (title) range.selectNodeContents(title);
    const rects = [
      ...(title ? range.getClientRects() : []),
      ...[...pre.querySelectorAll(".l")].map((l) => l.getBoundingClientRect()),
    ];
    return rects.filter(
      (r) =>
        r.left < button.right &&
        r.right > button.left &&
        r.top < button.bottom &&
        r.bottom > button.top,
    ).length;
  });
}

// O bloco com título juros.ts.
function juros(page: Page) {
  return page.locator("article figure", { hasText: "juros.ts" }).locator("pre");
}

for (const lang of ["en", "pt"] as const) {
  const live = `/${lang}/posts/03-vivo/`;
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

    test("o código se copia, também o que surge num {#if}", async ({
      page,
    }) => {
      const problems = consoleProblems(page);
      await page.goto(live);
      await hydrated(page);
      await expect(page.locator("article figcaption")).toHaveText("juros.ts");
      expect(await copy(page, juros(page), lang)).toBe("const obj = { a: 1 };");
      const late = page.locator("article pre", { hasText: "const caro" });
      for (let i = 0; i < 2; i++) {
        await page.locator(".taxa").fill("9");
        await oneButtonPerBlock(page);
        expect(await copy(page, late, lang)).toBe("const caro = true;");
        await page.locator(".taxa").fill("5");
        await expect(late).toHaveCount(0);
        await oneButtonPerBlock(page);
      }
      expect(problems).toEqual([]);
    });

    test("continuam reagindo com as transições de página", async ({ page }) => {
      const problems = consoleProblems(page);
      await page.goto(`/${lang}/posts/`);
      // Uma recarga completa apagaria a marca.
      await page.evaluate(() => Object.assign(window, { mesmaPagina: true }));
      await page.click(`a[href="${live}"]`);
      await page.waitForURL(live);
      await hydrated(page);
      await interact(page, expensive);
      await oneButtonPerBlock(page);
      const left = await page.locator("article").elementHandle();
      await page.goBack();
      await page.waitForURL(`/${lang}/posts/`);
      await expect(page.locator(`a[href="${live}"]`)).toBeVisible();
      // Quem saiu da página não é mais observado.
      const added = await left!.evaluate(async (article) => {
        const block = document.createElement("pre");
        block.className = "twinkleplop";
        article.querySelector("[data-live]")!.append(block);
        await new Promise((resolve) => setTimeout(resolve, 50));
        return block.childElementCount;
      });
      expect(added).toBe(0);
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
      await oneButtonPerBlock(page);
      expect(problems).toEqual([]);
    });

    test("um segundo script, de outro deploy, não hidrata de novo", async ({
      page,
    }) => {
      const problems = consoleProblems(page);
      await page.goto(`/${lang}/posts/01-getting-started/`);
      await secondScript(page);
      await page.click(`header a[href="/${lang}/posts/"]`);
      await page.click(`a[href="${live}"]`);
      await page.waitForURL(live);
      await hydrated(page);
      // Tempo para a segunda hidratação, que não deve acontecer.
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(200);
      await expect(page.locator("article .efeito")).toHaveCount(1);
      await interact(page, expensive);
      await oneButtonPerBlock(page);
      expect(problems).toEqual([]);
    });

    test("um código que não chega é pedido de novo no evento seguinte", async ({
      page,
      pageErrors,
    }) => {
      const chunk = postCode("03-vivo");
      await page.route(chunk, (route) => route.abort());
      await page.goto(live);
      await expect.poll(() => pageErrors.length).toBe(1);
      await expect(page.locator("[data-hydrated]")).toHaveCount(0);
      await page.unroute(chunk);
      await page.evaluate(() =>
        document.dispatchEvent(new Event("astro:page-load")),
      );
      await hydrated(page);
      await interact(page, expensive);
      expect(pageErrors).toHaveLength(1);
      pageErrors.length = 0;
    });

    test("sair antes de o código chegar não hidrata a página deixada", async ({
      page,
    }) => {
      const problems = consoleProblems(page);
      const chunk = postCode("03-vivo");
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(chunk, async (route) => {
        await held;
        await route.continue();
      });
      const link = page.locator(`a[href="${live}"]`);

      await page.goto(`/${lang}/posts/`);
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
      await page.goto(`/${lang}/posts/01-getting-started/`);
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
      // Sem script não há botão que não funcionaria.
      await expect(page.locator("article pre.twinkleplop")).toHaveCount(1);
      await expect(page.locator("button.copy-code")).toHaveCount(0);
      await context.close();
    });
  });
}

// O Quebra.svelte do post 05-quebra desenha no build e lança no navegador.
for (const lang of ["en", "pt"] as const) {
  test.describe(`${lang}: post .svx que falha no navegador`, () => {
    test("continua legível, com os botões, e o erro aparece", async ({
      page,
      pageErrors,
    }) => {
      const failure = "falha-no-navegador";
      // Em dev a mensagem traz também a pilha de componentes.
      const errors = () => pageErrors.map((message) => message.split("\n")[0]);
      const readable = async () => {
        await expect(page.locator("article")).toContainText(
          lang === "pt" ? "continua legível" : "stays readable",
        );
        await expect(page.locator("article .do-servidor")).toBeVisible();
        await oneButtonPerBlock(page);
        const block = page.locator("article pre").first();
        expect(await copy(page, block, lang)).toBe("const ok = true;");
        await expect(page.locator("[data-hydrated]")).toHaveCount(0);
      };
      await page.goto(`/${lang}/posts/05-quebra/`);
      await expect.poll(errors).toEqual([failure]);
      await readable();
      // Um segundo script também falha, sem deixar botões mortos.
      await secondScript(page);
      await page.evaluate(() =>
        document.dispatchEvent(new Event("astro:page-load")),
      );
      await expect.poll(errors).toEqual([failure, failure]);
      await readable();
      pageErrors.length = 0;
    });
  });
}

for (const lang of ["en", "pt"] as const) {
  const post = `/${lang}/posts/02-texto/`;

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
      await expect(article.locator("pre").first()).toContainText(
        "const obj = { a: 1 };",
      );
      await expect(article.getByText("tailwind")).toHaveCSS(
        "text-underline-offset",
        "7px",
      );
    });

    // É o que o new-post cria, ainda como rascunho.
    test("um post sem corpo abre", async ({ page }) => {
      const response = await page.goto(`/${lang}/posts/04-vazio/`);
      expect(response?.status()).toBe(200);
      await expect(page.locator("main h1")).toHaveText("Vazio");
      await expect(page.locator("article")).toHaveText("");
    });

    test("a busca não cola o número da linha no código", async ({
      request,
    }) => {
      test.skip(
        process.env.E2E_SERVER === "dev",
        "o índice só existe no build",
      );
      const doc = (await indexed(request, lang)).find(
        (doc) => doc.url === post,
      )!;
      expect(doc.text).toContain("const outro");
      expect(doc.text).not.toMatch(/\d\s*const/);
    });

    test("um post só de texto não é hidratado", async ({ page }) => {
      await page.goto(`/${lang}/posts/01-getting-started/`);
      await expect(page.locator("article")).toContainText(
        "configuration of Nano",
      );
      await expect(page.locator("[data-live]")).toHaveCount(0);
    });

    test("o botão copia só o código", async ({ page }) => {
      await page.goto(post);
      await expect(
        juros(page).locator("..").locator("figcaption"),
      ).toBeVisible();
      expect(await copy(page, juros(page), lang)).toBe(
        "const obj = { a: 1 };\nconst outro = 2;",
      );
      // O aviso some e o botão volta ao normal.
      await expect(juros(page).getByRole("status")).toHaveText("");
    });

    test("copiar uma seleção à mão não leva o rótulo do botão", async ({
      page,
    }) => {
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(post);
      const block = juros(page);
      await expect(block.locator("button.copy-code")).toBeVisible();
      await block.evaluate((pre) => getSelection()!.selectAllChildren(pre));
      await page.keyboard.press("ControlOrMeta+c");
      const text = await page.evaluate(() => navigator.clipboard.readText());
      expect(text.trimEnd()).toBe("const obj = { a: 1 };\nconst outro = 2;");
    });

    test("um post sem JavaScript próprio também copia", async ({ page }) => {
      await page.goto(`/${lang}/posts/`);
      // Pela navegação do Astro, sem recarregar a página.
      await page.click(`a[href="/${lang}/posts/01-getting-started/"]`);
      await page.waitForURL(`/${lang}/posts/01-getting-started/`);
      await oneButtonPerBlock(page);
      // Um bloco sem título, com uma linha em branco no meio.
      const block = page.locator("article pre", { hasText: "const HOME" });
      expect(await copy(page, block, lang)).toBe(`// src/consts.ts

export const HOME: Metadata = {
  TITLE: "Home",
  DESCRIPTION: "Astro Nano is a minimal and lightweight blog and portfolio.",
};`);
      await expect(page.locator("[data-live]")).toHaveCount(0);
    });

    test("a cópia recusada não é anunciada", async ({ page }) => {
      await page.addInitScript(() => {
        navigator.clipboard.writeText = () => {
          document.body.dataset.refused = "";
          return Promise.reject(new DOMException("não", "NotAllowedError"));
        };
      });
      await page.goto(post);
      const button = juros(page).locator("button.copy-code");
      await button.click();
      await expect(page.locator("body[data-refused]")).toBeAttached();
      await expect(juros(page).getByRole("status")).toHaveText("");
      await expect(button).not.toHaveAttribute("data-copied");
    });

    test("o bloco tem números, destaque e cores dos dois temas", async ({
      page,
    }) => {
      const block = juros(page);
      const background = (locator: Locator) =>
        locator.evaluate((el) => getComputedStyle(el).backgroundColor);
      for (const [theme, color] of [
        ["light", "rgb(255, 255, 255)"],
        ["dark", "rgb(14, 22, 22)"],
      ] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(post);
        await expect(block).toHaveCSS("background-color", color);
        await expect(block.locator(".ln").first()).toHaveCSS(
          "user-select",
          "none",
        );
        const marked = await background(block.locator(".l.highlight"));
        expect(marked).not.toBe(
          await background(block.locator(".l:not(.highlight)")),
        );
      }
    });

    test("todo bloco tem uma barra com o título, a linguagem ou nada", async ({
      page,
    }) => {
      await page.goto(post);
      const top = async (locator: Locator) => (await locator.boundingBox())!.y;
      for (const [text, label] of [
        ["const longa", "\"ts\""],
        ["bloco sem linguagem", "\"\""],
      ]) {
        const block = blockOf(page, text);
        expect(await style(block, "content", "::before"), text).toBe(label);
        const bar = (await top(block.locator("code"))) - (await top(block));
        expect(bar, text).toBeGreaterThanOrEqual(40);
      }
      // Com título, a barra é ele, e não há uma segunda com a linguagem.
      for (const text of ["const outro", "const nome"]) {
        const block = blockOf(page, text);
        expect(await style(block, "content", "::before"), text).toBe("none");
        const figure = block.locator("..");
        await expect(figure.locator("figcaption")).toBeVisible();
        const bar = (await top(block)) - (await top(figure));
        expect(bar, text).toBeGreaterThanOrEqual(40);
      }
    });

    for (const width of [390, 1280]) {
      test(`a ${width}px o botão de copiar aparece e não cobre nada`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(post);
        await page.evaluate(() => document.fonts.ready);
        const [idle, done] =
          lang === "pt" ? ["copiar", "copiado"] : ["copy", "copied"];
        const blocks = page.locator("article pre.twinkleplop");
        await expect(blocks).toHaveCount(4);
        for (const block of await blocks.all()) {
          const button = block.locator("button.copy-code");
          await expect(button).toHaveText(idle);
          await expect(button).toHaveCSS("opacity", "1");
          expect(await covered(block)).toBe(0);
        }
        await page
          .context()
          .grantPermissions(["clipboard-read", "clipboard-write"]);
        const button = blockOf(page, "const nome").locator("button.copy-code");
        await page.clock.install();
        await button.click();
        await expect(button).toHaveText(done);
        expect(await covered(blockOf(page, "const nome"))).toBe(0);
        await page.clock.runFor(1900);
        await expect(button).toHaveText(done);
        await page.clock.runFor(200);
        await expect(button).toHaveText(idle);
      });
    }

    test("os números de linha somem no celular", async ({ page }) => {
      await page.goto(post);
      const number = juros(page).locator(".ln").first();
      await expect(number).toBeVisible();
      await page.setViewportSize({ width: 390, height: 800 });
      await expect(number).toBeHidden();
    });

    test("o código que rola recebe foco pelo teclado", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 800 });
      await page.goto(post);
      const code = blockOf(page, "const longa").locator("code");
      expect(
        await code.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeGreaterThan(0);
      await expect(code).toHaveJSProperty("tabIndex", 0);
      // O atributo é posto mesmo: não basta o foco automático do Chromium.
      await expect(code).toHaveAttribute("tabindex", "0");
    });

    for (const { theme, ink, soft, link } of themes) {
      test(`no tema ${theme} o código tem quatro papéis de cor`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(post);
        const code = blockOf(page, "const nome").locator("code");
        const keyword = code.locator(".keyword").first();
        await expect(keyword).toHaveCSS("color", link);
        await expect(keyword).toHaveCSS("font-weight", "700");
        await expect(code.locator(".string").first()).toHaveCSS("color", link);
        await expect(code.locator(".comment").first()).toHaveCSS("color", soft);
        await expect(code.getByText("nome", { exact: true })).toHaveCSS(
          "color",
          ink,
        );
        await expect(code.locator(".punctuation").first()).toHaveCSS(
          "color",
          ink,
        );
      });
    }

    test("a tabela larga rola dentro dela mesma", async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(post);
      await page.evaluate(() => document.fonts.ready);
      const table = page.locator("article table", { hasText: "Coluna-um" });
      const hidden = await table.evaluate((el) => {
        el.scrollLeft = 10_000;
        return el.scrollLeft;
      });
      expect(hidden).toBeGreaterThan(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(360);
      await expect(table).toHaveCSS("border-top-width", "2px");
      const head = table.locator("th").first();
      await expect(head).toHaveCSS("background-color", accent);
      await expect(head).toHaveCSS("color", black);
    });

    test("o texto tem 16px em linhas de 26px", async ({ page }) => {
      await page.goto(post);
      const paragraph = page.locator("article p").first();
      await expect(paragraph).toHaveCSS("font-size", "16px");
      await expect(paragraph).toHaveCSS("line-height", "26px");
      const image = page.locator("article img[alt=Chart]");
      await expect(image).toHaveCSS("border-top-width", "0px");
      // Um # no texto tem a cara do título da página.
      const title = page.locator("main h1:not(article h1)");
      const heading = page.locator("article h1");
      for (const property of [
        "font-family",
        "font-size",
        "font-weight",
        "line-height",
        "color",
      ]) {
        expect(await style(heading, property), property).toBe(
          await style(title, property),
        );
      }
      await expect(page.locator("article h2").first()).toHaveCSS(
        "font-size",
        "20px",
      );
      await expect(page.locator("article h3")).toHaveCSS("font-size", "16px");
    });

    test("citação, código na frase, lista e link têm o visual do site", async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(post);
      const link = "rgb(90, 47, 214)";
      const quote = page.locator("article blockquote");
      await expect(quote.locator("p")).toHaveCount(2);
      await expect(quote).toHaveCSS("font-weight", "700");
      await expect(quote).toHaveCSS("font-style", "normal");
      await expect(quote).toHaveCSS("border-left-width", "0px");
      expect(await style(quote, "content", "::before")).toBe("\">\"");
      expect(await style(quote, "color", "::before")).toBe(link);
      // Sem as aspas do Tailwind Typography nos parágrafos.
      for (const paragraph of await quote.locator("p").all()) {
        expect(await style(paragraph, "content", "::before")).toBe("none");
        expect(await style(paragraph, "content", "::after")).toBe("none");
      }

      const code = page.locator("article p code");
      expect(await style(code, "content", "::before")).toBe("none");
      await expect(code).toHaveCSS("border-top-width", "0px");
      await expect(code).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

      const item = page.locator("article li", { hasText: "primeiro" });
      expect(await style(item, "color", "::marker")).toBe(link);

      const anchor = page.getByRole("link", { name: "um link" });
      await expect(anchor).toHaveCSS("text-decoration-color", accent);
      await expect(anchor).toHaveCSS("text-decoration-thickness", "2px");
      await anchor.hover();
      await expect(anchor).toHaveCSS("background-color", accent);
      await expect(anchor).toHaveCSS("color", black);
    });

    test("em 390 px a linha longa rola dentro do bloco", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 800 });
      await page.goto(post);
      const block = page.locator("article pre", { hasText: "const longa" });
      const button = block.locator("button.copy-code");
      const before = await button.boundingBox();
      const scrolled = await block.locator("code").evaluate((code) => {
        code.scrollLeft = 10_000;
        return code.scrollLeft;
      });
      expect(scrolled).toBeGreaterThan(0);
      // O botão não rola junto com o código.
      expect(await button.boundingBox()).toEqual(before);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(390);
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

    // No dev, o índice servido é o do último build.
    test("a busca encontra o post", async ({ page }) => {
      await page.goto(`/${lang}/search/`);
      await page.locator(".search-container input").fill(`quokka${lang}`);
      await expect(
        page.locator(`.search-container a[href="${post}"]`),
      ).toBeVisible();
    });
  });
}

// Os blocos dos projetos são do Expressive Code: a mesma caixa dos posts.
const soma = [
  "// Soma duas parcelas.",
  "const total = soma(1, \"dois\");",
  "",
  "export function soma(a: number, b: string) {",
  "  return `${a} e ${b}, numa linha comprida o bastante para rolar para o lado`;",
  "}",
].join("\n");

// Um bloco do projeto, pela ordem em que está no fixture.
function figures(page: Page) {
  const all = page.locator("article .expressive-code figure");
  return {
    titled: all.nth(0),
    untitled: all.nth(1),
    terminal: all.nth(2),
    output: all.nth(3),
    marked: all.nth(4),
    changed: all.nth(5),
    diff: all.nth(6),
  };
}

for (const lang of ["en", "pt"] as const) {
  const project = `/${lang}/projects/project-1/`;

  test.describe(`${lang}: blocos de código do projeto`, () => {
    for (const { theme, ink, soft, link } of themes) {
      test(`a caixa e as quatro cores no tema ${theme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(project);
        const strong = theme === "light" ? black : "rgb(255, 255, 255)";
        const box =
          theme === "light" ? "rgb(255, 255, 255)" : "rgb(14, 22, 22)";
        for (const figure of Object.values(figures(page))) {
          await expect(figure).toHaveCSS("border-top-width", "2px");
          await expect(figure).toHaveCSS("border-top-style", "solid");
          await expect(figure).toHaveCSS("border-top-color", strong);
          await expect(figure).toHaveCSS("border-radius", "0px");
          await expect(figure).toHaveCSS(
            "box-shadow",
            `${accent} 5px 5px 0px 0px`,
          );
          await expect(figure).toHaveCSS("background-color", box);
          const pre = figure.locator("pre").first();
          await expect(pre).toHaveCSS("background-color", box);
          await expect(pre).toHaveCSS("border-top-width", "0px");
          await expect(pre).toHaveCSS("border-radius", "0px");
          const code = figure.locator("code");
          await expect(code).toHaveCSS("font-family", /^"?Commit Mono/);
          await expect(code).toHaveCSS("font-size", "14px");
        }
        const word = (text: string) =>
          figures(page).titled.locator(".code span", { hasText: text }).first();
        await expect(word("const")).toHaveCSS("color", link);
        await expect(word("const")).toHaveCSS("font-weight", "700");
        await expect(word("dois")).toHaveCSS("color", link);
        await expect(word("dois")).toHaveCSS("font-weight", "400");
        await expect(word("Soma duas")).toHaveCSS("color", soft);
        await expect(word("total")).toHaveCSS("color", ink);
        await expect(word("soma(")).toHaveCSS("color", ink);

        const output = figures(page).output.locator("pre.output");
        await expect(output).toHaveText("quokka");
        await expect(output).toHaveCSS("background-color", box);
        await expect(output).toHaveCSS("color", ink);
        await expect(output).toHaveCSS("border-top-style", "dashed");
      });
    }

    for (const { theme, ink, soft } of themes) {
      test(`linhas marcadas, inseridas e apagadas no tema ${theme}`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(project);
        const { marked, changed, diff } = figures(page);
        const purple = "color(srgb 0.607843 0.482353 1 / 0.24)";
        const line = (figure: Locator, text: string) =>
          figure.locator(".ec-line", { hasText: text });
        const plain = line(marked, "um = 1");
        await expect(plain).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        // A linha entre os números e o código segue igual na linha marcada.
        const rule = await style(plain.locator(".code"), "border-left-color");

        for (const [figure, text, sign] of [
          [marked, "marcada", "\" \""],
          [changed, "antes", "\"-\""],
          [changed, "depois", "\"+\""],
          [diff, "velho", "\"-\""],
          [diff, "novo", "\"+\""],
        ] as const) {
          const marker = line(figure, text);
          const code = marker.locator(".code");
          await expect(marker).toHaveCSS("background-color", purple);
          await expect(marker.locator(".ln")).toHaveCSS("color", soft);
          await expect(code).toHaveCSS("border-left-width", "1px");
          await expect(code).toHaveCSS("border-left-color", rule);
          expect(await style(code, "content", "::before"), text).toBe(sign);
          expect(await style(code, "color", "::before"), text).toBe(ink);
        }
      });
    }

    test("no celular a linha marcada não tem traço na borda", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 800 });
      await page.goto(project);
      await expect(
        figures(page).marked.locator(".ec-line.mark .code"),
      ).toHaveCSS("border-left-width", "0px");
    });

    test("a barra traz o título ou a linguagem, sem bolinhas", async ({
      page,
    }) => {
      await page.goto(project);
      const { titled, untitled, terminal } = figures(page);
      for (const [figure, label] of [
        [titled, "soma.ts"],
        [untitled, "ts"],
        [terminal, "bash"],
      ] as const) {
        const bar = figure.locator("figcaption");
        await expect(bar).toBeVisible();
        await expect(bar.locator(".title")).toHaveText(label);
        await expect(bar).toHaveCSS("border-bottom-width", "2px");
      }
      expect(
        await style(terminal.locator("figcaption"), "display", "::before"),
      ).toBe("none");
      // O nome que só o leitor de tela lê.
      await expect(terminal.locator("figcaption .sr-only")).toHaveText(
        lang === "pt" ? "Janela de terminal" : "Terminal window",
      );
    });

    for (const width of [390, 1280]) {
      test(`o botão fica à vista na barra, fora do código, a ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(project);
        for (const figure of Object.values(figures(page))) {
          const button = figure.getByRole("button", {
            name: labels[lang].copy,
          });
          await expect(button).toHaveCSS("opacity", "1");
          await expect(button).toHaveText(lang === "pt" ? "copiar" : "copy", {
            useInnerText: true,
          });
          const bar = (await figure.locator("figcaption").boundingBox())!;
          const box = (await button.boundingBox())!;
          const all = (await figure.boundingBox())!;
          expect(box.y).toBeGreaterThanOrEqual(bar.y);
          expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
          expect(box.x + box.width).toBeCloseTo(all.x + all.width - 2, 0);
        }
      });
    }

    test("os números de linha somem abaixo de 640px", async ({ page }) => {
      await page.goto(project);
      const number = figures(page).titled.locator(".ln").first();
      await expect(number).toBeVisible();
      await page.setViewportSize({ width: 390, height: 800 });
      await expect(number).toBeHidden();
      // Nem a linha que separava os números do código.
      await expect(
        figures(page).titled.locator(".ec-line .code").first(),
      ).toHaveCSS("border-left-width", "0px");
    });

    test("o botão copia o código exato e diz que copiou", async ({ page }) => {
      await page.goto(project);
      const { titled, terminal } = figures(page);
      expect(await copy(page, titled, lang)).toBe(soma);
      const button = titled.getByRole("button", { name: labels[lang].copy });
      await expect(button).toHaveText(lang === "pt" ? "copiado" : "copied", {
        useInnerText: true,
      });
      // O aviso some e o botão volta ao normal.
      await expect(titled.getByRole("status")).toHaveText("");
      await expect(button).toHaveText(lang === "pt" ? "copiar" : "copy", {
        useInnerText: true,
      });
      expect(await copy(page, terminal, lang)).toBe(
        "# Instala as dependências.\nbun install",
      );
    });

    test("uma seleção à mão não leva o rótulo do botão", async ({ page }) => {
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(project);
      await figures(page).untitled.evaluate((figure) =>
        getSelection()!.selectAllChildren(figure),
      );
      await page.keyboard.press("ControlOrMeta+c");
      const text = await page.evaluate(() => navigator.clipboard.readText());
      expect(text).toContain("const semTitulo = true;");
      expect(text).not.toContain(lang === "pt" ? "copiar" : "copy");
    });
  });
}

for (const lang of ["en", "pt"] as const) {
  for (const path of ["posts/02-texto/", "projects/project-1/"]) {
    test(`/${lang}/${path}: endereço e código compridos quebram na coluna`, async ({
      page,
    }) => {
      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${lang}/${path}`);
        await page.evaluate(() => document.fonts.ready);
        // O fixture tem os dois.
        await expect(
          page.locator("article li", { hasText: "endereco-comprido" }),
        ).toBeVisible();
        await expect(
          page.locator("article code", { hasText: "codigoComprido" }),
        ).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `${width}px`,
        ).toBeLessThanOrEqual(width);
      }
    });
  }
}

// O índice que o build gravou: o que a busca de um idioma conhece.
async function indexed(request: APIRequestContext, lang: string) {
  const response = await request.get(`/search/${lang}.json`);
  expect(response.status()).toBe(200);
  return (await response.json()) as {
    url: string;
    title: string;
    description: string;
    text: string;
  }[];
}

for (const lang of ["en", "pt"] as const) {
  test.describe(`${lang}: o índice da busca`, () => {
    test.skip(process.env.E2E_SERVER === "dev", "o índice só existe no build");

    test("o código do projeto entra sem rótulos nem números", async ({
      page,
      request,
    }) => {
      const url = `/${lang}/projects/project-1/`;
      const project = (await indexed(request, lang)).find(
        (r) => r.url === url,
      )!;
      expect(project.text).toContain("const semTitulo = true;");
      expect(project.text).toContain("bun install");
      await page.goto(`/${lang}/search/`);
      await page.locator(".search-container input").fill("semTitulo");
      const card = page.locator(`.search-container a[href="${url}"]`);
      await expect(card.locator("mark").first()).toBeVisible();
      for (const text of [project.text, await card.innerText()]) {
        expect(text).not.toMatch(
          /copiar|copiado|\bcopy\b|copied|Copiar código|Copy code/i,
        );
        expect(text).not.toMatch(/Janela de terminal|Terminal window/);
        expect(text).not.toMatch(/\d\s*(const|export|return)\b/);
      }
    });

    test("o post começa pelo próprio texto, sem o que é da página", async ({
      request,
    }) => {
      const url = `/${lang}/posts/02-texto/`;
      const post = (await indexed(request, lang)).find((r) => r.url === url)!;
      // O título continua pesquisável, à parte.
      expect(post.title).toBe("Texto");
      expect(post.text).toMatch(new RegExp(`^${lang.toUpperCase()} Text with`));
      expect(post.text).not.toMatch(/Voltar|\bBack\b|min\. |2024|©|tpougy/);
    });

    test("só posts e projetos são resultados", async ({ request }) => {
      const urls = (await indexed(request, lang)).map((r) => r.url);
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) {
        expect(url).toMatch(new RegExp(`^/${lang}/(posts|projects)/[^/]+/$`));
      }
    });
  });
}

// Rascunhos. Os fixtures vêm de uma pasta local, onde o autor os vê; com
// E2E_DRAFTS=hidden o dist/ é o de produção, que não os publica.
const production = process.env.E2E_DRAFTS === "hidden";

// Os arquivos do dist/ com o texto no nome ou no conteúdo.
function published(text: string) {
  return (readdirSync("dist", { recursive: true }) as string[]).filter(
    (name) => {
      const path = join("dist", name);
      if (name.includes(text)) return true;
      return statSync(path).isFile() && readFileSync(path).includes(text);
    },
  );
}

// Quantos cartões a busca mostra, já terminada.
async function searchCount(page: Page, lang: string, text: string) {
  await page.goto(`/${lang}/search/`);
  await page.locator(".search-container input").fill(text);
  await expect(page.locator(`.search-container [role="status"]`)).toHaveText(
    /result/i,
  );
  return page.locator(".search-container a[href]").count();
}

for (const lang of ["en", "pt"] as const) {
  const drafts = [
    {
      url: `/${lang}/posts/06-rascunho/`,
      list: `/${lang}/posts/`,
      marker: `rascunhopost${lang}`,
    },
    {
      url: `/${lang}/projects/project-2/`,
      list: `/${lang}/projects/`,
      marker: `rascunhoprojeto${lang}`,
    },
  ];
  const image = `/${lang}/open-graph/06-rascunho.png`;

  test.describe(`${lang}: rascunhos`, () => {
    test.skip(minimal, "o bastante uma vez, com o conteúdo completo");

    test("o seletor de idioma não leva a uma página que não há", async ({
      page,
    }) => {
      const other = lang === "en" ? "pt" : "en";
      // Publicado num idioma, rascunho no outro.
      const half = `/pt/posts/08-meio-rascunho/`;
      const picker = page.locator("header nav a").first();
      if (lang === "pt") {
        await page.goto(half);
        await expect(picker).toHaveAttribute(
          "href",
          production ? "/en/" : "/en/posts/08-meio-rascunho/",
        );
      }
      // Sem par: um post só em português e um projeto só em inglês.
      const alone =
        lang === "pt" ? "/pt/posts/07-so-pt/" : "/en/projects/project-3/";
      await page.goto(alone);
      await expect(picker).toHaveText(other);
      await expect(picker).toHaveAttribute("href", `/${other}/`);
      await picker.click();
      await expect(page).toHaveURL(`/${other}/`);
      await expect(page.locator("html")).toHaveAttribute("lang", other);
      // Com par, continua na mesma página.
      await page.goto(`/${lang}/posts/02-texto/`);
      await expect(picker).toHaveAttribute("href", `/${other}/posts/02-texto/`);
    });

    test("ficam fora das listas e do RSS", async ({ request }) => {
      for (const { url, list } of drafts) {
        for (const path of [list, `/${lang}/`, "/rss.xml"]) {
          const text = await (await request.get(path)).text();
          expect(text, `${url} em ${path}`).not.toContain(url);
        }
      }
    });

    test("o autor vê a página e a imagem", async ({ page, request }) => {
      test.skip(production);
      for (const { url, marker } of drafts) {
        expect((await page.goto(url))?.status(), url).toBe(200);
        await expect(page.locator("article")).toContainText(marker);
      }
      expect((await request.get(image)).status()).toBe(200);
    });

    test("no build do autor entram no sitemap e na busca", async ({
      page,
      request,
    }) => {
      test.skip(production || process.env.E2E_SERVER === "dev");
      const sitemap = await (await request.get("/sitemap-0.xml")).text();
      for (const { url, marker } of drafts) {
        expect(sitemap).toContain(url);
        expect(await searchCount(page, lang, marker), marker).toBeGreaterThan(
          0,
        );
      }
    });

    test("não são publicados em produção", async ({ page, request }) => {
      test.skip(!production);
      const sitemap = await (await request.get("/sitemap-0.xml")).text();
      for (const { url, marker } of drafts) {
        expect((await request.get(url)).status(), url).toBe(404);
        expect(sitemap).not.toContain(url);
        expect(await searchCount(page, lang, marker), marker).toBe(0);
        // Nem o texto num arquivo qualquer, como o JavaScript de um post.
        expect(published(marker), marker).toEqual([]);
      }
      expect((await request.get(image)).status()).toBe(404);
      // O que está publicado continua lá.
      expect((await request.get(`/${lang}/posts/02-texto/`)).status()).toBe(
        200,
      );
    });
  });
}

test("a página inicial esconde a seção vazia", async ({ page }) => {
  test.skip(!minimal, "o conteúdo mínimo não tem projetos em inglês");
  for (const lang of ["en", "pt"]) {
    await page.goto(`/${lang}/`);
    await expect(page.locator(`main a[href="/${lang}/posts"]`)).toHaveCount(1);
    await expect(page.locator(`main a[href="/${lang}/projects"]`)).toHaveCount(
      lang === "pt" ? 1 : 0,
    );
  }
});

test("seção vazia: a lista avisa que não há nada", async ({ page }) => {
  test.skip(!minimal, "o conteúdo mínimo não tem projetos em inglês");
  const empty = page
    .locator("main")
    .getByText(/Nada por aqui ainda|Nothing here yet/);
  await page.goto("/en/projects/");
  await expect(page.locator("h1")).toBeVisible();
  await expect(empty).toHaveText("Nothing here yet");
  for (const path of ["/pt/projects/", "/pt/posts/", "/en/posts/"]) {
    await page.goto(path);
    await expect(empty).toHaveCount(0);
  }
});

for (const lang of ["en", "pt"]) {
  test(`${lang}: a lista se chama Posts no menu, na página e na aba`, async ({
    page,
  }) => {
    await page.goto(`/${lang}/posts/`);
    await expect(page.locator(`header a[href="/${lang}/posts/"]`)).toHaveText(
      "posts",
    );
    await expect(page.locator("h1")).toHaveText("Posts");
    await expect(page).toHaveTitle(/^Posts \|/);
  });
}
