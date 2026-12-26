// Rascunho (`draft: true`): quem escreve o vê, o site de produção não o publica.
// SHOW_DRAFTS vem do build.sh; no `astro dev` eles aparecem sempre.
export function showDrafts() {
  return (
    process.env.SHOW_DRAFTS === "true" || import.meta.env?.DEV === true
  );
}

interface Entry {
  data: { draft?: boolean };
}

// Listas e RSS: um rascunho não aparece nelas nem para o autor.
export const isListed = ({ data }: Entry) => !data.draft;

// Páginas e imagens: o que não passa aqui não é gerado, e por isso também não
// entra no sitemap nem na busca.
export const hasPage = (entry: Entry) => isListed(entry) || showDrafts();
