import { parseFrontmatter } from "@astrojs/markdown-remark";
import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { showDrafts } from "../lib/drafts.ts";

// O navegador recebe um JavaScript por post do glob de activate.ts, rascunhos
// inclusive, com o texto dentro. Sem rascunhos, o dele vai vazio. O build do
// servidor, que vem antes, compila todos como são: um erro num rascunho segue
// parando o build.
export default function hideDrafts(): Plugin {
  return {
    name: "hide-drafts",
    apply: "build",
    async load(id) {
      if (this.environment.name !== "client") return;
      if (!id.endsWith("/article.svx") || showDrafts()) return;
      const source = await readFile(id, "utf8");
      if (parseFrontmatter(source).frontmatter.draft) return "";
    },
  };
}
