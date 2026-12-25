// Plugin próprio: tira os comentários HTML do post publicado.
export const semComentario = () => ({
  name: "sem-comentario",
  parse: { html_comment: { parse: (node) => () => node.remove() } },
});
