// O build.sh decide se o build publica os rascunhos. git e bun são falsos: o
// clone só cria um post, e o `astro build` só diz o que recebeu.
import { afterAll, expect, test } from "bun:test";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "build-drafts-"));
afterAll(() => rmSync(root, { recursive: true }));

copyFileSync(join(import.meta.dir, "../../build.sh"), join(root, "build.sh"));
const post = "posts/pt/01-x";
mkdirSync(join(root, "origem", post), { recursive: true });
writeFileSync(join(root, "origem", post, "article.svx"), "");
mkdirSync(join(root, "bin"));
for (const [name, script] of [
  [
    "git",
    `mkdir -p "\${@: -1}/${post}"; touch "\${@: -1}/${post}/article.svx"`,
  ],
  ["bun", `[[ "$*" != "astro build"* ]] || echo "drafts=$SHOW_DRAFTS"`],
]) {
  writeFileSync(join(root, "bin", name), `#!/usr/bin/env bash\n${script}\n`);
  chmodSync(join(root, "bin", name), 0o755);
}

function drafts(env: Record<string, string>) {
  const { stdout, exitCode } = Bun.spawnSync(["bash", "build.sh"], {
    cwd: root,
    env: { PATH: `${join(root, "bin")}:${process.env.PATH}`, ...env },
  });
  expect(exitCode).toBe(0);
  return stdout.toString().match(/^drafts=(.*)$/m)![1];
}

test("o clone do main não publica rascunhos", () => {
  expect(drafts({})).toBe("false");
  expect(drafts({ CONTENT_REF: "main" })).toBe("false");
  // Nem com a variável sobrando no ambiente do build.
  expect(drafts({ SHOW_DRAFTS: "true" })).toBe("false");
});

test("outro branch e uma pasta local mostram os rascunhos", () => {
  expect(drafts({ CONTENT_REF: "drafts" })).toBe("true");
  expect(drafts({ CONTENT_SOURCE: "origem" })).toBe("true");
});

test("o build do autor pode ser o de produção", () => {
  expect(drafts({ CONTENT_SOURCE: "origem", SHOW_DRAFTS: "false" })).toBe(
    "false",
  );
});
