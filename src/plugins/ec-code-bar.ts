// Completa a moldura do Expressive Code para ela ficar como a dos posts: a barra
// sempre tem um nome, e o botão de copiar mostra uma palavra no idioma da página.
import { definePlugin } from "astro-expressive-code";
import { h, select, type Element } from "astro-expressive-code/hast";
import { useTranslations } from "../i18n/utils.ts";
import type { languages } from "../i18n/ui.ts";

export const codeBar = () =>
  definePlugin({
    name: "Code bar",
    hooks: {
      // Roda depois do plugin das molduras, que monta o <figure>.
      postprocessRenderedBlock: ({ codeBlock, renderData, locale }) => {
        const figure = renderData.blockAst;
        const header = select("figcaption", figure)!;
        const button = select(".copy button", figure)!;
        const status = select(".copy [aria-live]", figure)!;
        const t = useTranslations(locale as keyof typeof languages);

        // Sem título, a barra diz a linguagem; texto puro não tem uma.
        const { language } = codeBlock;
        if (!codeBlock.props.title && language !== "plaintext") {
          const title = select(".title", header) as Element | null;
          if (title) title.children = [{ type: "text", value: language }];
          else header.children.unshift(h("span.title", language));
        }

        // O nome de um terminal sem título, que só o leitor de tela lê.
        const fallback = select(".sr-only", header) as Element | null;
        if (fallback) {
          fallback.children = [{ type: "text", value: t("code.terminal") }];
        }

        button.properties.title = t("code.copy");
        button.properties.ariaLabel = t("code.copy");
        button.properties["data-copied"] = t("code.copied");
        button.children.push(
          h("span.label", t("code.button")),
          h("span.label-copied", t("code.button_copied")),
        );
        status.properties.role = "status";
      },
    },
  });
