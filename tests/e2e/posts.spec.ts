// Precisa do conteúdo de tests/fixtures: rode com `bun run test:content`.
import { expect, test } from "./test";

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
      await expect(page.locator("[data-live]")).toHaveCount(0);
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
