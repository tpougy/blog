import type { Page } from "@playwright/test";
import { expect, test } from "./test";

const root = (page: Page) => page.locator("html");

for (const lang of ["en", "pt"] as const) {
  const other = lang === "en" ? "pt" : "en";
  const post = `/${lang}/blog/01-getting-started/`;
  const routes = [
    `/${lang}/`,
    `/${lang}/blog/`,
    post,
    `/${lang}/projects/`,
    `/${lang}/projects/project-1/`,
  ];

  test.describe(lang, () => {
    for (const route of routes) {
      test(`${route} responde 200 no idioma certo`, async ({ page }) => {
        const response = await page.goto(route);
        expect(response?.status()).toBe(200);
        await expect(page.locator("html")).toHaveAttribute("lang", lang);

        const hrefs = await page
          .locator(`a[href^="/"]`)
          .evaluateAll((links) => links.map((a) => a.getAttribute("href")!));
        // O único link para o outro idioma é o seletor do cabeçalho.
        const picker = route.replace(`/${lang}/`, `/${other}/`);
        expect(hrefs).toContain(picker);
        const rest = hrefs.filter((href) => href !== picker);
        expect(rest.length).toBeGreaterThan(0);
        for (const href of rest) {
          expect(href).toMatch(new RegExp(`^/${lang}(/|$)`));
        }
      });
    }

    test("o post traz o texto do próprio idioma", async ({ page }) => {
      await page.goto(post);
      const article = page.locator("article");
      await expect(article).toContainText(
        `${lang.toUpperCase()} The basic configuration`,
      );
      await expect(article).not.toContainText(
        `${other.toUpperCase()} The basic configuration`,
      );
    });

    test("a busca encontra o post", async ({ page }) => {
      await page.goto(`/${lang}/search/`);
      await page.locator(".search-container input").fill("configuration");
      await expect(
        page.locator(`.search-container a[href="${post}"]`),
      ).toBeVisible();
    });

    test("completar uma palavra do post nunca perde o resultado", async ({
      page,
      request,
    }) => {
      const docs: { url: string; title: string; text: string }[] = await (
        await request.get(`/search/${lang}.json`)
      ).json();
      const { title, text } = docs.find((doc) => doc.url === post)!;
      const all = [
        ...new Set(
          `${title} ${text}`.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu),
        ),
      ];
      const step = Math.max(1, all.length / 40);
      const words = all.filter((_, i) => Math.floor(i % step) === 0);
      expect(words.length).toBeGreaterThan(10);

      const ready = page.waitForResponse(`**/search/${lang}.json`);
      await page.goto(`/${lang}/search/`);
      await ready;
      const input = page.locator(".search-container input");
      const card = page.locator(`.search-container a[href="${post}"]`);
      // O índice já chegou: o primeiro resultado mostra que foi montado.
      await input.fill(words[0]!);
      await expect(card).toHaveCount(1);
      for (const word of words) {
        await input.fill("");
        let typed = "";
        for (const letter of word) {
          await input.press(letter === " " ? "Space" : letter);
          typed += letter;
          // Sem esperar: a lista muda a cada tecla, e uma espera deixaria
          // passar o cartão que sobrou da anterior.
          expect(await card.count(), `${typed} (${word})`).toBe(1);
        }
      }
    });

    for (const [case_, pause] of [
      ["depois da pausa", 450],
      ["antes da pausa", 0],
    ] as const) {
      test(`voltar do post, aberto ${case_}, mantém a busca`, async ({
        page,
      }) => {
        await page.goto(`/${lang}/search/`);
        const input = page.locator(".search-container input");
        const card = page.locator(`.search-container a[href="${post}"]`);
        await input.fill("configuration");
        await expect(card).toBeVisible();
        await page.waitForTimeout(pause);
        // Sem recarregar: a troca é do ClientRouter.
        await page.evaluate(
          () => ((window as unknown as { mesmo: boolean }).mesmo = true),
        );
        await card.click();
        await expect(page).toHaveURL(post);
        await expect(page.locator("article")).toBeVisible();
        await expect(page.locator("html")).not.toHaveAttribute(
          "data-astro-transition",
        );
        await page.goBack();
        await expect(input).toHaveValue("configuration");
        await expect(card).toBeVisible();
        expect(new URL(page.url()).searchParams.get("q")).toBe("configuration");
        expect(
          await page.evaluate(
            () => (window as unknown as { mesmo: boolean }).mesmo,
          ),
        ).toBe(true);

        await expect(page.locator("html")).not.toHaveAttribute(
          "data-astro-transition",
        );
        await page.reload();
        await expect(input).toHaveValue("configuration");
        await expect(card).toBeVisible();
        await page.goForward();
        await expect(page).toHaveURL(post);
        await expect(page.locator("article")).toBeVisible();
      });
    }

    test("a imagem Open Graph do post existe", async ({ request }) => {
      const response = await request.get(
        `/${lang}/open-graph/01-getting-started.png`,
      );
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe("image/png");
    });

    test("o tema escolhido sobrevive à navegação", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`/${lang}/`);
      await expect(root(page)).toHaveAttribute("data-theme", "light");
      await page.getByRole("button", { name: "Dark theme" }).click();
      await expect(root(page)).toHaveAttribute("data-theme", "dark");

      // Conta as navegações do ClientRouter. A contagem se perde se a página
      // for recarregada por inteiro.
      await page.evaluate(() => {
        const w = window as unknown as { loads: number };
        w.loads = 0;
        document.addEventListener("astro:page-load", () => w.loads++);
      });
      const expectDarkAt = async (path: string, loads: number) => {
        await page.waitForFunction(
          (n) => (window as unknown as { loads: number }).loads === n,
          loads,
        );
        // O atributo sai quando a transição termina; navegar antes disso a
        // aborta e gera erro na página.
        await expect(root(page)).not.toHaveAttribute("data-astro-transition");
        await expect(page).toHaveURL(path);
        await expect(root(page)).toHaveAttribute("data-theme", "dark");
      };

      await page.locator(`header a[href="/${lang}/blog/"]`).click();
      await expectDarkAt(`/${lang}/blog/`, 1);
      await page.goBack();
      await expectDarkAt(`/${lang}/`, 2);
      await page.goForward();
      await expectDarkAt(`/${lang}/blog/`, 3);

      await page.getByRole("button", { name: "Light theme" }).click();
      await expect(root(page)).toHaveAttribute("data-theme", "light");
    });

    test("os comentários aparecem no post", async ({ page }) => {
      const listed = page.waitForResponse(/cusdis\.com\/api\/open\/comments/);
      await page.goto(post);
      await listed;
      await expect(page.locator(`input[name="nickname"]`)).toBeVisible();
      await expect(
        page.locator(`footer a[href="https://cusdis.com"]`),
      ).toBeVisible();
    });
  });
}

