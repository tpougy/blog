<script lang="ts">
  import { Contador, confete } from "pacote-teste";
  let { valor = $bindable(0) } = $props();
</script>

<button class="caixa border-4 rotate-3" onclick={() => valor--}>
  menos {confete(valor)}
</button>
<Contador />

<style>
  .caixa {
    color: rgb(1, 2, 3);
  }
</style>
