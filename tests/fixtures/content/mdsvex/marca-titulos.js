// Plugin próprio: marca os títulos com um atributo, que o Svelte não poria.
export const marcaTitulos = () => ({
  name: "marca-titulos",
  parse: {
    heading: {
      parse: (node) => {
        node.attrs["data-marca"] = "conteudo";
      },
    },
  },
});
