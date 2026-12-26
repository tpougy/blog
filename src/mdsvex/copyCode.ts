import { getLangFromUrl, useTranslations } from "../i18n/utils.ts";

// Quanto tempo o botão mostra que copiou.
const FEEDBACK_MS = 2000;

// O código de um bloco sem os números de linha, o título e as quebras finais.
function codeOf(block: Element) {
  const code = block.querySelector("code")!.cloneNode(true) as HTMLElement;
  code.querySelectorAll(".ln").forEach((number) => number.remove());
  return code.textContent!.replace(/\n+$/, "");
}

function copyButton(block: Element) {
  const t = useTranslations(getLangFromUrl(new URL(location.href)));
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-code";
  button.textContent = t("code.button");
  button.ariaLabel = button.title = t("code.copy");
  // O leitor de tela anuncia o que entrar aqui.
  const status = document.createElement("span");
  status.role = "status";
  status.className = "sr-only select-none";

  let timer: number | undefined;
  const feedback = (copied: boolean) => {
    button.toggleAttribute("data-copied", copied);
    button.textContent = t(copied ? "code.button_copied" : "code.button");
    status.textContent = copied ? t("code.copied") : "";
  };
  button.addEventListener("click", async () => {
    clearTimeout(timer);
    feedback(false);
    try {
      await navigator.clipboard.writeText(codeOf(block));
    } catch {
      // Sem permissão para escrever: o botão não diz que copiou.
      return;
    }
    feedback(true);
    timer = window.setTimeout(() => feedback(false), FEEDBACK_MS);
  });
  return [button, status];
}

// Põe um botão de copiar em cada bloco de código que ainda não tem um. O botão
// fica dentro do <pre>: quando o Svelte tira o bloco da página, ele vai junto.
// O trecho que rola passa a receber foco pelo teclado, o que o Safari não faz
// sozinho.
export function addCopyButtons(root: ParentNode): void {
  for (const block of root.querySelectorAll("pre.twinkleplop")) {
    if (block.querySelector(":scope > .copy-code")) continue;
    block.querySelector("code")?.setAttribute("tabindex", "0");
    block.append(...copyButton(block));
  }
}

export function removeCopyButtons(root: ParentNode): void {
  for (const added of root.querySelectorAll(
    "pre > .copy-code, pre > .copy-code + span",
  )) {
    added.remove();
  }
}
