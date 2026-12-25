import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

function manifest(dir: string) {
  const file = join(dir, "package.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

// Dependências do conteúdo que usam o svelte. O Vite precisa processá-las: sem
// isso o Node do servidor de desenvolvimento tenta abrir o .svelte delas. As
// outras bibliotecas ficam de fora (uma em CommonJS quebraria se entrasse).
export function sveltePackages(contentDir: string): string[] {
  return Object.keys(manifest(contentDir).dependencies ?? {}).filter((name) => {
    const pkg = manifest(join(contentDir, "node_modules", name));
    return Boolean(pkg.peerDependencies?.svelte ?? pkg.dependencies?.svelte);
  });
}
