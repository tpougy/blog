<script lang="ts">
  let { children, label } = $props();
  let aberta = $state(true);
</script>

<aside class="nota">
  <button class="fecha" onclick={() => (aberta = !aberta)}>
    {#if label}{@render label()}{:else}nota{/if}
  </button>
  {#if aberta}{@render children?.()}{/if}
</aside>

<style>
  .nota {
    border: 3px solid rgb(9, 9, 9);
  }
</style>
