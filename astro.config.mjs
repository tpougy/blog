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
      plugins: [pluginLineNumbers(), pluginCodeOutput()],
      themes: ["dracula", "github-light"],
      themeCssSelector: (theme) => `[data-theme='${theme.type}']`,
    }),
    pluginLineNumbers(),
    mdx(),
    sitemap(),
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
      indexConfig: { excludeSelectors: ["pre.twinkleplop .ln"] },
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
