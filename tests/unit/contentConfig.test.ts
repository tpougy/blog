import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadContentConfig } from "../../src/mdsvex/contentConfig.ts";

const created: string[] = [];
afterAll(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

// Uma raiz de projeto temporária com os arquivos dados em content/mdsvex/.
function project(files: Record<string, string> = {}): URL {
  const root = mkdtempSync(join(tmpdir(), "content-config-"));
  created.push(root);
  for (const [name, code] of Object.entries(files)) {
    mkdirSync(join(root, "content/mdsvex"), { recursive: true });
    writeFileSync(join(root, "content/mdsvex", name), code);
  }
  return pathToFileURL(`${root}/`);
}

test("sem a pasta mdsvex/ não há nada a somar", () => {
  expect(loadContentConfig(project())).toEqual({
    plugins: [],
    components: [],
  });
});

test("traz a lista de plugins.js e o caminho de elements.js", () => {
  const root = project({
    "plugins.js": "export default [{ name: String(1) }];",
    "elements.js": "",
  });
  expect(loadContentConfig(root)).toEqual({
    plugins: [{ name: "1" }],
    components: ["./content/mdsvex/elements.js"],
  });
});

test.each([
  ["não é um array", "export default { name: 1 };"],
  ["não existe", "export const plugins = [];"],
])("um default que %s é um erro que cita o arquivo", (_, code) => {
  expect(() => loadContentConfig(project({ "plugins.js": code }))).toThrow(
    "content/mdsvex/plugins.js",
  );
});

test("um plugins.js que não carrega é um erro que cita o arquivo e a causa", () => {
  const root = project({ "plugins.js": "throw new Error(String(404));" });
  let error: Error | undefined;
  try {
    loadContentConfig(root);
  } catch (caught) {
    error = caught as Error;
  }
  expect(error?.message).toContain("content/mdsvex/plugins.js");
  expect(error?.message).toContain("404");
  expect((error?.cause as Error).message).toBe("404");
});

test("só com plugins.js não há elementos", () => {
  const root = project({
    "plugins.js": "export default [{ name: String(1) }];",
  });
  expect(loadContentConfig(root)).toEqual({
    plugins: [{ name: "1" }],
    components: [],
  });
});

test("só com elements.js não há plugins", () => {
  expect(loadContentConfig(project({ "elements.js": "" }))).toEqual({
    plugins: [],
    components: ["./content/mdsvex/elements.js"],
  });
});
