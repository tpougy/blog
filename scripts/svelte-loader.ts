// Deixa o Bun importar componentes .svelte no servidor, fora do Astro. Usado
// por default-og.ts e pelos testes da imagem de compartilhamento.
import { plugin } from "bun";
import { readFile } from "node:fs/promises";
import { compile } from "svelte/compiler";

plugin({
  name: "svelte",
  setup(build) {
    build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
      const source = await readFile(path, "utf8");
      const { js } = compile(source, { generate: "server", filename: path });
      return { contents: js.code, loader: "js" };
    });
    // O svelte-h2j importa um tipo como se fosse um valor: o Vite tolera, o
    // Bun não.
    build.onLoad({ filter: /svelteToJsx\.js$/ }, async ({ path }) => {
      const source = await readFile(path, "utf8");
      const contents = source.replace(/^import \{ SvelteComponent \}.*$/m, "");
      return { contents, loader: "js" };
    });
  },
});
