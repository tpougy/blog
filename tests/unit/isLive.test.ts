import { expect, test } from "bun:test";
import { isLive } from "../../src/mdsvex/isLive.ts";

test("texto puro não é interativo", () => {
  expect(isLive("texto")).toBe(false);
});

test("um <script> de instância torna o post interativo", () => {
  expect(isLive("<script lang=\"ts\">\nlet a = $state(1);\n</script>")).toBe(
    true,
  );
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
