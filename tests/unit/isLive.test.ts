import { expect, test } from "bun:test";
import { isLive } from "../../src/mdsvex/isLive.ts";

test("texto puro não é interativo", () => {
  expect(isLive("texto")).toBe(false);
});

test("um <script> de instância torna o post interativo", () => {
  expect(isLive(`<script lang="ts">\nlet a = $state(1);\n</script>`)).toBe(
    true,
  );
});

// É o que o README do conteúdo manda pôr num post só com onclick.
test("um <script> vazio basta", () => {
  expect(isLive("<script></script>\n\n<button onclick={f}>x</button>")).toBe(
    true,
  );
  expect(isLive("<button onclick={f}>x</button>")).toBe(false);
});

test("só <script module> não torna o post interativo", () => {
  expect(isLive("<script module>\nexport const a = 1;\n</script>")).toBe(false);
});

test("<script> em código não conta", () => {
  expect(isLive("```html\n<script>\n```")).toBe(false);
  expect(isLive("~~~~html\n```\n<script>\n```\n~~~~")).toBe(false);
  expect(isLive("- item\n\n  ```html\n  <script>\n  ```")).toBe(false);
  expect(isLive("> ```html\n> <script>\n> ```")).toBe(false);
  expect(isLive("use `<script>` aqui")).toBe(false);
  expect(isLive("use `` ` <script> `` aqui")).toBe(false);
});

test("um <script> depois de código conta", () => {
  expect(isLive("```js\n1\n```\n\nuse `x`\n\n<script>\n</script>")).toBe(true);
});

test("<script> comentado não conta", () => {
  expect(isLive("<!--\n<script>\n</script>\n-->")).toBe(false);
});

const SCRIPT = "<script>\nlet a;\n</script>";

test("uma cerca aberta na linha do marcador de lista continua sendo código", () => {
  expect(isLive("- ```html\n  <script>\n  ```")).toBe(false);
  expect(isLive(`- \`\`\`html\n  x\n  \`\`\`\n\n${SCRIPT}`)).toBe(true);
});

// Diferente do CommonMark, o mdsvex lê ```a``` no começo da linha como abertura
// de cerca: o resto do post, <script> incluído, é publicado como código.
test("três crases seguem a leitura do mdsvex", () => {
  expect(isLive(`\`\`\`a\`\`\` text\n\n${SCRIPT}`)).toBe(false);
  expect(isLive(`x \`\`\`a\`\`\` text\n\n${SCRIPT}`)).toBe(true);
});

test("finais de linha CRLF", () => {
  expect(isLive("```html\r\n<script>\r\n```\r\n")).toBe(false);
  expect(isLive(SCRIPT.replaceAll("\n", "\r\n"))).toBe(true);
});

test("o que faz um script de módulo é o atributo, não a palavra", () => {
  expect(isLive(`<script lang="ts" data-x="module">\n</script>`)).toBe(true);
  expect(isLive(`<script context="module">\n</script>`)).toBe(false);
  expect(isLive(`<script lang="ts" module>\n</script>`)).toBe(false);
  expect(isLive(`<script module>\n</script>\n\n${SCRIPT}`)).toBe(true);
});

// O mdsvex só transforma em script do post o <script> solto no primeiro nível.
test("um <script> dentro de outro elemento não dá estado ao post", () => {
  expect(isLive(`<div>\n${SCRIPT}\n</div>`)).toBe(false);
  expect(isLive(`<svelte:head>\n${SCRIPT}\n</svelte:head>`)).toBe(false);
  expect(isLive(`> <script>\n> </script>`)).toBe(false);
});

// Um bloco ou elemento de diretiva é um componente do conteúdo, usado sem
// import: sem hidratar, um botão dele não faria nada.
test.each([
  ["contêiner", ":::nota\ntexto\n:::"],
  ["contêiner com rótulo", ":::nota[Oi]\ntexto\n:::"],
  ["folha", "::toc"],
  ["folha em uma lista", "- ::toc"],
  ["em linha", "um :abbr[x] no texto"],
  ["contêiner dentro de {#if}", "{#if true}\n\n:::nota\nx\n:::\n\n{/if}"],
])("uma diretiva torna o post interativo: %s", (_, source) => {
  expect(isLive(source)).toBe(true);
});

test.each([
  ["em cerca", "```md\n:::nota\n::toc\n:abbr[x]\n```"],
  ["em código de linha", "use `:::nota`, `::toc` e `:abbr[x]`"],
  ["em comentário", "<!--\n:::nota\nx\n:::\n-->"],
  ["dois-pontos na prosa", "nota: isto, às 10:30, a::b e std::vec"],
  ["endereço com porta", "veja http://exemplo.com:80/x :smile:"],
])("não é diretiva: %s", (_, source) => {
  expect(isLive(source)).toBe(false);
});
