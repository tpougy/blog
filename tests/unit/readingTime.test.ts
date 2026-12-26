import { expect, test } from "bun:test";
import { readingTime } from "../../src/lib/utils.ts";

test("o código de <script> e <style> não entra no tempo de leitura", () => {
  const words = "a ".repeat(2000);
  const oi = readingTime("oi", "pt");
  expect(readingTime(`<script>${words}</script> oi`, "pt")).toBe(oi);
  expect(readingTime(`<style>\n${words}\n</style>\noi`, "pt")).toBe(oi);
});

test("uma menção a <script> no meio da frase não apaga o texto", () => {
  const text = `use \`<script>\` ${"a ".repeat(2000)} e \`</script>\``;
  expect(readingTime(text, "pt")).toBe(readingTime(`x ${text}`, "pt"));
  expect(readingTime(text, "pt")).not.toBe(readingTime("oi", "pt"));
});

test("um post sem corpo, como o que o new-post cria, tem tempo de leitura", () => {
  // O Astro não guarda o body vazio: a entrada chega sem ele.
  expect(readingTime(undefined, "pt")).toBe(readingTime("", "pt"));
});
