<script lang="ts">
  // Desenha no build e quebra no navegador, como uma API que ele não tem.
  if (typeof window !== "undefined") throw new Error("falha-no-navegador");
</script>

<p class="do-servidor">do servidor</p>
