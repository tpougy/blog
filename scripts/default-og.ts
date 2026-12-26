// Refaz a imagem de compartilhamento padrão, das páginas que não são posts.
// Na raiz do projeto: bun scripts/default-og.ts
import { writeFile } from "node:fs/promises";
import "./svelte-loader";
import { SITE } from "../src/consts";

const { generateOgImage } = await import("../src/lib/og");

await writeFile(
  "public/images/deafult-og.png",
  await generateOgImage(SITE.NAME, undefined, undefined, ""),
);
