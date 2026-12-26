<script lang="ts">
  let { valor = $bindable(0), children } = $props();
</script>

<div class="barra" style:width={`${valor * 10}%`}>{@render children?.()}</div>
<button class="mais" onclick={() => valor++}>mais</button>

<style>
  .barra {
    background: rgb(200, 50, 31);
    height: 14px;
  }
</style>
