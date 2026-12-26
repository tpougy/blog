import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const css = readFileSync(
  new URL("../../src/styles/tokens.css", import.meta.url),
  "utf8",
);

function variables(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [
      m[1],
      m[2],
    ]),
  );
}

const themes = { claro: ":root", escuro: "html.dark" };

const expected = {
  claro: {
    "--bg": "#f9f3f3",
    "--box": "#ffffff",
    "--ink": "#1c1a1a",
    "--strong": "#000000",
    "--soft": "#5f5858",
    "--accent": "#9b7bff",
    "--link": "#5a2fd6",
  },
  escuro: {
    "--bg": "#060c0c",
    "--box": "#0e1616",
    "--ink": "#d4d6d6",
    "--strong": "#ffffff",
    "--soft": "#98a0a0",
    "--accent": "#9b7bff",
    "--link": "#b9a3ff",
  },
};

type Rgb = number[];

const rgb = (hex: string): Rgb =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Cor `top` com opacidade `alpha` por cima de `bottom`.
const mix = (top: Rgb, bottom: Rgb, alpha: number): Rgb =>
  top.map((c, i) => c * alpha + bottom[i] * (1 - alpha));

// Contraste como no WCAG 2.
function luminance(color: Rgb) {
  const [r, g, b] = color.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: Rgb, b: Rgb) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

for (const [theme, selector] of Object.entries(themes)) {
  test(`cores do tema ${theme}`, () => {
    expect(variables(selector)).toEqual(
      expected[theme as keyof typeof expected],
    );
  });

  test(`contraste de 4,5:1 no tema ${theme}`, () => {
    const vars = variables(selector);
    const c = (name: string) => rgb(vars[`--${name}`]);
    const onBox = mix(c("accent"), c("box"), 0.24);
    const onBg = mix(c("accent"), c("bg"), 0.24);
    const pairs: [string, Rgb, Rgb][] = [
      ...["ink", "strong", "soft", "link"].flatMap((text) =>
        ["bg", "box"].map((back): [string, Rgb, Rgb] => [
          `${text} sobre ${back}`,
          c(text),
          c(back),
        ]),
      ),
      ["preto sobre accent", rgb("#000000"), c("accent")],
      ["ink sobre accent 24% no box", c("ink"), onBox],
      ["soft sobre accent 24% no box", c("soft"), onBox],
      ["link sobre accent 24% no box", c("link"), onBox],
      ["strong sobre accent 24% no bg", c("strong"), onBg],
    ];
    for (const [name, text, back] of pairs) {
      expect(ratio(text, back), name).toBeGreaterThanOrEqual(4.5);
    }
  });
}

// A seção de comentários tem uma .dark interna, que não pode trocar as cores.
test("as variáveis não ficam num .dark sozinho nem usam light-dark()", () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
  expect(rules).not.toMatch(/(^|[\s,])\.dark\b/m);
  expect(rules).not.toContain("light-dark(");
});