test("o RSS e o sitemap respondem", async ({ request }) => {
  for (const path of ["/rss.xml", "/sitemap-index.xml"]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
});

test("todo item do RSS aponta para uma página que existe", async ({
  request,
}) => {
  const feed = await (await request.get("/rss.xml")).text();
  const items = feed.match(/<item>[^]*?<\/item>/g) ?? [];
  expect(items.length).toBeGreaterThan(0);
  const tag = (item: string, name: string) =>
    item.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`))![1];

  const links = items.map((item) => tag(item, "link"));
  // O mesmo slug existe nos dois idiomas: cada item tem o seu link e o seu guid.
  expect(new Set(links).size).toBe(items.length);
  expect(new Set(items.map((item) => tag(item, "guid"))).size).toBe(
    items.length,
  );
  for (const link of links) {
    const { pathname } = new URL(link);
    expect(pathname).toMatch(/^\/(en|pt)\/(blog|projects)\/[^/]+\/$/);
    expect((await request.get(pathname)).status(), pathname).toBe(200);
  }
});

for (const { lang, file, home } of [
  { lang: "pt", file: "/404.html", home: "Ir para o início" },
  { lang: "en", file: "/en/404.html", home: "Go to the home page" },
]) {
  test.describe(`página 404 ${lang}`, () => {
    test("tem título, frase e os links do próprio idioma", async ({ page }) => {
      const response = await page.goto(file);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("main h1")).toHaveCount(1);
      await expect(page.locator("main p")).toHaveCount(1);
      const link = page.locator(`main a.box.press[href="/${lang}/"]`);
      await expect(link).toHaveText(home);
      await expect(
        page.locator(`main a.box.press[href="/${lang}/search/"]`),
      ).toBeVisible();
    });

    test("tem a cara do resto do site e cabe na tela", async ({ page }) => {
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(file);
        await expect(page.locator("main h1")).toHaveCSS(
          "font-family",
          /^"?Cooper\*/,
        );
        await expect(page.locator(`header a[aria-current]`)).toHaveCount(0);
        const scroll = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect(scroll, `${width}px`).toBeLessThanOrEqual(width);
      }
    });

    test("fica fora dos buscadores e da busca", async ({ page }) => {
      await page.goto(file);
      await expect(page.locator(`meta[name="robots"]`)).toHaveAttribute(
        "content",
        "noindex",
      );
      // Não há um endereço canônico para uma página que não existe.
      await expect(page.locator(`link[rel="canonical"]`)).toHaveCount(0);
      await expect(page.locator("[data-search-body]")).toHaveCount(0);
    });

    test("o seletor de idioma leva a uma página que existe", async ({
      page,
    }) => {
      await page.goto(file);
      const other = lang === "pt" ? "en" : "pt";
      const picker = page.locator("header nav a").first();
      await expect(picker).toHaveText(other);
      await expect(picker).toHaveAttribute("href", `/${other}/`);
    });
  });
}

test("um endereço inexistente responde com a página 404", async ({ page }) => {
  const response = await page.goto("/pt/nao-existe/");
  expect(response?.status()).toBe(404);
  await expect(page.locator(`meta[name="robots"]`)).toHaveAttribute(
    "content",
    "noindex",
  );
});

test("o sitemap não lista as páginas 404", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap-0.xml")).text();
  expect(sitemap).toContain("/pt/");
  expect(sitemap).not.toContain("404");
});

for (const lang of ["en", "pt"]) {
  test(`${lang}: o link do GitHub no rodapé é o do repositório do blog`, async ({
    page,
  }) => {
    await page.goto(`/${lang}/`);
    await expect(page.locator(`footer a[aria-label="GitHub"]`)).toHaveAttribute(
      "href",
      "https://github.com/tpougy/blog",
    );
  });
}
