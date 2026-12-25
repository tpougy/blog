import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

function manifest(dir: string) {
  const file = join(dir, "package.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

function dependencies(contentDir: string): string[] {
  return Object.keys(manifest(contentDir).dependencies ?? {});
}

// Um plugin do mdsvex diz de qual pacote vêm os componentes dele, e o mdsvex
// procura o pacote a partir da raiz do blog, que não enxerga o
// content/node_modules. O que não for achado assim é procurado no conteúdo.
export function resolveFromContent(contentDir: string): Plugin {
  const names = dependencies(contentDir);
  const manifestFile = join(contentDir, "package.json");
  return {
    name: "mdsvex-content-packages",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!names.some((n) => source === n || source.startsWith(`${n}/`)))
        return;
      const skip = { ...options, skipSelf: true };
      return (
        (await this.resolve(source, importer, skip)) ??
        this.resolve(source, manifestFile, skip)
      );
    },
  };
}

// Dependências do conteúdo que usam o svelte. O Vite precisa processá-las: sem
// isso o Node do servidor de desenvolvimento tenta abrir o .svelte delas. As
// outras bibliotecas ficam de fora (uma em CommonJS quebraria se entrasse).
export function sveltePackages(contentDir: string): string[] {
  return dependencies(contentDir).filter((name) => {
    const pkg = manifest(join(contentDir, "node_modules", name));
    return Boolean(pkg.peerDependencies?.svelte ?? pkg.dependencies?.svelte);
  });
}
