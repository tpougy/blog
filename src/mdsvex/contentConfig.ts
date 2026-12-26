import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type { mdsvex } from "mdsvex";

type Plugins = NonNullable<
  NonNullable<Parameters<typeof mdsvex>[0]>["plugins"]
>;

const PLUGINS = "content/mdsvex/plugins.js";
const ELEMENTS = "content/mdsvex/elements.js";

// O que o conteúdo soma ao mdsvex, pela pasta opcional content/mdsvex/:
//   plugins.js   default: lista de plugins, próprios ou de npm
//   elements.js  elementos HTML trocados por componentes, e os blocos :::nome
export function loadContentConfig(root: URL): {
  plugins: Plugins;
  components: string[];
} {
  return {
    plugins: loadPlugins(root),
    components: existsSync(new URL(ELEMENTS, root)) ? [`./${ELEMENTS}`] : [],
  };
}

function loadPlugins(root: URL): Plugins {
  const file = fileURLToPath(new URL(PLUGINS, root));
  if (!existsSync(file)) return [];
  let plugins: unknown;
  try {
    // require, e não import(): dentro da integração o import() de um arquivo do
    // conteúdo falha no Astro 7. Por isso o plugins.js não pode ter await solto.
    plugins = createRequire(file)(file).default;
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`${PLUGINS} não pôde ser carregado: ${reason}`, { cause });
  }
  if (!Array.isArray(plugins)) {
    throw new Error(`${PLUGINS} precisa exportar um array como default`);
  }
  return plugins;
}
