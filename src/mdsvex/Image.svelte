<script lang="ts">
  // Um .svx entrega três formas de `src`: a URL de uma imagem em public/, o
  // import comum (SVG, por exemplo) e o do enhanced-img, com várias versões.
  interface Picture {
    sources: Record<string, string>;
    img: { src: string; w: number; h: number };
  }
  interface Asset {
    src: string;
    width: number;
    height: number;
  }
  interface Props {
    src: string | Asset | Picture;
    alt?: string;
    title?: string;
  }

  let { src, alt = "", title }: Props = $props();

  // Mesmo par claro/escuro do rehype-theme-images.ts, usado nos projetos.
  const pair = $derived(
    typeof src === "string"
      ? /^(.+)\.(?:light|dark)(\.[^.]+)$/.exec(src)
      : null,
  );

  // O enhanced-img supõe imagens em 2x e, em telas comuns, serve metade da
  // largura. Se a metade não enche a coluna de texto (728px), a imagem sairia
  // borrada: nesse caso vai só a versão inteira, a última da lista.
  const sharpEnough = (srcset: string, width: number) =>
    width >= 2 * 728 ? srcset : srcset.split(", ").at(-1)?.split(" ")[0];
</script>

{#if pair}
  <img
    src={`${pair[1]}.light${pair[2]}`}
    {alt}
    {title}
    class="theme-img-light"
  />
  <img src={`${pair[1]}.dark${pair[2]}`} {alt} {title} class="theme-img-dark" />
{:else if typeof src === "string"}
  <img {src} {alt} {title} loading="lazy" />
{:else if "sources" in src}
  <picture>
    {#each Object.entries(src.sources) as [format, srcset] (format)}
      <source
        srcset={sharpEnough(srcset, src.img.w)}
        type={`image/${format}`}
      />
    {/each}
    <img
      src={src.img.src}
      width={src.img.w}
      height={src.img.h}
      {alt}
      {title}
      loading="lazy"
    />
  </picture>
{:else}
  <img
    src={src.src}
    width={src.width}
    height={src.height}
    {alt}
    {title}
    loading="lazy"
  />
{/if}
