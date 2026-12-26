// Os blocos de código dos projetos (Expressive Code), no mesmo desenho dos
// blocos dos posts, que estão em styles/article.css.
import {
  ExpressiveCodeTheme,
  type StyleOverrides,
} from "astro-expressive-code";

// Um tema de sintaxe não lê variáveis de CSS: as cores repetem as de
// styles/tokens.css.
const theme = (
  type: "light" | "dark",
  box: string,
  ink: string,
  soft: string,
  link: string,
) =>
  new ExpressiveCodeTheme({
    name: `site-${type}`,
    type,
    colors: { "editor.background": box, "editor.foreground": ink },
    // As cores das palavras: quatro papéis. O resto fica na cor do texto.
    settings: [
      { settings: { foreground: ink, background: box } },
      {
        scope: ["keyword", "storage"],
        settings: { foreground: link, fontStyle: "bold" },
      },
      // Os sinais (=, +) não são palavras-chave; new e typeof são.
      {
        scope: ["keyword.operator", "storage.type.function.arrow"],
        settings: { foreground: ink, fontStyle: "" },
      },
      {
        scope: ["keyword.operator.new", "keyword.operator.expression"],
        settings: { foreground: link, fontStyle: "bold" },
      },
      {
        scope: [
          "string",
          "punctuation.definition.string",
          "constant.numeric",
          "constant.language",
          "constant.character.escape",
        ],
        settings: { foreground: link },
      },
      // O código dentro de um texto com ${...}.
      {
        scope: ["meta.template.expression", "meta.embedded"],
        settings: { foreground: ink },
      },
      {
        scope: ["comment", "punctuation.definition.comment"],
        settings: { foreground: soft },
      },
    ],
  });

export const codeThemes = [
  theme("light", "#ffffff", "#1c1a1a", "#5f5858", "#5a2fd6"),
  theme("dark", "#0e1616", "#d4d6d6", "#98a0a0", "#b9a3ff"),
];

const mono = "'Commit Mono', ui-monospace, monospace";
// Linha marcada, inserida ou apagada: o mesmo roxo, sem verde nem vermelho.
const marked = "color-mix(in srgb, var(--accent) 24%, transparent)";

// A caixa e a barra. Aqui as variáveis de CSS valem.
export const codeStyles: StyleOverrides = {
  borderRadius: "0px",
  borderWidth: "2px",
  borderColor: "var(--strong)",
  codeBackground: "var(--box)",
  codeForeground: "var(--ink)",
  codeFontFamily: mono,
  codeFontSize: "14px",
  codeLineHeight: "1.6",
  codePaddingBlock: "14px",
  codePaddingInline: "14px",
  uiFontFamily: mono,
  uiFontSize: "13px",
  uiLineHeight: "20px",
  focusBorder: "var(--link)",
  gutterForeground: "var(--soft)",
  gutterBorderWidth: "1px",
  gutterBorderColor: "color-mix(in srgb, var(--ink) 30%, transparent)",
  gutterHighlightForeground: "var(--soft)",
  textMarkers: {
    markBackground: marked,
    insBackground: marked,
    delBackground: marked,
    // Sem contorno nem barra na lateral.
    markBorderColor: "transparent",
    insBorderColor: "transparent",
    delBorderColor: "transparent",
    lineMarkerAccentWidth: "1px",
    // Sobra um espaço entre o sinal e o código.
    lineDiffIndicatorMarginLeft: "2px",
    insDiffIndicatorColor: "var(--ink)",
    delDiffIndicatorColor: "var(--ink)",
  },
  frames: {
    frameBoxShadowCssValue: "5px 5px 0 var(--accent)",
  },
};
