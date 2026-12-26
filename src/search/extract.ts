// Tira de uma página pronta o que a busca indexa.
import { fromHtml } from "hast-util-from-html";
import type { Element, ElementContent, Root, RootContent } from "hast";
import type { SearchDoc } from "./engine.ts";

// Estes separam palavras. Os outros (b, em, span...) podem estar no meio de uma.
const BLOCKS = new Set(
  (
    "address article aside blockquote br caption dd details dialog div dl dt " +
    "fieldset figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main " +
    "nav ol p pre section summary table tbody td text tfoot th thead tr ul " +
    "svg img picture video iframe option label textarea select"
  ).split(" "),
);
const SKIPPED = new Set(["button", "script", "style"]);
// Números de linha e texto só para leitor de tela.
const SPLICED = ["ln", "sr-only"];

const classesOf = (node: Element) =>
  (node.properties.className as string[] | undefined) ?? [];

function find(
  node: Root | RootContent,
  wanted: (element: Element) => boolean,
): Element | undefined {
  if (node.type === "element" && wanted(node)) return node;
  if (!("children" in node)) return;
  for (const child of node.children) {
    const found = find(child, wanted);
    if (found) return found;
  }
}

function collect(
  node: ElementContent,
  out: string[],
  skip: Element | undefined,
  inExpressiveCode = false,
) {
  if (node.type === "text") out.push(node.value);
  if (node.type !== "element") return;
  const classes = classesOf(node);
  // Estes podem estar no meio de uma linha de código, que não podem partir.
  if (SPLICED.some((name) => classes.includes(name))) return;
  if (
    node === skip ||
    SKIPPED.has(node.tagName) ||
    node.properties.dataSearchIgnore !== undefined ||
    classes.includes("gutter") ||
    (inExpressiveCode && classes.includes("copy"))
  ) {
    // O que sai do meio não pode colar os vizinhos.
    out.push(" ");
    return;
  }
  // "l" é uma linha de código dos posts.
  const block =
    BLOCKS.has(node.tagName) ||
    (node.tagName === "span" && classes.includes("l"));
  const inside = inExpressiveCode || classes.includes("expressive-code");
  if (block) out.push(" ");
  for (const child of node.children) collect(child, out, skip, inside);
  if (block) out.push(" ");
}

// Sem hífens invisíveis, que partiriam a palavra, e com um espaço só.
const clean = (parts: string[]) =>
  parts
    .join("")
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();

function textOf(element: Element, skip?: Element) {
  const out: string[] = [];
  collect(element, out, skip);
  return clean(out);
}

/** `null` para páginas sem `data-search-body`, que não entram na busca. */
export function extractDoc(html: string, url: string): SearchDoc | null {
  const tree = fromHtml(html);
  const body = find(
    tree,
    (element) => element.properties.dataSearchBody !== undefined,
  );
  if (!body) return null;
  const heading = find(body, (element) => element.tagName === "h1");
  const meta = find(
    tree,
    (element) =>
      element.tagName === "meta" && element.properties.name === "description",
  );
  return {
    url,
    title: heading ? textOf(heading) : "",
    description: clean([String(meta?.properties.content ?? "")]),
    text: textOf(body, heading),
  };
}
