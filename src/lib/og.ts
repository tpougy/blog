import sharp from "sharp";
import { readFile } from "node:fs/promises";
import satori, { type SatoriOptions } from "satori";

import { svelteComponentToJsx } from "@ethercorps/svelte-h2j";
import OgImage from "../components/OpenGraph/OGImage.svelte";
import { languages, defaultLang } from "../i18n/ui";
import { format_locale_date } from "../i18n/utils";
import path from "node:path";
import { SITE } from "@consts";
import { ogTitleSize } from "./ogTitleSize";

const fromRoot = (file: string) => path.resolve(process.cwd(), file);

// O leitor de fontes do Satori quebra no Node ("ltagTable is not defined") com
// a tabela "ltag", que a Commit Mono tem e o desenho não usa. Trocar o nome
// dela no índice do .woff (44 bytes de cabeçalho, 20 por tabela) faz com que
// seja ignorada.
function withoutLtag(woff: Buffer): Buffer {
  for (let i = 0; i < woff.readUInt16BE(12); i++) {
    const tag = 44 + i * 20;
    if (woff.toString("latin1", tag, tag + 4) === "ltag") {
      woff.write("skip", tag);
    }
  }
  return woff;
}

// O Satori não lê .woff2, só .woff.
const readFont = (
  name: string,
  family: string,
  weight: 400 | 700 | 900,
): Promise<SatoriOptions["fonts"][number]> =>
  readFile(
    fromRoot(
      `node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`,
    ),
  ).then((data) => ({
    name,
    data: withoutLtag(data),
    weight,
    style: "normal",
  }));

// Hoisted: resolved once per build process, shared across all generateOgImage() calls
const fontsP = Promise.all([
  readFont("Cooper", "cooper", 900),
  readFont("Commit Mono", "commit-mono", 400),
  readFont("Commit Mono", "commit-mono", 700),
]);

const COLOURS = ["bg", "box", "ink", "strong", "soft", "accent"];

// A imagem é sempre a do tema claro. Aqui não há variáveis de CSS: as cores são
// lidas do :root de styles/tokens.css.
export function parseColours(css: string) {
  const light = css.slice(css.indexOf("\n:root {")).split("}")[0];
  const colours = Object.fromEntries(
    [...light.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [
      m[1],
      m[2],
    ]),
  );
  const missing = COLOURS.filter((name) => !colours[name]);
  if (missing.length) {
    throw new Error(
      `Cor não encontrada no :root de src/styles/tokens.css (no formato #rrggbb, em minúsculas): ${missing.map((name) => `--${name}`).join(", ")}`,
    );
  }
  // O quadriculado é o da página: --ink a 7%.
  return { ...colours, grid: `${colours.ink}12` };
}

const coloursP = readFile(fromRoot("src/styles/tokens.css"), "utf8").then(
  parseColours,
);

// Altura que sobra para o título dentro da caixa.
const TITLE_HEIGHT = 330;
const PLACEHOLDER = "__titulo__";

type Node = { type: string; props: { children?: unknown } };

// O título entra depois: o svelte-h2j relê o HTML como Svelte, e um "{" no
// título quebraria o build. A cópia também é necessária porque ele devolve
// sempre o mesmo objeto raiz, que a próxima imagem sobrescreve.
function withTitle(node: unknown, title: string): unknown {
  if (node === PLACEHOLDER) return title;
  if (Array.isArray(node)) return node.map((child) => withTitle(child, title));
  if (typeof node !== "object" || node === null) return node;
  const { type, props } = node as Node;
  return {
    type,
    props: { ...props, children: withTitle(props.children, title) },
  };
}

export const generateOgImage = async (
  title: string = "",
  // Sem data, a imagem sai sem data.
  date?: Date,
  lang: keyof typeof languages = defaultLang,
  author: string = SITE.NAME,
): Promise<Buffer> => {
  const [fonts, colours] = await Promise.all([fontsP, coloursP]);

  // Sem data e sem nome, o título está sozinho e tem o dobro do tamanho.
  const size = ogTitleSize(title) * (date || author ? 1 : 2);

  const jsxElement = withTitle(
    svelteComponentToJsx(OgImage, {
      props: {
        ...colours,
        size,
        lines: Math.floor(TITLE_HEIGHT / (size * 1.1)),
        date: date ? format_locale_date(date, lang) : "",
        author,
      },
    }),
    title,
  ) as Parameters<typeof satori>[0];

  const svg = await satori(jsxElement, {
    width: 1200,
    height: 630,
    embedFont: true,
    fonts,
  });

  return sharp(Buffer.from(svg)).png().toBuffer();
};
