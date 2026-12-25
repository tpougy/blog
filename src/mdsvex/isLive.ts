import { parse_markdown_svelte } from "@mdsvex/parse";

const DIRECTIVES = new Set([
  "directive_container", // :::nome
  "directive_leaf", // ::nome
  "directive_inline", // :nome[texto]
]);

// Um post é interativo, e por isso hidratado no navegador, em dois casos:
// - o corpo do .svx tem um <script> de instância (o <script module> roda só uma
//   vez e não dá estado ao post);
// - usa uma diretiva, que é um componente do conteúdo sem import: sem hidratar,
//   um botão dele não faria nada.
// Um elemento trocado por componente (elements.js, como o blockquote) não torna
// o post interativo sozinho.
export function isLive(source: string): boolean {
  // Quem diz o que é código, comentário, diretiva ou script é o mesmo parser do
  // mdsvex. Ele só trata como script do post o <script> solto no primeiro nível
  // (filho da raiz, o nó 0).
  const { nodes } = parse_markdown_svelte(source);
  return Array.from({ length: nodes.size }, (_, i) => nodes.get_node(i)).some(
    ({ kind, parent, metadata }) =>
      DIRECTIVES.has(kind) ||
      (kind === "html" &&
        parent === 0 &&
        metadata.tag === "script" &&
        !("module" in (metadata.attributes ?? {})) &&
        metadata.attributes?.context !== "module"),
  );
}
