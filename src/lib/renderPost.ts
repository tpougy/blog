import { hasPage } from "@lib/drafts";
import { getCollection } from "astro:content";
import type { Component } from "svelte";
import { render } from "svelte/server";

// Não-eager: a página importa só o seu post, e em dev um post com erro não
// derruba os outros.
const posts = import.meta.glob<{ default: Component }>(
  "/content/posts/**/article.svx",
);

// O HTML do corpo de um post. `id` é o da coleção: pt/01-slug/article.
export async function renderPost(id: string) {
  const file = `/content/posts/${id}.svx`;
  if (!posts[file]) {
    // O id é o caminho em minúsculas e sem caracteres especiais (ou o `slug`).
    throw new Error(
      `content/posts/${id}.svx não existe: a pasta do post deve ter só letras minúsculas, números e hífens`,
    );
  }
  const post = await posts[file]();
  const { head, body: html } = render(post.default);
  // Só o corpo vai para a página, e um <svelte:head> sumiria sem aviso. O que um
  // componente com css="injected" põe no <head> não conta: no post interativo, o
  // navegador o põe de novo.
  if (head.replace(/<style id="svelte-[^"]*">[\s\S]*?<\/style>/g, "")) {
    throw new Error(
      `content/posts/${id}.svx usa <svelte:head> (no post ou num componente dele), que o blog não publica: tire o bloco`,
    );
  }
  return { file, html };
}

// Um rascunho que não ganha página é renderizado assim mesmo: o que pararia o
// build na página dele segue parando.
export async function renderHiddenDrafts(lang: string) {
  const hidden = await getCollection(
    "posts",
    (post) => post.id.startsWith(`${lang}/`) && !hasPage(post),
  );
  for (const { id } of hidden) await renderPost(id);
}
