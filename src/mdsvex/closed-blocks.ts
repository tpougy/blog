import { parse_markdown_svelte } from "@mdsvex/parse";
import type { Plugin } from "vite";

// O mdsvex fecha sozinho um {#if}, {#each} etc. esquecido aberto e publica o
// post assim mesmo. Aqui isso vira erro de build.
function findOpenBlock(markdown: string) {
  const { nodes, source } = parse_markdown_svelte(markdown);
  for (let i = 0; i < nodes.size; i++) {
    const { kind, start, end } = nodes.get_node(i);
    if (kind !== "svelte_block") continue;
    const block = source.slice(start, end).trimEnd();
    const name = /^\{\s*#(\w+)/.exec(block)?.[1];
    if (name && !new RegExp(`\\{\\s*/${name}\\s*\\}$`).test(block)) {
      return { name, line: source.slice(0, start).split("\n").length };
    }
  }
}

export default function closedBlocks(): Plugin {
  return {
    name: "mdsvex-closed-blocks",
    // Precisa ver o .svx antes de o mdsvex compilar: ele também usa order "pre",
    // então este plugin vem antes dele na lista.
    enforce: "pre",
    transform: {
      order: "pre",
      handler(code, id) {
        if (!id.endsWith(".svx")) return;
        const open = findOpenBlock(code);
        if (open) {
          this.error(
            `${id}:${open.line}: bloco {#${open.name}} sem {/${open.name}}`,
          );
        }
      },
    },
  };
}
