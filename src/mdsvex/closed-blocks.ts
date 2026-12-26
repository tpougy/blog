import { parse_markdown_svelte } from "@mdsvex/parse";
import type { Plugin } from "vite";

// O mdsvex fecha sozinho um {#if}, {#each} etc. esquecido aberto e publica o
// post assim mesmo. Aqui isso vira erro de build. O {/...} que fecha um bloco
// fica fora dos ramos dele; num bloco aberto, o último ramo vai até o fim do
// bloco. Assim cada {/...} conta para um bloco só, e os que estão dentro de
// código ou comentário não contam.
function findOpenBlock(markdown: string) {
  const { nodes, source } = parse_markdown_svelte(markdown);
  const all = Array.from({ length: nodes.size }, (_, i) => nodes.get_node(i));
  const branches = all.filter((node) => node.kind === "svelte_branch");
  // Havendo mais de um, o mais interno (o último a começar) é o que faltou.
  const open = all.findLast(
    (block) =>
      block.kind === "svelte_block" &&
      branches.some(
        ({ start, end }) =>
          start >= block.start && start < block.end && end >= block.end,
      ),
  );
  if (!open) return;
  return {
    name: /^\{\s*#(\w+)/.exec(source.slice(open.start))?.[1],
    line: source.slice(0, open.start).split("\n").length,
  };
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
            `${id}:${open.line}: bloco {#${open.name}} sem {/${open.name}}` +
              // Um bloco escrito numa linha só o mdsvex também não compila.
              " (as tags de abertura e de fechamento precisam estar em linhas próprias)",
          );
        }
      },
    },
  };
}
