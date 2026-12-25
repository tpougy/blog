import { parse_markdown_svelte } from "@mdsvex/parse";

// Um post é interativo, e por isso hidratado no navegador, quando o corpo do
// .svx tem um <script> de instância. O <script module> roda só uma vez e não dá
// estado ao post.
export function isLive(source: string): boolean {
  // Quem diz o que é código, comentário ou script é o mesmo parser do mdsvex,
  // que só trata como script do post o <script> solto no primeiro nível (filho
  // da raiz, o nó 0).
  const { nodes } = parse_markdown_svelte(source);
  return Array.from({ length: nodes.size }, (_, i) => nodes.get_node(i)).some(
    ({ kind, parent, metadata }) =>
      kind === "html" &&
      parent === 0 &&
      metadata.tag === "script" &&
      !("module" in (metadata.attributes ?? {})) &&
      metadata.attributes?.context !== "module",
  );
}
