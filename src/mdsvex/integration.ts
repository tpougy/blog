import { parseFrontmatter } from "@astrojs/markdown-remark";
import { enhancedImages } from "@sveltejs/enhanced-img";
import type { AstroIntegration } from "astro";
import { fileURLToPath } from "node:url";
import { mdsvex } from "mdsvex";
import closedBlocks from "./closed-blocks.ts";
import { loadContentConfig } from "./contentConfig.ts";
import { resolveFromContent, sveltePackages } from "./contentPackages.ts";
import hideDrafts from "./hideDrafts.ts";

// Posts em .svx: o frontmatter vai para a coleção e o corpo é compilado pelo
// mdsvex como um componente Svelte (ver lib/renderPost.ts).
export default function mdsvexPosts(): AstroIntegration {
  return {
    name: "mdsvex-posts",
    hooks: {
      "astro:config:setup": (options) => {
        // addContentEntryType existe, mas não está nos tipos públicos do hook.
        const { addContentEntryType } = options as unknown as {
          addContentEntryType(type: {
            extensions: string[];
            getEntryInfo(file: { contents: string }): object;
          }): void;
        };
        addContentEntryType({
          extensions: [".svx"],
          getEntryInfo({ contents }) {
            const { frontmatter, content, rawFrontmatter } =
              parseFrontmatter(contents);
            return {
              data: frontmatter,
              body: content.trim(),
              slug: frontmatter.slug,
              rawData: rawFrontmatter,
            };
          },
        });
        const content = fileURLToPath(new URL("content/", options.config.root));
        const { plugins, components } = loadContentConfig(options.config.root);
        options.updateConfig({
          vite: {
            resolve: {
              // Componentes que os posts compartilham, no repositório de conteúdo.
              alias: {
                $components: `${content}components`,
              },
              // Um pacote do conteúdo tem a própria cópia do svelte em
              // content/node_modules: servidor e navegador usam só a do blog.
              dedupe: ["svelte"],
              noExternal: sveltePackages(content),
            },
            plugins: [
              closedBlocks(),
              hideDrafts(),
              resolveFromContent(content),
              enhancedImages(),
              mdsvex({
                extensions: [".svx"],
                heading_ids: true,
                highlight: { line_numbers: true },
                plugins,
                // Em conflito de elemento vale o último: o do conteúdo.
                components: ["./src/mdsvex/elements.js", ...components],
              }),
            ],
          },
        });
      },
      // Em dev, os import.meta.glob dos posts (lib/renderPost.ts e activate.ts) não
      // enxergam um post criado com o servidor aberto.
      "astro:server:setup": ({ server }) => {
        const refresh = (file: string) => {
          if (!file.endsWith(".svx")) return;
          for (const environment of Object.values(server.environments)) {
            environment.moduleGraph.invalidateAll();
          }
        };
        server.watcher.on("add", refresh);
      },
    },
  };
}
