import type { Component } from "svelte";

// Não-eager: o código de um post só é baixado na página dele.
const posts = import.meta.glob<{ default: Component }>(
  "/content/posts/**/article.svx",
);

// Elementos já hidratados ou com a hidratação em andamento.
const claimed = new WeakSet<HTMLElement>();

function load(file: string) {
  return Promise.all([import("svelte"), posts[file]()]);
}

// Hidrata o post interativo da página atual, se houver um.
export async function activatePost() {
  const target = document.querySelector<HTMLElement>("[data-live]");
  // O roteador do Astro pode disparar o evento duas vezes na mesma página, e uma
  // segunda hidratação zeraria o que o leitor já fez.
  if (!target || claimed.has(target)) return;
  claimed.add(target);
  const [{ hydrate, unmount }, post] = await load(target.dataset.live!).catch(
    (error) => {
      // Se o código não chegou, um próximo evento tenta de novo.
      claimed.delete(target);
      throw error;
    },
  );
  // O leitor pode ter saído da página enquanto o código baixava.
  if (!target.isConnected) return;
  const app = hydrate(post.default, { target });
  target.dataset.hydrated = "";
  document.addEventListener("astro:before-swap", () => unmount(app), {
    once: true,
  });
}
