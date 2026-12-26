// Grava o índice da busca, um arquivo por idioma, a partir das páginas prontas.
import type { AstroIntegration } from "astro";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { languages } from "../i18n/ui.ts";
import type { SearchDoc } from "./engine.ts";
import { extractDoc } from "./extract.ts";

async function readDocs(root: URL, lang: string): Promise<SearchDoc[]> {
  const folder = new URL(`${lang}/`, root);
  const files = await readdir(folder, { recursive: true }).catch(
    () => [] as string[],
  );
  const docs: SearchDoc[] = [];
  for (const file of files) {
    if (!file.endsWith(".html")) continue;
    const path = file.replaceAll("\\", "/");
    const html = await readFile(new URL(encodeURI(path), folder), "utf-8");
    const url = `/${lang}/${path.replace(/(^|\/)index\.html$/, "$1")}`;
    const doc = extractDoc(html, url);
    if (doc) docs.push(doc);
  }
  return docs.sort((a, b) => (a.url < b.url ? -1 : 1));
}

export default function searchIndex(): AstroIntegration {
  let outDir: URL;
  return {
    name: "search-index",
    hooks: {
      "astro:config:done": ({ config }) => {
        outDir = config.outDir;
      },
      "astro:build:done": async ({ dir, logger }) => {
        await mkdir(new URL("search/", dir), { recursive: true });
        for (const lang of Object.keys(languages)) {
          const docs = await readDocs(dir, lang);
          await writeFile(
            new URL(`search/${lang}.json`, dir),
            JSON.stringify(docs),
          );
          logger.info(`search/${lang}.json: ${docs.length} textos`);
        }
      },
      // No dev não há páginas prontas: vale o índice do último build.
      "astro:server:setup": ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const asked = /^\/search\/(\w+)\.json(\?|$)/.exec(req.url ?? "");
          if (!asked || !Object.hasOwn(languages, asked[1])) return next();
          const file = new URL(`search/${asked[1]}.json`, outDir);
          try {
            const body = await readFile(fileURLToPath(file));
            res.setHeader("Content-Type", "application/json");
            res.end(body);
          } catch {
            res.statusCode = 404;
            res.end();
          }
        });
      },
    },
  };
}
