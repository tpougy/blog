import { parseFrontmatter } from "@astrojs/markdown-remark";
import { enhancedImages } from "@sveltejs/enhanced-img";
import type { AstroIntegration } from "astro";
import { mdsvex } from "mdsvex";
import closedBlocks from "./closed-blocks.ts";

// Posts em .svx: o frontmatter vai para a coleção e o corpo é compilado pelo
// mdsvex como um componente Svelte (ver PostBody.astro).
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
        options.updateConfig({
          vite: {
            plugins: [
              closedBlocks(),
              enhancedImages(),
              mdsvex({
                extensions: [".svx"],
                heading_ids: true,
                highlight: { line_numbers: true },
                components: ["./src/mdsvex/elements.js"],
              }),
            ],
          },
        });
      },
      // Em dev, o import.meta.glob do PostBody fica desatualizado quando um post
      // é criado ou apagado.
      "astro:server:setup": ({ server }) => {
        const refresh = (file: string) => {
          if (!file.endsWith(".svx")) return;
          for (const environment of Object.values(server.environments)) {
            environment.moduleGraph.invalidateAll();
          }
        };
        server.watcher.on("add", refresh).on("unlink", refresh);
      },
    },
  };
}
