import type { Component } from "svelte";
import { addCopyButtons, removeCopyButtons } from "./copyCode.ts";

// Não-eager: o código de um post só é baixado na página dele.
const posts = import.meta.glob<{ default: Component }>(
  "/content/posts/**/article.svx",
);

// Elementos já hidratados ou com a hidratação em andamento.
const claimed = new WeakSet<HTMLElement>();

function load(file: string) {
  return Promise.all([import("svelte"), posts[file]()]);
}

// Hidrata o post interativo da página atual, se houver um, e põe os botões de
// copiar. Eles entram só depois da hidratação, que não os espera no HTML.
export async function activatePost() {
  const target = document.querySelector<HTMLElement>("[data-live]");
  if (!target) {
    const article = document.querySelector("article");
    if (article) addCopyButtons(article);
    return;
  }
  // O roteador do Astro pode disparar o evento duas vezes na mesma página, e uma
  // segunda hidratação zeraria o que o leitor já fez.
  if (claimed.has(target)) return;
  claimed.add(target);
  const [{ hydrate, unmount }, post] = await load(target.dataset.live!).catch(
    (error) => {
      // Se o código não chegou, um próximo evento tenta de novo.
      claimed.delete(target);
      throw error;
    },
  );
  // O leitor pode ter saído da página enquanto o código baixava. E numa aba
  // aberta durante um deploy há dois scripts, o velho e o novo, cada um com o seu
  // `claimed`: quem chega depois encontra o post já hidratado.
  if (!target.isConnected || "hydrated" in target.dataset) return;
  // Se o post lança no navegador, o Svelte esvazia o alvo para montar de novo e
  // lança outra vez: o HTML do build volta, e o erro continua no console.
  const built = target.innerHTML;
  let app: ReturnType<typeof hydrate>;
  try {
    app = hydrate(post.default, { target });
  } catch (error) {
    target.innerHTML = built;
    // Botões postos por outro script voltariam como HTML, sem funcionar.
    removeCopyButtons(target);
    addCopyButtons(target);
    throw error;
  }
  target.dataset.hydrated = "";
  addCopyButtons(target);
  // Um bloco de código pode surgir depois, dentro de um {#if}, por exemplo.
  const observer = new MutationObserver(() => addCopyButtons(target));
  observer.observe(target, { childList: true, subtree: true });
  document.addEventListener(
    "astro:before-swap",
    () => {
      observer.disconnect();
      unmount(app);
    },
    { once: true },
  );
}
