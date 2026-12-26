import { expect, test } from "bun:test";
import sharp from "sharp";
import "../../scripts/svelte-loader";
import { ogTitleSize } from "../../src/lib/ogTitleSize";

const { generateOgImage, parseColours } = await import("../../src/lib/og");

test("o título curto sai a 88px", () => {
  for (const length of [0, 1, 15, 30]) {
    expect(ogTitleSize("a".repeat(length)), `${length}`).toBe(88);
  }
});

test("o título nunca cresce com o tamanho, nem fica abaixo de 40px", () => {
  const sizes = Array.from({ length: 600 }, (_, i) =>
    ogTitleSize("a".repeat(i)),
  );
  sizes.forEach((size, i) => {
    expect(size, `${i}`).toBeGreaterThanOrEqual(40);
    if (i > 0) expect(size, `${i}`).toBeLessThanOrEqual(sizes[i - 1]);
  });
  expect(sizes.at(-1)!).toBeLessThan(88);
});

test("um emoji conta como um caractere", () => {
  expect(ogTitleSize("🚀".repeat(30))).toBe(88);
});

const date = new Date(2026, 2, 5);
const render = (title: string) => generateOgImage(title, date, "pt");

const titles = {
  curto: "Começando",
  "de 200 caracteres": "Um título comprido ".repeat(11).slice(0, 200),
  "com acentos e aspas": `"Ação" & 'reação': é <rápido> > lento?`,
  "com chaves": "O bloco {#if} e {@html x} do Svelte }",
  "com emoji": "Foguetes 🚀👩‍💻 e 漢字",
  "com uma palavra enorme": "W".repeat(200),
};

for (const [name, title] of Object.entries(titles)) {
  test(`gera um PNG de 1200x630 para um título ${name}`, async () => {
    const { format, width, height } = await sharp(
      await render(title),
    ).metadata();
    expect({ format, width, height }).toEqual({
      format: "png",
      width: 1200,
      height: 630,
    });
  });
}

test("o título aparece na imagem", async () => {
  const [a, b] = [await render("Primeiro"), await render("Segundo")];
  expect(a.equals(b)).toBe(false);
});

test("imagens geradas ao mesmo tempo não trocam de título", async () => {
  const alone = [await render("Primeiro"), await render("Segundo")];
  const together = await Promise.all([render("Primeiro"), render("Segundo")]);
  together.forEach((image, i) => expect(image.equals(alone[i])).toBe(true));
});

const pixel = async (image: Buffer, left: number, top: number) => {
  const data = await sharp(image)
    .extract({ left, top, width: 1, height: 1 })
    .removeAlpha()
    .raw()
    .toBuffer();
  return `#${data.toString("hex")}`;
};

// Sem as linhas de depuração do Satori, o canto é o fundo do tema claro.
test("fundo claro, caixa branca, borda preta e sombra roxa", async () => {
  const image = await render("Cores");
  expect(await pixel(image, 10, 10)).toBe("#f9f3f3");
  expect(await pixel(image, 51, 300)).toBe("#000000");
  expect(await pixel(image, 80, 300)).toBe("#ffffff");
  // A sombra passa por um filtro do SVG, que arredonda a cor.
  expect(await pixel(image, 1144, 300)).toMatch(/^#9b7[bc]ff$/);
});

test("o quadriculado aparece no fundo", async () => {
  const image = await render("Grade");
  const line = await sharp(image)
    .extract({ left: 0, top: 10, width: 40, height: 1 })
    .removeAlpha()
    .raw()
    .toBuffer();
  const colours = new Set<string>();
  for (let i = 0; i < line.length; i += 3) {
    colours.add(line.subarray(i, i + 3).toString("hex"));
  }
  expect(colours.size).toBeGreaterThan(1);
});

// A data e o nome ficam no mesmo lugar, seja qual for o título.
for (const [name, title] of Object.entries(titles)) {
  test(`um título ${name} não invade o rodapé nem a margem`, async () => {
    const areas = [
      // Rodapé, margem direita da caixa e margem de cima.
      { left: 56, top: 446, width: 1070, height: 112 },
      { left: 1084, top: 56, width: 44, height: 390 },
      { left: 56, top: 56, width: 1070, height: 44 },
    ];
    const [short, long] = [await render("a"), await render(title)];
    for (const area of areas) {
      const crop = (image: Buffer) =>
        sharp(image).extract(area).raw().toBuffer();
      expect((await crop(long)).equals(await crop(short))).toBe(true);
    }
  });
}

// A caixa vai de 48 a 1136 na horizontal e de 48 a 566 na vertical. Sem data
// nem nome, as letras ficam no meio dela, medidas pela tinta.
test("a imagem padrão do site tem o nome no centro da caixa", async () => {
  const area = { left: 60, top: 60, width: 1060, height: 494 };
  const { data, info } = await sharp("public/images/deafult-og.png")
    .extract(area)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let [left, right, top, bottom] = [info.width, 0, info.height, 0];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * info.channels]! > 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const offset = {
    x: area.left + (left + right + 1) / 2 - (48 + 1136) / 2,
    y: area.top + (top + bottom + 1) / 2 - (48 + 566) / 2,
  };
  expect(Math.abs(offset.x), `${offset.x}px`).toBeLessThanOrEqual(6);
  expect(Math.abs(offset.y), `${offset.y}px`).toBeLessThanOrEqual(6);
});

test("a imagem padrão guardada é a que o código gera", async () => {
  const fresh = await generateOgImage("tpougy", undefined, undefined, "");
  const raw = (image: Buffer | string) => sharp(image).raw().toBuffer();
  expect(
    (await raw(fresh)).equals(await raw("public/images/deafult-og.png")),
  ).toBe(true);
});

test("uma cor que falta no tokens.css é um erro que diz qual", async () => {
  const css = await Bun.file("src/styles/tokens.css").text();
  expect(parseColours(css)).toMatchObject({ bg: "#f9f3f3" });
  expect(() => parseColours(css.replace("--soft: #5f5858;", ""))).toThrow(
    /--soft/,
  );
});
