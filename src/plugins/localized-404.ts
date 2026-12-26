import type { AstroIntegration } from "astro";
import { rename, rmdir } from "node:fs/promises";
import { defaultLang, languages } from "../i18n/ui";

// O Cloudflare serve o 404.html mais próximo, subindo pelas pastas. O Astro só
// grava com esse nome o da raiz (src/pages/404.astro): o de cada outro idioma
// sai em <idioma>/404/index.html e é movido para <idioma>/404.html.
export default function localized404(): AstroIntegration {
  return {
    name: "localized-404",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        for (const lang of Object.keys(languages)) {
          if (lang === defaultLang) continue;
          const folder = new URL(`${lang}/404/`, dir);
          await rename(
            new URL("index.html", folder),
            new URL(`${lang}/404.html`, dir),
          );
          await rmdir(folder);
        }
      },
    },
  };
}
