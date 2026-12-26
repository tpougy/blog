import { defineConfig } from "astro/config";
import { unified } from "@astrojs/markdown-remark";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import icon from "astro-icon";
import svelte from "@astrojs/svelte";
import { astroExpressiveCode } from "astro-expressive-code";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import pagefind from "astro-pagefind";
import { pluginCodeOutput } from "@fujocoded/expressive-code-output";
import react from "@astrojs/react";
import mdsvexPosts from "./src/mdsvex/integration.ts";
import rehypeThemeImages from "./src/plugins/rehype-theme-images.ts";
import { codeStyles, codeThemes } from "./src/lib/codeTheme.ts";
import { codeBar } from "./src/plugins/ec-code-bar.ts";
import localized404 from "./src/plugins/localized-404.ts";
import searchIndex from "./src/search/integration.ts";
export default defineConfig({
  site: process.env.SITE_URL ?? "https://blog.tpou.gy",
  // O padrão do Astro 7 ("jsx") engole espaços entre elementos; `true` mantém
  // o comportamento do Astro 5.
  compressHTML: true,
  markdown: {
    processor: unified({ rehypePlugins: [rehypeThemeImages] }),
  },
  integrations: [
    astroExpressiveCode({
      plugins: [pluginLineNumbers(), pluginCodeOutput(), codeBar()],
      themes: codeThemes,
      styleOverrides: codeStyles,
      // Os temas já têm o contraste certo: o ajuste automático trocaria as cores.
      minSyntaxHighlightingColorContrast: 0,
      // O idioma é o da pasta do projeto (projects/pt/...).
      getBlockLocale: ({ file }) =>
        /[\\/]projects[\\/]pt[\\/]/.test(file.path) ? "pt" : "en",
      // O botão copia o que está no bloco, como nos posts.
      frames: { removeCommentsWhenCopyingTerminalFrames: false },
      themeCssSelector: (theme) => `[data-theme='${theme.type}']`,
    }),
    pluginLineNumbers(),
    mdx(),
    sitemap({ filter: (page) => !page.endsWith("/404/") }),
    // Antes do pagefind, que lê o dist/ pronto.
    localized404(),
    searchIndex(),
    svelte({ extensions: [".svelte", ".svx"] }),
    mdsvexPosts(),
    icon({
      include: {
        lineMd: ["search", "github"],
        iconoir: ["language", "github"],
      },
    }),
    react(),
    // O mesmo que o pagefind.yml faz para o `bun pagefind` do build.sh: sem
    // isto, o índice gerado aqui sobraria no dist/ com os números de linha.
    pagefind({
      indexConfig: {
        excludeSelectors: [
          "pre.twinkleplop .ln",
          ".expressive-code .copy",
          ".expressive-code .gutter",
          ".expressive-code .sr-only",
        ],
      },
    }),
  ],
  vite: {
    plugins: [],
    build: {
      rollupOptions: {
        external: ["/pagefind/pagefind.js?url"],
      },
    },
  },
  output: "static",
});
