import type { Component } from "svelte";

// Não-eager: o código de um post só é baixado na página dele.
const posts = import.meta.glob<{ default: Component }>(
  "/content/posts/**/article.svx",
);

// Hidrata o post interativo da página atual, se houver um.
export async function activatePost() {
  const target = document.querySelector<HTMLElement>("[data-live]");
  if (!target) return;
  const [{ hydrate, unmount }, post] = await Promise.all([
    import("svelte"),
    posts[target.dataset.live!](),
  ]);
  // O leitor pode ter saído da página enquanto o código baixava.
  if (!target.isConnected) return;
  const app = hydrate(post.default, { target });
  document.addEventListener("astro:before-swap", () => unmount(app), {
    once: true,
  });
}
