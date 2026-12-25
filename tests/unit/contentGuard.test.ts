// Roda o content-guard.sh só em pastas temporárias, nunca no content/ do projeto.
import { afterEach, expect, test } from "bun:test";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const guard = join(import.meta.dir, "../e2e/content-guard.sh");
const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true });
});

// Um projeto com o guard e um content/, que é uma pasta ou um link para uma.
function project(kind: "pasta" | "link") {
  const root = mkdtempSync(join(tmpdir(), "guard-"));
  roots.push(root);
  copyFileSync(guard, join(root, "guard.sh"));
  const real = join(root, kind === "link" ? "origem" : "content");
  mkdirSync(real);
  writeFileSync(join(real, "original"), "meu texto");
  if (kind === "link") symlinkSync(real, join(root, "content"));
  return root;
}

// O que um script de teste faz: usa o guard e põe outro content/ no lugar.
function start(root: string, script: string) {
  return Bun.spawn(["bash", "-c", `set -euo pipefail\n${script}`], {
    cwd: root,
    stderr: "pipe",
  });
}

const use = "source ./guard.sh\nmkdir content\ntouch content/fixture";

function expectIntact(root: string, kind: "pasta" | "link") {
  expect(lstatSync(join(root, "content")).isSymbolicLink()).toBe(
    kind === "link",
  );
  expect(readdirSync(join(root, "content"))).toEqual(["original"]);
  expect(readFileSync(join(root, "content/original"), "utf8")).toBe(
    "meu texto",
  );
  expect(existsSync(join(root, "content.e2e-backup"))).toBe(false);
  expect(existsSync(join(root, "content.e2e-lock"))).toBe(false);
}

for (const kind of ["pasta", "link"] as const) {
  test(`execuções simultâneas não perdem o content/ (${kind})`, async () => {
    for (let round = 0; round < 15; round++) {
      const root = project(kind);
      // Todas esperam o mesmo sinal para começar juntas.
      const runs = Array.from({ length: 20 }, () =>
        start(
          root,
          `until [[ -e go ]]; do :; done\n${use}\nsleep 0.2`,
        ),
      );
      await Bun.sleep(50);
      writeFileSync(join(root, "go"), "");
      const codes = await Promise.all(runs.map((run) => run.exited));
      expect(codes).toContain(0);
      expectIntact(root, kind);
    }
  }, 60_000);
}

test("o lock deixado por um KILL diz como recuperar e onde está o backup", async () => {
  const root = project("pasta");
  const killed = start(root, `${use}\ntouch pronto\nexec sleep 30`);
  while (!existsSync(join(root, "pronto"))) await Bun.sleep(10);
  killed.kill("SIGKILL");
  await killed.exited;

  const next = start(root, use);
  const message = await new Response(next.stderr).text();
  expect(await next.exited).toBe(1);
  expect(message).toContain("rmdir content.e2e-lock");
  expect(message).toContain("content.e2e-backup já existe");
  // Nada foi tocado.
  expect(readdirSync(join(root, "content.e2e-backup"))).toEqual(["original"]);
});
